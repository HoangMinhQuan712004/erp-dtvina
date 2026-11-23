// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { defineDocumentType } from '../../server/documents/registry.js';
import {
  accessFromGrant,
  bindUnitScopes,
  diffMatrix,
  grantOfAccess,
  grantsOfMatrix,
  matrixFromGrants,
  MatrixError,
  normalizeAccess,
  usesUnitScope,
  widerScope,
  type StoredGrant,
} from '../../server/permissions/matrix.js';

const A = defineDocumentType({
  key: 'A',
  collection: 'docA',
  kind: 'document',
  title: 'a',
  subsystem: 's',
  fields: {
    title: { type: 'string', title: 't' },
    amount: { type: 'decimal', title: 'a' },
  },
  fieldGroups: [{ key: 'N1', title: 'g', fields: ['amount'] }],
  actions: [{ name: 'pause', title: 'p' }],
});
const X = defineDocumentType({
  key: 'X',
  collection: 'catX',
  kind: 'catalog',
  title: 'x',
  subsystem: 's',
  fields: { name: { type: 'string', title: 'n' } },
});

describe('role matrix', () => {
  it('round-trips one type through its composite grant', () => {
    const access = {
      actions: ['view', 'create', 'update', 'pause'],
      scope: 'erp.unit' as const,
      groups: { N1: 'edit' as const },
    };
    const grant = grantOfAccess(A, normalizeAccess(A, access), 'r1')!;
    expect(grant.resource).toEqual({ type: 'composite', id: 'doc.A' });
    const create = grant.actions.find((item) => item.action === 'create');
    expect(create?.policy).toEqual({ type: 'composite', scopes: {} });
    // "Cùng đơn vị" names its role, so "tại đơn vị" limits of that role apply (access-redesign.md).
    const view = grant.actions.find((item) => item.action === 'view');
    expect(view?.policy).toEqual({
      type: 'composite',
      scopes: {
        records: {
          type: 'recordAccess',
          key: 'erp.unit',
          params: { role: 'r1' },
        },
      },
    });
    expect(accessFromGrant(A, grant)).toEqual(access);
    expect(usesUnitScope([grant])).toBe(true);
  });

  it('names the role in every "Cùng đơn vị", for copies and grants saved before', () => {
    const grant = grantOfAccess(
      A,
      normalizeAccess(A, { actions: ['view'], scope: 'erp.unit', groups: {} }),
      'source',
    )!;
    const legacy = {
      resource: { type: 'composite', id: 'doc.A' },
      actions: [
        {
          action: 'view',
          policy: { type: 'composite', scopes: { records: 'erp.unit' } },
        },
      ],
    };
    for (const stored of [grant, legacy]) {
      const bound = bindUnitScopes([stored], 'copy');
      expect(bound.changed).toBe(true);
      expect(JSON.stringify(bound.grants)).toContain('"role":"copy"');
      expect(accessFromGrant(A, bound.grants[0]).scope).toBe('erp.unit');
      expect(bindUnitScopes(bound.grants, 'copy').changed).toBe(false);
    }
    const personal = grantOfAccess(
      A,
      normalizeAccess(A, { actions: ['view'], scope: 'erp.all', groups: {} }),
      'r1',
    )!;
    expect(usesUnitScope([personal])).toBe(false);
    expect(bindUnitScopes([personal], 'r2').changed).toBe(false);
  });

  it('keeps the relations of the page and refuses what breaks them', () => {
    expect(
      normalizeAccess(A, {
        actions: ['create', 'view'],
        scope: null,
        groups: {},
      }),
    ).toEqual({
      actions: ['view', 'create'],
      scope: 'erp.personal',
      groups: {},
    });
    expect(
      normalizeAccess(A, { actions: ['view'], scope: null, groups: {} }).scope,
    ).toBe('erp.personal');
    for (const access of [
      { actions: ['update'], scope: null, groups: {} },
      { actions: ['create'], scope: null, groups: {} },
      { actions: ['view', 'import'], scope: null, groups: {} },
      { actions: ['view', 'fly'], scope: null, groups: {} },
      { actions: [], scope: null, groups: { N1: 'view' as const } },
    ])
      expect(() => normalizeAccess(A, access)).toThrow(MatrixError);
    expect(() =>
      normalizeAccess(X, { actions: ['view'], scope: 'erp.unit', groups: {} }),
    ).toThrow(/no scope/u);
    expect(() =>
      normalizeAccess(X, {
        actions: ['view', 'submit'],
        scope: null,
        groups: {},
      }),
    ).toThrow(/no action/u);
  });

  it('reads mixed scopes as the widest and the wider scope wins', () => {
    const grant: StoredGrant = {
      resource: { type: 'composite', id: 'doc.A' },
      actions: [
        {
          action: 'view',
          policy: { type: 'composite', scopes: { records: 'erp.personal' } },
        },
        {
          action: 'update',
          policy: { type: 'composite', scopes: { records: 'erp.all' } },
        },
        { action: 'group.N1.view', policy: { type: 'composite', scopes: {} } },
        { action: 'group.N1.edit', policy: { type: 'composite', scopes: {} } },
      ],
    };
    expect(accessFromGrant(A, grant)).toEqual({
      actions: ['view', 'update'],
      scope: 'erp.all',
      groups: { N1: 'edit' },
    });
    expect(widerScope('erp.unit', 'erp.personal')).toBe('erp.unit');
    expect(widerScope(null, 'erp.all')).toBe('erp.all');
  });

  it('replaces only what the page owns and diffs old against new', () => {
    const foreign: StoredGrant = {
      resource: { type: 'database.collection', id: 'orders' },
      actions: [
        { action: 'read', policy: { type: 'database', fields: ['id'] } },
      ],
    };
    const settings: StoredGrant = {
      resource: { type: 'settings', id: 'org.units' },
      actions: [{ action: 'read' }],
    };
    const unknownType: StoredGrant = {
      resource: { type: 'composite', id: 'doc.Gone' },
      actions: [{ action: 'view' }],
    };
    const current = [foreign, settings, unknownType];
    const before = matrixFromGrants([A, X], current);
    expect(before.admin).toEqual([
      { resource: { type: 'settings', id: 'org.units' }, actions: ['read'] },
    ]);
    const next = grantsOfMatrix(
      [A, X],
      {
        documents: {
          A: { actions: ['view'], scope: 'erp.all', groups: {} },
          X: { actions: [], scope: null, groups: {} },
        },
        admin: [
          {
            resource: { type: 'settings', id: 'org.units' },
            actions: ['read', 'update'],
          },
        ],
      },
      current,
      'r1',
    );
    expect(next).toContain(foreign);
    expect(next).toContain(unknownType);
    expect(next.some((grant) => grant.resource.id === 'doc.X')).toBe(false);
    const diff = diffMatrix(before, matrixFromGrants([A, X], next));
    expect(diff.documents).toEqual([
      {
        type: 'A',
        before: { actions: [], scope: null, groups: {} },
        after: { actions: ['view'], scope: 'erp.all', groups: {} },
      },
    ]);
    expect(diff.admin).toEqual([
      {
        resource: { type: 'settings', id: 'org.units' },
        before: ['read'],
        after: ['read', 'update'],
      },
    ]);
    expect(() =>
      grantsOfMatrix(
        [A],
        {
          documents: { Nope: { actions: [], scope: null, groups: {} } },
          admin: [],
        },
        [],
        'r1',
      ),
    ).toThrow(MatrixError);
  });
});
