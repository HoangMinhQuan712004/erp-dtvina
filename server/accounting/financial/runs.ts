import { randomUUID } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { Knex } from 'knex';

import type { DocumentRegistry } from '../../documents/registry.js';

import {
  ReportError,
  reportContext,
  rowsOf,
  str,
  type ReportContext,
} from '../reports/shared.js';
import {
  buildColumns,
  loadTemplate,
  runTemplate,
  type RunFilters,
  type TemplateResult,
} from './engine.js';
import type { SourceRegistry } from './sources.js';
import {
  balanceSheet,
  cashFlow,
  grossNetProfit,
  profitAndLoss,
  statementContext,
  type StatementFilters,
  type StatementResult,
} from './statements.js';
import { groupedByDimension, withPresentation } from './presentation.js';

/**
 * The prepared reports (ERPNext `frappe/core/doctype/prepared_report/prepared_report.py`; table `accounting_report_runs`). A report
 * whose books are too large to read at once runs in the background: the row is `queued`, any process that sweeps claims it with an
 * atomic update (Frappe's `generate_report` job), runs the report, stores the result (gzipped JSON as base64 text, Frappe's `.json.gz`
 * attachment) and the row is `done`, or `failed` with the reason (`error_message`). The list is where a person opens the result again;
 * "Rebuild" (`query_report.js`) makes another run with the same filters; the old ones are deleted after thirty days
 * (`PreparedReport.clear_old_logs(days=30)`). There is no locking, hash or comparison: ERPNext keeps none (removed 2026-11-30, migration
 * 202611302620).
 */
export const RUN_REPORTS = [
  'balanceSheet',
  'profitAndLoss',
  'cashFlow',
  'grossNet',
  'financialStatement',
] as const;
export type RunReport = (typeof RUN_REPORTS)[number];

/** Frappe turns a report into a prepared report once one run takes this long (`threshold = 15` seconds, `report.py:243`). */
// The environment shortens it for the test that exercises the switch.
export const preparedAfterMs = (): number =>
  (process.env.NODE_ENV === 'test' &&
    Number(process.env.PREPARED_REPORT_AFTER_MS)) ||
  15_000;
/** The key of a report in `accounting_prepared_reports`: the statement, and for a template its name. */
export const preparedKey = (
  report: RunReport,
  template: string | undefined,
): string =>
  report === 'financialStatement' && template
    ? `${report}:${template}`
    : report;

/** A run in `running` for longer than this is taken to be that of a dead process and is made again. */
export const RUN_TIMEOUT_MS = 15 * 60 * 1000;
/** Runs are kept thirty days (`PreparedReport.clear_old_logs(days=30)`). */
export const RUN_KEEP_DAYS = 30;

export interface RunParameters {
  readonly template?: string;
  readonly filters: RunFilters;
}

export interface RunRow {
  readonly id: string;
  readonly report: RunReport;
  readonly template: string | null;
  readonly parameters: RunParameters;
  readonly status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  readonly progress: number;
  readonly rowCount: number | null;
  readonly createdById: string | null;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly finishedAt: string | null;
  readonly error: string | null;
}

const iso = (value: unknown): string | null =>
  value ? new Date(value as string | number | Date).toISOString() : null;
const parseJson = <T>(value: unknown): T =>
  (typeof value === 'string' ? JSON.parse(value) : value) as T;

function toRun(row: Record<string, unknown>): RunRow {
  return {
    id: str(row.id),
    report: str(row.report) as RunReport,
    template: row.template ? str(row.template) : null,
    parameters: parseJson<RunParameters>(row.parameters),
    status: str(row.status) as RunRow['status'],
    progress: Number(row.progress ?? 0),
    rowCount:
      row.row_count === null || row.row_count === undefined
        ? null
        : Number(row.row_count),
    createdById: row.created_by_id ? str(row.created_by_id) : null,
    createdAt: iso(row.created_at)!,
    startedAt: iso(row.started_at),
    finishedAt: iso(row.finished_at),
    error: row.error ? str(row.error) : null,
  };
}

