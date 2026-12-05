// The table primitive must not carry a `:has()` class on every cell (docs/design/perf-client.md, section 11): it is
// tried on every cell on every change under the table. The selection column's padding is in client/styles.css.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the table primitive', () => {
  it('has no :has() class on its cells', () => {
    const source = readFileSync(
      new URL('../../client/components/ui/table.tsx', import.meta.url),
      'utf8',
    );
    expect(source).not.toMatch(/:has\(/);
  });

  it('gives the selection column its own padding rule', () => {
    const css = readFileSync(
      new URL('../../client/styles.css', import.meta.url),
      'utf8',
    );
    expect(css).toMatch(/data-column='select'\]\s*\{\s*padding-inline: 0;/);
  });
});
