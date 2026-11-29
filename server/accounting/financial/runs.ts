import { randomUUID } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { Knex } from 'knex';

import {
  ReportError,
  reportContext,
  rowsOf,
  str,
  type ReportContext,
} from '../reports/shared.js';
import {
  buildColumns,
  hashOf,
  loadTemplate,
  runTemplate,
  type RunFilters,
  type TemplateResult,
} from './engine.js';
import type { SourceRegistry } from './sources.js';
import {
  balanceSheet,
  cashFlow,
  profitAndLoss,
  statementContext,
  type StatementResult,
} from './statements.js';

/**
 * The saved and locked runs of a report (docs/design/accounting-fields/gd2-bao-cao.md 5.7; table `accounting_report_runs`). A sheet that
 * is large runs in the background: the row is `queued`, any process that sweeps claims it with an atomic update, runs the report, stores
 * the result (gzipped JSON as base64 text, with its SHA-256) and the row is `done`. A run is locked ("chốt") to keep the figures that
 * were filed: opening it later gives back the same result, and its hash is checked on every read. A run is never overwritten: "run
 * again" makes another run with the same parameters, and two runs compare line by line.
 */
export const RUN_REPORTS = [
  'balanceSheet',
  'profitAndLoss',
  'cashFlow',
  'financialStatement',
] as const;
export type RunReport = (typeof RUN_REPORTS)[number];

/** A run in `running` for longer than this is taken to be that of a dead process and is made again. */
export const RUN_TIMEOUT_MS = 15 * 60 * 1000;
/** Runs are kept two years (gd2-bao-cao.md 5.7); a locked run is kept for good. */
export const RUN_KEEP_DAYS = 730;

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
  readonly resultHash: string | null;
  readonly rowCount: number | null;
  readonly locked: boolean;
  readonly manual: unknown;
  readonly createdById: string | null;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly finishedAt: string | null;
  readonly error: string | null;
}

