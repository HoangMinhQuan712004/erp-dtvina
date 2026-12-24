import type { useApiClient } from '@nocobase/app-client';

import type { CatalogOption } from '#components/catalog-picker';
import { recall, remember } from '#lib/remembered-answers';

/**
 * The first list of a catalog picker, nothing typed (.agents/rules/performance.md, "Ô chọn"): kept per endpoint and
 * query with the other remembered answers, so signing in as someone else drops it, and asked once however many boxes of
 * a form want it. A picker shows the kept list at once and replaces it with the new answer.
 */
type Api = ReturnType<typeof useApiClient>;

const asking = new WeakMap<object, Map<string, Promise<CatalogOption[]>>>();

const keyOf = (source: string, extraKey: string) =>
  `picker ${source} ${extraKey}`;

export function keptList(
  api: Api,
  source: string,
  extraKey: string,
): readonly CatalogOption[] | undefined {
  return recall<CatalogOption[]>(api, keyOf(source, extraKey));
}

export function loadList(
  api: Api,
  source: string,
  extraKey: string,
): Promise<CatalogOption[]> {
  const key = keyOf(source, extraKey);
  const own = asking.get(api) ?? new Map<string, Promise<CatalogOption[]>>();
  asking.set(api, own);
  const running = own.get(key);
  if (running) return running;
  const request = Promise.resolve(
    api.request<{ data: CatalogOption[] }>({
      path: source,
      query: JSON.parse(extraKey) as Record<string, string>,
    }),
  )
    .then(
      ({ data }) => {
        remember(api, key, data);
        return data;
      },
      (error: unknown) => {
        remember(api, key, undefined);
        throw error;
      },
    )
    .finally(() => own.delete(key));
  own.set(key, request);
  return request;
}

/** A record made from a box is in that box's next list before the server has answered. */
export function keepMade(
  api: Api,
  source: string,
  extraKey: string,
  made: CatalogOption,
): void {
  const kept = keptList(api, source, extraKey);
  if (kept)
    remember(api, keyOf(source, extraKey), [
      made,
      ...kept.filter((item) => item.id !== made.id),
    ]);
}
