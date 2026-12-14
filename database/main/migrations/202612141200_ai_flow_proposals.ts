import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `aiFlowProposals`: the approval flow an AI agent on a runner proposes (`erp2 approval propose`), kept for a short time so
 * the person who asked can open it on the flow page (`/settings/process/definitions/<type>?proposal=<id>`). It is never a
 * flow: nothing reads it as one, and "Lưu luồng" on the page is what saves.
 *
 * One row per proposal. `id` is a random unguessable string; `userId` is the person the agent works for (only they may open
 * it); `body` is the JSON `{ graph, issues, changes }`; a row is dead after `expiresAt` and any process may delete it
 * (`.agents/rules/approval.md`, "AI in the flow page"). A table, not process memory, so any of several processes serves it.
 *
 * Written out here, never imported, since the table may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612141200_ai_flow_proposals',
  async up({ builder }) {
    await builder.createCollection('aiFlowProposals', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('userId', { length: 64 }).notNull();
      c.string('type', { length: 64 }).notNull();
      c.text('body').notNull();
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('expiresAt').notNull();
      c.primary(['id'], { name: 'pk_ai_flow_proposals' });
      c.index(['expiresAt'], { name: 'ix_ai_flow_proposals_expires' });
      c.index(['userId', 'createdAt'], { name: 'ix_ai_flow_proposals_user' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('aiFlowProposals');
  },
});
export default migration;
