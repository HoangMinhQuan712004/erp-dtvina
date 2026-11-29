import { useCallback, useMemo } from 'react';

import { usePageSearchParams } from '#hooks/use-page-search';

export type UrlValue = string | boolean | readonly string[] | undefined;

export interface UrlParams {
  readonly text: (name: string) => string;
  readonly list: (name: string) => readonly string[];
  readonly flag: (name: string) => boolean;
  /** Writes what changed: an empty text, a false, an empty list or `undefined` leaves the name off the URL. */
  readonly set: (patch: Readonly<Record<string, UrlValue>>) => void;
  readonly clear: () => void;
  readonly search: string;
}

/**
 * The filters of an analysis screen on the URL: the name is the server's own, a first value stays off the address so a link says only
 * what departs from the default, and every change is one function.
 */
export function useUrlParams(): UrlParams {
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const read = useMemo(() => new URLSearchParams(search), [search]);
  const set = useCallback(
    (patch: Readonly<Record<string, UrlValue>>) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        for (const [name, value] of Object.entries(patch)) {
          if (Array.isArray(value)) {
            if (value.length) next.set(name, value.join(','));
            else next.delete(name);
          } else if (typeof value === 'boolean') {
            if (value) next.set(name, '1');
            else next.delete(name);
          } else if (typeof value === 'string' && value) next.set(name, value);
          else next.delete(name);
        }
        return next;
      }),
    [setParams],
  );
  const clear = useCallback(() => setParams(new URLSearchParams()), [setParams]);
  return {
    text: (name) => read.get(name) ?? '',
    list: (name) => (read.get(name) ?? '').split(',').filter(Boolean),
    flag: (name) => read.get(name) === '1',
    set,
    clear,
    search,
  };
}
