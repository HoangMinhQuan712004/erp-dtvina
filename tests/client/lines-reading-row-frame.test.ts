// The framed line of a reading table (`tr[data-selected]`): an outline on a `tr` is hidden behind the cells' backgrounds
// (1920px check, 2026-12-05: two corner ticks only), so the frame is drawn by the cells' own inset shadows.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../client/styles.css', import.meta.url), 'utf8');

describe('the frame of a selected reading row', () => {
  it('is not an outline on the row', () => {
    expect(css).not.toMatch(/tr\[data-selected='true'\]\s*\{[^}]*outline/u);
  });
  it('is inset shadows on the cells: top and bottom on all, left on the first, right on the last', () => {
    const rule = (selector: string) =>
      css.match(new RegExp(`${selector.replace(/[[\]().]/gu, '\\$&')}\\s*\\{([^}]*)\\}`, 'u'))?.[1] ?? '';
    expect(rule("tr[data-selected='true'] > td")).toMatch(/inset 0 2px[^;]*primary[\s\S]*inset 0 -2px/u);
    expect(rule("tr[data-selected='true'] > td:first-child")).toMatch(/inset 2px 0/u);
    expect(rule("tr[data-selected='true'] > td:last-child")).toMatch(/inset -2px 0/u);
    expect(rule("tr[data-selected='true'] > td:only-child")).toMatch(/inset 0 0 0 2px/u);
  });
});