export type RunResult = TemplateResult | StatementResult;

const rowCountOf = (result: RunResult): number => result.rows.length;

export class ReportRunService {
  constructor(
    private readonly connection: () => DatabaseConnection,
    private readonly registry: () => SourceRegistry,
    private readonly documentTypes: () => DocumentRegistry,
  ) {}

  private async knex(): Promise<Knex> {
    return this.connection().client<Knex>();
  }

  private async context(): Promise<ReportContext> {
    return reportContext(this.connection());
  }

  /**
   * Reads a report for a screen as `execute_script_report` does (`frappe/core/doctype/report/report.py`): a report whose run lasts
   * longer than `preparedAfterMs()` becomes a prepared report (`enable_prepared_report`) unless its `disableAutomation` is on, and
   * a prepared report is no longer run on a read: the screen says "This is a background report" and the person generates one
   * (`query_report.py:330`, `ignore_prepared_report` lets a read through). The sweep calls `compute` and is never held back.
   */
  async read(
    report: RunReport,
    template: string | undefined,
    filters: RunFilters,
    ignorePrepared = false,
  ): Promise<RunResult> {
    const key = preparedKey(report, template);
    const knex = await this.knex();
    const flag = (await knex('accounting_prepared_reports')
      .where('id', key)
      .first()) as
      { prepared: boolean; disable_automation: boolean } | undefined;
    if (flag?.prepared && !ignorePrepared)
      throw new ReportError(
        'ACCOUNTING_REPORT_PREPARED',
        'This is a background report. Set the filters and generate a new one.',
        409,
        undefined,
        { report, ...(template ? { template } : {}) },
      );
    const watcher =
      flag?.prepared || flag?.disable_automation
        ? undefined
        : setTimeout(() => {
            void this.enablePrepared(key).catch(() => undefined);
          }, preparedAfterMs());
    try {
      return await this.compute(report, template, filters);
    } finally {
      if (watcher) clearTimeout(watcher);
    }
  }

  /** `enable_prepared_report`: the report is a prepared report from now on. */
  async enablePrepared(key: string): Promise<void> {
    const knex = await this.knex();
    const changed = await knex('accounting_prepared_reports')
      .where('id', key)
      .update({ prepared: true, updated_at: new Date() });
    if (!changed)
      await knex('accounting_prepared_reports')
        .insert({
          id: key,
          prepared: true,
          disable_automation: false,
          updated_at: new Date(),
        })
        .onConflict('id')
        .merge({ prepared: true, updated_at: new Date() });
  }

  /** Runs a report now. The caller has checked who may. */
  async compute(
    report: RunReport,
    template: string | undefined,
    filters: RunFilters,
  ): Promise<RunResult> {
    const plain = await this.context();
    const statements = {
      balanceSheet,
      profitAndLoss,
      cashFlow,
      grossNet: grossNetProfit,
    } as const;
    if (report in statements) {
      const statement = statements[report as keyof typeof statements];
      // ERPNext's two shared filters: "Currency" converts each ledger line the statement reads, "Group by Dimension" makes the columns.
      const ctx = await withPresentation(this.connection(), plain, filters);
      const one = (given: StatementFilters) => statement(ctx, given);
      return filters.groupByDimension
        ? groupedByDimension(
            ctx,
            this.connection(),
            this.documentTypes(),
            filters.groupByDimension,
            filters,
            one,
          )
        : one(filters);
    }
    const ctx = plain;
    const record = template ? await loadTemplate(ctx, template) : null;
    if (!record)
      throw new ReportError(
        'ACCOUNTING_REPORT_TEMPLATE_NOT_FOUND',
        'The template was not found.',
        404,
        'template',
      );
    return runTemplate(ctx, this.registry(), record, filters);
  }