const flag = (value: unknown): boolean =>
  value === true || value === 1 || value === '1';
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
    resultHash: row.result_hash ? str(row.result_hash) : null,
    rowCount:
      row.row_count === null || row.row_count === undefined
        ? null
        : Number(row.row_count),
    locked: flag(row.locked),
    manual: row.manual ? parseJson(row.manual) : null,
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
  ) {}

  private async knex(): Promise<Knex> {
    return this.connection().client<Knex>();
  }

  private async context(): Promise<ReportContext> {
    return reportContext(this.connection());
  }

  /** Runs a report now. The caller has checked who may. */
  async compute(
    report: RunReport,
    template: string | undefined,
    filters: RunFilters,
  ): Promise<RunResult> {
    const ctx = await this.context();
    if (report === 'balanceSheet') return balanceSheet(ctx, filters);
    if (report === 'profitAndLoss') return profitAndLoss(ctx, filters);
    if (report === 'cashFlow') return cashFlow(ctx, filters);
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
    manual?: unknown;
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
      locked: false,
      manual: input.manual === undefined ? null : JSON.stringify(input.manual),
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
        'result_hash',
        'row_count',
        'locked',
        'manual',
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
        background: true,
      });
      const hash = hashOf(result);
      const packed = gzipSync(
        Buffer.from(JSON.stringify(result), 'utf8'),
      ).toString('base64');
      await knex('accounting_report_runs')
        .where('id', id)
        .update({
          status: 'done',
          progress: 100,
          result_file: packed,
          result_hash: hash,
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

  /** The stored result, its hash checked. */
  async result(
    id: string,
  ): Promise<{ run: RunRow; result: RunResult | null; verified: boolean }> {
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
    if (!row.result_file) return { run, result: null, verified: false };
    const result = JSON.parse(
      gunzipSync(Buffer.from(str(row.result_file), 'base64')).toString('utf8'),
    ) as RunResult;
    return { run, result, verified: hashOf(result) === run.resultHash };
  }

  async setLocked(id: string, locked: boolean): Promise<RunRow> {
    const knex = await this.knex();
    const run = await this.get(id);
    if (!run)
      throw new ReportError(
        'ACCOUNTING_REPORT_RUN_NOT_FOUND',
        'The run was not found.',
        404,
      );
    // A finalized VAT return is the filed record: it is never unlocked, deleted or run again through the generic endpoints.
    if (!locked && (run.report as string) === 'vatReturn')
      throw new ReportError(
        'ACCOUNTING_VAT_RETURN_FINAL',
        'A finalized VAT return cannot be changed here.',
        400,
      );
    if (locked && run.status !== 'done')
      throw new ReportError(
        'ACCOUNTING_REPORT_RUN_STATE',
        'Only a finished run can be locked.',
        400,
      );
    await knex('accounting_report_runs').where('id', id).update({ locked });
    return (await this.get(id))!;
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
    // A finalized VAT return is the filed record: it is never unlocked, deleted or run again through the generic endpoints.
    if ((run.report as string) === 'vatReturn')
      throw new ReportError(
        'ACCOUNTING_VAT_RETURN_FINAL',
        'A finalized VAT return cannot be changed here.',
        400,
      );
    if (run.locked)
      throw new ReportError(
        'ACCOUNTING_REPORT_RUN_LOCKED',
        'A locked run cannot be deleted. Unlock it first.',
        400,
      );
    await knex('accounting_report_runs').where('id', id).delete();
  }

  /** "Run again": another run with the same parameters; the first is untouched. */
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
    // A finalized VAT return is the filed record: it is never unlocked, deleted or run again through the generic endpoints.
    if ((run.report as string) === 'vatReturn')
      throw new ReportError(
        'ACCOUNTING_VAT_RETURN_FINAL',
        'A finalized VAT return cannot be changed here.',
        400,
      );
    return this.enqueue({
      ...(newId ? { id: newId } : {}),
      report: run.report,
      template: run.parameters.template,
      filters: run.parameters.filters,
      userId,
      manual: run.manual ?? undefined,
    });
  }

  /** "So với lần chạy": the lines that differ, by reference code and column. */
  async compare(
    id: string,
    otherId: string,
  ): Promise<{
    differences: {
      code: string;
      label: string;
      column: string;
      was: number | null;
      now: number | null;
    }[];
  }> {
    const [a, b] = await Promise.all([this.result(id), this.result(otherId)]);
    if (!a.result || !b.result)
      throw new ReportError(
        'ACCOUNTING_REPORT_RUN_STATE',
        'Both runs must be finished.',
        400,
      );
    const keyOf = (row: {
      referenceCode?: string;
      label?: string;
      account?: string | null;
      kind?: string;
      name?: string;
    }): string =>
      String(row.referenceCode ?? row.account ?? row.label ?? row.name ?? '');
    const left = new Map(
      (
        a.result.rows as unknown as {
          referenceCode?: string;
          label?: string;
          values: Record<string, number | null>;
        }[]
      ).map((row) => [keyOf(row), row]),
    );
    const right = new Map(
      (
        b.result.rows as unknown as {
          referenceCode?: string;
          label?: string;
          values: Record<string, number | null>;
        }[]
      ).map((row) => [keyOf(row), row]),
    );
    const differences: {
      code: string;
      label: string;
      column: string;
      was: number | null;
      now: number | null;
    }[] = [];
    for (const code of new Set([...left.keys(), ...right.keys()])) {
      const was = left.get(code);
      const now = right.get(code);
      const columns = new Set([
        ...Object.keys(was?.values ?? {}),
        ...Object.keys(now?.values ?? {}),
      ]);
      for (const column of columns) {
        const x = was?.values[column] ?? null;
        const y = now?.values[column] ?? null;
        if (x !== y)
          differences.push({
            code,
            label: String(now?.label ?? was?.label ?? code),
            column,
            was: x,
            now: y,
          });
      }
    }
    return { differences };
  }

  /** The nightly purge: runs older than two years that are not locked. */
  async purge(): Promise<number> {
    const knex = await this.knex();
    const cut = new Date(Date.now() - RUN_KEEP_DAYS * 24 * 60 * 60 * 1000);
    return Number(
      await knex('accounting_report_runs')
        .where('locked', false)
        .where('created_at', '<', cut.toISOString())
        .delete(),
    );
  }
}

export const reportRunServiceToken: ServiceToken<ReportRunService> =
  createServiceToken<ReportRunService>('erp2.accounting-report-runs');
