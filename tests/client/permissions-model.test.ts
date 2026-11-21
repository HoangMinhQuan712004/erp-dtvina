import { describe, expect, it } from 'vitest';

import {
  changedKeys,
  cycleGroup,
  EMPTY_ACCESS,
  levelOf,
  lockedReason,
  matrixToSave,
  normalize,
  toggleAction,
  toggleAdmin,
  withLevel,
  withScope,
  type Catalog,
  type CatalogType,
  type RoleMatrix,
} from '../../client/pages/settings/permissions/model.js';

const standard = (name: string) => ({ name, standard: true, highRisk: false });
const docType: CatalogType = {
  key: 'A',
  title: 'A',
  kind: 'document',
  subsystem: 'general',
  actions: [
    standard('view'),
    standard('create'),
    standard('update'),
    standard('duplicate'),
    standard('import'),
    { name: 'close', standard: false, highRisk: true },
  ],
  groups: [{ key: 'price', title: 'Giá', highRisk: false }],
  scopes: ['erp.all', 'erp.unit', 'erp.personal'],
};
const catalogType: CatalogType = {
  ...docType,
  key: 'X',
  kind: 'catalog',
  actions: [standard('view'), standard('create')],
  groups: [],
  scopes: ['erp.all', 'erp.personal'],
};
const catalog: Catalog = { types: [docType, catalogType], highRiskActions: [] };

describe('permission matrix model', () => {
  it('adds Xem under any action and drops Nhân bản and Nhập without Tạo', () => {
    expect(
      normalize(docType, { actions: ['update'], scope: null, groups: {} }),
    ).toEqual({
      actions: ['view', 'update'],
      scope: 'erp.personal',
      groups: {},
    });
    expect(
      normalize(docType, {
        actions: ['view', 'duplicate', 'import'],
        scope: 'erp.all',
        groups: {},
      }).actions,
    ).toEqual(['view']);
    // Tạo alone needs no scope.
    expect(
      normalize(catalogType, {
        actions: ['create'],
        scope: 'erp.all',
        groups: {},
      }),
    ).toEqual({ actions: ['view', 'create'], scope: 'erp.all', groups: {} });
  });

  it('keeps a scope the type offers and replaces one it does not', () => {
    const access = normalize(catalogType, {
      actions: ['view'],
      scope: 'erp.unit',
      groups: {},
    });
    expect(access.scope).toBe('erp.personal');
    expect(withScope(catalogType, access, 'erp.unit')).toBe(access);
    expect(withScope(catalogType, access, 'erp.all').scope).toBe('erp.all');
  });

  it('clears everything when Xem is cleared and locks Nhân bản until Tạo', () => {
    const full = withLevel(docType, EMPTY_ACCESS, 'full');
    expect(toggleAction(docType, full, 'view', false)).toEqual(EMPTY_ACCESS);
    const viewOnly = withLevel(docType, EMPTY_ACCESS, 'view');
    expect(lockedReason(viewOnly, 'duplicate')).toBe(
      'permissionAdmin.matrix.needsCreate',
    );
    expect(lockedReason(full, 'duplicate')).toBeUndefined();
    // Clearing Tạo also clears the actions that need it.
    expect(toggleAction(docType, full, 'create', false).actions).toEqual([
      'view',
      'update',
      'close',
    ]);
  });

  it('names the level of a set of actions', () => {
    expect(levelOf(docType, EMPTY_ACCESS)).toBe('none');
    expect(levelOf(docType, withLevel(docType, EMPTY_ACCESS, 'view'))).toBe(
      'view',
    );
    const full = withLevel(docType, EMPTY_ACCESS, 'full');
    expect(levelOf(docType, full)).toBe('full');
    expect(levelOf(docType, toggleAction(docType, full, 'close', false))).toBe(
      'custom',
    );
    expect(withLevel(docType, full, 'none')).toEqual(EMPTY_ACCESS);
  });

  it('cycles a group Ẩn → Xem → Xem và sửa → Ẩn, only with Xem', () => {
    const viewOnly = withLevel(docType, EMPTY_ACCESS, 'view');
    const seen = cycleGroup(viewOnly, 'price');
    expect(seen.groups).toEqual({ price: 'view' });
    const edited = cycleGroup(seen, 'price');
    expect(edited.groups).toEqual({ price: 'edit' });
    expect(cycleGroup(edited, 'price').groups).toEqual({});
    expect(cycleGroup(EMPTY_ACCESS, 'price')).toBe(EMPTY_ACCESS);
  });

  it('counts changed rows by type and administration item', () => {
    const saved: RoleMatrix = {
      documents: { A: withLevel(docType, EMPTY_ACCESS, 'view') },
      admin: [
        { resource: { type: 'settings', id: 'org.units' }, actions: ['read'] },
      ],
    };
    expect(changedKeys(saved, saved).size).toBe(0);
    const draft: RoleMatrix = {
      documents: {
        A: withLevel(docType, EMPTY_ACCESS, 'full'),
        X: withLevel(catalogType, EMPTY_ACCESS, 'view'),
      },
      admin: toggleAdmin(
        saved,
        { type: 'settings', id: 'org.units' },
        'update',
        true,
      ).admin,
    };
    expect([...changedKeys(saved, draft)].sort()).toEqual([
      'admin:settings:org.units',
      'doc:A',
      'doc:X',
    ]);
    // Taking the change back makes the row unchanged again.
    expect(
      changedKeys(saved, {
        ...draft,
        documents: saved.documents,
        admin: toggleAdmin(
          draft,
          { type: 'settings', id: 'org.units' },
          'update',
          false,
        ).admin,
      }).size,
    ).toBe(0);
  });

  it('sends every registered type, normalised, and the administration items as they are', () => {
    const draft: RoleMatrix = {
      documents: { A: { actions: ['update'], scope: null, groups: {} } },
      admin: [{ resource: { type: 'page', id: 'home' }, actions: ['view'] }],
    };
    expect(matrixToSave(catalog, draft)).toEqual({
      documents: {
        A: { actions: ['view', 'update'], scope: 'erp.personal', groups: {} },
        X: EMPTY_ACCESS,
      },
      admin: draft.admin,
    });
  });
});
