import type { DatabaseConnection } from '@nocobase/db';
import { z } from 'zod';

import {
  assetBalances,
  assetDepreciationLedger,
  assetRegister,
} from '../accounting/reports/assets.js';
import {
  dayBook,
  invalidEntries,
  voucherBalance,
} from '../accounting/reports/audit-books.js';
import {
  dimensionBalance,
  financialRatios,
  partySummary,
  profitability,
  type DimensionBalanceFilters,
} from '../accounting/reports/analysis-b16.js';
import {
  computeVatReturn,
  type VatInput,
} from '../accounting/reports/vat-return.js';
import type { AgingFilters } from '../accounting/reports/aging.js';
import type { LedgerCheckFilters } from '../accounting/reports/ledger-check.js';
import type { TaxStatementFilters } from '../accounting/reports/tax-statement.js';
import type { TrialBalanceInput } from '../accounting/reports/trial-balance.js';
import type {
  PartyLedgerFilters,
  AccountingReportService,
} from '../accounting/reports/service.js';
import {
  reportContext,
  type ReportContext,
} from '../accounting/reports/shared.js';
import type { ReportRunService } from '../accounting/financial/runs.js';
import { dimensionRecords } from '../accounting/financial/presentation.js';
import {
  companyFramework,
  ensureFrameworkSeeded,
} from '../accounting/financial/statutory.js';
import {
  INTERIM_FORMS,
  type InterimForm,
} from '../accounting/financial/interim.js';
import { yearAt } from '../accounting/financial/periods.js';
import { statementContext } from '../accounting/financial/statements.js';
import { statutoryTemplateName } from '../accounting/financial/template.js';
import {
  statementForms,
  type AccountingFramework,
  type StatementBasis,
} from '../accounting/framework.js';
import type { NoteView } from '../accounting/notes/note-service.js';
import {
  noteFormOfBasis,
  type NoteFormKey,
} from '../accounting/notes/note-types.js';
import { statementBasisOf } from '../accounting/statement-basis.js';
import { AiReportError } from './errors.js';
import type { RunFilters } from '../accounting/financial/engine.js';
import type { DocumentRegistry } from '../documents/registry.js';
import { StatementFiltersBase } from '../routes/accounting-financial.js';
import {
  BalanceBody,
  DayBookBody,
  DimensionBody,
  InvalidBody,
  PartyBody,
  ProfitBody,
  RatioBody,
  VatBody,
} from '../routes/accounting-reports-b16.js';
import {
  BalancesBody as AssetBalancesBody,
  LedgerBody as AssetLedgerBody,
  RegisterBody as AssetRegisterBody,
} from '../routes/accounting-reports-assets.js';

/**
 * The accounting reports an AI assistant may read (`.agents/rules/agents.md`, "AI đọc dữ liệu"). Each entry names one report the
 * screens already have and the call that computes it: the AI layer adds an input in plain words, limits and an audit row, never
 * a second way to compute a figure. Adding a report for the AI is adding an entry here and its words in `catalog-words.ts`.
 */

/** The business action (`x-cli.action`) of every report command: the permission that opens the reports on the screens. */
export const AI_REPORT_ACTION = 'accounting.reports/view';

/** The most rows an answer to the AI holds, and the longest period of a report that lists lines. */
export const AI_MAX_ROWS = 200;
export const AI_MAX_DAYS = 366;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, 'YYYY-MM-DD');
const id = z.string().min(1).max(64);
const ids = z.array(id).max(200);
const page = z.number().int().min(1).max(100_000).optional();
const limit = z.number().int().min(1).max(AI_MAX_ROWS).optional();

export interface AiReportDeps {
  readonly reports: () => AccountingReportService;
  readonly runs: () => ReportRunService;
  readonly connection: () => DatabaseConnection;
  readonly registry: () => DocumentRegistry;
  /** A saved Thuyết minh (B09) as the screen draws it (`NoteService.view`). */
  readonly note: (id: string) => Promise<NoteView>;
}

