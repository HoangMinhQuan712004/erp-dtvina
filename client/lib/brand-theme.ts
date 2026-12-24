import { useSyncExternalStore } from 'react';

/**
 * The company's brand on the page: the name and whether a logo exists (owner, 2026-12-13). It reads the public
 * `GET /api/public/brand`, which needs no session, so the loading screen and the sign-in page carry the customer's
 * name and logo too. There is no brand colour any more (owner, 2026-12-15): the accent is the theme's `--primary`.
 *
 * No flash: the last answer is kept in localStorage and index.html reads the logo's address before React runs.
 */

export const BRAND_CACHE_KEY = 'erp2.brand.v1';

export interface BrandState {
  readonly companyName: string;
  readonly hasLogo: boolean;
  readonly version: string;
  /** Whether the installation has Kế toán: the sign-in page talks of the books only then (neutral until the server says so). */
  readonly books: boolean;
  /** Whether the logo is a wide wordmark (measured once when it loads, then remembered so the layout does not jump). */
  readonly wide: boolean;
}

interface Cached extends BrandState {
  /**
   * The logo's address with its version (`/api/public/brandLogo?v=…`), or empty. `index.html` reads it before React runs
   * to put the customer's logo on the loading screen; the version in it is the ETag the server answers 304 for.
   */
  readonly logo: string;
}

const EMPTY: BrandState = {
  companyName: '',
  hasLogo: false,
  version: '',
  books: false,
  wide: false,
};

function readCache(): Cached | null {
  try {
    const raw = localStorage.getItem(BRAND_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Cached) : null;
  } catch {
    return null;
  }
}

/** What is kept in `localStorage` for `index.html` and the next start: the state, the stylesheet text and the logo's address. */
export function brandCachePayload(state: BrandState, base = apiBase()): Cached {
  return {
    ...state,
    logo:
      state.hasLogo && state.version
        ? `${base}/public/brandLogo?v=${encodeURIComponent(state.version)}`
        : '',
  };
}

function writeCache(state: BrandState): void {
  try {
    localStorage.setItem(
      BRAND_CACHE_KEY,
      JSON.stringify(brandCachePayload(state)),
    );
  } catch {
    /* private window or blocked storage: the page just flashes once */
  }
}

let state: BrandState = (() => {
  const cached = readCache();
  return cached
    ? {
        companyName: cached.companyName,
        hasLogo: cached.hasLogo,
        version: cached.version,
        books: cached.books === true,
        wide: cached.wide,
      }
    : EMPTY;
})();
const listeners = new Set<() => void>();

function set(next: BrandState): void {
  if (JSON.stringify(next) === JSON.stringify(state)) return;
  state = next;
  writeCache(state);
  for (const listener of listeners) listener();
}

/** The API's base path, from the configuration block the server puts in the page (the same one index.html reads). */
export function apiBase(): string {
  try {
    const block = document.getElementById('nocobase-runtime-config');
    const base = (
      JSON.parse(block?.textContent ?? '{}') as {
        config?: { api?: { baseURL?: string } };
      }
    ).config?.api?.baseURL;
    if (typeof base === 'string' && base.startsWith('/'))
      return base.replace(/\/+$/, '');
  } catch {
    /* fall through */
  }
  return '/api';
}

export const brandLogoUrl = (version: string): string =>
  `${apiBase()}/public/brandLogo?v=${encodeURIComponent(version)}`;

/** Asks the server who the customer is; called at startup and after the company is saved. A failure keeps what is shown. */
export async function refreshBrand(): Promise<void> {
  try {
    // The first ask was made by index.html beside the bundle; it is used once.
    const early = (window as { __erp2Brand?: Promise<Response> }).__erp2Brand;
    delete (window as { __erp2Brand?: Promise<Response> }).__erp2Brand;
    const response = await (early ??
      fetch(`${apiBase()}/public/brand`, {
        cache: 'no-cache',
        credentials: 'omit',
      }));
    if (!response.ok) return;
    const { data } = (await response.json()) as {
      data: Omit<BrandState, 'wide'>;
    };
    // A new logo has an unknown shape until it loads.
    set({
      companyName: data.companyName,
      hasLogo: data.hasLogo,
      version: data.version,
      books: data.books === true,
      wide: data.version === state.version ? state.wide : false,
    });
  } catch {
    /* offline: the cached brand stays */
  }
}

export function reportLogoShape(wide: boolean): void {
  set({ ...state, wide });
}

/** Call once before the client renders. */
export function startBrand(): void {
  // Stylesheets an earlier version put on the page are not applied any more.
  document.getElementById('app-brand-theme')?.remove();
  delete document.documentElement.dataset.brand;
  void refreshBrand();
}

export function useBrand(): BrandState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => EMPTY,
  );
}
