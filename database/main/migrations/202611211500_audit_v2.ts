import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The audit trail, version 2 (docs/design/audit.md, "Dữ liệu (phác thảo)"; build-plan.md, phase 6j): every row says
 * which subsystem and module it belongs to, the account and the units of the person at the time, the API key it came
 * through, and keeps a `searchText` without accents for the search box. Indexes serve the module, subsystem and unit
 * filters and every sortable column, as (column, time, id) so a keyset page is an index range.
 *
 * Existing rows are filled in by primary key, 1 000 at a time, one UPDATE per batch: the module from the action and the
 * object type by the table below (written out here, never imported, since it changes after this migration); the
 * account from the person's current user row; `searchText` from the columns the row already has. Units stay empty, as
 * nobody knows where the person was then ("Không ghi lúc đó"). Rows of a document type get its module but no
 * subsystem: the registry that knows it is not available to a migration.
 *
 * Not one transaction: adding a column holds a lock on the whole table until commit, so a backfill of a million rows
 * inside it would stop every audited write for minutes. Each step is instead safe to run again: columns and indexes are
 * added only when missing, and the backfill takes only rows whose `searchText` is still empty, so a run cut short
 * resumes where it stopped.
 */
const TABLE = 'auditEvents';
const BATCH = 1000;
const SETTINGS = 'settings';

/** Route prefixes of a denied API call (`objectType` route, `objectId` "GET /api/…"). */
const ROUTE_MODULES: readonly (readonly [string, string])[] = [
  ['/api/audit', 'audit'],
  ['/api/erp/permissions', 'permissions'],
  ['/api/authorization', 'permissions'],
  ['/api/org', 'organization'],
  ['/api/erp/users', 'users'],
  ['/api/users', 'users'],
  ['/api/auth', 'accounts'],
];

/** Subsystem and module of a row written before this migration. */
function classify(
  action: string,
  objectType: string | null,
  objectId: string | null,
): [string | null, string | null] {
  if (action.startsWith('auth.')) return [SETTINGS, 'accounts'];
  if (
    action.startsWith('permission.') ||
    objectType === 'role' ||
    objectType === 'authorization'
  )
    return [SETTINGS, 'permissions'];
  if (action.startsWith('org.') || objectType === 'orgUnit')
    return [SETTINGS, 'organization'];
  if (action.startsWith('audit.') || objectType === 'audit.retention')
    return [SETTINGS, 'audit'];
  if (objectType === 'apiKey') return [SETTINGS, 'accounts'];
  if (objectType === 'user') return [SETTINGS, 'users'];
  if (objectType === 'route') {
    const path = (objectId ?? '').split(' ')[1] ?? '';
    const found = ROUTE_MODULES.find(
      ([prefix]) => path === prefix || path.startsWith(`${prefix}/`),
    );
    return found ? [SETTINGS, found[1]] : [null, null];
  }
  if (objectType && (action.startsWith('record.') || action === 'access.denied'))
    return [null, `doc.${objectType}`];
  return [null, null];
}

/** No accents, "đ" as "d", lower case; LIKE wildcards and `|` as spaces (the search splits on them too). */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|%_\s]+/gu, ' ')
    .trim();
}

const snake = (name: string) =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

interface OldRow {
  id: string;
  action: string;
  objectType: string | null;
  objectId: string | null;
  objectLabel: string | null;
  actorId: string | null;
  actorName: string | null;
  ip: string | null;
}

