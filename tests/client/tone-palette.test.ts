import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { IDENTITY_TONES, TONES } from '../../client/components/tone.js';

/**
 * The identity tones (docs/design/visual-language.md, "Bảng màu nhận diện"): every tone's text and icon reads at 6:1
 * or better on its own surface, the tone mixed into the card at --tone-mix, in the light and the dark theme of every
 * preset. The strong tile (the foreground as ground under a card-coloured icon) is held at 6:1 as well.
 */
const themes = ['default', 'compact', 'dtvina'];

/** The custom properties of each rule in a theme file, in order: the light block first, then the dark one. */
function blocks(css: string): Record<string, string>[] {
  return [...css.matchAll(/\{([^{}]*)\}/gu)]
    .map((match) =>
      Object.fromEntries(
        [...match[1]!.matchAll(/(--[\w-]+):\s*([^;]+);/gu)].map((token) => [
          token[1]!,
          // Prettier wraps long values over several lines; compare them on one.
          token[2]!
            .replace(/\s+/gu, ' ')
            .replace(/\(\s/gu, '(')
            .replace(/\s\)/gu, ')')
            .trim(),
        ]),
      ),
    )
    .filter((tokens) => '--tone-mix' in tokens);
}

type Rgb = [number, number, number];

function rgb(hex: string): Rgb {
  const value = /^#([0-9a-f]{6})$/iu.exec(hex)?.[1];
  if (!value) throw new Error(`Not a hex colour: ${hex}`);
  return [0, 2, 4].map((at) => parseInt(value.slice(at, at + 2), 16)) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const linear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}

function mix(base: Rgb, ground: Rgb, share: number): Rgb {
  return base.map((channel, index) =>
    Math.round(channel * share + ground[index]! * (1 - share)),
  ) as Rgb;
}

describe('identity tone palette', () => {
  it('lists ten identity tones and the neutral slate outside them', () => {
    expect(IDENTITY_TONES).toHaveLength(10);
    expect(IDENTITY_TONES).not.toContain('slate');
    expect(TONES.at(-1)).toBe('slate');
  });

  for (const theme of themes) {
    const css = readFileSync(
      path.resolve(
        import.meta.dirname,
        theme === 'dtvina'
          ? '../../client/project/dtvina/theme.css'
          : `../../client/theme/themes/${theme}.css`,
      ),
      'utf8',
    );
    const [light, dark] = blocks(css);
    // A theme block that leaves --card out inherits the default theme's card.
    const cards = { light: '#ffffff', dark: '#0f172a' };

    it(`${theme}: every tone has its four tokens in both modes, distinct bases apart from the primary`, () => {
      expect(light).toBeDefined();
      expect(dark).toBeDefined();
      expect(light!['--tone-mix']).toBe('14%');
      expect(dark!['--tone-mix']).toBe('22%');
      const bases = TONES.map((tone) => light![`--tone-${tone}`]);
      expect(new Set(bases).size).toBe(TONES.length);
      expect(bases).not.toContain(light!['--primary']);
      for (const tone of TONES)
        for (const mode of [light!, dark!]) {
          expect(mode[`--tone-${tone}`]).toMatch(/^#/u);
          expect(mode[`--tone-${tone}-foreground`]).toMatch(/^#/u);
          expect(mode[`--tone-${tone}-surface`]).toBe(
            `color-mix(in srgb, var(--tone-${tone}) var(--tone-mix), var(--card))`,
          );
          expect(mode[`--tone-${tone}-border`]).toBe(
            `color-mix(in srgb, var(--tone-${tone}) 30%, var(--card))`,
          );
        }
    });

    it(`${theme}: charts and the audit action types point at tones`, () => {
      for (const mode of [light!, dark!]) {
        expect(
          [1, 2, 3, 4, 5].map((series) => mode[`--chart-${series}`]),
        ).toEqual(
          ['blue', 'amber', 'teal', 'rose', 'violet'].map(
            (tone) => `var(--tone-${tone})`,
          ),
        );
        for (const [action, tone] of [
          ['data', 'cyan'],
          ['export', 'magenta'],
          ['security', 'violet'],
          ['admin', 'lime'],
        ]) {
          expect(mode[`--audit-${action}`]).toBe(`var(--tone-${tone})`);
          expect(mode[`--audit-${action}-foreground`]).toBe(
            `var(--tone-${tone}-foreground)`,
          );
        }
      }
    });

    for (const [mode, tokens, card] of [
      ['light', light, cards.light],
      ['dark', dark, cards.dark],
    ] as const)
      it(`${theme} ${mode}: tone text reaches 6:1 on its surface and on the strong tile`, () => {
        const share = parseFloat(tokens!['--tone-mix']!) / 100;
        const ground = rgb(
          tokens!['--card']?.startsWith('#') ? tokens!['--card'] : card,
        );
        for (const tone of TONES) {
          const surface = mix(rgb(tokens![`--tone-${tone}`]!), ground, share);
          const text = rgb(tokens![`--tone-${tone}-foreground`]!);
          expect(
            contrast(text, surface),
            `${tone} in ${theme} ${mode}`,
          ).toBeGreaterThanOrEqual(6);
          expect(
            contrast(ground, text),
            `strong ${tone} in ${theme} ${mode}`,
          ).toBeGreaterThanOrEqual(6);
        }
      });
  }
});
