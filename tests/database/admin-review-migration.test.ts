import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'admin-review-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const row = (
  id: string,
  action: string,
  objectType: string,
  objectId: string,
  changes: unknown,
) => ({
  id,
  occurredAt: new Date(Date.UTC(2026, 10, 21, 0, Number(id))),
  category: 'admin',
  actorType: 'user',
  actorId: 'admin',
  action,
  objectType,
  objectId,
  result: 'success',
  source: 'ui',
  changes: JSON.stringify(changes),
});

// A person's job title in a unit, and the links that put a person's role assignment in the role's history too
// (build-decisions.md, "Sửa sau rà soát UX trang quản trị (2026-11-21): phần server").
describeMigration('202611211700_admin_review_fixes', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('auditEvents')
      .values([
        row('1', 'permission.assign', 'user', 'u1', {
          details: { role: 'sales', subject: { type: 'user', id: 'u1' } },
        }),
        row('2', 'permission.unassign', 'user', 'u2', {
          details: { role: 'hr' },
        }),
        // On the role already: nothing to link. Not an assignment: nothing to link.
        row('3', 'permission.assign', 'role', 'sales', {
          details: { role: 'sales' },
        }),
        row('4', 'permission.userRoles', 'user', 'u1', {
          details: { roleScopes: { app: ['sales'] } },
        }),
      ])
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('orgMemberships').toHaveField('title', {
      nullable: true,
    });
    expect((await expectCollection('auditLinks').toExist()).primaryKey).toEqual(
      ['objectType', 'objectId', 'eventId'],
    );
    await expectCollection('auditLinks').toHaveIndex(['eventId']);
    const links = await connection.query
      .selectFrom('auditLinks')
      .select(['objectType', 'objectId', 'eventId'])
      .orderBy('eventId')
      .execute();
    expect(links).toEqual([
      { objectType: 'role', objectId: 'sales', eventId: '1' },
      { objectType: 'role', objectId: 'hr', eventId: '2' },
    ]);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('auditLinks').not.toExist();
    await expectCollection('orgMemberships').not.toHaveField('title');
  },
});