const migration: MigrationDefinition = defineMigration({
  name: '202611211500_audit_v2',
  transaction: false,
  async up({ builder, connection, query }) {
    const knex = await connection.client<Knex>();
    // The physical name the connection's naming gives `auditEvents` (snake case); checked, never guessed silently.
    const table = snake(TABLE);
    if (!(await knex.schema.hasTable(table)))
      throw new Error(`${TABLE} is not the table ${table}`);
    const has = (column: string) => knex.schema.hasColumn(table, snake(column));
    if (!(await has('searchText')))
      await builder.alterCollection(TABLE, (c) => {
      c.string('subsystem', { length: 32 }).nullable();
      c.string('module', { length: 64 }).nullable();
      c.string('actorAccount', { length: 255 }).nullable();
      c.string('actorUnitId', { length: 64 }).nullable();
      c.string('actorUnitName', { length: 255 }).nullable();
      // [{ id, name, primary }], primary first: the units of the person at the time.
      c.json('actorUnits').nullable();
      c.string('apiKeyId', { length: 64 }).nullable();
      c.string('apiKeyName', { length: 255 }).nullable();
      c.text('searchText').nullable();
    });

    // Fill in existing rows before the indexes, so the batches do not maintain them.
    let after = '';
    for (;;) {
      const rows = await query
        .selectFrom(TABLE)
        .select([
          'id',
          'action',
          'objectType',
          'objectId',
          'objectLabel',
          'actorId',
          'actorName',
          'ip',
        ])
        .where('id', '>', after)
        .where('searchText', 'is', null)
        .orderBy('id', 'asc')
        .limit(BATCH)
        .execute<OldRow>();
      if (!rows.length) break;
      after = rows.at(-1)!.id;
      const actorIds = [
        ...new Set(rows.map((row) => row.actorId).filter(Boolean)),
      ] as string[];
      const accounts = new Map<string, string>();
      // The Users plugin's table; a database without it (a bare test database) leaves accounts empty.
      if (actorIds.length && (await knex.schema.hasTable('user')))
        for (const user of await query
          .selectFrom('user')
          .select(['id', 'username', 'email'])
          .where('id', 'in', actorIds)
          .execute<{
            id: string;
            username: string | null;
            email: string | null;
          }>())
          accounts.set(user.id, user.username || user.email || '');
      const cases: Record<string, [string, string | null][]> = {
        subsystem: [],
        module: [],
        actorAccount: [],
        searchText: [],
      };
      for (const row of rows) {
        const [subsystem, module] = classify(
          row.action,
          row.objectType,
          row.objectId,
        );
        const account = row.actorId ? accounts.get(row.actorId) || null : null;
        cases.subsystem.push([row.id, subsystem]);
        cases.module.push([row.id, module]);
        cases.actorAccount.push([row.id, account]);
        cases.searchText.push([
          row.id,
          `|${[row.actorName, account, row.objectLabel, row.ip]
            .map((part) => normalize(part ?? ''))
            .join('|')}|`,
        ]);
      }
      const sets: string[] = [];
      const bindings: (string | null)[] = [];
      for (const [column, values] of Object.entries(cases)) {
        sets.push(
          `?? = CASE ?? ${values.map(() => 'WHEN ? THEN ?').join(' ')} END`,
        );
        bindings.push(snake(column), 'id');
        for (const [id, value] of values) bindings.push(id, value);
      }
      await knex.raw(
        `UPDATE ?? SET ${sets.join(', ')} WHERE ?? IN (${rows.map(() => '?').join(', ')})`,
        [table, ...bindings, 'id', ...rows.map((row) => row.id)],
      );
    }

    const indexes = new Set(
      (await builder.getCollection(TABLE))?.indexes?.map((index) => index.name),
    );
    const wanted: [string[], string][] = [
      [['module', 'occurredAt', 'id'], 'ix_audit_events_module'],
      [['subsystem', 'occurredAt'], 'ix_audit_events_subsystem'],
      [['actorUnitId', 'occurredAt'], 'ix_audit_events_unit'],
      [['actorName', 'occurredAt', 'id'], 'ix_audit_events_sort_actor'],
      [['actorUnitName', 'occurredAt', 'id'], 'ix_audit_events_sort_unit'],
      [['action', 'occurredAt', 'id'], 'ix_audit_events_sort_action'],
      [['objectLabel', 'occurredAt', 'id'], 'ix_audit_events_sort_object'],
      [['result', 'occurredAt', 'id'], 'ix_audit_events_sort_result'],
      [['source', 'occurredAt', 'id'], 'ix_audit_events_sort_source'],
      [['ip', 'occurredAt', 'id'], 'ix_audit_events_sort_ip'],
      [['deviceType', 'occurredAt', 'id'], 'ix_audit_events_sort_device'],
    ];
    const missing = wanted.filter(([, name]) => !indexes.has(name));
    if (missing.length)
      await builder.alterCollection(TABLE, (c) => {
        for (const [fields, name] of missing) c.index(fields, { name });
      });
    if (connection.dialect === 'postgres') {
      // The document framework migration enables pg_trgm; its operator class is named with the extension's schema,
      // which need not be on this connection's search path (an isolated schema, for one).
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const schema = found.rows[0]?.schema ?? 'public';
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ix_audit_events_search ON ?? USING gin (search_text ??.gin_trgm_ops)`,
        [table, schema],
      );
    }
  },
  async down({ builder, connection }) {
    if (connection.dialect === 'postgres')
      await (await connection.client<Knex>()).raw(
        'DROP INDEX IF EXISTS ix_audit_events_search',
      );
    await builder.alterCollection(TABLE, (c) => {
      for (const name of [
        'ix_audit_events_sort_device',
        'ix_audit_events_sort_ip',
        'ix_audit_events_sort_source',
        'ix_audit_events_sort_result',
        'ix_audit_events_sort_object',
        'ix_audit_events_sort_action',
        'ix_audit_events_sort_unit',
        'ix_audit_events_sort_actor',
        'ix_audit_events_unit',
        'ix_audit_events_subsystem',
        'ix_audit_events_module',
      ])
        c.dropIndex(name);
    });
    await builder.alterCollection(TABLE, (c) => {
      c.dropFields(
        'searchText',
        'apiKeyName',
        'apiKeyId',
        'actorUnits',
        'actorUnitName',
        'actorUnitId',
        'actorAccount',
        'module',
        'subsystem',
      );
    });
  },
});
export default migration;
