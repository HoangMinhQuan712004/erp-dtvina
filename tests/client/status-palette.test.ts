import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { DOCUMENT_STATUSES } from '../../client/components/document-status.js';

/**
 * The document status palette (docs/design/table.md, item 4): every status text reads at 6:1 or better on its own
 * badge, the status colour mixed into the card at --status-mix, in the light and the dark theme of every preset.
 */
const themes = ['default', 'compact', 'dtvina'];

/** The custom properties of each rule in a theme file, in order: the light block first, then the dark one. */
function blocks(css: string): Record<string, string>[] {
  return [...css.matchAll(/\{([^{}]*)\}/gu)]
    .map((match) =>
      Object.fromEntries(
        [...match[1]!.matchAll(/(--[\w-]+):\s*([^;]+);/gu)].map((token) => [
          token[1]!,
          token[2]!.trim(),
        ]),
      ),
    )
    .filter((tokens) => '--status-mix' in tokens);
}

function rgb(hex: string): [number, number, number] {
  const value = /^#([0-9a-f]{6})$/iu.exec(hex)?.[1];
  if (!value) throw new Error(`Not a hex colour: ${hex}`);
  return [0, 2, 4].map((at) => parseInt(value.slice(at, at + 2), 16)) as [
    number,
    number,
    number,
  ];
}

function luminance([r, g, b]: [number, number, number]): number {
  const linear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrast(
  a: [number, number, number],
  b: [number, number, number],
): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}

describe('document status palette', () => {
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

    it(`${theme}: every status has its colours in both modes, distinct and apart from the primary`, () => {
      expect(light).toBeDefined();
      expect(dark).toBeDefined();
      const bases = DOCUMENT_STATUSES.map(
        (status) => light![`--status-${status}`],
      );
      expect(new Set(bases).size).toBe(DOCUMENT_STATUSES.length);
      expect(bases).not.toContain(light!['--primary']);
      for (const status of DOCUMENT_STATUSES)
        for (const mode of [light!, dark!]) {
          expect(mode[`--status-${status}`]).toMatch(/^#/u);
          expect(mode[`--status-${status}-foreground`]).toMatch(/^#/u);
        }
    });

    for (const [mode, tokens, card] of [
      ['light', light, cards.light],
      ['dark', dark, cards.dark],
    ] as const)
      it(`${theme} ${mode}: status text reaches 6:1 on its badge`, () => {
        const share = parseFloat(tokens!['--status-mix']!) / 100;
        const ground = rgb(
          tokens!['--card']?.startsWith('#') ? tokens!['--card'] : card,
        );
        for (const status of DOCUMENT_STATUSES) {
          const base = rgb(tokens![`--status-${status}`]!);
          const badge = base.map((channel, index) =>
            Math.round(channel * share + ground[index]! * (1 - share)),
          ) as [number, number, number];
          const text = rgb(tokens![`--status-${status}-foreground`]!);
          expect(
            contrast(text, badge),
            `${status} in ${theme} ${mode}`,
          ).toBeGreaterThanOrEqual(6);
        }
      });
  }
});
