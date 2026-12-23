/**
 * The overview of Tài sản on the short screens (de-bai-tong-quan.md, "Tài sản"): the cards in service grouped by their
 * place, the cards and the movements not yet confirmed. Each list is read as the person reads it (view scope, field
 * groups); a list they may not see is left out.
 */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';

type Row = Record<string, unknown>;

export type AssetsStep = 'places' | 'drafts' | 'movements';

export interface AssetsPlace {
  readonly id: string;
  readonly name: string | null;
  readonly count: number;
  readonly assets: readonly {
    readonly id: string;
    readonly name: string;
    readonly image: string | null;
    /** The name of its category: which drawing stands in for a missing photo. */
    readonly kind: string;
  }[];
  readonly holders: readonly { readonly id: string; readonly name: string }[];
  readonly moreHolders: number;
}

export interface AssetsPaper {
  readonly id: string;
  readonly number: string;
  readonly date: string | null;
  readonly name: string;
  readonly more: number;
  readonly place: string | null;
  readonly holder: string | null;
  /** A card a purchase made: it waits to be put into use. */
  readonly bought?: boolean;
}

export interface AssetsBoard {
  /** Absent: the person may not see cards. */
  readonly inService?: { readonly assets: number; readonly places: number };
  readonly drafts?: number;
  /** Of them, the cards a goods receipt or a purchase invoice made. */
  readonly bought?: number;
  readonly movements?: number;
  readonly open: AssetsStep;
  readonly places: readonly AssetsPlace[];
  readonly rows: readonly AssetsPaper[];
}

const ROWS = 5;
const PAGE = 200;
/** Ids bound to one statement. */
const CHUNK = 500;
const GONE = ['sold', 'scrapped', 'capitalized'];

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

const day = (value: unknown): string | null =>
  value instanceof Date
    ? value.toISOString().slice(0, 10)
    : text(value).slice(0, 10) || null;

const unlessDenied = async <T>(
  read: () => Promise<T>,
): Promise<T | undefined> => {
  try {
    return await read();
  } catch (error) {
    if (
      error instanceof DocumentError &&
      (error.reason === 'ACTION_DENIED' || error.reason === 'FIELD_NOT_ALLOWED')
    )
      return undefined;
    throw error;
  }
};

async function namesOf(
  connection: DatabaseConnection,
  table: 'locations' | 'users' | 'assetCategories',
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
      text(row.nickname) ||
        text(row.name) ||
        text(row.username) ||
        text(row.assetCategoryName),
    ]),
  );
}

/**
 * The cards in service the person may view, counted by the database by place and holder, whatever their number. A person
 * who views every card needs no id list; one with a narrower scope has the ids read first, without the records.
 */
async function cardsInService(
  deps: {
    readonly documents: DocumentService;
    readonly connection: DatabaseConnection;
  },
  caller: DocumentCaller,
) {
  const { documents, connection } = deps;
  const scope = await documents.viewScope(caller, documents.type('asset'));
  if (scope === false) return undefined;
  let ids: string[] | undefined;
  if (scope !== true) {
    ids = [];
    for (let offset = 0; ; offset += PAGE) {
      const read = await documents.list(
        caller,
        'asset',
        {
          filter: [{ field: 'status', op: 'eq', value: 'approved' }],
          sort: ['createdAt'],
          limit: PAGE,
          offset,
        },
        { idsOnly: true },
      );
      ids.push(...read.items.map((item) => String(item.id)));
      if (read.items.length < PAGE) break;
    }
  }
  const knex = await connection.client<Knex>();
  const chunks: (string[] | undefined)[] = [];
  if (!ids) chunks.push(undefined);
  else
    for (let at = 0; at < ids.length; at += CHUNK)
      chunks.push(ids.slice(at, at + CHUNK));
  const inService = (part: string[] | undefined) => {
    const query = knex('assets')
      .where('status', 'approved')
      .where((inner) =>
        inner.whereNull('asset_status').orWhereNotIn('asset_status', GONE),
      );
    return part ? query.whereIn('id', part) : query;
  };
  const counts = new Map<string, Map<string, number>>();
  for (const part of chunks) {
    const rows = (await inService(part)
      .groupBy('location', 'custodian')
      .select('location', 'custodian')
      .count({ n: 'id' })) as Row[];
    for (const row of rows) {
      const place = text(row.location);
      const held = counts.get(place) ?? new Map<string, number>();
      const who = text(row.custodian);
      held.set(who, (held.get(who) ?? 0) + Number(row.n));
      counts.set(place, held);
    }
  }
  /** The oldest cards of a place: the four the overview draws. */
  const firstOf = async (place: string): Promise<Row[]> => {
    const found: Row[] = [];
    for (const part of chunks) {
      const query = inService(part);
      if (place) query.where('location', place);
      else query.whereNull('location');
      found.push(
        ...((await query
          .orderBy('created_at')
          .limit(4)
          .select(
            'id',
            'asset_name',
            'image',
            'asset_category',
            'created_at',
          )) as Row[]),
      );
    }
    return found
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .slice(0, 4);
  };
  return { counts, firstOf };
}

