import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * DT Vina (.agents/rules/project.md): a black rounded square with a white DT is the application's mark everywhere. It is
 * drawn in code; the images are written from the same drawing by scripts/make-dtv-logo.mjs.
 */
const root = path.resolve(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file));
const text = (file: string) => read(file).toString('utf8');

function pngSize(file: string): [number, number] {
  const png = read(file);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe('the DT Vina logo', () => {
  it('is drawn once: the loader, the favicon and the export script carry the paths of the component', () => {
    const geometry = text('client/components/brand-bolt-geometry.ts');
    const paths = [...geometry.matchAll(/'(M[^']+Z)'/gu)].map(
      (match) => match[1],
    );
    expect(paths).toHaveLength(2);
    for (const file of [
      'index.html',
      'public/assets/favicon.svg',
      'scripts/make-dtv-logo.mjs',
    ])
      for (const drawn of paths) expect(text(file)).toContain(drawn);
    expect(existsSync(path.join(root, 'scripts/make-qt-logo.mjs'))).toBe(false);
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
    expect(pngSize('public/assets/logo.png')).toEqual([512, 512]);
    expect(pngSize('public/assets/logo-dark.png')).toEqual([512, 512]);
  });

  it('packs 16, 32 and 48 pixel icons in favicon.ico', () => {
    const ico = read('public/assets/favicon.ico');
    expect(ico.readUInt16LE(2)).toBe(1);
    const count = ico.readUInt16LE(4);
    const sizes = Array.from({ length: count }, (_, i) => ico[6 + 16 * i]);
    expect(sizes).toEqual([16, 32, 48]);
  });

  it('draws the favicon as the dark square with the white DT', () => {
    const svg = text('public/assets/favicon.svg');
    expect(svg).toContain('#2c2c2e');
    expect(svg).toContain('#000');
    expect(svg).not.toContain('#07518f');
    expect(svg.match(/<path/gu)).toHaveLength(2);
  });

  it('draws the badge as a mask with a clear corner', () => {
    // 8-bit RGBA, so the rounded corners of the square are transparent.
    expect(read('public/assets/badge-96.png')[25]).toBe(6);
  });

  it('shows the logo in the page loader, the auth mark and the rail, and no NocoBase drawing', () => {
    const html = text('index.html');
    expect(html).toContain('id="app-bootstrap-mark"');
    expect(html).not.toContain('M99.876 55.369');
    // The mark of the customer this repository was copied from.
    expect(html).not.toContain('#07518f');
    // The pages and the loader cut the mark to its own edges, a square.
    expect(html).toContain('viewBox="0 0 64 64"');
    expect(text('client/components/brand-bolt-geometry.ts')).toContain(
      "'0 0 64 64'",
    );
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
      'BRAND_TILE_PATH',
    );
  });
});