export interface AiReportDefinition {
  /** The command (`erp2 report <key>`) and the path (`/api/ai/reports/<key>`). */
  readonly key: string;
  /** The name of the chat tool. */
  readonly tool: string;
  /** The regime a statement belongs to: it is listed for, and runs on, a company of that regime only. */
  readonly framework?: AccountingFramework;
  /** The statement (`b01a`, `b01klt`, …) of a statutory report: it is listed for, and runs on, a period whose fiscal year has this statement (the basis of the year). */
  readonly form?: string;
  /** A Thuyết minh has one form for each basis: the entry is listed when the current fiscal year has this basis. */
  readonly basis?: StatementBasis;
  /** The input the model or the command line supplies. */
  readonly input: z.ZodType<Record<string, unknown>>;
  /** Reports that list lines refuse a period longer than `AI_MAX_DAYS`; names the two ends of the period in the input. */
  readonly range?: readonly [from: string, to: string];
  readonly run: (deps: AiReportDeps, input: never) => Promise<unknown>;
}

const clean = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as T;

const context = (deps: AiReportDeps): Promise<ReportContext> =>
  reportContext(deps.connection());

/** The set of a regime is added the first time a statement of it is asked for, as the screens' routes do; what exists is never changed. */
async function ensureSeeded(
  deps: AiReportDeps,
  framework: AccountingFramework = 'tt99',
): Promise<void> {
  await ensureFrameworkSeeded(deps.connection(), framework);
}

/** A statement of one regime is refused for a company that keeps its books under the other (so the two sets never mix). */
async function requireFramework(
  deps: AiReportDeps,
  wanted: AccountingFramework,
): Promise<void> {
  if ((await companyFramework(deps.connection())) !== wanted)
    throw new AiReportError(
      'ACCOUNTING_REPORT_FRAMEWORK_MISMATCH',
      wanted === 'tt133'
        ? 'Công ty đang hạch toán theo Thông tư 99, không có báo cáo theo Thông tư 133.'
        : 'Công ty đang hạch toán theo Thông tư 133, không có báo cáo theo Thông tư 99; hãy dùng báo cáo tt133.',
      400,
    );
}

/** A statement of one basis is refused for a period of a fiscal year that reports on another (a micro enterprise year has no B01a-DNN). */
async function requireForm(
  deps: AiReportDeps,
  framework: AccountingFramework,
  form: string,
  filters: Record<string, unknown>,
): Promise<void> {
  const basis = await statementBasisOf(deps.connection(), {
    toFiscalYear:
      typeof filters.toFiscalYear === 'string'
        ? filters.toFiscalYear
        : undefined,
    periodEndDate:
      typeof filters.periodEndDate === 'string'
        ? filters.periodEndDate
        : undefined,
    asAt: typeof filters.asAt === 'string' ? filters.asAt : undefined,
  });
  if (!statementForms(framework, basis).includes(form))
    throw new AiReportError(
      'ACCOUNTING_REPORT_BASIS_MISMATCH',
      `Kỳ báo cáo thuộc năm tài chính có tình hình "${basis}", không có báo cáo ${form.toUpperCase()}; hãy chọn báo cáo đúng với tình hình của năm.`,
      400,
    );
}

const statementInput = StatementFiltersBase;

function define<S extends z.ZodType<Record<string, unknown>>>(
  entry: Omit<AiReportDefinition, 'run' | 'input'> & {
    input: S;
    run: (deps: AiReportDeps, input: z.infer<S>) => Promise<unknown>;
  },
): AiReportDefinition {
  return entry;
}

const statement = (
  key: string,
  tool: string,
  report: 'balanceSheet' | 'profitAndLoss' | 'cashFlow' | 'grossNet',
): AiReportDefinition =>
  define({
    key,
    tool,
    input: statementInput,
    run: (deps, input) =>
      deps.runs().read(report, undefined, clean(input) as RunFilters),
  });