export async function assetsBoard(
  deps: {
    readonly documents: DocumentService;
    readonly connection: DatabaseConnection;
  },
  caller: DocumentCaller,
  step: AssetsStep | undefined,
): Promise<AssetsBoard | null> {
  const { documents, connection } = deps;
  const cards = await cardsInService(deps, caller);
  const paper = (type: string, sort: string) =>
    unlessDenied(() =>
      documents.list(caller, type, {
        filter: [{ field: 'status', op: 'eq', value: 'draft' }],
        sort: [sort],
        limit: ROWS,
        count: true,
      }),
    );
  const drafts = await paper('asset', 'createdAt');
  let bought = 0;
  if (drafts)
    for (const field of ['purchaseReceipt', 'purchaseInvoice']) {
      const read = await unlessDenied(() =>
        documents.list(caller, 'asset', {
          filter: [
            { field: 'status', op: 'eq', value: 'draft' },
            { field, op: 'notEmpty' },
          ],
          limit: 1,
          count: true,
        }),
      );
      bought += read?.total ?? 0;
    }
  const movements = await paper('assetMovement', 'transactionDate');
  if (!cards && !drafts && !movements) return null;

  const open: AssetsStep =
    step ?? (cards ? 'places' : drafts ? 'drafts' : 'movements');

  const totalOf = (held: Map<string, number>): number =>
    [...held.values()].reduce((sum, n) => sum + n, 0);
  const groups = [...(cards?.counts ?? [])];
  // The most machines first; the cards with no place last.
  const top = groups
    .sort(
      ([a, x], [b, y]) =>
        Number(!a) - Number(!b) ||
        totalOf(y) - totalOf(x) ||
        a.localeCompare(b),
    )
    .slice(0, ROWS);
  const drawnCards =
    open === 'places' && cards
      ? await Promise.all(top.map(([id]) => cards.firstOf(id)))
      : [];
  const kinds = await namesOf(
    connection,
    'assetCategories',
    drawnCards.flat().map((card) => text(card.asset_category)),
  );

  // A movement's cards are on its lines, which come with the record.
  const linesOf = (move: object): Row[] =>
    (move as { lines?: { assets?: Row[] } }).lines?.assets ?? [];
  const moves =
    open === 'movements'
      ? await Promise.all(
          (movements?.items ?? []).map((item) =>
            documents.get(caller, 'assetMovement', String(item.id)),
          ),
        )
      : [];
  const drawn = open === 'drafts' ? ((drafts?.items ?? []) as Row[]) : [];

  const places = await namesOf(connection, 'locations', [
    ...top.map(([id]) => id),
    ...drawn.map((row) => text(row.location)),
    ...moves.flatMap((move) =>
      linesOf(move).map((line) =>
        text(line.targetLocation || line.sourceLocation),
      ),
    ),
  ]);
  const people = await namesOf(connection, 'users', [
    ...top.flatMap(([, held]) => [...held.keys()]),
    ...drawn.map((row) => text(row.custodian)),
    ...moves.flatMap((move) =>
      linesOf(move).map((line) => text(line.toEmployee || line.fromEmployee)),
    ),
  ]);

  const rows: AssetsPaper[] =
    open === 'drafts'
      ? drawn.map((row) => ({
          id: String(row.id),
          number: text(row.number),
          date: day(row.createdAt),
          name: text(row.assetName),
          more: 0,
          place: places.get(text(row.location)) ?? null,
          holder: people.get(text(row.custodian)) ?? null,
          bought: Boolean(row.purchaseReceipt || row.purchaseInvoice),
        }))
      : moves.map((move) => {
          const lines = linesOf(move);
          const first = lines[0] ?? {};
          return {
            id: String(move.id),
            number: text(move.number),
            date: day(move.transactionDate),
            name: text(first.assetName),
            more: Math.max(lines.length - 1, 0),
            place:
              places.get(text(first.targetLocation || first.sourceLocation)) ??
              null,
            holder:
              people.get(text(first.toEmployee || first.fromEmployee)) ?? null,
          };
        });

  return {
    ...(cards
      ? {
          inService: {
            assets: groups.reduce((sum, [, held]) => sum + totalOf(held), 0),
            places: groups.filter(([id]) => id).length,
          },
        }
      : {}),
    ...(drafts ? { drafts: drafts.total ?? 0, bought } : {}),
    ...(movements ? { movements: movements.total ?? 0 } : {}),
    open,
    places:
      open === 'places'
        ? top.map(([id, held], index) => {
            // Those who hold the most cards of the place first.
            const holders = [...held]
              .filter(([who]) => people.has(who))
              .sort((a, b) => b[1] - a[1])
              .map(([who]) => ({ id: who, name: people.get(who)! }));
            return {
              id,
              name: places.get(id) ?? null,
              count: totalOf(held),
              assets: (drawnCards[index] ?? []).map((card) => ({
                id: String(card.id),
                name: text(card.asset_name),
                image: text(card.image) || null,
                kind: kinds.get(text(card.asset_category)) ?? '',
              })),
              holders: holders.slice(0, 2),
              moreHolders: Math.max(holders.length - 2, 0),
            };
          })
        : [],
    rows: open === 'places' ? [] : rows,
  };
}
