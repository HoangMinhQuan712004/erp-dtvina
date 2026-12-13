import {
  ApiClientError,
  useApiClient,
  type ApiClient,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import {
  newOperationKey,
  printRefusal,
  type PrintTemplate,
} from '#components/print/model';

/** The data and writes of System settings → Mẫu in (`GET/POST/PATCH/DELETE /api/print/...`). */

const KEY = ['print-admin'] as const;

export interface TargetInfo {
  readonly kind: 'document' | 'report';
  readonly key: string;
  readonly title: string;
}

export interface Revision {
  readonly id: string;
  readonly revision: number;
  readonly fileName: string;
  readonly size: number;
  readonly sha256: string;
  readonly note: string | null;
  readonly createdAt: string;
  readonly createdById: string | null;
  readonly current: boolean;
}

export interface TagRow {
  readonly tag: string;
  readonly kind: string;
  readonly titleKey: string | null;
  readonly example: string;
  readonly line?: string;
}

export interface Condition {
  readonly field: string;
  readonly values: readonly string[];
}

/** The document types and reports a template can be for, with their names as the application shows them. */
export function useTargets(): readonly TargetInfo[] | undefined {
  const api = useApiClient();
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: [...KEY, 'targets'],
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) =>
      (
        await api.request<{
          data: {
            documents: { key: string; titleKey: string }[];
            reports: { key: string; titleKey: string }[];
          };
        }>({ path: 'print/targets', signal })
      ).data,
  });
  if (!data) return undefined;
  return [
    ...data.documents.map((item) => ({
      kind: 'document' as const,
      key: item.key,
      title: t(item.titleKey, { defaultValue: item.key }),
    })),
    ...data.reports.map((item) => ({
      kind: 'report' as const,
      key: item.key,
      title: t(item.titleKey, { defaultValue: item.key }),
    })),
  ];
}

export function useAdminTemplates() {
  const api = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'templates'],
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: PrintTemplate[] }>({
          path: 'print/templates',
          signal,
        })
      ).data,
  });
}

export function useAdminTemplate(id: string) {
  const api = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'template', id],
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: PrintTemplate }>({
          path: `print/templates/${encodeURIComponent(id)}`,
          signal,
        })
      ).data,
  });
}

export function useRevisions(id: string) {
  const api = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'revisions', id],
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: Revision[] }>({
          path: `print/templates/${encodeURIComponent(id)}/revisions`,
          signal,
        })
      ).data,
  });
}

export function useTags(
  kind: 'document' | 'report' | undefined,
  key: string | undefined,
) {
  const api = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'tags', kind, key],
    enabled: !!kind && !!key,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const body = await api.request<{
        data: TagRow[];
        meta?: { conditions?: Condition[] };
      }>({
        path: `print/tags?kind=${kind}&key=${encodeURIComponent(key!)}`,
        signal,
      });
      return { tags: body.data, conditions: body.meta?.conditions ?? [] };
    },
  });
}

/** Reads everything of the module again after a write. */
export function useRefresh(): (goneId?: string) => Promise<void> {
  const queries = useQueryClient();
  // `goneId`: a template just deleted. Its own queries stay as they are, because the drawer that shows it is still on
  // screen while it closes, and asking the server for it again answers 404.
  return async (goneId) => {
    await queries.invalidateQueries({
      queryKey: KEY,
      predicate: (query) => !goneId || !query.queryKey.includes(goneId),
    });
    await queries.invalidateQueries({ queryKey: ['print-templates'] });
  };
}

/** A write under a fresh operation key. */
export async function write<T>(
  api: ApiClient,
  options: {
    path: string;
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    json?: unknown;
    body?: FormData;
  },
): Promise<T> {
  const headers = { 'Idempotency-Key': newOperationKey() };
  const answer = options.body
    ? await api.request<{ data: T }>({
        path: options.path,
        method: options.method,
        body: options.body,
        headers,
      })
    : await api.request<{ data: T }>({
        path: options.path,
        method: options.method,
        ...(options.json === undefined ? {} : { json: options.json }),
        headers,
      });
  return answer.data;
}

/** The sentence for a refusal: its reason translated, with the tag or limit it names. */
export function useRefusalText(): (error: unknown) => string {
  const { t } = useTranslation();
  return (error) => {
    const { reason, metadata } = printRefusal(error);
    if (!reason)
      return error instanceof ApiClientError && error.status === 413
        ? t('print.errors.FILE_TOO_LARGE', metadata)
        : t('print.errors.GENERIC');
    return t(`print.errors.${reason}`, {
      ...metadata,
      defaultValue: t('print.errors.GENERIC'),
    });
  };
}

export const sizeText = (bytes: number, language: string): string =>
  bytes >= 1024 * 1024
    ? `${new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(bytes / 1024 / 1024)} MB`
    : `${new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format(Math.max(1, bytes / 1024))} KB`;

/** What `GET /api/print/stats` says about prints over the last days: per document type or report, and per template. */
export interface PrintStats {
  readonly days: number;
  readonly total: number;
  readonly targets: Readonly<Record<string, { readonly runs: number }>>;
  readonly templates: Readonly<Record<string, { readonly runs: number }>>;
}

/** The print counts of the last 30 days. A failure leaves the numbers out; the page works without them. */
export function usePrintStats(): PrintStats | undefined {
  const api = useApiClient();
  const { data } = useQuery({
    queryKey: [...KEY, 'stats'],
    staleTime: 60_000,
    retry: false,
    queryFn: async ({ signal }) =>
      (await api.request<{ data: PrintStats }>({ path: 'print/stats', signal }))
        .data,
  });
  return data;
}

export interface TemplateStats {
  readonly days: number;
  readonly runs: number;
  readonly people: number;
  readonly lastAt: string | null;
  readonly lastBy: string | null;
  readonly recent: readonly {
    readonly at: string;
    readonly by: string | null;
  }[];
}

/** One template's print numbers and its latest prints, for its drawer. */
export function useTemplateStats(id: string): TemplateStats | undefined {
  const api = useApiClient();
  const { data } = useQuery({
    queryKey: [...KEY, 'stats', id],
    staleTime: 30_000,
    retry: false,
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: TemplateStats }>({
          path: `print/templates/${encodeURIComponent(id)}/stats`,
          signal,
        })
      ).data,
  });
  return data;
}
