// The three app locales carry the same set of keys: a key one language has and another lacks shows as a raw key (or as the
// fallback language) to a person who reads the other. `overrides` (a plugin's strings reworded) is each locale's own.
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.ts';
import viVN from '../../client/locales/vi-VN.ts';
import zhCN from '../../client/locales/zh-CN.ts';

function keys(resource: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(resource).flatMap(([key, value]) => {
    if (!prefix && key === 'overrides') return [];
    const path = prefix ? `${prefix}.${key}` : key;
    return value && typeof value === 'object'
      ? keys(value as Record<string, unknown>, path)
      : [path.replace(/_(?:zero|one|two|few|many|other)$/u, '')];
  });
}

const english = new Set(keys(enUS as Record<string, unknown>));
const vietnamese = new Set(keys(viVN as Record<string, unknown>));
const chinese = new Set(keys(zhCN as Record<string, unknown>));
const lacking = (from: Set<string>, other: Set<string>) =>
  [...from].filter((key) => !other.has(key)).sort();

describe('the app locales', () => {
  it('Vietnamese and English carry the same keys', () => {
    expect(lacking(english, vietnamese)).toEqual([]);
    expect(lacking(vietnamese, english)).toEqual([]);
  });

  it('Chinese and English carry the same keys', () => {
    expect(lacking(english, chinese)).toEqual([]);
    expect(lacking(chinese, english)).toEqual([]);
  });
});
