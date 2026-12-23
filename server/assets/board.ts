/**
 * The overview of Tài sản on the short screens (de-bai-tong-quan.md, "Tài sản"): the cards in service grouped by their
 * place, the cards and the movements not yet confirmed. Each list is read as the person reads it (view scope, field
 * groups); a list they may not see is left out.
 */
import type { DatabaseConnection } from '@nocobase/db';

import type {
  DocumentCaller,
  DocumentService,
} from '../documents/service.js';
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
  }[];
  readonly holders: readonly string[];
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
}

export interface AssetsBoard {
  /** Absent: the person may not see cards. */
  readonly inService?: { readonly assets: number; readonly places: number };
  readonly drafts?: number;
  readonly movements?: number;
  readonly open: AssetsStep;
  readonly places: readonly AssetsPlace[];
  readonly rows: readonly AssetsPaper[];
}

const ROWS = 5;
const PAGE = 200;
/** A workshop's equipment is hundreds of cards; past this the grouping counts the first ones only. */
const PAGES = 10;
const GONE = new Set(['sold', 'scrapped', 'capitalized']);

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

const day = (value: unknown): string | null =>
  value instanceof Date
    ? value.toISOString().slice(0, 10)
    : text(value).slice(0, 10) || null;

const unlessDenied = async <T>(read: () => Promise<T>): Promise<T | undefined> => {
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

export async function assetsBoard(
  deps: {
    readonly documents: DocumentService;
    readonly connection: DatabaseConnection;
  },
  caller: DocumentCaller,
  step: AssetsStep | undefined,
): Promise<AssetsBoard | null> {
  const { documents, connection } = deps;
  const cards = await unlessDenied(async () => {
    const found: Row[] = [];
    for (let page = 0; page < PAGES; page += 1) {
      const read = await documents.list(caller, 'asset', {
        filter: [{ field: 'status', op: 'eq', value: 'approved' }],
        sort: ['createdAt'],
        limit: PAGE,
        offset: page * PAGE,
      });
      found.push(...(read.items as Row[]));
      if (read.items.length < PAGE) break;
    }
    return found.filter((card) => !GONE.has(text(card.assetStatus)));
  });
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
  const movements = await paper('assetMovement', 'transactionDate');
  if (!cards && !drafts && !movements) return null;

  const open: AssetsStep =
    step ?? (cards ? 'places' : drafts ? 'drafts' : 'movements');

  const groups = new Map<string, Row[]>();
  for (const card of cards ?? []) {
    const key = text(card.location);
    const group = groups.get(key);
    if (group) group.push(card);
    else groups.set(key, [card]);
  }
  // The most machines first; the cards with no place last.
  const top = [...groups]
    .sort(
      ([a, x], [b, y]) =>
        Number(!a) - Number(!b) || y.length - x.length || a.localeCompare(b),
    )
    .slice(0, ROWS);

  // A movement's cards are on its lines, which come with the record.
  const moves =
    open === 'movements'
      ? await Promise.all(
          (movements?.items ?? []).map(
            (item) =>
              documents.get(
                caller,
                'assetMovement',
                String((item as Row).id),
              ) as Promise<Row & { lines?: { assets?: Row[] } }>,
          ),
        )
      : [];
  const drawn = open === 'drafts' ? ((drafts?.items ?? []) as Row[]) : [];

  const places = await namesOf(connection, 'locations', [
    ...top.map(([id]) => id),
    ...drawn.map((row) => text(row.location)),
    ...moves.flatMap((move) =>
      (move.lines?.assets ?? []).map((line) =>
        text(line.targetLocation || line.sourceLocation),
      ),
    ),
  ]);
  const people = await namesOf(connection, 'users', [
    ...top.flatMap(([, group]) => group.map((card) => text(card.custodian))),
    ...drawn.map((row) => text(row.custodian)),
    ...moves.flatMap((move) =>
      (move.lines?.assets ?? []).map((line) =>
        text(line.toEmployee || line.fromEmployee),
      ),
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
        }))
      : moves.map((move) => {
          const lines = move.lines?.assets ?? [];
          const first = lines[0] ?? {};
          return {
            id: String(move.id),
            number: text(move.number),
            date: day(move.transactionDate),
            name: text(first.assetName),
            more: Math.max(lines.length - 1, 0),
            place:
              places.get(
                text(first.targetLocation || first.sourceLocation),
              ) ?? null,
            holder:
              people.get(text(first.toEmployee || first.fromEmployee)) ?? null,
          };
        });

  return {
    ...(cards
      ? {
          inService: {
            assets: cards.length,
            places: [...groups.keys()].filter(Boolean).length,
          },
        }
      : {}),
    ...(drafts ? { drafts: drafts.total ?? 0 } : {}),
    ...(movements ? { movements: movements.total ?? 0 } : {}),
    open,
    places:
      open === 'places'
        ? top.map(([id, group]) => {
            const holders = [
              ...new Set(
                group
                  .map((card) => people.get(text(card.custodian)) ?? '')
                  .filter(Boolean),
              ),
            ];
            return {
              id,
              name: places.get(id) ?? null,
              count: group.length,
              assets: group.slice(0, 4).map((card) => ({
                id: String(card.id),
                name: text(card.assetName),
                image: text(card.image) || null,
              })),
              holders: holders.slice(0, 2),
              moreHolders: Math.max(holders.length - 2, 0),
            };
          })
        : [],
    rows: open === 'places' ? [] : rows,
  };
}
