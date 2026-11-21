// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  buildSnapshot,
  createsCycle,
  deputiesAtLevel,
  headAtLevel,
  headChain,
  isWithin,
  memberUnitsWithAncestors,
  ofUnit,
  positionOf,
  primaryUnitOf,
  scopeUnits,
  unitAtLevel,
  type OrgUnit,
} from '../../server/organization/tree.js';

/**
 * The example of docs/design/organization.md:
 *
 * Phòng 1 (An; phó Ánh) └ Phòng 2 (Bình; phó Bảo, Bích) ├ Phòng 3 (Cường) └ Phòng 4 (Chi; phó Công, Cẩm) └ Phòng 5
 * (Dũng; thành viên Đạt, Đông)
 */
const unit = (
  id: string,
  parentId: string | null,
  headId: string | null,
  active = true,
): OrgUnit => ({ id, title: id, parentId, headId, sortOrder: 0, active });
const tree = (overrides: Partial<Record<string, Partial<OrgUnit>>> = {}) =>
  buildSnapshot({
    version: 1,
    units: [
      unit('p1', null, 'an'),
      unit('p2', 'p1', 'binh'),
      unit('p3', 'p2', 'cuong'),
      unit('p4', 'p2', 'chi'),
      unit('p5', 'p4', 'dung'),
    ].map((item) => ({ ...item, ...overrides[item.id] })),
    deputies: [
      { unitId: 'p1', userId: 'anh' },
      { unitId: 'p2', userId: 'bao' },
      { unitId: 'p2', userId: 'bich' },
      { unitId: 'p4', userId: 'cong' },
      { unitId: 'p4', userId: 'cam' },
    ],
    memberships: [
      { unitId: 'p5', userId: 'dat', isPrimary: true },
      { unitId: 'p5', userId: 'dong', isPrimary: true },
      { unitId: 'p3', userId: 'dong', isPrimary: false },
    ],
  });

describe('superiors from the unit on the document', () => {
  const org = tree();

  it('counts levels 1 to 4 from Phòng 5 when Đạt submits', () => {
    expect(
      [1, 2, 3, 4].map((level) => headAtLevel(org, 'p5', level, 'dat')),
    ).toEqual([['dung'], ['chi'], ['binh'], ['an']]);
    expect(unitAtLevel(org, 'p5', 5, 'dat')).toBeUndefined();
    expect(headAtLevel(org, 'p5', 5, 'dat')).toEqual([]);
  });

  it('starts one unit up when the head of the unit submits', () => {
    expect(unitAtLevel(org, 'p5', 1, 'dung')).toBe('p4');
    expect(headAtLevel(org, 'p5', 1, 'dung')).toEqual(['chi']);
  });

  it('passes a unit without a head to the one above, but never looks up for deputies', () => {
    const headless = tree({ p4: { headId: null } });
    expect(headAtLevel(headless, 'p5', 2, 'dat')).toEqual(['binh']);
    expect(deputiesAtLevel(org, 'p5', 2, 'dat')).toEqual(['cong', 'cam']);
    // Phòng 5 has no deputy: nothing, not Phòng 4's.
    expect(deputiesAtLevel(org, 'p5', 1, 'dat')).toEqual([]);
  });

  it('walks the head chain up to a chosen unit or a number of levels', () => {
    expect(headChain(org, 'p5', 'dat', { stopAt: 'p2' })).toEqual([
      'dung',
      'chi',
      'binh',
    ]);
    expect(headChain(org, 'p3', 'x', { stopAt: 'p2' })).toEqual([
      'cuong',
      'binh',
    ]);
    expect(headChain(org, 'p5', 'dat', { levels: 2 })).toEqual(['dung', 'chi']);
  });

  it('names the head or deputies of a fixed unit and never the submitter', () => {
    expect(ofUnit(org, 'p2', 'deputies', 'dat')).toEqual(['bao', 'bich']);
    expect(ofUnit(org, 'p2', 'deputies', 'bao')).toEqual(['bich']);
    expect(ofUnit(org, 'p2', 'head', 'binh')).toEqual([]);
  });

  it('answers "within … or below"', () => {
    expect(isWithin(org, 'p5', 'p2')).toBe(true);
    expect(isWithin(org, 'p3', 'p4')).toBe(false);
  });
});

describe('the tree', () => {
  it('refuses a parent that would make a cycle', () => {
    const org = tree();
    expect(createsCycle(org, 'p2', 'p5')).toBe(true);
    expect(createsCycle(org, 'p2', 'p2')).toBe(true);
    expect(createsCycle(org, 'p5', 'p3')).toBe(false);
  });

  it('turning Phòng 2 off ends Phòng 3, 4 and 5 without touching them', () => {
    const org = tree({ p2: { active: false } });
    expect([...org.effective]).toEqual(['p1']);
    expect(org.units.get('p5')?.active).toBe(true);
    expect(memberUnitsWithAncestors(org, 'dat')).toEqual([]);
    expect(positionOf(org, 'dung')).toBeUndefined();
    expect(headAtLevel(org, 'p5', 1, 'dat')).toEqual([]);
  });

  it('ends even when a cycle was written by mistake', () => {
    const org = buildSnapshot({
      version: 1,
      units: [unit('a', 'b', null), unit('b', 'a', null)],
      deputies: [],
      memberships: [],
    });
    expect(org.effective.size).toBe(0);
    expect(createsCycle(org, 'a', 'b')).toBe(true);
  });
});

describe('who a unit reaches', () => {
  const org = tree();

  it('gives a member their units and every unit above, for roles assigned to a unit', () => {
    expect(memberUnitsWithAncestors(org, 'dat')).toEqual([
      'p5',
      'p4',
      'p2',
      'p1',
    ]);
    expect(memberUnitsWithAncestors(org, 'dong')).toEqual([
      'p5',
      'p4',
      'p2',
      'p1',
      'p3',
    ]);
    // A head who is not a member receives nothing through the unit.
    expect(memberUnitsWithAncestors(org, 'binh')).toEqual([]);
  });

  it('scopes "Cùng đơn vị" to own units and below, heads and deputies included', () => {
    expect([...scopeUnits(org, 'binh')].sort()).toEqual([
      'p2',
      'p3',
      'p4',
      'p5',
    ]);
    expect(scopeUnits(org, 'dung')).toEqual(['p5']);
    expect([...scopeUnits(org, 'cong')].sort()).toEqual(['p4', 'p5']);
  });

  it('derives the position and the primary unit', () => {
    expect(positionOf(org, 'an')).toBe('head');
    expect(positionOf(org, 'bao')).toBe('deputy');
    expect(positionOf(org, 'dat')).toBe('staff');
    expect(positionOf(org, 'nobody')).toBeUndefined();
    expect(primaryUnitOf(org, 'dong')).toBe('p5');
  });
});
