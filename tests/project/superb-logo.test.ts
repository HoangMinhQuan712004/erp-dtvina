import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Owner order 2026-12-09: the Superb logo replaces every NocoBase image and mark. The images are exported by
 * scripts/make-superb-logo.mjs from client/assets/brand/superb-logo-source.png (see .agents/rules/shell.md#logo).
 */
const root = path.resolve(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file));
const text = (file: string) => read(file).toString('utf8');

function pngSize(file: string): [number, number] {
  const png = read(file);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe('the Superb logo', () => {
  it('keeps the source image beside the export script', () => {
    expect(pngSize('client/assets/brand/superb-logo-source.png')).toEqual([
      805, 806,
    ]);
    expect(existsSync(path.join(root, 'scripts/make-superb-logo.mjs'))).toBe(
      true,
    );
  });

  it('exports every served image at its size', () => {
    expect(pngSize('public/assets/apple-touch-icon.png')).toEqual([180, 180]);
    expect(pngSize('public/assets/icon-192.png')).toEqual([192, 192]);
    expect(pngSize('public/assets/icon-512.png')).toEqual([512, 512]);
    expect(pngSize('public/assets/badge-96.png')).toEqual([96, 96]);
    expect(pngSize('public/assets/logo-mark.png')).toEqual([1024, 1024]);
    expect(
      read('public/assets/logo-mark.png').equals(
        read('public/assets/logo-mark-dark.png'),
      ),
    ).toBe(true);
    const [width, height] = pngSize('public/assets/logo.png');
    expect(width / height).toBeGreaterThan(4);
    expect(pngSize('public/assets/logo-dark.png')).toEqual([width, height]);
  });

  it('packs 16, 32 and 48 pixel icons in favicon.ico', () => {
    const ico = read('public/assets/favicon.ico');
    expect(ico.readUInt16LE(2)).toBe(1);
    const count = ico.readUInt16LE(4);
    const sizes = Array.from({ length: count }, (_, i) => ico[6 + 16 * i]);
    expect(sizes).toEqual([16, 32, 48]);
  });

  it('draws the favicon as the purple tile with a bolt', () => {
    const svg = text('public/assets/favicon.svg');
    expect(svg).toContain('#8a35db');
    expect(svg).toContain('#5b45db');
    expect(svg).toContain('<rect');
    expect(svg).toContain('<path');
  });

  it('draws the badge as a bolt only, without the tile', () => {
    const badge = read('public/assets/badge-96.png');
    // 8-bit RGBA: the corner pixel of a mask without a tile is fully transparent.
    expect(badge[25]).toBe(6);
    expect(text('scripts/make-superb-logo.mjs')).toContain('boltOnly');
  });

  it('shows the logo in the page loader, the auth mark and the rail, and no NocoBase drawing', () => {
    const html = text('index.html');
    expect(html).toContain('id="app-bootstrap-mark"');
    expect(html).not.toContain('M99.876 55.369');
    expect(text('client/components/brand-loading-mark.tsx')).not.toContain(
      'BRAND_MARK_PATH',
    );
    // The pages draw the vector mark in `--primary` (no 600 KB PNG, no purple tile beside a blue page). Since the
    // white-label brand (342f4212) they place it through `BrandLogo`, which shows it while the company has no logo.
    for (const file of [
      'client/pages/auth/shared.tsx',
      'client/pages/auth/login.tsx',
      'client/layouts/components/module-rail.tsx',
      'client/components/brand-logo.tsx',
      'client/layouts/components/app-brand.tsx',
    ]) {
      expect(text(file)).toMatch(/BrandMark|BrandLogo/u);
      expect(text(file)).not.toContain('/assets/logo-mark');
    }
    expect(text('client/components/brand-logo.tsx')).toContain('<BrandMark');
    expect(text('client/pages/auth/brand-mark.tsx')).toContain(
      'var(--primary)',
    );
  });
});
