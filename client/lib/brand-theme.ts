import { useSyncExternalStore } from 'react';

import {
  brandStyleText,
  deriveBrandPalette,
  normalizeHex,
} from './brand-color';

/**
 * The company's brand on the page: the accent colour on `:root`, the name, and whether a logo exists (owner, 2026-12-13;
 * rule in .agents/rules/components.md, "Brand colour"). It reads the public `GET /api/public/brand`, which needs no
 * session, so the loading screen and the sign-in page carry the customer's brand too.
 *
 * No flash: the last answer is kept in localStorage as the finished stylesheet text, and index.html applies it before
 * React runs (the same key and the same style element id). The fetch then only corrects it.
 */

export const BRAND_CACHE_KEY = 'erp2.brand.v1';
export const BRAND_STYLE_ID = 'app-brand-theme';

export interface BrandState {
  readonly companyName: string;
  readonly hasLogo: boolean;
  readonly brandColor: string | null;
  readonly version: string;
  /** Whether the logo is a wide wordmark (measured once when it loads, then remembered so the layout does not jump). */
  readonly wide: boolean;
}

interface Cached extends BrandState {
  readonly css: string;
  /**
   * The logo's address with its version (`/api/public/brandLogo?v=…`), or empty. `index.html` reads it before React runs
   * to put the customer's logo on the loading screen; the version in it is the ETag the server answers 304 for.
   */
  readonly logo: string;
}

const EMPTY: BrandState = {
  companyName: '',
  hasLogo: false,
  brandColor: null,
  version: '',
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
  const palette = deriveBrandPalette(state.brandColor);
  return {
    ...state,
    css: palette ? brandStyleText(palette) : '',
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

/** Puts the colour on the page, or takes it off (the default theme colour then shows). */
export function applyBrandColor(color: string | null): void {
  if (typeof document === 'undefined') return;
  const palette = deriveBrandPalette(color);
  let style = document.getElementById(BRAND_STYLE_ID);
  if (!palette) {
    style?.remove();
    delete document.documentElement.dataset.brand;
    return;
  }
  if (!style) {
    style = document.createElement('style');
    style.id = BRAND_STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = brandStyleText(palette);
  document.documentElement.dataset.brand = '1';
}

let state: BrandState = (() => {
  const cached = readCache();
  return cached
    ? {
        companyName: cached.companyName,
        hasLogo: cached.hasLogo,
        brandColor: cached.brandColor,
        version: cached.version,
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
    const response = await fetch(`${apiBase()}/public/brand`, {
      cache: 'no-cache',
      credentials: 'omit',
    });
    if (!response.ok) return;
    const { data } = (await response.json()) as {
      data: Omit<BrandState, 'wide'>;
    };
    const color = normalizeHex(data.brandColor);
    applyBrandColor(color);
    // A new logo has an unknown shape until it loads.
    set({
      companyName: data.companyName,
      hasLogo: data.hasLogo,
      brandColor: color,
      version: data.version,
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
  applyBrandColor(state.brandColor);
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
