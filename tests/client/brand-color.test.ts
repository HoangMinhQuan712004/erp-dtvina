import { describe, expect, it } from 'vitest';

import {
  AA_TEXT,
  DARK_GROUND,
  brandStyleText,
  contrast,
  deriveBrandPalette,
  dominantColors,
  isWideLogo,
  normalizeHex,
  parseHex,
  suggestionColor,
} from '../../client/lib/brand-color';

const rgb = (hex: string) => parseHex(hex)!;

describe('hex codes', () => {
  it('normalises and refuses', () => {
    expect(normalizeHex(' #1A73E8 ')).toBe('#1a73e8');
    expect(normalizeHex('1a73e8')).toBe('#1a73e8');
    expect(normalizeHex('#fff')).toBeNull();
    expect(normalizeHex('blue')).toBeNull();
    expect(deriveBrandPalette('nope')).toBeNull();
  });
});

describe('deriveBrandPalette', () => {
  const bases = [
    '#dc2626',
    '#ea580c',
    '#16a34a',
    '#7c3aed',
    '#1d4ed8',
    '#0e7490',
    '#f5c400',
    '#ffe066',
    '#ffffff',
    '#00ff00',
    '#ff00ff',
    '#111827',
    '#6d28d9',
  ];

  it.each(bases)(
    '%s reaches AA with white in light and with the ground in dark',
    (base) => {
      const palette = deriveBrandPalette(base)!;
      expect(
        contrast(rgb(palette.light.primary), rgb('#ffffff')),
      ).toBeGreaterThanOrEqual(AA_TEXT);
      expect(
        contrast(rgb(palette.dark.primary), rgb(DARK_GROUND)),
      ).toBeGreaterThanOrEqual(AA_TEXT);
      for (const scheme of [palette.light, palette.dark])
        expect(
          contrast(rgb(scheme.primaryForeground), rgb(scheme.primary)),
        ).toBeGreaterThanOrEqual(AA_TEXT);
    },
  );

  it('keeps a strong colour as it is and says nothing', () => {
    const palette = deriveBrandPalette('#1d4ed8')!;
    expect(palette.light.primary).toBe('#1d4ed8');
    expect(palette.adjusted).toBeNull();
    expect(palette.light.primaryForeground).toBe('#ffffff');
  });

  it('darkens a colour that is too pale and reports the reason', () => {
    const palette = deriveBrandPalette('#ffe066')!;
    expect(palette.adjusted).not.toBeNull();
    expect(palette.adjusted!.from).toBe('#ffe066');
    expect(palette.adjusted!.ratioBefore).toBeLessThan(AA_TEXT);
    expect(palette.adjusted!.ratioAfter).toBeGreaterThanOrEqual(AA_TEXT);
    expect(palette.light.primary).toBe(palette.adjusted!.to);
  });

  it('uses ink on a light accent in the dark scheme and a pale wash for the soft tone', () => {
    const palette = deriveBrandPalette('#1d4ed8')!;
    expect(palette.dark.primaryForeground).toBe('#0b1120');
    const soft = rgb(palette.light.primarySoft);
    expect(Math.min(...soft)).toBeGreaterThan(200);
  });

  it('writes one rule for each scheme and mentions no status colour', () => {
    const text = brandStyleText(deriveBrandPalette('#6d28d9')!);
    expect(text).toContain('html:root[data-brand]{--primary:#6d28d9;');
    expect(text).toContain('html:root.dark[data-brand]{--primary:');
    expect(text).not.toMatch(/--status|--destructive/);
  });
});

function pixels(
  fill: ReadonlyArray<[number, [number, number, number], number?]>,
): Uint8ClampedArray {
  const total = fill.reduce((sum, [count]) => sum + count, 0);
  const data = new Uint8ClampedArray(total * 4);
  let at = 0;
  for (const [count, [r, g, b], a = 255] of fill)
    for (let i = 0; i < count; i += 1) data.set([r, g, b, a], at++ * 4);
  return data;
}

describe('dominantColors', () => {
  it('takes the main colours, skipping white, black, grey and transparent', () => {
    const found = dominantColors(
      pixels([
        [400, [255, 255, 255]],
        [300, [0, 0, 0]],
        [200, [128, 128, 128]],
        [500, [20, 20, 200], 0],
        [300, [109, 40, 217]],
        [200, [22, 163, 74]],
        [100, [234, 88, 12]],
      ]),
    );
    expect(found).toHaveLength(3);
    expect(parseHex(found[0])![2]).toBeGreaterThan(200);
  });

  it('merges near shades and ignores specks', () => {
    const found = dominantColors(
      pixels([
        [500, [220, 38, 38]],
        [400, [224, 42, 40]],
        [1, [20, 200, 20]],
      ]),
    );
    expect(found).toHaveLength(1);
  });

  it('gives nothing for a black and white logo, so the default stays', () => {
    expect(
      dominantColors(
        pixels([
          [100, [0, 0, 0]],
          [100, [255, 255, 255]],
          [50, [90, 90, 90]],
        ]),
      ),
    ).toEqual([]);
  });

  it('caps at five', () => {
    const colours: Array<[number, [number, number, number]]> = [
      [100, [220, 38, 38]],
      [100, [22, 163, 74]],
      [100, [37, 99, 235]],
      [100, [234, 179, 8]],
      [100, [147, 51, 234]],
      [100, [8, 145, 178]],
      [100, [236, 72, 153]],
    ];
    expect(dominantColors(pixels(colours))).toHaveLength(5);
  });
});

describe('suggestions and logo shape', () => {
  it('offers a suggestion already dark enough', () => {
    expect(
      contrast(rgb(suggestionColor('#ffe066')), rgb('#ffffff')),
    ).toBeGreaterThanOrEqual(AA_TEXT);
    expect(suggestionColor('#1d4ed8')).toBe('#1d4ed8');
  });
  it('tells a wordmark from a square logo', () => {
    expect(isWideLogo(400, 100)).toBe(true);
    expect(isWideLogo(100, 100)).toBe(false);
    expect(isWideLogo(10, 0)).toBe(false);
  });
});
