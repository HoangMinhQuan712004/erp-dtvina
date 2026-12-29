import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The text scale of the record layout (docs/design/record-layout.md, section 2) holds WCAG AA (4.5:1 for text) in the
 * light and the dark mode of every preset: muted text on the page, the card, the muted fill and the table head; the
 * link and the primary text on the page, the card and the accent tint; main text on the card. Muted text is #5b6b82, not
 * the measured #64748b, because #64748b is 4.34:1 on the muted fill.
 */
function modes(css: string): Record<string, string>[] {
  return [...css.matchAll(/\{([^{}]*)\}/gu)]
    .map((match) =>
      Object.fromEntries(
        [...match[1]!.matchAll(/(--[\w-]+):\s*([^;]+);/gu)].map((t) => [
          t[1]!,
          t[2]!.replace(/\s+/gu, ' ').trim(),
        ]),
      ),
    )
    .filter((tokens) => '--tone-mix' in tokens);
}

function lum(hex: string): number {
  const value = /^#([0-9a-f]{6})$/iu.exec(hex)?.[1];
  if (!value) throw new Error(`Not a hex colour: ${hex}`);
  const [r, g, b] = [0, 2, 4].map((at) => {
    const c = parseInt(value.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

for (const theme of ['default', 'compact', 'dtvina']) {
  const css = readFileSync(
    path.resolve(
      import.meta.dirname,
      theme === 'dtvina'
        ? '../../client/project/dtvina/theme.css'
        : `../../client/theme/themes/${theme}.css`,
    ),
    'utf8',
  );
  const [light, dark] = modes(css);
  for (const [name, t] of [
    ['light', light],
    ['dark', dark],
  ] as const)
    describe(`${theme} ${name} text contrast`, () => {
      const get = (key: string) => t![key]!;
      const ground = (key: string) =>
        // The light block leaves --background and --card white in every preset.
        t![key] ?? '#ffffff';
      it('reads at AA on every ground it sits on', () => {
        const grounds = {
          background: ground('--background'),
          card: ground('--card'),
          muted: get('--muted'),
          tableHead: get('--table-head'),
        };
        for (const [gName, g] of Object.entries(grounds)) {
          expect(
            contrast(get('--muted-foreground'), g),
            `muted text on ${gName}`,
          ).toBeGreaterThanOrEqual(4.5);
          expect(
            contrast(get('--foreground'), g),
            `text on ${gName}`,
          ).toBeGreaterThanOrEqual(7);
        }
        for (const g of [
          ground('--background'),
          ground('--card'),
          get('--accent'),
        ])
          expect(
            contrast(get('--primary'), g),
            `link on ${g}`,
          ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrast(get('--accent-foreground'), get('--accent')),
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrast(get('--primary-foreground'), get('--primary')),
          'text on the primary button',
        ).toBeGreaterThanOrEqual(4.5);
      });
      it('declares the table and bar tokens', () => {
        for (const key of ['--table-head', '--table-column-line'])
          expect(t![key]).toMatch(/^#/u);
        expect(t!['--bar-ok']).toBe('var(--tone-green)');
        expect(t!['--bar-partial']).toBe('var(--tone-orange)');
        expect(t!['--bar-late']).toBe('var(--destructive)');
      });
    });
}
