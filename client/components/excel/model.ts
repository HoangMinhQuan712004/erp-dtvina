import {
  ApiClientError,
  useApiClient,
  type ApiClient,
} from '@nocobase/app-client';
import { useQuery } from '@tanstack/react-query';
import { dayText } from '#lib/day-text';

/**
 * The client side of Excel export and import (`.agents/rules/import-export.md`; server/excel/service.ts): the task the
 * server keeps for each export, import and undo, how a page follows it, and how its files are downloaded.
 */

export type ExcelTaskKind = 'export' | 'import';
export type ExcelTaskStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'previewed'
  | 'undoing'
  | 'undone';

export interface ExcelTask {
  readonly id: string;
  readonly kind: ExcelTaskKind;
  readonly seq: number | null;
  readonly typeKey: string;
  readonly status: ExcelTaskStatus;
  readonly userId: string;
  readonly userName: string | null;
  readonly fileName: string | null;
  readonly hasFile: boolean;
  readonly hasErrors: boolean;
  readonly total: number | null;
  readonly processed: number;
  readonly counts: Readonly<Record<string, number>>;
  readonly options: Readonly<Record<string, unknown>>;
  readonly message: string | null;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly finishedAt: string | null;
  readonly undoneAt: string | null;
  readonly undoneById: string | null;
}

/** One type the caller may export or import (`GET /api/excel/types`). `title` is a translation key. */
export interface ExcelType {
  readonly key: string;
  readonly kind: 'document' | 'catalog';
  readonly title: string;
  readonly subsystem: string;
  readonly export: boolean;
  readonly import: boolean;
}

export type PlanOutcome = 'created' | 'updated' | 'unchanged' | 'failed';

export interface PlanChange {
  readonly field: string;
  readonly before: unknown;
  readonly after: unknown;
}

export interface PlanItem {
  readonly index: number;
  readonly key: string | null;
  readonly rows: readonly number[];
  readonly outcome: PlanOutcome;
  readonly recordId?: string;
  readonly label?: string;
  readonly changes: readonly PlanChange[];
  readonly lines?: readonly {
    readonly index: number;
    readonly kind: 'added' | 'changed' | 'removed';
    readonly changes: readonly PlanChange[];
  }[];
  readonly errors: readonly {
    readonly row: number;
    readonly column?: string;
    readonly code: string;
    readonly value?: string;
  }[];
}

export interface PreviewPage {
  readonly items: readonly PlanItem[];
  readonly total: number;
  readonly columns: readonly {
    readonly key: string;
    readonly title: string;
    readonly line?: string;
  }[];
  /** How a person reads each id the changes hold (a customer, an item, a unit). */
  readonly names?: Readonly<Record<string, string>>;
}

export interface ImportRecord {
  readonly recordId: string;
  readonly label: string | null;
  readonly action: 'created' | 'updated';
  readonly undo: 'done' | 'skipped' | null;
  readonly undoReason: string | null;
  readonly sort: number;
}

export const ACTIVE_STATUSES: readonly ExcelTaskStatus[] = [
  'queued',
  'running',
  'undoing',
];
export const isActive = (
  task: Pick<ExcelTask, 'status'> | undefined,
): boolean => !!task && ACTIVE_STATUSES.includes(task.status);

/** The badge tone of a task's status: each its own colour (docs/design/table.md, item 4). */
export const STATUS_TONE: Readonly<
  Record<ExcelTaskStatus, 'neutral' | 'info' | 'success' | 'danger' | 'warning'>
> = {
  queued: 'neutral',
  running: 'info',
  undoing: 'info',
  previewed: 'neutral',
  completed: 'success',
  failed: 'danger',
  undone: 'warning',
};

/** Follows one task: read once, then every second while it runs. */
export function useExcelTask(id: string | undefined) {
  const api = useApiClient();
  return useQuery({
    queryKey: ['excel-task', id],
    enabled: !!id,
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: ExcelTask }>({
          path: `excel/tasks/${encodeURIComponent(id!)}`,
          signal,
        })
      ).data,
    refetchInterval: (query) => (isActive(query.state.data) ? 1000 : false),
  });
}

/** Saves a response body as a file, under the name the page gives it. */
export async function saveStream(
  stream: ReadableStream<Uint8Array>,
  fileName: string,
): Promise<void> {
  const blob = await new Response(stream).blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoked later: some browsers start the download after the click returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Downloads a task's export or uploaded file (`file`), or an import's error file (`errors`). */
export async function downloadTaskFile(
  api: ApiClient,
  task: ExcelTask,
  which: 'file' | 'errors',
): Promise<void> {
  const name = task.fileName ?? 'export.xlsx';
  await saveStream(
    await api.stream({
      path: `excel/tasks/${encodeURIComponent(task.id)}/${which}`,
    }),
    which === 'errors' ? name.replace(/(\.xlsx)?$/u, '-errors.xlsx') : name,
  );
}

/** The `reason` of a refusal, and its `metadata`, from the server's standard error body. */
export function refusalOf(error: unknown): {
  reason?: string;
  metadata: Record<string, string>;
} {
  if (!(error instanceof ApiClientError)) return { metadata: {} };
  const payload = error.payload as
    { error?: { metadata?: Record<string, string> } } | undefined;
  return { reason: error.reason, metadata: payload?.error?.metadata ?? {} };
}

/** A value of the preview as a short text: dates as the locale writes them, `true` and `false` as words. */
export function valueText(
  value: unknown,
  words: { yes: string; no: string; empty: string },
  locale: string,
): string {
  if (value === null || value === undefined || value === '') return words.empty;
  if (typeof value === 'boolean') return value ? words.yes : words.no;
  if (typeof value === 'number')
    return new Intl.NumberFormat(locale).format(value);
  // A day is always written through the one formatter (dd/mm/yyyy), never the locale's short style ("1/11/26").
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value))
    return dayText(value);
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/u.test(value))
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(value));
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

/** The Excel rows of a record as "4" or "4–6". */
export function rowsText(rows: readonly number[]): string {
  if (!rows.length) return '';
  const first = rows[0];
  const last = rows[rows.length - 1];
  return first === last ? String(first) : `${first}–${last}`;
}

/** The types the caller may export or import, read once per session of the page. */
export function useExcelTypes() {
  const api = useApiClient();
  return useQuery({
    queryKey: ['excel-types'],
    staleTime: 60_000,
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: ExcelType[] }>({
          path: 'excel/types',
          signal,
        })
      ).data,
  });
}
