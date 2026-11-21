import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Server fixes after the UX review of the administration pages (build-decisions.md, "Sửa sau rà soát UX trang quản
 * trị (2026-11-21): phần server").
 *
 * - `orgMemberships.title`: a person's job title in one unit ("Kế toán viên"), free text for display. The position the
 *   rules use (head, deputy, staff) stays derived from the tree (organization.md, "Chức vụ").
 * - `auditLinks`: a trail row names one object, yet a direct role assignment concerns a person and a role. The row
 *   stays on the person (their "Lịch sử quyền") and a link row names the role, so the role's history lists it too.
 *   Existing assignment rows on people are linked to the role their details name.
 *
 * Written out here, never imported, since the tables change after this migration.
 */
const AUDIT = 'auditEvents';
const LINKS = 'auditLinks';
const LINKED_ACTIONS = ['permission.assign', 'permission.unassign'];
const BATCH = 1000;

interface AssignmentRow {
  id: string;
  occurredAt: Date | string;
  changes: unknown;
}

function roleOf(changes: unknown): string | undefined {
  let value = changes;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return undefined;
    }
  }
  const role = (value as { details?: { role?: unknown } } | null)?.details
    ?.role;
  return typeof role === 'string' && role.length <= 128 ? role : undefined;
}

const migration: MigrationDefinition = defineMigration({
  name: '202611211700_admin_review_fixes',
  async up({ builder, query }) {
    await builder.alterCollection('orgMemberships', (c) => {
      c.string('title', { length: 100 }).nullable();
    });
    await builder.createCollection(LINKS, (c) => {
      c.string('objectType', { length: 64 }).notNull();
      c.string('objectId', { length: 128 }).notNull();
      c.string('eventId', { length: 64 }).notNull();
      c.datetime('occurredAt').notNull();
      c.primary(['objectType', 'objectId', 'eventId'], {
        name: 'pk_audit_links',
      });
      c.index(['eventId'], { name: 'ix_audit_links_event' });
    });

    let after = '';
    for (;;) {
      const rows = await query
        .selectFrom(AUDIT)
        .select(['id', 'occurredAt', 'changes'])
        .where('action', 'in', LINKED_ACTIONS)
        .where('objectType', '=', 'user')
        .where('id', '>', after)
        .orderBy('id', 'asc')
        .limit(BATCH)
        .execute<AssignmentRow>();
      if (!rows.length) break;
      after = rows.at(-1)!.id;
      const links = rows.flatMap((row) => {
        const role = roleOf(row.changes);
        return role
          ? [
              {
                objectType: 'role',
                objectId: role,
                eventId: row.id,
                occurredAt: new Date(row.occurredAt),
              },
            ]
          : [];
      });
      if (links.length) await query.insertInto(LINKS).values(links).execute();
    }
  },
  async down({ builder }) {
    await builder.dropCollection(LINKS);
    await builder.alterCollection('orgMemberships', (c) => {
      c.dropFields('title');
    });
  },
});

export default migration;
