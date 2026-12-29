/**
 * The colours of DT Vina (`client/project/dtvina/theme.css`), in the browser as it is installed: `underTest` is off while the
 * modules load, because the core's tests keep the core's default.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import postcss, { type Root } from 'postcss';
import { expect, it, vi } from 'vitest';

const held = vi.hoisted(() => {
  const value = process.env.VITEST;
  delete process.env.VITEST;
  return value;
});

import viVN from '../../client/locales/vi-VN.js';
import {
  defaultThemePreset,
  themePresets,
} from '../../client/theme/theme-presets.js';

process.env.VITEST = held;

const client = path.resolve(import.meta.dirname, '../../client');
const read = (file: string): Root =>
  postcss.parse(readFileSync(path.join(client, file), 'utf8'));
const ours = read('project/dtvina/theme.css');
const compact = read('theme/themes/compact.css');

/** Selectors by theme name left out, each with what it declares. */
const rules = (root: Root): Map<string, Map<string, string>> => {
  const found = new Map<string, Map<string, string>>();
  root.walkRules((rule) => {
    if (rule.parent?.type === 'atrule') return;
    const key = rule.selector.replace(/data-theme='\w+'/gu, 'data-theme');
    const values = found.get(key) ?? new Map<string, string>();
    rule.walkDecls((one) => {
      values.set(one.prop, one.value);
    });
    found.set(key.replace(/\s+/gu, ' '), values);
  });
  return found;
};

it('is the default of an installation, beside the two of the core', () => {
  expect(defaultThemePreset).toBe('dtvina');
  expect(themePresets.map((preset) => preset.id)).toEqual([
    'dtvina',
    'compact',
    'default',
  ]);
  expect(viVN.appearance.themes).toHaveProperty('dtvina', 'DT Vina');
});

it('declares every token and every rule compact does, light and dark', () => {
  const [mine, theirs] = [rules(ours), rules(compact)];
  expect([...mine.keys()]).toEqual([...theirs.keys()]);
  for (const [selector, values] of theirs)
    expect([selector, [...mine.get(selector)!.keys()]]).toEqual([
      selector,
      [...values.keys()],
    ]);
  expect(
    readFileSync(path.join(client, 'project/dtvina/theme.css'), 'utf8'),
  ).not.toMatch(/data-theme='(?!dtvina)/u);
});

it('has the colours of the demo, and a link that reads on the grey page', () => {
  const light = rules(ours).get(
    ':root[data-theme], .theme-preview[data-theme]',
  )!;
  for (const [token, value] of [
    ['--background', '#f5f5f7'],
    ['--card', '#ffffff'],
    ['--foreground', '#1d1d1f'],
    ['--radius', '0.625rem'],
    ['--primary', '#0066cc'],
    ['--sidebar', '#f2f2f5'],
    ['--sidebar-primary', '#0071e3'],
    ['--sidebar-primary-foreground', '#ffffff'],
  ])
    expect([token, light.get(token)]).toEqual([token, value]);
});

it('gives a finger the full 44px, as compact does', () => {
  const touch: string[] = [];
  ours.walkAtRules('media', (media) => {
    if (media.params === '(pointer: coarse)')
      media.walkRules((rule) => {
        touch.push(`${rule.selector} ${rule.nodes.map(String).join(';')}`);
      });
  });
  expect(touch).toEqual([":root:root[data-theme='dtvina'] --spacing: 0.25rem"]);
});
