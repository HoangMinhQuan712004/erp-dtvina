import { expect, it } from 'vitest';

import { rowsOf } from '../../client/pages/settings/permissions/matrix/role-table-rows.js';
import type {
  Draft,
  MatrixModule,
  VisibleSection,
} from '../../client/pages/settings/permissions/matrix/modules.js';

/** Tổng quan's table: one row per subsystem, read from the draft (04-vai-tro). */
const action = (
  name: string,
  column: string | undefined,
  highRisk = false,
) => ({
  name,
  column: column as never,
  title: name,
  highRisk,
});
const module = (key: string, title: string, scopes: boolean): MatrixModule => ({
  key,
  kind: 'document',
  title,
  section: 'acc',
  actions: [
    action('view', 'view'),
    action('create', 'create'),
    action('update', 'update'),
    action('delete', 'delete', true),
    action('post', undefined),
  ],
  scopes: scopes ? ['erp.all', 'erp.unit', 'erp.personal'] : [],
  groups: [],
  haystack: title.toLowerCase(),
});
const a = module('doc:a', 'Receipt', true);
const b = module('doc:b', 'Payment', true);
const c = module('doc:c', 'Closing', false);
const section: VisibleSection = {
  key: 'acc',
  title: 'Accounting',
  admin: false,
  modules: [a, b, c],
  visible: [a, b, c],
};
const label = (column: string) => column.toUpperCase();

it('names what a subsystem holds together: plain actions, risky ones apart, scopes, how many objects', () => {
  const draft: Draft = {
    'doc:a': {
      actions: ['view', 'create', 'delete', 'post'],
      scope: 'erp.all',
      groups: {},
    },
    'doc:b': { actions: ['view'], scope: 'erp.unit', groups: {} },
  };
  const [row] = rowsOf([section], draft, label);
  expect(row.objects).toBe(2);
  expect(row.total).toBe(3);
  expect(row.level).toBe('risk');
  // In the standard columns' order, then the module's own action by its title.
  expect(row.chips.map((chip) => chip.label)).toEqual([
    'VIEW',
    'CREATE',
    'post',
  ]);
  expect(row.risky.map((chip) => chip.label)).toEqual(['DELETE']);
  expect(row.scopes).toEqual(['erp.all', 'erp.unit']);
});

it('leaves a subsystem with nothing granted at none, with no chips and no scope', () => {
  const [row] = rowsOf([section], {}, label);
  expect(row).toMatchObject({
    objects: 0,
    level: 'none',
    chips: [],
    risky: [],
    scopes: [],
  });
});
