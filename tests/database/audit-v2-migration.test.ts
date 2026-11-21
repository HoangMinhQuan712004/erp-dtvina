import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  // The `user` table the backfill reads the account from.
  {
    packageName: '@nocobase/app-plugin-authentication',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authentication/dist/database/migrations',
    ),
  },
  {
    packageName: 'audit-v2-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

/** Rows as phase 3 wrote them, one per kind of module the backfill tells apart. */
const OLD = [
  ['01', 'auth.signIn', 'user', 'u1', 'an'],
  ['02', 'permission.roleUpdate', 'role', 'sales', null],
  ['03', 'org.unitCreate', 'orgUnit', 'p1', null],
  ['04', 'user.update', 'user', 'u2', null],
  ['05', 'audit.retentionUpdate', 'audit.retention', null, null],
  ['06', 'apiKey.create', 'apiKey', null, null],
  ['07', 'access.denied', 'route', 'GET /api/audit/events', null],
  ['08', 'access.denied', 'route', 'GET /api/somewhere', null],
  ['09', 'record.update', 'SO', 'r1', 'SO-001'],
  ['10', 'permission.userRoles', 'user', 'u2', null],
] as const;

// Audit trail version 2 (build-plan.md, phase 6j): subsystem, module, account, units, API key and search text.
describeMigration('202611211500_audit_v2', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('user')
      .values({
        id: 'u1',
        name: 'Nguyễn An',
        username: 'an.nguyen',
        email: 'an@example.test',
        emailVerified: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .execute();
    await connection.query
      .insertInto('auditEvents')
      .values(
        OLD.map(([id, action, objectType, objectId, label]) => ({
          id,
          occurredAt: new Date(Date.UTC(2026, 0, 1, 0, Number(id))),
          category: 'admin',
          actorType: 'user',
          actorId: 'u1',
          actorName: 'Nguyễn Văn Đức',
          action,
          objectType,
          objectId,
          objectLabel: label,
          result: 'success',
          source: 'ui',
          ip: '10.0.0.1',
        })),
      )
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    for (const field of [
      'subsystem',
      'module',
      'actorAccount',
      'actorUnitId',
      'actorUnitName',
      'actorUnits',
      'apiKeyId',
      'apiKeyName',
      'searchText',
    ])
      await expectCollection('auditEvents').toHaveField(field, {
        nullable: true,
      });
    const rows = await connection.query
      .selectFrom('auditEvents')
      .select([
        'id',
        'subsystem',
        'module',
        'actorAccount',
        'actorUnitId',
        'searchText',
      ])
      .orderBy('id', 'asc')
      .execute<{
        id: string;
        subsystem: string | null;
        module: string | null;
        actorAccount: string | null;
        actorUnitId: string | null;
        searchText: string | null;
      }>();
    const byId = new Map(rows.map((row) => [row.id, row]));
    const moduleOf = (id: string) => [
      byId.get(id)?.subsystem ?? null,
      byId.get(id)?.module ?? null,
    ];
    expect(moduleOf('01')).toEqual(['settings', 'accounts']);
    expect(moduleOf('02')).toEqual(['settings', 'permissions']);
    expect(moduleOf('03')).toEqual(['settings', 'organization']);
    expect(moduleOf('04')).toEqual(['settings', 'users']);
    expect(moduleOf('05')).toEqual(['settings', 'audit']);
    expect(moduleOf('06')).toEqual(['settings', 'accounts']);
    expect(moduleOf('07')).toEqual(['settings', 'audit']);
    expect(moduleOf('08')).toEqual([null, null]);
    // A document type: its module, no subsystem (the registry is not available to a migration).
    expect(moduleOf('09')).toEqual([null, 'doc.SO']);
    // The permission trail wins over the object type.
    expect(moduleOf('10')).toEqual(['settings', 'permissions']);
    // Units unknown for old rows; the search text without accents.
    for (const row of rows) expect(row.actorUnitId).toBeNull();
    expect(byId.get('09')?.searchText).toContain('|nguyen van duc|');
    expect(byId.get('09')?.searchText).toContain('|so-001|');
    expect(byId.get('09')?.searchText).toContain('|10.0.0.1|');
    // The account from the person's current user row.
    expect(byId.get('01')?.actorAccount).toBe('an.nguyen');
    for (const fields of [
      ['module', 'occurredAt', 'id'],
      ['subsystem', 'occurredAt'],
      ['actorUnitId', 'occurredAt'],
      ['actorName', 'occurredAt', 'id'],
      ['actorUnitName', 'occurredAt', 'id'],
      ['action', 'occurredAt', 'id'],
      ['objectLabel', 'occurredAt', 'id'],
      ['result', 'occurredAt', 'id'],
      ['source', 'occurredAt', 'id'],
      ['ip', 'occurredAt', 'id'],
      ['deviceType', 'occurredAt', 'id'],
    ])
      await expectCollection('auditEvents').toHaveIndex(fields);
  },
  down: async ({ connection, expectCollection }) => {
    await expectCollection('auditEvents').not.toHaveField('module');
    await expectCollection('auditEvents').not.toHaveField('searchText');
    // Old rows survive the round trip.
    const rows = await connection.query
      .selectFrom('auditEvents')
      .select(['id'])
      .execute<{ id: string }>();
    expect(rows).toHaveLength(OLD.length);
  },
});
