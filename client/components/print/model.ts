import {
  ApiClientError,
  useApiClient,
  type ApiClient,
} from '@nocobase/app-client';
import { useI18nRuntime, useTranslation } from '@nocobase/i18n/client';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { operationKey } from '#lib/server-clock';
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

/** The languages a print has words for (`server/print/language.ts`). */
export const PRINT_LANGUAGES = ['en-US', 'vi-VN', 'zh-CN'] as const;
export type PrintLanguage = (typeof PRINT_LANGUAGES)[number];

/** A language code of the interface (`en-US`, `vi`, `zh-CN`) as one of the three a print has words for. */
export function toPrintLanguage(
  code: string | undefined,
): PrintLanguage | undefined {
  const head = (code ?? '').toLowerCase().split(/[-_]/u)[0];
  if (head === 'en') return 'en-US';
  if (head === 'vi') return 'vi-VN';
  if (head === 'zh') return 'zh-CN';
  return undefined;
}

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
  /** A template the application issued whose file someone changed: a new release never writes over it. */
  readonly edited: boolean;
  /** The language a print starts in when the document names none; empty means the person's own. */
  readonly defaultPrintLanguage: PrintLanguage | null;
  /** `false`: the print is in Vietnamese in every language, so there is no language to choose. */
  readonly followsLanguage: boolean;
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

/**
 * A shipped template's name in two lines: the form's number (or "mẫu in chuẩn") in the last brackets is the small one.
 * How it is shown only; the stored name is unchanged.
 */
export function templateNameLines(name: string): {
  title: string;
  note: string | undefined;
} {
  const found = /^(.*\S)\s*\(((?:Mẫu số|mẫu in chuẩn)[^()]*)\)\s*$/u.exec(name);
  return found
    ? { title: found[1], note: found[2] }
    : { title: name, note: undefined };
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
        | 'tt99.b01klt'
        | 'tt99.b02klt'
        | 'tt99.b03klt'
        | 'tt99.b01a'
        | 'tt99.b02a'
        | 'tt99.b03a'
        | 'tt99.b01b'
        | 'tt99.b02b'
        | 'tt99.b03b'
        | 'tt133.b01a'
        | 'tt133.b01b'
        | 'tt133.b01klt'
        | 'tt133.b01sn'
        | 'tt133.b02'
        | 'tt133.b02sn'
        | 'tt133.b03'
        | 'tt133.f01'
        | 'tt133.b09dnn'
        | 'tt133.b09dnnklt'
        | 'tt133.b09dnsn'
        | 'tt99.b09dn'
        | 'tt99.b09dnklt'
        | 'tt99.b09a'
        | 'tt99.s12dn'
        | 'tt133.s08dnn'
        | 'tt99.s10dn'
        | 'tt133.s06dnn'
        | 'tt99.s11dn'
        | 'tt133.s07dnn'
        | 'balanceSheet'
        | 'profitAndLoss'
        | 'cashFlow'
        | 'buyingListMonth'
        | 'tt99.s03a3dn'
        | 'tt133.s03a3dnn'
        | 'tt99.s32dn'
        | 'tt99.s33dn'
        | 'tt133.s13dnn'
        | 'tt133.s14dnn';
      readonly method?: 'indirect' | 'direct';
      readonly filters: Readonly<Record<string, unknown>>;
      readonly fileName: string;
      /** The report's name, as the page shows it. */
      readonly title: string;
      /**
       * More words the browser translated, such as `rowLabel` (the rows that are not accounts, by their English label) and
       * `columnLabel` (the period columns, by key). A function writes them in the language of the print, which the person may change
       * in the dialog; a plain object is fixed.
       */
      readonly labels?:
        PrintLabels | ((language: PrintLanguage) => PrintLabels);
    };

export type PrintLabels = Record<string, Record<string, string>>;

/** An operation key: a millisecond timestamp and a UUID (`.agents/rules/architecture.md`, submission keys). */
export const newOperationKey = (): string => operationKey();

/** The number a record is printed under: its number when it has one, else the fallback (its type or id). */
export const documentNumber = (value: unknown, fallback: string): string =>
  typeof value === 'string' && value
    ? value
    : typeof value === 'number'
      ? String(value)
      : fallback;

