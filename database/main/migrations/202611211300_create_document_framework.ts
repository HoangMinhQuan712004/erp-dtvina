import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The document framework of docs/design/data-scope.md and build-plan.md, phase 6.
 *
 * - `docRegistry`: one row per document or catalog record of every registered type, keyed `<type>:<id>`. It holds what
 *   the chain needs from each record (creator, owner, unit, status) and the scope arrays last written to the record, so
 *   recomputing a chain reads two tables instead of one per document type.
 * - `docLinks`: "created from" links between documents, with optional line ids and quantity for tracked quantities.
 * - `docChainClosure`: every ancestor/descendant pair of the chain with its shortest depth (no self rows), so "straight
 *   up and straight down" is one indexed lookup in each direction.
 *
 * On PostgreSQL it also enables `pg_trgm`, which the scope lists of every document table index with GIN
 * (`.agents/rules/documents.md`): a scope is `"scopeUsers" LIKE '%|id|%'`, and only a trigram index serves that
 * (95 ms to 6 ms at 100 000 documents, scripts/bench/scope.mjs). `down` leaves the extension: other tables may use it.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611211300_create_document_framework',
  async up({ builder, connection }) {
    if (connection.dialect === 'postgres')
      await (await connection.client<Knex>()).raw(
        'CREATE EXTENSION IF NOT EXISTS pg_trgm',
      );
    await builder.createCollection('docRegistry', (c) => {
      c.string('key', { length: 120 }).notNull();
      c.string('type', { length: 48 }).notNull();
      c.string('recordId', { length: 64 }).notNull();
      c.string('number', { length: 64 }).nullable();
      c.string('status', { length: 32 }).nullable();
      c.string('unitId', { length: 64 }).nullable();
      c.string('ownerId', { length: 64 }).nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.json('scopeUserIds').nullable();
      c.json('scopeUnitIds').nullable();
      c.datetime('createdAt').notNull();
      c.primary('key', { name: 'pk_doc_registry' });
      c.index(['type', 'number'], { name: 'ix_doc_registry_number' });
      c.index(['number'], { name: 'ix_doc_registry_number_any' });
    });
    await builder.createCollection('docLinks', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('sourceKey', { length: 120 }).notNull();
      c.string('targetKey', { length: 120 }).notNull();
      c.string('sourceLineId', { length: 64 }).nullable();
      c.string('targetLineId', { length: 64 }).nullable();
      c.decimal('quantity', { precision: 20, scale: 6 }).nullable();
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_doc_links' });
      c.index(['sourceKey'], { name: 'ix_doc_links_source' });
      c.index(['targetKey'], { name: 'ix_doc_links_target' });
    });
    await builder.createCollection('docChainClosure', (c) => {
      c.string('ancestorKey', { length: 120 }).notNull();
      c.string('descendantKey', { length: 120 }).notNull();
      c.integer('depth').notNull();
      c.primary(['ancestorKey', 'descendantKey'], {
        name: 'pk_doc_chain_closure',
      });
      c.index(['descendantKey'], { name: 'ix_doc_chain_closure_descendant' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('docChainClosure');
    await builder.dropCollection('docLinks');
    await builder.dropCollection('docRegistry');
  },
});
export default migration;