const tt99 = (
  key: string,
  tool: string,
  report: 'b01' | 'b02' | 'b03' | 'b01klt' | 'b02klt' | 'b03klt',
): AiReportDefinition =>
  define({
    key,
    tool,
    framework: 'tt99',
    form: report,
    input:
      report === 'b03' || report === 'b03klt'
        ? statementInput.extend({
            method: z.enum(['indirect', 'direct']).optional(),
          })
        : statementInput,
    run: async (deps, input) => {
      const { method, ...filters } = input as {
        method?: 'indirect' | 'direct';
      };
      await requireFramework(deps, 'tt99');
      await requireForm(deps, 'tt99', report, filters);
      await ensureSeeded(deps, 'tt99');
      return deps
        .runs()
        .read(
          'financialStatement',
          statutoryTemplateName(report, method ?? 'indirect', 'tt99'),
          clean(filters),
        );
    },
  });

/** An interim statement of Thông tư 99: a quarter of a fiscal year (the one of today when none is named). */
const tt99Interim = (form: InterimForm): AiReportDefinition =>
  define({
    key: `tt99-${form}`,
    tool: `accounting_tt99_${form}`,
    framework: 'tt99',
    form,
    input: statementInput.omit({ interim: true }).extend({
      quarter: z.number().int().min(1).max(4),
      ...(form === 'b03a'
        ? { method: z.enum(['indirect', 'direct']).optional() }
        : {}),
    }),
    run: async (deps, input) => {
      const { method, quarter, toFiscalYear, ...filters } = input as {
        method?: 'indirect' | 'direct';
        quarter: number;
        toFiscalYear?: string;
      };
      await requireFramework(deps, 'tt99');
      const { years, today } = await statementContext(await context(deps), {});
      const fiscalYear = toFiscalYear ?? yearAt(years, today)?.id;
      if (!fiscalYear)
        throw new AiReportError(
          'AI_REPORT_INPUT_INVALID',
          'Hãy chọn năm tài chính (`toFiscalYear`).',
          400,
        );
      await requireForm(deps, 'tt99', form, { toFiscalYear: fiscalYear });
      await ensureSeeded(deps, 'tt99');
      return deps
        .runs()
        .read(
          'financialStatement',
          statutoryTemplateName(form, method ?? 'indirect', 'tt99'),
          clean({ ...filters, interim: { form, quarter, fiscalYear } }),
        );
    },
  });

const tt133 = (
  key: string,
  tool: string,
  report: 'b01a' | 'b01b' | 'b01klt' | 'b01sn' | 'b02' | 'b02sn' | 'b03',
): AiReportDefinition =>
  define({
    key,
    tool,
    framework: 'tt133',
    form: report,
    input:
      report === 'b03'
        ? statementInput.extend({
            method: z.enum(['indirect', 'direct']).optional(),
          })
        : statementInput,
    run: async (deps, input) => {
      const { method, ...filters } = input as {
        method?: 'indirect' | 'direct';
      };
      await requireFramework(deps, 'tt133');
      await requireForm(deps, 'tt133', report, filters);
      await ensureSeeded(deps, 'tt133');
      return deps
        .runs()
        .read(
          'financialStatement',
          statutoryTemplateName(report, method ?? 'indirect', 'tt133'),
          clean(filters),
        );
    },
  });

/** The fiscal year asked for (by its name, `2026`), or the one that holds today. */
async function fiscalYearOf(
  deps: AiReportDeps,
  name: string | undefined,
): Promise<{ id: string; name: string; statementBasis: string | null }> {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date());
  let query = deps
    .connection()
    .query.selectFrom('fiscalYears')
    .select(['id', 'name', 'statementBasis']);
  query = name
    ? query.where('name', '=', name)
    : query
        .where('yearStartDate', '<=', today)
        .where('yearEndDate', '>=', today);
  const year = await query.executeTakeFirst<{
    id: string;
    name: string;
    statementBasis: string | null;
  }>();
  if (!year)
    throw new AiReportError(
      'AI_REPORT_INPUT_INVALID',
      name
        ? `Không có năm tài chính "${name}".`
        : 'Chưa có năm tài chính cho ngày hôm nay; hãy nêu `fiscalYear`.',
      400,
    );
  return year;
}

