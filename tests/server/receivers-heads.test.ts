// @vitest-environment node
import { expect, it } from 'vitest';

import { headsAbove, headsOver } from '../../server/assignment/receivers.js';
import type { OrgSnapshot } from '../../server/organization/tree.js';

// Who shares a role's work out, and who hears of it when they do not (assignment.md, "Nhận việc theo module").
const snapshot = {
  units: new Map([
    ['top', { id: 'top', headId: 'boss', parentId: null }],
    ['store', { id: 'store', headId: 'keeper', parentId: 'top' }],
    ['team', { id: 'team', headId: null, parentId: 'store' }],
    ['alone', { id: 'alone', headId: null, parentId: null }],
  ]),
  deputies: new Map<string, string[]>(),
  effective: new Set(['top', 'store', 'team', 'alone']),
  membershipsOf: new Map([
    ['hand', [{ unitId: 'team' }, { unitId: '@kho' }]],
    ['nobody', [{ unitId: 'alone' }]],
  ]),
} as unknown as OrgSnapshot;

it('takes the nearest head for sharing out, and the head above that one for what is left unshared', () => {
  expect(headsOver(snapshot, ['hand'])).toEqual(['keeper']);
  expect(headsAbove(snapshot, ['hand'])).toEqual(['boss']);
  // The sharer's account is locked: the next one up shares out, and nobody stands above them.
  expect(headsOver(snapshot, ['hand'], new Set(['keeper']))).toEqual(['boss']);
  expect(headsAbove(snapshot, ['hand'], new Set(['keeper']))).toEqual([]);
  // A whole branch without a head: the administrators take over (the service).
  expect(headsOver(snapshot, ['nobody'])).toEqual([]);
  expect(headsAbove(snapshot, ['nobody'])).toEqual([]);
});
