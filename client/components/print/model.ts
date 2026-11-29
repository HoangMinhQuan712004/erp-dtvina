import {
  ApiClientError,
  createUuid,
  useApiClient,
  type ApiClient,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useQuery } from '@tanstack/react-query';

import { saveStream } from '#components/excel/model';

/**
 * Printing by template, the client's side (`.agents/rules/print.md`): what a print is asked for, the answer as a file or a
 * run to follow, and the words the browser translates for the server.
 */

export interface PrintAccess {
  readonly manage: boolean;
  readonly print: boolean;
}

export type PrintFormat = 'docx' | 'xlsx';

export interface PrintTemplate {
  readonly id: string;
  readonly targetKind: 'document' | 'report';
  readonly targetKey: string;
  readonly name: string;
  readonly format: PrintFormat;
  readonly description: string | null;
  readonly active: boolean;
  readonly isDefault: boolean;
  readonly whenField: string | null;
  readonly whenValue: string | null;
  readonly builtin: boolean;
  readonly revision: number;
  readonly revisionId: string | null;
  readonly fileName: string | null;
  readonly size: number | null;
  readonly updatedAt: string;
  readonly createdAt: string;
}

export interface PrintRun {
  readonly id: string;
  readonly status: 'queued' | 'running' | 'done' | 'failed';
  readonly targetKind: 'document' | 'report';
  readonly targetKey: string;
  readonly total: number | null;
  readonly processed: number;
  readonly fileName: string | null;
  readonly message: string | null;
  readonly createdAt: string;
  readonly finishedAt: string | null;
}

/** What a print is for: records of a document type, or one report as the screen shows it. */
export type PrintTarget =
  | {
      readonly kind: 'document';
      readonly type: string;
      readonly ids: readonly string[];
      /** The base of the saved file's name (the record's number). */
      readonly fileName: string;
    }
  | {
      readonly kind: 'report';
      readonly report:
        | 'tt99.b01'
        | 'tt99.b02'
        | 'tt99.b03'
        | 'balanceSheet'
        | 'profitAndLoss'
        | 'cashFlow';
      readonly method?: 'indirect' | 'direct';
      readonly filters: Readonly<Record<string, unknown>>;
      readonly fileName: string;
      /** The report's name, as the page shows it. */
      readonly title: string;
      /** More words the browser translated, such as `rowLabel` (the rows that are not accounts, by their English label). */
      readonly labels?: PrintLabels;
    };

export type PrintLabels = Record<string, Record<string, string>>;

/** An operation key: a millisecond timestamp and a UUID (`.agents/rules/architecture.md`, submission keys). */
export const newOperationKey = (): string =>
  `${Date.now()}.${createUuid()}`;

/** The number a record is printed under: its number when it has one, else the fallback (its type or id). */
export const documentNumber = (value: unknown, fallback: string): string =>
  typeof value === 'string' && value ? value : typeof value === 'number' ? String(value) : fallback;

/** What the person may do with printing; the buttons show from it. */
export function usePrintAccess(): PrintAccess | undefined {
  const api = useApiClient();
  return useQuery({
    queryKey: ['print-access'],
    staleTime: 60_000,
    queryFn: async ({ signal }) =>
      (await api.request<{ data: PrintAccess }>({ path: 'print/access', signal }))
        .data,
  }).data;
}

/** The words of a document type's print, translated here (`GET /api/print/labelKeys/:type`). */
export function usePrintLabels(
  type: string | undefined,
  enabled: boolean,
): { labels: PrintLabels | undefined; error: unknown } {
  const api = useApiClient();
  const { t } = useTranslation();
  const keys = useQuery({
    queryKey: ['print-label-keys', type],
    enabled: enabled && !!type,
    staleTime: 10 * 60_000,
    queryFn: async ({ signal }) =>
      (
        await api.request<{
          data: { scope: string; value: string; key: string }[];
        }>({ path: `print/labelKeys/${encodeURIComponent(type!)}`, signal })
      ).data,
  });
  if (!keys.data) return { labels: undefined, error: keys.error };
  const labels: PrintLabels = {};
  for (const item of keys.data)
    (labels[item.scope] ??= {})[item.value] = t(item.key, {
      defaultValue: item.value,
    });
  return { labels, error: undefined };
}

