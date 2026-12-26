import type { DatabaseConnection } from '@nocobase/db';
import { buildFilter } from '@nocobase/repository-input';

import { CHAIN_TABLES, type DocumentChain } from '../documents/chain.js';
import { text } from '../accounting/records.js';
import { docKey, parseDocKey } from '../documents/registry.js';
import type { DocumentRuleContext } from '../documents/rules.js';
import type { DocumentService } from '../documents/service.js';
import { OPEN_REQUEST_STATES } from './request-links.js';
import { MATERIAL_REQUEST } from './request-types.js';
import { refuse, type Row } from './shared.js';

/** The states in which a document still takes lines from a request. */
const EDITABLE = new Set(['draft', 'returned']);

/** What takes lines from a request and keeps its links in step: the document, its head table and its line table. */
const TAKERS = {
  purchaseOrder: { head: 'purchaseOrders', lines: 'purchaseOrderItems' },
  stockEntry: { head: 'stockEntries', lines: 'stockEntryItems' },
} as const;

/**
 * "Lấy từ yêu cầu vật tư" on a saved draft order or stock entry: the chain follows the lines. A request a line now names is linked above
 * the order, one no line names any more is taken off. A new order gets the same links from its `sources`; without them
 * here the submit would clear the lines' request (`dropUnlinked`).
 *
 * A draft has nothing below it, so its closure rows are exactly its sources and theirs: they are written again whole.
 */
export async function syncRequestChain(
  { tx, caller }: DocumentRuleContext,
  deps: {
    readonly chain: DocumentChain;
    readonly documents: DocumentService;
  },
  id: string,
  type: keyof typeof TAKERS = 'purchaseOrder',
): Promise<void> {
  const header = await tx.query
    .selectFrom(TAKERS[type].head)
    .select(['status'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!EDITABLE.has(String(header?.status))) return;
  const key = docKey(type, id);
  const lines = await tx.query
    .selectFrom(TAKERS[type].lines)
    .select(['materialRequest'])
    .where('documentId', '=', id)
    .where('materialRequest', 'is not', null)
    .execute<Row>();
  const named = new Set(
    lines.map((row) => docKey(MATERIAL_REQUEST, String(row.materialRequest))),
  );
  const links = await tx.query
    .selectFrom(CHAIN_TABLES.links)
    .select(['sourceKey', 'sourceLineId', 'targetLineId', 'quantity'])
    .where('targetKey', '=', key)
    .execute<Row>();
  const isRequest = (source: string) =>
    parseDocKey(source).type === MATERIAL_REQUEST;
  const linked = new Set(
    links.map((row) => String(row.sourceKey)).filter(isRequest),
  );
  const added = [...named].filter((source) => !linked.has(source));
  const removed = [...linked].filter((source) => !named.has(source));
  if (!added.length && !removed.length) return;

  for (const source of added)
    await assertMayTake(tx, deps.documents, caller, parseDocKey(source).id);

  const before = (await deps.chain.ancestors(tx, [key])).map(
    (row) => row.ancestorKey,
  );
  await tx.query
    .deleteFrom(CHAIN_TABLES.closure)
    .where('descendantKey', '=', key)
    .execute();
  await tx.query
    .deleteFrom(CHAIN_TABLES.links)
    .where('targetKey', '=', key)
    .execute();
  const above = await deps.chain.link(tx, key, [
    ...links
      .filter((row) => !removed.includes(String(row.sourceKey)))
      .map((row) => ({
        key: String(row.sourceKey),
        ...(text(row.sourceLineId) ? { lineId: text(row.sourceLineId)! } : {}),
        ...(text(row.targetLineId)
          ? { targetLineId: text(row.targetLineId)! }
          : {}),
        ...(row.quantity === null || row.quantity === undefined
          ? {}
          : { quantity: Number(row.quantity) }),
      })),
    ...added.map((source) => ({ key: source })),
  ]);
  await deps.chain.recompute(tx, [key, ...before, ...above]);
}

/** What creating from a source asks too: the person may open the request and it is open. */
async function assertMayTake(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentRuleContext['caller'],
  id: string,
): Promise<void> {
  const type = documents.type(MATERIAL_REQUEST);
  const scope = await documents.viewScope(caller, type);
  const record =
    scope === false
      ? undefined
      : ((await tx
          .repository(type.collection)
          .withPolicy({
            read: { scope, fields: ['id', 'status'] },
            create: false,
            update: false,
            delete: false,
          })
          .findOne({
            filter: buildFilter((f) => f.string('id').eq(id)),
          })) as Row | undefined);
  if (!record || !OPEN_REQUEST_STATES.includes(String(record.status)))
    refuse(
      'PURCHASING_MR_LINK',
      'A line names a material request that is not open to you.',
      'lines',
      { number: typeof record?.number === 'string' ? record.number : '' },
    );
}