  /**
   * The filters of a run with every relative date made absolute, so running it again months later asks for the same days
   * (a period or a date given as "this year" would otherwise move).
   */
  async absolute(
    report: RunReport,
    template: string | undefined,
    filters: RunFilters,
  ): Promise<RunFilters> {
    const ctx = await this.context();
    const scope = await statementContext(ctx, filters);
    if (report !== 'financialStatement') {
      const first = (await import('./periods.js')).periodList(
        scope.years,
        filters,
        scope.today,
      );
      return {
        ...filters,
        filterBasedOn: 'dateRange',
        periodStartDate: first[0].yearStart,
        periodEndDate: first[first.length - 1].to,
      };
    }
    const record = template ? await loadTemplate(ctx, template) : null;
    if (!record)
      throw new ReportError(
        'ACCOUNTING_REPORT_TEMPLATE_NOT_FOUND',
        'The template was not found.',
        404,
        'template',
      );
    const columns = buildColumns(record, filters, scope);
    const asAt = record.columnLayout === 'asAt';
    // The main column is the period or the date asked for; the compare column is only set against it.
    const main = columns.find((column) => column.role === 'main');
    const first = main ?? columns[0];
    const last = main ?? columns[columns.length - 1];
    return {
      ...filters,
      filterBasedOn: 'dateRange',
      periodStartDate: first.from,
      periodEndDate: last.to,
      ...(asAt ? { asAt: first.to } : {}),
    };
  }

  /** A run that waits for a sweep. */
  async enqueue(input: {
    /** A fixed id: the same `Idempotency-Key` gives the same run. */
    id?: string;
    report: RunReport;
    template?: string | undefined;
    filters: RunFilters;
    userId: string | null;
  }): Promise<RunRow> {
    const knex = await this.knex();
    const filters = await this.absolute(
      input.report,
      input.template,
      input.filters,
    );
    const id = input.id ?? randomUUID();
    if (input.id) {
      const existing = await this.get(id);
      if (existing) return existing;
    }
    await knex('accounting_report_runs').insert({
      id,
      report: input.report,
      template: input.template ?? null,
      parameters: JSON.stringify({ template: input.template, filters }),
      status: 'queued',
      progress: 0,
      created_by_id: input.userId,
      created_at: new Date().toISOString(),
    });
    return (await this.get(id))!;
  }

  async get(id: string): Promise<RunRow | null> {
    const knex = await this.knex();
    const row = (
      await rowsOf(knex('accounting_report_runs').where('id', id).limit(1))
    )[0];
    return row ? toRun(row) : null;
  }

  async list(input: {
    report?: string | undefined;
    userId?: string | undefined;
    limit: number;
    before?: string | undefined;
  }): Promise<RunRow[]> {
    const knex = await this.knex();
    const query = knex('accounting_report_runs')
      .select(
        'id',
        'report',
        'template',
        'parameters',
        'status',
        'progress',
        'row_count',
        'created_by_id',
        'created_at',
        'started_at',
        'finished_at',
        'error',
      )
      .orderBy([
        { column: 'created_at', order: 'desc' },
        { column: 'id', order: 'desc' },
      ])
      .limit(input.limit);
    if (input.report) query.where('report', input.report);
    if (input.userId) query.where('created_by_id', input.userId);
    if (input.before) {
      const marker = (
        await rowsOf(
          knex('accounting_report_runs')
            .select('created_at')
            .where('id', input.before)
            .limit(1),
        )
      )[0];
      if (marker)
        query.where(function () {
          this.where('created_at', '<', marker.created_at as Date).orWhere(
            function () {
              this.where('created_at', marker.created_at as Date).andWhere(
                'id',
                '<',
                input.before!,
              );
            },
          );
        });
    }
    return (await rowsOf(query)).map(toRun);
  }

  /** Claims the run with an atomic update: only one process gets it. */
  async claim(id: string): Promise<boolean> {
    const knex = await this.knex();
    const changed = await knex('accounting_report_runs')
      .where({ id, status: 'queued' })
      .update({
        status: 'running',
        started_at: new Date().toISOString(),
        progress: 5,
      });
    return Number(changed) === 1;
  }

