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
      (await api.request<{ data: PrintTemplate[] }>({ path: 'print/templates', signal }))
        .data,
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

export function useTags(kind: 'document' | 'report' | undefined, key: string | undefined) {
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

export interface PrintSettings {
  readonly address: string;
  readonly phone: string;
  readonly email: string;
  readonly company: { readonly name: string; readonly taxId: string };
}

export function useSettings() {
  const api = useApiClient();
  return useQuery({
    queryKey: [...KEY, 'settings'],
    queryFn: async ({ signal }) =>
      (await api.request<{ data: PrintSettings }>({ path: 'print/settings', signal }))
        .data,
  });
}

/** Reads everything of the module again after a write. */
export function useRefresh(): () => Promise<void> {
  const queries = useQueryClient();
  return async () => {
    await queries.invalidateQueries({ queryKey: KEY });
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