/** What the person may do with printing; the buttons show from it. */
export function usePrintAccess(): PrintAccess | undefined {
  const api = useApiClient();
  return useQuery({
    queryKey: ['print-access'],
    staleTime: 60_000,
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: PrintAccess }>({
          path: 'print/access',
          signal,
        })
      ).data,
  }).data;
}

/**
 * Whether the words of a language can be read: the browser downloads only the language the screen shows, so `t(key, { lng })` for
 * another one finds nothing (and falls back to English or the key) until its resources are loaded. `true` when no language is named.
 */
export function usePrintLanguageReady(
  language: PrintLanguage | undefined,
): boolean {
  const runtime = useI18nRuntime();
  const [loaded, setLoaded] = useState<string>();
  useEffect(() => {
    if (!language) return undefined;
    let live = true;
    const done = (): void => {
      if (live) setLoaded(language);
    };
    // A language that cannot be loaded is shown with what the screen has rather than holding the print back.
    void runtime.ensureLocaleLoaded(language).then(done, done);
    return () => {
      live = false;
    };
  }, [runtime, language]);
  return !language || loaded === language;
}

/** The words of a document type's print, translated here (`GET /api/print/labelKeys/:type`). */
export function usePrintLabels(
  type: string | undefined,
  enabled: boolean,
  language?: PrintLanguage,
): { labels: PrintLabels | undefined; error: unknown } {
  const api = useApiClient();
  const { t } = useTranslation();
  const ready = usePrintLanguageReady(language);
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
  if (!keys.data || !ready) return { labels: undefined, error: keys.error };
  const labels: PrintLabels = {};
  for (const item of keys.data)
    (labels[item.scope] ??= {})[item.value] = t(item.key, {
      defaultValue: item.value,
      // The words are written in the language of the print, not of the screen.
      ...(language ? { lng: language } : {}),
    });
  return { labels, error: undefined };
}

/**
 * The language a print of a record starts in, Frappe's order up to the person's own: the record's `language`, else the default of the
 * template that will print it (`GET /api/print/documents/:type/language`), and that template. `language` is `undefined` while it
 * loads, `null` when none names one.
 */
export function usePrintStartLanguage(
  target: { readonly type: string; readonly id: string } | undefined,
  templateId: string | undefined,
  preview: boolean,
  enabled: boolean,
): {
  language: PrintLanguage | null | undefined;
  templateId: string | undefined;
} {
  const api = useApiClient();
  const query = useQuery({
    queryKey: [
      'print-start-language',
      target?.type,
      target?.id,
      templateId,
      preview,
    ],
    enabled: enabled && !!target,
    staleTime: 0,
    // Each opening waits for a fresh answer: a kept one would print once from it and again from the new one.
    gcTime: 0,
    queryFn: async ({ signal }) =>
      (
        await api.request<{
          data: { language: PrintLanguage | null; templateId: string | null };
        }>({
          path: `print/documents/${encodeURIComponent(target!.type)}/language`,
          query: {
            id: target!.id,
            ...(templateId ? { templateId } : {}),
            ...(preview ? { preview: 'true' } : {}),
          },
          signal,
        })
      ).data,
  });
  // A failed read must not hold the print back: the person's own language is used.
  if (query.isError) return { language: null, templateId: undefined };
  return {
    language: query.data?.language,
    templateId: query.data?.templateId ?? undefined,
  };
}

/** The turned-on templates of a target, for the choice in the print screen. */
export function usePrintTemplates(
  target: Pick<PrintTarget, 'kind'> & { key: string },
  enabled: boolean,
  includeOff = false,
  /** The one record being printed: the server leaves out what that record can not be printed on. */
  record?: string,
) {
  const api = useApiClient();
  return useQuery({
    queryKey: ['print-templates', target.kind, target.key, includeOff, record],
    enabled,
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: PrintTemplate[] }>({
          path: `print/templates?kind=${target.kind}&key=${encodeURIComponent(target.key)}${includeOff ? '' : '&offered=1'}${record ? `&record=${encodeURIComponent(record)}` : ''}`,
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
  /** The language of the print (the document's, the template's or the person's, or the one chosen on the print screen). */
  readonly language?: PrintLanguage;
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
    ...(request.language ? { language: request.language } : {}),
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
  const type = request.output === 'pdf' ? PDF : (MIME[format ?? 'docx'] ?? PDF);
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
