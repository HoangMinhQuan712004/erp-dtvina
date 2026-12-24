/**
 * The tab "Điều chuyển" of a card: each movement with where the card was and went, and who held it before and after.
 * The list of a document type carries no lines, so the card's own lines are read here. The card and the movements are
 * read by the view scope of the person.
 */
import type { DatabaseConnection } from '@nocobase/db';

import {
  ASSET_MOVEMENT_ITEMS,
  ASSET_MOVEMENT_ITEMS_COLLECTION,
} from '../accounting/asset-types.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';

type Row = Record<string, unknown>;

export interface CardMove {
  readonly id: string;
  readonly number: string | null;
  readonly purpose: string | null;
  readonly transactionDate: string | null;
  readonly status: string;
  readonly fromPlace: string | null;
  readonly toPlace: string | null;
  readonly fromHolder: string | null;
  readonly toHolder: string | null;
}

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

async function names(
  connection: DatabaseConnection,
  table: 'locations' | 'users',
  ids: readonly string[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter(Boolean))];
  if (!wanted.length) return new Map();
  const rows = await connection.query
    .selectFrom(table)
    .selectAll()
    .where('id', 'in', wanted)
    .execute<Row>();
  return new Map(
    rows.map((row) => [
      String(row.id),
      text(row.nickname) || text(row.name) || text(row.username),
    ]),
  );
}

export async function cardMoves(
  deps: {
    readonly documents: DocumentService;
    readonly connection: DatabaseConnection;
  },
  caller: DocumentCaller,
  assetId: string,
): Promise<CardMove[]> {
  const { documents, connection } = deps;
  // Refuses a card the person may not open.
  await documents.get(caller, 'asset', assetId);
  const found = await documents.list(caller, 'assetMovement', {
    filter: [{ field: 'assets.asset', op: 'eq', value: assetId }],
    sort: ['-transactionDate'],
    includeCancelled: true,
    limit: 100,
  });
  const moves = found.items as Row[];
  if (!moves.length) return [];
  const lines = await connection.query
    .selectFrom(ASSET_MOVEMENT_ITEMS_COLLECTION)
    .selectAll()
    .where(
      'documentId',
      'in',
      moves.map((move) => String(move.id)),
    )
    .where('asset', '=', assetId)
    .execute<Row>();
  const lineOf = new Map(lines.map((line) => [String(line.documentId), line]));
  const places = await names(
    connection,
    'locations',
    lines.flatMap((line) => [
      text(line.sourceLocation),
      text(line.targetLocation),
    ]),
  );
  const people = await names(
    connection,
    'users',
    lines.flatMap((line) => [text(line.fromEmployee), text(line.toEmployee)]),
  );
  return moves.map((move) => {
    const line = lineOf.get(String(move.id)) ?? {};
    const at = move.transactionDate;
    return {
      id: String(move.id),
      number: text(move.number) || null,
      purpose: text(move.purpose) || null,
      transactionDate: at instanceof Date ? at.toISOString() : text(at) || null,
      status: text(move.status),
      fromPlace: places.get(text(line.sourceLocation)) ?? null,
      toPlace: places.get(text(line.targetLocation)) ?? null,
      fromHolder: people.get(text(line.fromEmployee)) ?? null,
      toHolder: people.get(text(line.toEmployee)) ?? null,
    };
  });
}

/** What a movement's card of the list says: the machines it moves and where from and to. */
export interface MovementCard {
  readonly id: string;
  readonly assets: readonly string[];
  /** The one place every line leaves or reaches; null when there is none, '' when the lines differ. */
  readonly from: string | null;
  readonly to: string | null;
}

/** The cards of the movements of one page of the list, read in one go and by the person's view scope. */
export async function movementCards(
  deps: {
    readonly documents: DocumentService;
    readonly connection: DatabaseConnection;
  },
  caller: DocumentCaller,
  ids: readonly string[],
): Promise<MovementCard[]> {
  const found = await deps.documents.getMany(caller, 'assetMovement', ids);
  const linesOf = (movement: (typeof found)[number]): readonly Row[] =>
    (movement.lines as Record<string, Row[]> | undefined)?.[
      ASSET_MOVEMENT_ITEMS
    ] ?? [];
  const places = await names(
    deps.connection,
    'locations',
    found.flatMap((movement) =>
      linesOf(movement).flatMap((line) => [
        text(line.sourceLocation),
        text(line.targetLocation),
      ]),
    ),
  );
  return found.map((movement) => {
    const lines = linesOf(movement);
    const common = (field: 'sourceLocation' | 'targetLocation') => {
      const set = [...new Set(lines.map((line) => text(line[field])))];
      return set.length > 1 ? '' : (places.get(set[0] ?? '') ?? null);
    };
    return {
      id: String(movement.id),
      assets: lines.map((line) => text(line.assetName)).filter(Boolean),
      from: common('sourceLocation'),
      to: common('targetLocation'),
    };
  });
}