/** The note as lists a model reads: the parts the accountant wrote, and each table with its lines and figures. */
function noteAnswer(view: NoteView) {
  return {
    note: {
      name: view.note.name,
      form: view.note.form,
      fiscalYear: view.note.yearName,
      from: view.note.start,
      to: view.note.end,
      state: view.note.state === 'final' ? 'Đã chốt' : 'Đang lập',
    },
    texts: view.rows.flatMap((item) => {
      const text = view.texts[String(item.row.order)];
      return text ? [{ part: item.row.name ?? item.row.number, text }] : [];
    }),
    tables: view.tables.map((table) => ({
      table: table.id,
      title: table.title,
      columns: table.columns,
      lines: view.rows
        .filter(
          (item) =>
            item.row.table === table.id &&
            (item.row.type === 'tableRow' || item.row.type === 'tableTotal'),
        )
        .map((item) => ({
          name: item.name ?? item.row.name,
          // A cell of a column of words answers its words.
          values: item.cells.map((cell) => cell.text ?? cell.value),
        })),
    })),
    /** Totals of the note that do not agree with the statement. */
    mismatches: view.checks,
  };
}

const note = (
  key: string,
  tool: string,
  basis: StatementBasis,
  framework: AccountingFramework = 'tt133',
): AiReportDefinition =>
  define({
    key,
    tool,
    framework,
    basis,
    input: z
      .object({ fiscalYear: z.string().min(1).max(64).optional() })
      .strict(),
    run: async (deps, input) => {
      await requireFramework(deps, framework);
      const year = await fiscalYearOf(deps, input.fiscalYear);
      const actual = (year.statementBasis ?? 'goingConcern') as StatementBasis;
      const wanted = noteFormOfBasis(framework, basis);
      const form: NoteFormKey = wanted.key;
      if (actual !== basis)
        throw new AiReportError(
          'ACCOUNTING_REPORT_BASIS_MISMATCH',
          `Năm tài chính ${year.name} lập bản thuyết minh ${noteFormOfBasis(framework, actual).form}, không phải ${wanted.form}.`,
          400,
        );
      const saved = await deps
        .connection()
        .query.selectFrom('financialNotes')
        .select(['id'])
        .where('fiscalYear', '=', year.id)
        .where('noteForm', '=', form)
        .executeTakeFirst<{ id: string }>();
      if (!saved)
        throw new AiReportError(
          'AI_REPORT_NOTE_MISSING',
          `Chưa lập bản thuyết minh ${wanted.form} của năm ${year.name}. Người dùng lập ở menu Kế toán, mục Thuyết minh báo cáo tài chính.`,
          404,
        );
      return noteAnswer(await deps.note(saved.id));
    },
  });

/** The selected notes of a quarter (B09a-DN of Circular 99), as the person wrote them. */
const interimNote = define({
  key: 'tt99-b09a-dn',
  tool: 'accounting_tt99_b09a_dn',
  framework: 'tt99',
  basis: 'goingConcern',
  input: z
    .object({
      quarter: z.number().int().min(1).max(4),
      fiscalYear: z.string().min(1).max(64).optional(),
    })
    .strict(),
  run: async (deps, input) => {
    await requireFramework(deps, 'tt99');
    const year = await fiscalYearOf(deps, input.fiscalYear);
    const saved = await deps
      .connection()
      .query.selectFrom('financialNotes')
      .select(['id'])
      .where('fiscalYear', '=', year.id)
      .where('noteForm', '=', `b09aq${input.quarter}`)
      .executeTakeFirst<{ id: string }>();
    if (!saved)
      throw new AiReportError(
        'AI_REPORT_NOTE_MISSING',
        `Chưa lập bản thuyết minh B09a-DN quý ${input.quarter} của năm ${year.name}. Người dùng lập ở menu Kế toán, mục Thuyết minh báo cáo tài chính.`,
        404,
      );
    return noteAnswer(await deps.note(saved.id));
  },
});

