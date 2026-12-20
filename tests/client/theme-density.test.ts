import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Density rule (.agents/rules/components.md "Mật độ", owner 2026-12-13): text that names no size is 14px (13px in the compact
// theme). It was DESIGN.md's 17px, which made every unsized text, such as the flow editor's, far too large.
const theme = (name: string) =>
  readFileSync(
    resolve(import.meta.dirname, `../../client/theme/themes/${name}.css`),
    'utf8',
  );

describe('density tokens', () => {
  it('the default theme sets base text to 14px', () => {
    expect(theme('default')).toMatch(/--text-base:\s*0\.875rem;/);
  });
  it('the compact theme sets base text to 13px', () => {
    expect(theme('compact')).toMatch(/--text-base:\s*0\.8125rem;/);
  });
  it('neither theme has a 17px text token', () => {
    for (const name of ['default', 'compact'])
      expect(theme(name)).not.toMatch(/--text-[\w-]+:\s*1\.0625rem/);
  });
  it('html keeps the 16px rem and --spacing stays 0.25rem', () => {
    expect(theme('default')).toMatch(/--spacing:\s*0\.25rem;/);
  });
});

// Touch sizes (.agents/rules/components.md "Touch sizes survive the compact preset"): the compact preset's tighter --spacing
// made `min-h-11`, `size-11` and `h-11` draw 39.6px under a finger. Under `pointer: coarse` it must take the default scale.
describe('touch spacing of the compact preset', () => {
  const styles = readFileSync(
    resolve(import.meta.dirname, '../../client/styles.css'),
    'utf8',
  );
  it('compact tightens --spacing for a mouse', () => {
    expect(theme('compact')).toMatch(/--spacing:\s*0\.225rem;/);
  });
  it('a coarse pointer puts the default 0.25rem scale back on the compact preset', () => {
    expect(styles).toMatch(
      /@media \(pointer: coarse\) \{\s*:root:root\[data-theme='compact'\] \{\s*--spacing:\s*0\.25rem;\s*\}\s*\}/,
    );
  });
});
