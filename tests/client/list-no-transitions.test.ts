import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// perf-client7 (docs/design/perf-client.md, section 15): every primitive carries `transition-colors`, so a state change on a
// row, or a new line in a lines grid, started a fade on each of them and the browser drew its frames. Nothing inside a
// list (`DataTable`) or a lines grid (`DocLines`) fades; the rule is unlayered so it needs no `!important`.
const css = readFileSync(
  new URL('../../client/styles.css', import.meta.url),
  'utf8',
);

/** The declaration block of the first rule whose selector list contains every part given. */
function ruleWith(...parts: string[]): string | undefined {
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = match[1] ?? '';
    if (parts.every((part) => selector.includes(part))) return match[2];
  }
  return undefined;
}

describe('transitions inside lists and lines grids', () => {
  it('are off for everything under a list, with its pseudo-elements', () => {
    const block = ruleWith(
      "[data-slot='data-table'] *",
      "[data-slot='data-table'] *::before",
      "[data-slot='data-table'] *::after",
    );
    expect(block).toBeDefined();
    expect(block).toMatch(/transition:\s*none/);
    expect(block).not.toMatch(/!important/);
  });

  it('are off for everything under a lines grid, with its pseudo-elements', () => {
    const block = ruleWith(
      "[data-slot='doc-lines'] *",
      "[data-slot='doc-lines'] *::before",
      "[data-slot='doc-lines'] *::after",
    );
    expect(block).toBeDefined();
    expect(block).toMatch(/transition:\s*none/);
  });
});