export const AI_REPORTS: readonly AiReportDefinition[] = [
  define({
    key: 'general-ledger',
    tool: 'accounting_general_ledger',
    range: ['from', 'to'],
    input: z
      .object({
        from: day,
        to: day,
        accounts: ids.optional(),
        partyType: z.enum(['customer', 'supplier']).optional(),
        parties: ids.optional(),
        voucher: id.optional(),
        againstVoucher: id.optional(),
        costCenters: ids.optional(),
        projects: ids.optional(),
        groupBy: z.enum(['none', 'account', 'party', 'voucher']).optional(),
        showCancelled: z.boolean().optional(),
        showOpeningEntries: z.boolean().optional(),
        page,
        limit,
      })
      .strict(),
    run: async (deps, { page: pageNo, limit: size, ...filters }) =>
      deps.reports().generalLedger({
        filters: clean(filters),
        page: pageNo,
        limit: size ?? AI_MAX_ROWS,
      }),
  }),
  define({
    key: 'party-ledger',
    tool: 'accounting_party_ledger',
    range: ['from', 'to'],
    input: z
      .object({
        partyType: z.enum(['customer', 'supplier']),
        from: day,
        to: day,
        parties: ids.optional(),
        accounts: ids.optional(),
        costCenters: ids.optional(),
        projects: ids.optional(),
        voucher: id.optional(),
        showCancelled: z.boolean().optional(),
        showOpeningEntries: z.boolean().optional(),
        page,
        limit,
      })
      .strict(),
    run: async (deps, { page: pageNo, limit: size, ...filters }) =>
      deps
        .reports()
        .partyLedger(clean(filters) as unknown as PartyLedgerFilters, {
          page: pageNo,
          limit: size ?? AI_MAX_ROWS,
        }),
  }),
  define({
    key: 'trial-balance',
    tool: 'accounting_trial_balance',
    input: z
      .object({
        fiscalYear: id.optional(),
        from: day.optional(),
        to: day.optional(),
        costCenters: ids.optional(),
        projects: ids.optional(),
        showZeroValues: z.boolean().optional(),
        showNetValues: z.boolean().optional(),
        showGroupAccounts: z.boolean().optional(),
        showOpeningEntries: z.boolean().optional(),
        showUnclosedProfitLoss: z.boolean().optional(),
      })
      .strict(),
    run: (deps, input) =>
      deps.reports().trialBalance(clean(input) as unknown as TrialBalanceInput),
  }),
  define({
    key: 'aging',
    tool: 'accounting_aging',
    input: z
      .object({
        accountType: z.enum(['receivable', 'payable']),
        reportDate: day,
        mode: z.enum(['summary', 'detail']).default('summary'),
        ageingBasedOn: z
          .enum(['dueDate', 'postingDate', 'supplierInvoiceDate'])
          .optional(),
        ranges: z
          .array(z.number().int().min(1).max(100_000))
          .max(10)
          .optional(),
        parties: ids.optional(),
        costCenters: ids.optional(),
        projects: ids.optional(),
        customerGroup: id.optional(),
        territory: id.optional(),
        supplierGroup: id.optional(),
        page,
        limit,
      })
      .strict(),
    run: (deps, { mode, page: pageNo, limit: size, ...filters }) => {
      const paging = clean({ page: pageNo, limit: size ?? AI_MAX_ROWS });
      const given = clean(filters) as unknown as AgingFilters;
      return mode === 'detail'
        ? deps.reports().agingDetail(given, paging)
        : deps.reports().agingSummary(given, paging);
    },
  }),
  define({
    key: 'tax-statement',
    tool: 'accounting_tax_statement',
    range: ['from', 'to'],
    input: z
      .object({
        kind: z.enum(['sales', 'purchase']),
        from: day,
        to: day,
        parties: ids.optional(),
        costCenters: ids.optional(),
        projects: ids.optional(),
        page,
        limit,
      })
      .strict(),
    run: (deps, { page: pageNo, limit: size, ...filters }) =>
      deps
        .reports()
        .taxStatement(
          clean(filters) as unknown as TaxStatementFilters,
          clean({ page: pageNo, limit: size ?? AI_MAX_ROWS }),
        ),
  }),
  define({
    key: 'ledger-check',
    tool: 'accounting_ledger_check',
    input: z
      .object({
        from: day.optional(),
        to: day.optional(),
        partyType: z.enum(['customer', 'supplier']).optional(),
        parties: ids.optional(),
        accounts: ids.optional(),
        voucher: id.optional(),
        offset: z.number().int().min(0).max(1_000_000).optional(),
        limit,
      })
      .strict(),
    run: (deps, { offset, limit: size, ...filters }) =>
      deps
        .reports()
        .ledgerCheck(
          clean(filters) as unknown as LedgerCheckFilters,
          clean({ offset, limit: size ?? AI_MAX_ROWS }),
        ),
  }),
  statement('balance-sheet', 'accounting_balance_sheet', 'balanceSheet'),
  statement('profit-and-loss', 'accounting_profit_and_loss', 'profitAndLoss'),
  statement('cash-flow', 'accounting_cash_flow', 'cashFlow'),
  statement('gross-net', 'accounting_gross_net_profit', 'grossNet'),
  tt99('tt99-b01', 'accounting_tt99_b01', 'b01'),
  tt99('tt99-b02', 'accounting_tt99_b02', 'b02'),
  tt99('tt99-b03', 'accounting_tt99_b03', 'b03'),
  tt99('tt99-b01klt', 'accounting_tt99_b01klt', 'b01klt'),
  tt99('tt99-b02klt', 'accounting_tt99_b02klt', 'b02klt'),
  tt99('tt99-b03klt', 'accounting_tt99_b03klt', 'b03klt'),
  ...INTERIM_FORMS.map(tt99Interim),
  interimNote,
  tt133('tt133-b01a', 'accounting_tt133_b01a', 'b01a'),
  tt133('tt133-b01b', 'accounting_tt133_b01b', 'b01b'),
  tt133('tt133-b01klt', 'accounting_tt133_b01klt', 'b01klt'),
  tt133('tt133-b01sn', 'accounting_tt133_b01sn', 'b01sn'),
  tt133('tt133-b02', 'accounting_tt133_b02', 'b02'),
  tt133('tt133-b02sn', 'accounting_tt133_b02sn', 'b02sn'),
  tt133('tt133-b03', 'accounting_tt133_b03', 'b03'),
  note('tt133-b09-dnn', 'accounting_tt133_b09_dnn', 'goingConcern'),
  note('tt133-b09-dnnklt', 'accounting_tt133_b09_dnnklt', 'notGoingConcern'),
  note('tt133-b09-dnsn', 'accounting_tt133_b09_dnsn', 'micro'),
  note('tt99-b09-dn', 'accounting_tt99_b09_dn', 'goingConcern', 'tt99'),
  note(
    'tt99-b09-dnklt',
    'accounting_tt99_b09_dnklt',
    'notGoingConcern',
    'tt99',
  ),
  define({
    key: 'financial-statement',
    tool: 'accounting_financial_statement',
    input: statementInput.extend({ template: z.string().min(1).max(255) }),
    run: async (deps, { template, ...filters }) => {
      if (template.startsWith('TT99')) await ensureSeeded(deps, 'tt99');
      if (template.startsWith('TT133')) await ensureSeeded(deps, 'tt133');
      return deps.runs().read('financialStatement', template, clean(filters));
    },
  }),
  define({
    key: 'vat-return',
    tool: 'accounting_vat_return',
    input: VatBody,
    run: async (deps, body) =>
      computeVatReturn(
        await context(deps),
        clean({
          periodKind: body.periodKind,
          year: body.year,
          period: body.period,
          costCenters: body.costCenters,
          manual: body.manual,
        }) as VatInput,
      ),
  }),
  define({
    key: 'day-book',
    tool: 'accounting_day_book',
    range: ['from', 'to'],
    input: DayBookBody.extend({ limit }),
    run: async (deps, body) =>
      dayBook(
        await context(deps),
        clean({ ...body, limit: body.limit ?? 100 }),
      ),
  }),
  define({
    key: 'voucher-balance',
    tool: 'accounting_voucher_balance',
    input: BalanceBody,
    run: async (deps, body) => voucherBalance(await context(deps), clean(body)),
  }),
  define({
    key: 'invalid-entries',
    tool: 'accounting_invalid_entries',
    range: ['from', 'to'],
    input: InvalidBody,
    run: async (deps, body) => {
      const types = deps
        .registry()
        .list()
        .filter((type) => type.accounting)
        .map((type) => ({ key: type.key, collection: type.collection }));
      return invalidEntries(await context(deps), types, clean(body));
    },
  }),
  define({
    key: 'dimension-balance',
    tool: 'accounting_dimension_balance',
    input: DimensionBody,
    run: async (deps, body) => {
      const ctx = await context(deps);
      const given = clean(body) as unknown as DimensionBalanceFilters;
      return dimensionBalance(
        ctx,
        given,
        await dimensionRecords(
          ctx,
          deps.connection(),
          deps.registry(),
          given.dimension,
        ),
      );
    },
  }),
  define({
    key: 'profitability',
    tool: 'accounting_profitability',
    input: ProfitBody,
    run: async (deps, body) =>
      profitability(await context(deps), clean(body) as never),
  }),
  define({
    key: 'ratios',
    tool: 'accounting_financial_ratios',
    input: RatioBody,
    run: async (deps, body) => {
      const framework = await companyFramework(deps.connection());
      await ensureSeeded(deps, framework);
      const ctx = await context(deps);
      const runs = deps.runs();
      return financialRatios(
        ctx,
        (report, filters) =>
          runs.compute(
            'financialStatement',
            statutoryTemplateName(report, 'indirect', framework),
            filters,
          ) as never,
        body,
        framework,
      );
    },
  }),
  define({
    key: 'party-summary',
    tool: 'accounting_party_summary',
    range: ['from', 'to'],
    input: PartyBody.extend({ limit }),
    run: async (deps, body) =>
      partySummary(
        await context(deps),
        clean({ ...body, limit: body.limit ?? AI_MAX_ROWS }) as never,
      ),
  }),
  define({
    key: 'asset-register',
    tool: 'accounting_asset_register',
    input: AssetRegisterBody.extend({ limit }),
    run: async (deps, { page: pageNo, limit: size, ...filters }) =>
      assetRegister(
        await context(deps),
        clean(filters),
        clean({ page: pageNo, limit: size ?? AI_MAX_ROWS }),
      ),
  }),
  define({
    key: 'asset-depreciation-ledger',
    tool: 'accounting_asset_depreciation_ledger',
    range: ['from', 'to'],
    input: AssetLedgerBody.extend({ limit }),
    run: async (deps, { page: pageNo, limit: size, ...filters }) =>
      assetDepreciationLedger(
        await context(deps),
        clean(filters),
        clean({ page: pageNo, limit: size ?? AI_MAX_ROWS }),
      ),
  }),
  define({
    key: 'asset-balances',
    tool: 'accounting_asset_balances',
    input: AssetBalancesBody.extend({ limit }),
    run: async (deps, { page: pageNo, limit: size, ...filters }) =>
      assetBalances(
        await context(deps),
        clean(filters),
        clean({ page: pageNo, limit: size ?? AI_MAX_ROWS }),
      ),
  }),
];

export const aiReportByKey = (key: string): AiReportDefinition | undefined =>
  AI_REPORTS.find((entry) => entry.key === key);