/** The turned-on templates of a target, for the choice in the print screen. */
export function usePrintTemplates(
  target: Pick<PrintTarget, 'kind'> & { key: string },
  enabled: boolean,
  includeOff = false,
) {
  const api = useApiClient();
  return useQuery({
    queryKey: ['print-templates', target.kind, target.key, includeOff],
    enabled,
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: PrintTemplate[] }>({
          path: `print/templates?kind=${target.kind}&key=${encodeURIComponent(target.key)}`,
          signal,
        })
      ).data.filter((template) => includeOff || template.active),
  });
}

export interface PrintRequest {
  readonly templateId?: string;
  readonly output: 'pdf' | 'native';
  readonly letterhead: boolean;
  readonly labels: PrintLabels;
  readonly background?: boolean;
  /** A manager trying a template on a real record (needs `manage`, not `print`). */
  readonly preview?: boolean;
}

export type PrintAnswer =
  | { readonly kind: 'file'; readonly blob: Blob }
  | { readonly kind: 'run'; readonly run: PrintRun };

const PDF = 'application/pdf';
const MIME = {
  pdf: PDF,
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;

/** Sends a print and reads the answer: the file's bytes, or a run (202, JSON) to follow. */
export async function sendPrint(
  api: ApiClient,
  target: PrintTarget,
  request: PrintRequest,
  signal?: AbortSignal,
  format?: PrintFormat,
): Promise<PrintAnswer> {
  const shared = {
    ...(request.templateId ? { templateId: request.templateId } : {}),
    output: request.output,
    letterhead: request.letterhead,
    labels: request.labels,
    ...(request.preview ? { preview: true } : {}),
  };
  const stream =
    target.kind === 'document'
      ? await api.stream({
          path: `print/documents/${encodeURIComponent(target.type)}`,
          method: 'POST',
          json: { ...shared, ids: target.ids },
          headers: { 'Idempotency-Key': newOperationKey() },
          ...(signal ? { signal } : {}),
        })
      : await api.stream({
          path: `print/reports/${target.report}`,
          method: 'POST',
          json: {
            ...shared,
            filters: target.filters,
            ...(target.method ? { method: target.method } : {}),
            ...(request.background ? { background: true } : {}),
          },
          headers: { 'Idempotency-Key': newOperationKey() },
          ...(signal ? { signal } : {}),
        });
  const blob = await new Response(stream).blob();
  const head = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
  // A file starts with `%PDF` or `PK`; a run is the JSON `{"data":…}`.
  if (head[0] === 0x7b) {
    const body = JSON.parse(await blob.text()) as { data: PrintRun };
    return { kind: 'run', run: body.data };
  }
  const type =
    request.output === 'pdf' ? PDF : MIME[format ?? 'docx'] ?? PDF;
  return { kind: 'file', blob: new Blob([blob], { type }) };
}

/** Reads a run once. */
export async function readRun(
  api: ApiClient,
  id: string,
  signal?: AbortSignal,
): Promise<PrintRun> {
  return (
    await api.request<{ data: PrintRun }>({
      path: `print/runs/${encodeURIComponent(id)}`,
      ...(signal ? { signal } : {}),
    })
  ).data;
}

/** The finished run's PDF. */
export async function runBlob(
  api: ApiClient,
  id: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const stream = await api.stream({
    path: `print/runs/${encodeURIComponent(id)}/file`,
    ...(signal ? { signal } : {}),
  });
  return new Blob([await new Response(stream).blob()], { type: PDF });
}

/** Saves a print's file under a name. */
export async function saveBlob(blob: Blob, fileName: string): Promise<void> {
  await saveStream(blob.stream(), fileName);
}

/** The `reason` of a refusal and its `metadata`, from the server's standard error body. */
export function printRefusal(error: unknown): {
  reason: string | undefined;
  metadata: Record<string, string>;
  status: number | undefined;
} {
  if (!(error instanceof ApiClientError))
    return { reason: undefined, metadata: {}, status: undefined };
  const payload = error.payload as
    { error?: { metadata?: Record<string, string> } } | undefined;
  return {
    reason: error.reason,
    metadata: payload?.error?.metadata ?? {},
    status: error.status,
  };
}
