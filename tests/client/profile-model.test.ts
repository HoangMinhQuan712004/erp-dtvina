import { describe, expect, it } from 'vitest';

import {
  moduleChips,
  pickProblem,
  PICK_MAX_BYTES,
  type Lookup,
} from '../../client/pages/me/profile-model.js';

const words: Record<string, string> = {
  'permissionMatrix.columns.short.view': 'Xem',
  'permissionMatrix.columns.short.create': 'Tạo',
  'permissionMatrix.columns.short.submit': 'Gửi',
  'permissionMatrix.columns.short.delete': 'Xoá',
  'accounting.actions.post': 'Ghi sổ',
};
const lookup: Lookup = (keys) => {
  for (const key of keys) if (words[key]) return words[key];
  return null;
};

describe('moduleChips (mục 19: names, not numbers)', () => {
  it('names each action once, in the matrix order, with the matrix short names and the type own titles', () => {
    const chips = moduleChips(
      {
        subsystem: 'accounting',
        types: [
          {
            type: 'doc.a',
            title: 'A',
            actions: ['delete', 'view', 'post'],
            custom: [{ name: 'post', title: 'accounting.actions.post' }],
          },
          { type: 'doc.b', title: 'B', actions: ['view', 'create', 'submit'] },
        ],
      },
      lookup,
    );
    expect(chips).toEqual(['Xem', 'Tạo', 'Gửi', 'Xoá', 'Ghi sổ']);
    // No chip is a number.
    expect(chips.some((chip) => /^\d+$/u.test(chip))).toBe(false);
  });

  it('falls back to the action key when nothing names it', () => {
    expect(
      moduleChips(
        {
          subsystem: 'x',
          types: [{ type: 't', title: 'T', actions: ['mystery'] }],
        },
        () => null,
      ),
    ).toEqual(['mystery']);
  });
});

describe('pickProblem', () => {
  it('refuses a type that is not a picture and a file over the limit, accepts the rest', () => {
    expect(pickProblem({ type: 'image/png', size: 1000 })).toBeNull();
    expect(pickProblem({ type: 'image/webp', size: 1000 })).toBeNull();
    expect(pickProblem({ type: 'image/svg+xml', size: 10 })).toBe('type');
    expect(pickProblem({ type: 'application/pdf', size: 10 })).toBe('type');
    expect(pickProblem({ type: 'image/jpeg', size: PICK_MAX_BYTES + 1 })).toBe(
      'size',
    );
  });
});
