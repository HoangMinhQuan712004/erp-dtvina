import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import { companyFramework } from '../accounting/financial/statutory.js';
import { statementForms } from '../accounting/framework.js';
import { statementBasisOf } from '../accounting/statement-basis.js';
import { REPORT_ACCESS, diffDays } from '../accounting/reports/shared.js';
import type { AuditService } from '../audit/service.js';
import {
  AI_MAX_DAYS,
  AI_MAX_ROWS,
  AI_REPORTS,
  aiReportByKey,
  type AiReportDefinition,
  type AiReportDeps,
} from './catalog.js';
import { AI_REPORT_WORDS } from './catalog-words.js';
import { AiReportError } from './errors.js';

/**
 * The one way an AI assistant reads an accounting report (`.agents/rules/agents.md`, "AI đọc dữ liệu"): the chat tools and the
 * `erp2 report …` commands both come here. A call runs with the rights of the person who asked, computes the figures with the
 * same functions as the screens, cuts what is too long for a model, and writes one audit row. It never writes anything else.
 */

export { AiReportError } from './errors.js';

/** Who asks, and how it reaches the service: through the chat or through the command line. */
export interface AiReportActor {
  readonly userId: string;
  readonly account?: string | undefined;
  readonly channel: 'chat' | 'cli';
  readonly can: (request: {
    readonly resource: { readonly type: string; readonly id: string };
    readonly action: string;
  }) => Promise<boolean>;
}

export interface AiReportCut {
  /** Where in `data` the list stood, such as `rows` or `result.lines`. */
  readonly path: string;
  readonly shown: number;
  readonly total: number;
  /** The biggest rows by amount of the part that was cut off, so the largest figures are never lost with it. */
  readonly largest?: readonly unknown[];
}

export interface AiReportAnswer {
  readonly report: { readonly key: string; readonly title: string };
  /** What the answer must cite as its source, in one sentence. */
  readonly source: string;
  readonly generatedAt: string;
  readonly period: Readonly<Record<string, unknown>> | null;
  readonly truncated: boolean;
  readonly cuts: readonly AiReportCut[];
  readonly limits: { readonly maxRows: number; readonly maxDays: number };
  readonly hint: string | null;
  readonly data: unknown;
}

const AMOUNT_KEYS = [
  'amount',
  'balance',
  'debit',
  'credit',
  'total',
  'outstanding',
  'value',
];
const PERIOD_KEYS = [
  'from',
  'to',
  'reportDate',
  'asAt',
  'fiscalYear',
  'fromFiscalYear',
  'toFiscalYear',
  'periodStartDate',
  'periodEndDate',
  'fromDate',
  'toDate',
  'year',
  'period',
  'periodKind',
];

const amountOf = (row: unknown, key: string): number => {
  const value = (row as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.abs(value)
    : 0;
};

/**
 * Cuts every list longer than `AI_MAX_ROWS` (down three levels) and says where and how much; the figures that stand outside the
 * lists (totals, summaries) are left whole. The biggest rows of what was cut are kept beside the cut so the largest amounts
 * are still seen.
 */
export function cutLists(
  data: unknown,
  cuts: AiReportCut[],
  path = '',
  depth = 0,
): unknown {
  if (Array.isArray(data)) {
    if (data.length > AI_MAX_ROWS) {
      const rest: unknown[] = data.slice(AI_MAX_ROWS) as unknown[];
      const key = AMOUNT_KEYS.find((name) =>
        rest.some(
          (row) => row && typeof row === 'object' && amountOf(row, name) > 0,
        ),
      );
      cuts.push({
        path: path || '(root)',
        shown: AI_MAX_ROWS,
        total: data.length,
        ...(key
          ? {
              largest: [...rest]
                .sort((a, b) => amountOf(b, key) - amountOf(a, key))
                .slice(0, 5),
            }
          : {}),
      });
      return data
        .slice(0, AI_MAX_ROWS)
        .map((row, index) =>
          cutLists(row, cuts, `${path}[${index}]`, depth + 1),
        );
    }
    return depth >= 3
      ? data
      : data.map((row, index) =>
          cutLists(row, cuts, `${path}[${index}]`, depth + 1),
        );
  }
  if (data && typeof data === 'object' && depth < 3) {
    return Object.fromEntries(
      Object.entries(data as Record<string, unknown>).map(([key, value]) => [
        key,
        cutLists(value, cuts, path ? `${path}.${key}` : key, depth + 1),
      ]),
    );
  }
  return data;
}

/** The answer as plain JSON: dates as text, no `undefined`, big numbers as text. */
const jsonSafe = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (_key, item: unknown) =>
      typeof item === 'bigint' ? item.toString() : item,
    ),
  ) as unknown;

export class AiReportReader {
  constructor(
    private readonly deps: AiReportDeps,
    private readonly audit: () => AuditService | undefined,
  ) {}