  /** Runs a claimed run: the result is stored, or the reason it failed. */
  async execute(id: string): Promise<RunRow> {
    const knex = await this.knex();
    const run = (await this.get(id))!;
    try {
      const result = await this.compute(run.report, run.parameters.template, {
        ...run.parameters.filters,
      });
      const packed = gzipSync(
        Buffer.from(JSON.stringify(result), 'utf8'),
      ).toString('base64');
      await knex('accounting_report_runs')
        .where('id', id)
        .update({
          status: 'done',
          progress: 100,
          result_file: packed,
          row_count: rowCountOf(result),
          finished_at: new Date().toISOString(),
          error: null,
        });
    } catch (error) {
      await knex('accounting_report_runs')
        .where('id', id)
        .update({
          status: 'failed',
          finished_at: new Date().toISOString(),
          error:
            error instanceof Error ? error.message.slice(0, 1000) : 'failed',
        });
    }
    return (await this.get(id))!;
  }

  /** The sweep: takes the queued runs and the ones a dead process left running, one at a time. */
  async sweep(max = 5): Promise<number> {
    const knex = await this.knex();
    // A run that has been running past the timeout belongs to a process that died: queue it again.
    await knex('accounting_report_runs')
      .where('status', 'running')
      .where('started_at', '<', new Date(Date.now() - RUN_TIMEOUT_MS))
      .update({ status: 'queued', progress: 0 });
    const queued = await rowsOf(
      knex('accounting_report_runs')
        .select('id')
        .where('status', 'queued')
        .orderBy('created_at')
        .limit(max),
    );
    let done = 0;
    for (const row of queued)
      if (await this.claim(str(row.id))) {
        await this.execute(str(row.id));
        done += 1;
      }
    return done;
  }

  /** The stored result (Frappe's `get_prepared_data`). */
  async result(id: string): Promise<{ run: RunRow; result: RunResult | null }> {
    const knex = await this.knex();
    const row = (
      await rowsOf(knex('accounting_report_runs').where('id', id).limit(1))
    )[0];
    if (!row)
      throw new ReportError(
        'ACCOUNTING_REPORT_RUN_NOT_FOUND',
        'The run was not found.',
        404,
      );
    const run = toRun(row);
    if (!row.result_file) return { run, result: null };
    const result = JSON.parse(
      gunzipSync(Buffer.from(str(row.result_file), 'base64')).toString('utf8'),
    ) as RunResult;
    return { run, result };
  }

  async remove(id: string): Promise<void> {
    const knex = await this.knex();
    const run = await this.get(id);
    if (!run)
      throw new ReportError(
        'ACCOUNTING_REPORT_RUN_NOT_FOUND',
        'The run was not found.',
        404,
      );
    await knex('accounting_report_runs').where('id', id).delete();
  }

  /** "Rebuild" (`query_report.js`): another run with the same parameters; the first is untouched. */
  async rerun(
    id: string,
    userId: string | null,
    newId?: string,
  ): Promise<RunRow> {
    const run = await this.get(id);
    if (!run)
      throw new ReportError(
        'ACCOUNTING_REPORT_RUN_NOT_FOUND',
        'The run was not found.',
        404,
      );
    return this.enqueue({
      ...(newId ? { id: newId } : {}),
      report: run.report,
      template: run.parameters.template,
      filters: run.parameters.filters,
      userId,
    });
  }

  /** The nightly purge: runs older than thirty days (`PreparedReport.clear_old_logs`). */
  async purge(): Promise<number> {
    const knex = await this.knex();
    const cut = new Date(Date.now() - RUN_KEEP_DAYS * 24 * 60 * 60 * 1000);
    return Number(
      await knex('accounting_report_runs')
        .where('created_at', '<', cut.toISOString())
        .delete(),
    );
  }
}

export const reportRunServiceToken: ServiceToken<ReportRunService> =
  createServiceToken<ReportRunService>('erp2.accounting-report-runs');
