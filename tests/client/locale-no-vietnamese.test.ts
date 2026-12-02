// Vietnamese must not leak into the other two languages: a person who reads English or Chinese sees no Vietnamese word in the
// client's words or in the server's (notices, e-mail, errors). The default records the application creates are data named in
// the language chosen at install (as ERPNext does), so they are not locale values and not covered here.
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.ts';
import zhCN from '../../client/locales/zh-CN.ts';
import serverEnUS from '../../server/locales/en-US.ts';
import serverZhCN from '../../server/locales/zh-CN.ts';

/** Letters only Vietnamese writes (not shared with French, Spanish or Portuguese): đ and the horn / hook / dot-below vowels. */
const VIETNAMESE = /[đĐơƠưƯạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/u;

/** Strings that name Vietnam or its language as a choice, never as copy: the language picker and country names. */
const NAMES_OK = /^(Tiếng Việt|Việt Nam)$/u;

function vietnameseIn(resource: unknown, path = ''): string[] {
  if (typeof resource === 'string')
    return VIETNAMESE.test(resource) && !NAMES_OK.test(resource)
      ? [`${path}: ${resource.slice(0, 80)}`]
      : [];
  if (resource && typeof resource === 'object')
    return Object.entries(resource).flatMap(([key, value]) =>
      vietnameseIn(value, path ? `${path}.${key}` : key),
    );
  return [];
}

describe('no Vietnamese in the other languages', () => {
  it.each([
    ['client en-US', enUS],
    ['client zh-CN', zhCN],
    ['server en-US', serverEnUS],
    ['server zh-CN', serverZhCN],
  ])('%s has no Vietnamese word', (_name, resource) => {
    expect(vietnameseIn(resource)).toEqual([]);
  });
});