  /** The reports a person may read: all of them with `accounting.reports` view, none without. */
  async available(
    actor: AiReportActor,
  ): Promise<readonly AiReportDefinition[]> {
    if (!(await this.allowed(actor))) return [];
    // A statement of Circular 99 or of Circular 133 is listed for a company of that regime only.
    const framework = await companyFramework(this.deps.connection());
    // ... and, of the statements, those the basis of the current fiscal year has (a micro enterprise year: B01-DNSN and B02-DNSN).
    const basis = await statementBasisOf(this.deps.connection(), {});
    const forms = statementForms(framework, basis);
    return AI_REPORTS.filter(
      (entry) =>
        (!entry.framework || entry.framework === framework) &&
        (!entry.form || forms.includes(entry.form)) &&
        (!entry.basis || entry.basis === basis),
    );
  }

  private allowed(actor: AiReportActor): Promise<boolean> {
    return actor.can({
      resource: { type: 'settings', id: REPORT_ACCESS.id },
      action: 'view',
    });
  }

  async read(
    actor: AiReportActor,
    key: string,
    rawInput: unknown,
  ): Promise<AiReportAnswer> {
    const definition = aiReportByKey(key);
    if (!definition)
      throw new AiReportError(
        'AI_REPORT_UNKNOWN',
        'Không có báo cáo này.',
        404,
      );
    const words = AI_REPORT_WORDS[key];
    if (!(await this.allowed(actor))) {
      await this.record(actor, definition, words.title, rawInput, 'denied');
      throw new AiReportError(
        'ACCOUNTING_REPORTS_FORBIDDEN',
        'Bạn không có quyền xem báo cáo kế toán.',
        403,
      );
    }
    const parsed = definition.input.safeParse(rawInput ?? {});
    if (!parsed.success)
      throw new AiReportError(
        'AI_REPORT_INPUT_INVALID',
        parsed.error.issues
          .map(
            (issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`,
          )
          .join('; '),
        400,
      );
    const input = parsed.data;
    if (definition.range) {
      const [from, to] = definition.range;
      const start = input[from];
      const end = input[to];
      if (typeof start === 'string' && typeof end === 'string') {
        if (end < start)
          throw new AiReportError(
            'AI_REPORT_INPUT_INVALID',
            `\`${to}\` phải sau hoặc cùng ngày với \`${from}\`.`,
            400,
          );
        if (diffDays(end, start) + 1 > AI_MAX_DAYS)
          throw new AiReportError(
            'AI_REPORT_RANGE_TOO_LONG',
            `Báo cáo này chỉ trả tối đa ${AI_MAX_DAYS} ngày một lần; hãy chia kỳ thành nhiều đoạn ngắn hơn.`,
            400,
          );
      }
    }
    const raw = await definition.run(this.deps, input as never);
    const cuts: AiReportCut[] = [];
    const data = cutLists(jsonSafe(raw), cuts);
    const period: Record<string, unknown> = {};
    for (const name of PERIOD_KEYS)
      if (input[name] !== undefined) period[name] = input[name];
    const periodText = Object.entries(period)
      .map(([name, value]) => `${name} ${String(value)}`)
      .join(', ');
    const answer: AiReportAnswer = {
      report: { key, title: words.title },
      source: `Báo cáo "${words.title}" của ERP${periodText ? ` (${periodText})` : ''}`,
      generatedAt: new Date().toISOString(),
      period: Object.keys(period).length ? period : null,
      truncated: cuts.length > 0,
      cuts,
      limits: { maxRows: AI_MAX_ROWS, maxDays: AI_MAX_DAYS },
      hint: cuts.length
        ? `Kết quả dài hơn ${AI_MAX_ROWS} dòng nên đã cắt bớt: ${cuts
            .map((cut) => `${cut.path} (${cut.shown}/${cut.total})`)
            .join(
              ', ',
            )}. Hãy thu hẹp bộ lọc (kỳ, tài khoản, đối tượng) hoặc xem trang khác bằng \`page\`; tổng của cả báo cáo vẫn đầy đủ.`
        : null,
      data,
    };
    await this.record(actor, definition, words.title, input, 'success', cuts);
    return answer;
  }

  private async record(
    actor: AiReportActor,
    definition: AiReportDefinition,
    title: string,
    input: unknown,
    result: 'success' | 'denied',
    cuts: readonly AiReportCut[] = [],
  ): Promise<void> {
    const audit = this.audit();
    if (!audit) return;
    const params = JSON.stringify(input ?? {});
    await audit.recordStandalone({
      category: 'export',
      action: 'accounting.aiReportRead',
      result,
      objectType: 'accounting.aiReport',
      objectId: definition.key,
      objectLabel: title,
      actor: {
        type: 'user',
        id: actor.userId,
        ...(actor.account ? { account: actor.account } : {}),
      },
      changes: {
        details: {
          channel: actor.channel,
          params: params.length > 2000 ? `${params.slice(0, 2000)}…` : params,
          truncated: cuts.length > 0,
        },
      },
    });
  }
}

export const aiReportReaderToken: ServiceToken<AiReportReader> =
  createServiceToken<AiReportReader>('erp2.ai-report-reader');
