// The customer's logo on the loading screen (owner, 2026-12-13; .agents/rules/shell.md, "Loading screen logo"):
// client/lib/brand-theme.ts writes the logo's address into the brand cache, and the inline script of index.html reads it.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  brandCachePayload,
  BRAND_CACHE_KEY,
} from '../../client/lib/brand-theme';

const state = {
  companyName: 'Minh An',
  hasLogo: true,
  brandColor: '#dc2626',
  version: 'v1"x',
  wide: false,
};

describe('the brand cache', () => {
  it('keeps the logo address with its version beside the colour', () => {
    const payload = brandCachePayload(state, '/main/api');
    expect(payload.logo).toBe('/main/api/public/brandLogo?v=v1%22x');
    expect(payload.css).toContain('--primary');
    expect(payload.hasLogo).toBe(true);
  });

  it('keeps no address when the company has no logo', () => {
    expect(brandCachePayload({ ...state, hasLogo: false }, '/api').logo).toBe(
      '',
    );
    expect(brandCachePayload({ ...state, version: '' }, '/api').logo).toBe('');
  });
});

/** The inline script of the loading screen: the one placed under the markup, inside #root. */
function loadingScript(): string {
  const html = readFileSync('index.html', 'utf8');
  const root = html.slice(html.indexOf('<div id="root">'));
  const match = /<script>([\s\S]*?)<\/script>/.exec(root);
  if (!match) throw new Error('the loading screen script is missing');
  return match[1];
}

function mountScreen(): {
  screen: HTMLElement;
  tile: HTMLElement;
  image: HTMLImageElement;
} {
  document.body.innerHTML = `<div id="root"><div class="app-bootstrap-loading">
    <span class="app-bootstrap-logo" data-slot="bootstrap-logo"><img alt="" /></span>
    <svg data-slot="loading-indicator"></svg></div></div>`;
  const screen = document.querySelector<HTMLElement>('.app-bootstrap-loading')!;
  return {
    screen,
    tile: screen.querySelector<HTMLElement>('[data-slot="bootstrap-logo"]')!,
    image: screen.querySelector('img')!,
  };
}

const run = (): void => void new Function(loadingScript())();

describe('the loading screen', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
  });

  it('shows no logo and keeps the Superb mark on a first visit', () => {
    const { screen, image } = mountScreen();
    run();
    expect(image.getAttribute('src')).toBeNull();
    expect(screen.classList.contains('has-logo')).toBe(false);
  });

  it('keeps the Superb mark when the cache names no logo', () => {
    localStorage.setItem(
      BRAND_CACHE_KEY,
      JSON.stringify({ hasLogo: false, logo: '/api/public/brandLogo?v=1' }),
    );
    const { screen, image } = mountScreen();
    run();
    expect(image.getAttribute('src')).toBeNull();
    expect(screen.classList.contains('has-logo')).toBe(false);
  });

  it('asks for the logo at once but shows it only once it has loaded', () => {
    localStorage.setItem(
      BRAND_CACHE_KEY,
      JSON.stringify({
        hasLogo: true,
        wide: true,
        logo: '/main/api/public/brandLogo?v=abc',
      }),
    );
    const { screen, tile, image } = mountScreen();
    run();
    expect(image.getAttribute('src')).toBe('/main/api/public/brandLogo?v=abc');
    expect(tile.hasAttribute('data-wide')).toBe(true);
    // Nothing waits for the image: until it loads the screen is the Superb mark.
    expect(screen.classList.contains('has-logo')).toBe(false);
    image.dispatchEvent(new Event('load'));
    expect(screen.classList.contains('has-logo')).toBe(true);
  });

  it('falls back to the Superb mark when the image is broken', () => {
    localStorage.setItem(
      BRAND_CACHE_KEY,
      JSON.stringify({ hasLogo: true, logo: '/api/public/brandLogo?v=abc' }),
    );
    const { screen, image } = mountScreen();
    run();
    image.dispatchEvent(new Event('error'));
    expect(screen.classList.contains('has-logo')).toBe(false);
  });

  it('refuses an address that is not a path of this site', () => {
    localStorage.setItem(
      BRAND_CACHE_KEY,
      JSON.stringify({ hasLogo: true, logo: 'https://elsewhere.test/x.png' }),
    );
    const { image } = mountScreen();
    run();
    expect(image.getAttribute('src')).toBeNull();
  });
});
