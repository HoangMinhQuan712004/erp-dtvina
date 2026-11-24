// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { auditRefs, stringsOf } from '../../server/audit/refs.js';

describe('audit refs', () => {
  it('collects the short strings of a row, nested ones included, and bounds the walk', () => {
    expect(
      [
        ...stringsOf({
          fields: { headId: { from: 'u1', to: 'u2' } },
          details: {
            role: 'member',
            list: ['KD.DA', 7],
            deep: { a: { b: 'x' } },
          },
        }),
      ].sort(),
    ).toEqual(['7', 'KD.DA', 'member', 'u1', 'u2', 'x']);
    expect(stringsOf({ long: 'y'.repeat(200) }).size).toBe(0);
    expect(
      stringsOf({ many: Array.from({ length: 2000 }, (_, i) => `v${i}`) }).size,
    ).toBe(500);
  });

  it('names only what the row points to', async () => {
    const refs = await auditRefs(
      {
        fields: { headId: { from: 'u1', to: 'u3' } },
        details: { role: 'member', unitId: 'KD.DA', type: 'quote' },
      },
      {
        people: async () => [
          { id: 'u1', name: 'Lan' },
          { id: 'u2', name: 'Hoa' },
        ],
        units: async () =>
          new Map([
            ['KD.DA', { title: 'Tổ dự án' }],
            ['KD.BL', { title: 'Tổ bán lẻ' }],
          ]),
        roles: async () => [
          { key: 'member', title: { key: 'roles.member' } },
          { key: 'root', title: 'Root' },
        ],
        types: () => [{ key: 'quote', title: 'docs.types.quote' }],
      },
    );
    expect(refs).toEqual({
      people: { u1: 'Lan' },
      units: { 'KD.DA': 'Tổ dự án' },
      roles: { member: { key: 'roles.member' } },
      types: { quote: 'docs.types.quote' },
    });
    expect(await auditRefs(null, {})).toEqual({
      people: {},
      units: {},
      roles: {},
      types: {},
    });
  });
});
