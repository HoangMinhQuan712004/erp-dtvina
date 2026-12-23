import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import type { Knex } from 'knex';

import { CATALOG_TYPES } from '../../server/catalogs/types.js';
import { DATA_SCOPES, RECORDS_SCOPE } from '../../server/documents/access.js';
import {
  progressColumnOf,
  type FollowUpContext,
} from '../../server/process/declaration.js';
import {
  CATALOG_FILTERABLE,
  DOCUMENT_FILTERABLE,
  defineDocumentType,
  documentRegistryToken,
  type DocumentType,
  type DocumentTypeDefinition,
  catalogRelation,
} from '../../server/documents/registry.js';

/**
 * The fake document types A, B, C, D and catalog X of build-plan.md ("Quy ước chung": test-only). A real type declares
 * the same common columns in its own migration; this helper spells them out once for the fakes.
 */
export async function createDocumentTable(
  database: DatabaseManager,
  definition: DocumentTypeDefinition,
): Promise<void> {
  // Line tables first: the document collection declares a `hasMany` to each (build-plan.md, phase 6g).
  for (const line of definition.lines ?? [])
    await database.builder().createCollection(line.collection, (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      // The order of the lines (phase 8).
      c.integer('sort').nullable();
      for (const [name, field] of Object.entries(line.fields))
        (field.type === 'integer'
          ? c.integer(name)
          : field.type === 'decimal'
            ? c.decimal(name, { precision: 18, scale: 2 })
            : c.string(name, { length: field.maxLength ?? 255 })
        ).nullable();
      c.primary('id', { name: `pk_${line.collection}` });
      c.index(['documentId'], { name: `ix_${line.collection}_document` });
      for (const name of line.unique ?? [])
        c.unique(['documentId', name], {
          name: `uq_${line.collection}_${name}`,
        });
      // Every filterable line field, led by itself, as `.agents/rules/documents.md` asks of a real migration.
      for (const [name, field] of Object.entries(line.fields))
        if (field.filterable || field.type === 'catalog')
          c.index([name, 'documentId'], {
            name: `ix_${line.collection}_${name}`,
          });
    });
  await database.builder().createCollection(definition.collection, (c) => {
    c.string('id', { length: 64 }).notNull();
    if (definition.kind === 'document') {
      c.string('number', { length: 64 }).nullable();
      c.string('numberingSeriesId', { length: 64 }).nullable();
      c.string('referenceNo', { length: 100 }).nullable();
      c.string('unitId', { length: 64 }).nullable();
      c.string('status', { length: 32 }).notNull().defaultTo('draft');
      // `|id|id|` lists: a data scope accepts plain conditions on own columns only.
      c.text('scopeUsers').nullable();
      c.text('scopeUnits').nullable();
      c.text('viewerUsers').nullable();
      c.text('approverUsers').nullable();
      c.text('workUnits').nullable();
      c.string('paramVersionId', { length: 64 }).nullable();
      c.integer('lifecycleVersion').nullable();
      // The process (phase 8, .agents/rules/process.md): when the status changed, the definition it runs, and the
      // progress of each part.
      c.datetimeTz('statusChangedAt').nullable();
      c.string('processDefinition', { length: 100 }).nullable();
      for (const column of progressColumns(definition))
        c.decimal(column, { precision: 7, scale: 2 }).nullable();
    } else {
      c.string('code', { length: 100 }).nullable();
      c.boolean('active').notNull().defaultTo(true);
    }
    c.string('ownerId', { length: 64 }).nullable();
    c.string('createdById', { length: 64 }).nullable();
    c.string('updatedById', { length: 64 }).nullable();
    // What the search box compares with (server/documents/search.ts); a Postgres migration adds a trigram GIN on it.
    c.text('searchText').nullable();
    for (const [name, field] of Object.entries(definition.fields)) {
      const column =
        field.type === 'string' ||
        field.type === 'catalog' ||
        field.type === 'choice'
          ? c.string(name, { length: field.maxLength ?? 255 })
          : field.type === 'text'
            ? c.text(name)
            : field.type === 'integer'
              ? c.integer(name)
              : field.type === 'decimal'
                ? c.decimal(name, { precision: 18, scale: 2 })
                : field.type === 'boolean'
                  ? c.boolean(name)
                  : field.type === 'date'
                    ? c.date(name)
                    : c.datetime(name);
      column.nullable();
    }
    c.datetime('createdAt').notNull();
    c.datetime('updatedAt').notNull();
    // The relation a catalog column sorts through; the target is named by the caller's `collectionOf`.
    for (const [name, field] of Object.entries(definition.fields))
      if (field.type === 'catalog')
        c.belongsTo(catalogRelation(name), collectionOf(field.catalog!), {
          foreignKey: name,
          targetKey: 'id',
          constraints: false,
        });
    for (const line of definition.lines ?? [])
      c.hasMany(line.key, line.collection, {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    c.primary('id', { name: `pk_${definition.collection}` });
    // The list's default order, newest first then by id (perf-database.md 1c): one index read gives a page in order.
    c.index(['createdAt', 'id'], {
      name: `ix_${definition.collection}_created`,
    });
    // A catalog's code is unique: the last guard of numbering (.agents/rules/numbering.md), and its filter index.
    if (definition.kind === 'catalog')
      c.unique(['code'], { name: `uq_${definition.collection}_code` });
    // Every filterable column (build-plan.md, phase 6g); the test of documents-indexes checks the same rule.
    // A column naming a catalog record is indexed filterable or not: deleting that record looks it up.
    for (const name of new Set([
      ...filterableColumns(definition),
      ...Object.entries(definition.fields)
        .filter(([, field]) => field.type === 'catalog')
        .map(([name]) => name),
    ]))
      if (
        name !== 'createdAt' &&
        !(definition.kind === 'catalog' && name === 'code')
      )
        c.index([name], { name: `ix_${definition.collection}_${name}` });
  });
  await createTrigramIndexes(database, definition);
}

/** The collection of a catalog a fixture type's field names: a real catalog or another fake one. */
const collectionOf = (key: string): string => {
  const found = [...CATALOG_TYPES, ...FAKE_TYPES].find(
    (type) => type.key === key,
  );
  if (!found) throw new Error(`No collection is known for catalog ${key}.`);
  return found.collection;
};

const snake = (name: string) =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

/**
 * On PostgreSQL, the trigram GIN indexes a type's migration adds (.agents/rules/documents.md): `lower(column)` of each
 * free-text filterable field, on the document and its lines, and `search_text`. The operator class is named with the
 * schema of `pg_trgm`, which an isolated test schema does not have on its search path.
 */
async function createTrigramIndexes(
  database: DatabaseManager,
  definition: DocumentTypeDefinition,
): Promise<void> {
  const connection = database.connection();
  if (connection.dialect !== 'postgres') return;
  const knex = await connection.client<Knex>();
  await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  const found = await knex.raw<{ rows: { schema: string }[] }>(
    "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
  );
  const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
  const freeText = (fields: DocumentTypeDefinition['fields']) =>
    Object.entries(fields)
      .filter(
        ([, field]) =>
          field.filterable &&
          !field.ref &&
          (field.type === 'string' || field.type === 'text'),
      )
      .map(([name]) => name);
  // The builder's physical names (a line table's need not be the plain snake case of its collection).
  const tableOf = async (collection: string) =>
    (await connection.collections.getPhysical(collection))?.tableName ??
    snake(collection);
  const table = await tableOf(definition.collection);
  for (const name of freeText(definition.fields))
    await knex.raw(
      `CREATE INDEX IF NOT EXISTS ix_${table}_${snake(name)}_trgm ON ?? USING gin (lower(??) ${ops})`,
      [table, snake(name)],
    );
  await knex.raw(
    `CREATE INDEX IF NOT EXISTS ix_${table}_search_text ON ?? USING gin (search_text ${ops})`,
    [table],
  );
  for (const line of definition.lines ?? []) {
    const lineTable = await tableOf(line.collection);
    for (const name of freeText(line.fields))
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ix_${lineTable}_${snake(name)}_trgm ON ?? USING gin (lower(??) ${ops})`,
        [lineTable, snake(name)],
      );
  }
}

/** The progress column of every part of every process version the type declares. */
export function progressColumns(definition: DocumentTypeDefinition): string[] {
  const process = definition.process;
  return [
    ...new Set(
      [process, ...(process?.previous ?? [])].flatMap((version) =>
        (version?.execution?.parts ?? []).map((part) =>
          progressColumnOf(part.key),
        ),
      ),
    ),
  ];
}

/**
 * The follow-up action of B (on Đã duyệt): it fails `failures` times and then succeeds, so a test sees the retries,
 * the failed run in the run history and "Chạy lại".
 */
export const followUpProbe = {
  failures: 0,
  calls: [] as { id: string; attempt: number; key: string }[],
  reset(failures = 0): void {
    this.failures = failures;
    this.calls = [];
  },
  run(context: FollowUpContext): { delivered: true } {
    this.calls.push({
      id: String(context.record.id),
      attempt: context.attempt,
      key: context.idempotencyKey,
    });
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error('The probe failed on purpose.');
    }
    return { delivered: true };
  },
};

/** The columns a type's list filters on: the common ones and the business fields declared filterable. */
export function filterableColumns(
  definition: DocumentTypeDefinition,
): string[] {
  return [
    ...(definition.kind === 'document'
      ? [...DOCUMENT_FILTERABLE, ...progressColumns(definition)]
      : CATALOG_FILTERABLE),
    ...Object.entries(definition.fields)
      .filter(([, field]) => field.filterable)
      .map(([name]) => name),
  ];
}

export const FAKE_TYPES: readonly DocumentTypeDefinition[] = [
  {
    key: 'A',
    collection: 'testDocA',
    kind: 'document',
    title: 'tests.docs.A',
    subsystem: 'test',
    fields: {
      title: {
        type: 'string',
        title: 'tests.fields.title',
        required: true,
        filterable: true,
        searchable: true,
      },
      amount: {
        type: 'decimal',
        title: 'tests.fields.amount',
        filterable: true,
      },
      price: { type: 'decimal', title: 'tests.fields.price' },
      note: { type: 'text', title: 'tests.fields.note', searchable: true },
      reviewerId: {
        type: 'string',
        title: 'tests.fields.reviewer',
        maxLength: 64,
        ref: 'user',
        filterable: true,
      },
    },
    lines: [
      {
        key: 'items',
        collection: 'testDocALines',
        title: 'tests.lines.items',
        fields: {
          product: {
            type: 'string',
            title: 'tests.fields.product',
            filterable: true,
          },
          qty: { type: 'integer', title: 'tests.fields.qty', filterable: true },
          remark: { type: 'string', title: 'tests.fields.remark' },
        },
      },
    ],
    fieldGroups: [
      {
        key: 'N1',
        title: 'tests.groups.N1',
        fields: ['amount', 'price'],
        highRisk: true,
      },
    ],
    actions: [{ name: 'pause', title: 'tests.actions.pause' }],
    // A is done by Bs (phase 8): its lines' qty is what the Bs take, 5% past it when the parameter allows.
    process: {
      execution: {
        parts: [
          // Work assignment (phase 10): an approved A makes the work "Lập B", which a dispatcher may split by lines.
          {
            key: 'b',
            type: 'B',
            title: 'tests.parts.b',
            overrun: 'overrunB',
            work: { splitLines: true },
          },
        ],
      },
      parameters: {
        overrunB: {
          type: 'percent',
          title: 'tests.parameters.overrunB',
          default: 0,
        },
      },
    },
  },
  {
    key: 'B',
    collection: 'testDocB',
    kind: 'document',
    title: 'tests.docs.B',
    subsystem: 'test',
    fields: {
      title: { type: 'string', title: 'tests.fields.title', required: true },
      qty: { type: 'integer', title: 'tests.fields.qty' },
    },
    lines: [
      {
        key: 'items',
        collection: 'testDocBLines',
        title: 'tests.lines.items',
        fields: {
          product: { type: 'string', title: 'tests.fields.product' },
          qty: { type: 'integer', title: 'tests.fields.qty' },
        },
      },
    ],
    sources: ['A'],
    process: {
      from: {
        A: {
          fields: { title: 'title' },
          lines: {
            line: 'items',
            from: 'items',
            fields: { product: 'product' },
            quantity: { from: 'qty', to: 'qty' },
          },
        },
      },
      // B is done when a C counts (no quantity: a part by count).
      execution: {
        parts: [{ key: 'c', type: 'C', title: 'tests.parts.c', work: {} }],
      },
      followUps: [
        {
          name: 'notify',
          on: 'approved',
          title: 'tests.followUps.notify',
          retry: { attempts: 3, backoffMs: 20, factor: 1 },
          timeoutMs: 5000,
          run: (context) => followUpProbe.run(context),
        },
      ],
    },
  },
  {
    key: 'C',
    collection: 'testDocC',
    kind: 'document',
    title: 'tests.docs.C',
    subsystem: 'test',
    fields: {
      title: { type: 'string', title: 'tests.fields.title', required: true },
    },
    sources: ['B'],
  },
  {
    key: 'D',
    collection: 'testDocD',
    kind: 'document',
    title: 'tests.docs.D',
    subsystem: 'test',
    fields: {
      title: { type: 'string', title: 'tests.fields.title', required: true },
    },
    sources: ['C'],
  },
  {
    key: 'X',
    collection: 'testCatalogX',
    kind: 'catalog',
    title: 'tests.docs.X',
    subsystem: 'test',
    // A declared tone, different from the subsystem's (global-search.test.ts).
    tone: 'violet',
    fields: {
      name: {
        type: 'string',
        title: 'tests.fields.name',
        required: true,
        filterable: true,
        searchable: true,
      },
      phone: { type: 'string', title: 'tests.fields.phone', filterable: true },
    },
    fieldGroups: [{ key: 'N2', title: 'tests.groups.N2', fields: ['phone'] }],
  },
];

/** Creates the tables and registers the fake types on a running application. */
export async function registerFakeTypes(
  app: Application,
  database: DatabaseManager,
): Promise<DocumentType[]> {
  const registry = app.container.resolve(documentRegistryToken);
  const types: DocumentType[] = [];
  for (const definition of FAKE_TYPES) {
    await createDocumentTable(database, definition);
    const type = defineDocumentType(definition);
    registry.add(type);
    types.push(type);
  }
  return types;
}

/**
 * Every right over these types, for the grants of a role administrator who hands them out in a test: nobody gives a
 * right they do not hold (server/permissions/escalation.ts).
 */
export function everyTypeGrant(types: readonly DocumentType[]) {
  return types.map((type) => ({
    resource: { type: 'composite', id: type.compositeId },
    actions: type.actionNames.map((action) => ({
      action,
      policy: {
        type: 'composite',
        scopes:
          action === 'create' ? {} : { [RECORDS_SCOPE]: DATA_SCOPES.all },
      },
    })),
  }));
}

/** Moves a document to a status by hand, in its table and in the registry, without its process (setup only). */
export async function setStatus(
  connection: DatabaseConnection,
  type: DocumentTypeDefinition,
  id: string,
  status: string,
): Promise<void> {
  await connection.query
    .updateTable(type.collection)
    .set({ status })
    .where('id', '=', id)
    .execute();
  await connection.query
    .updateTable('docRegistry')
    .set({ status })
    .where('key', '=', `${type.key}:${id}`)
    .execute();
}

/** Stands in for phases 9 and 10: the automatic view sources of one document. */
export async function setAutomatic(
  connection: DatabaseConnection,
  type: DocumentTypeDefinition,
  id: string,
  values: {
    approverUsers?: string[];
    viewerUsers?: string[];
    workUnits?: string[];
  },
): Promise<void> {
  const set: Record<string, string> = {};
  for (const [name, ids] of Object.entries(values))
    set[name] = ids.length ? `|${ids.join('|')}|` : '';
  await connection.query
    .updateTable(type.collection)
    .set(set)
    .where('id', '=', id)
    .execute();
}
