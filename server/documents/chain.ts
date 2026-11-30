import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import {
  docKey,
  MAX_CHAIN_DEPTH,
  parseDocKey,
  toTokens,
  type DocumentRegistry,
} from './registry.js';

/**
 * The chain of a document (data-scope.md, "Chuỗi của một chứng từ"): straight up to the roots and straight down to the
 * ends, never sideways. The closure table answers both directions with one indexed lookup each, and the scope lists
 * on every document (`scopeUsers`, `scopeUnits`) are the creators, owners and units of its chain, so a data scope
 * filters on the document's own columns (the authorization plugin's record access cannot traverse relations). The
 * registry keeps the same lists as JSON arrays to tell which documents changed.
 */

export const CHAIN_TABLES = {
  registry: 'docRegistry',
  links: 'docLinks',
  closure: 'docChainClosure',
} as const;

/** IN lists stay below every dialect's bind limit. */
const BATCH = 500;

export class ChainError extends Error {
  constructor(
    readonly reason: 'CHAIN_TOO_DEEP' | 'SOURCE_NOT_FOUND' | 'HAS_DESCENDANTS',
    message: string,
  ) {
    super(message);
    this.name = 'ChainError';
  }
}

export interface RegistryEntry {
  readonly key: string;
  readonly type: string;
  readonly recordId: string;
  readonly number: string | null;
  readonly status: string | null;
  readonly unitId: string | null;
  readonly ownerId: string | null;
  readonly createdById: string | null;
  readonly scopeUserIds: readonly string[];
  readonly scopeUnitIds: readonly string[];
  /** Frappe's `amended_from`: the key of the cancelled document this one amends; unique, so one document is amended once. */
  readonly amendedFrom?: string | null;
}

function chunks<T>(items: readonly T[]): T[][] {
  const result: T[][] = [];
  for (let at = 0; at < items.length; at += BATCH)
    result.push(items.slice(at, at + BATCH));
  return result;
}

function strings(value: unknown): string[] {
  const parsed: unknown =
    typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
  return Array.isArray(parsed)
    ? parsed.filter((item): item is string => typeof item === 'string')
    : [];
}

const text = (value: unknown) =>
  typeof value === 'string' && value ? value : null;

function entry(row: Record<string, unknown>): RegistryEntry {
  return {
    key: String(row.key),
    type: String(row.type),
    recordId: String(row.recordId),
    number: text(row.number),
    status: text(row.status),
    unitId: text(row.unitId),
    ownerId: text(row.ownerId),
    createdById: text(row.createdById),
    scopeUserIds: strings(row.scopeUserIds),
    scopeUnitIds: strings(row.scopeUnitIds),
  };
}

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((item, index) => item === b[index]);

/** One link of a document to a source: the document itself (no line), or one of its lines to a source line. */
export interface ChainLinkInput {
  readonly key: string;
  readonly lineId?: string;
  readonly targetLineId?: string;
  readonly quantity?: number;
}

export class DocumentChain {
  constructor(private readonly registry: DocumentRegistry) {}

  async entries(
    tx: DatabaseConnection,
    keys: readonly string[],
  ): Promise<Map<string, RegistryEntry>> {
    const found = new Map<string, RegistryEntry>();
    for (const batch of chunks([...new Set(keys)])) {
      const rows = await tx.query
        .selectFrom(CHAIN_TABLES.registry)
        .selectAll()
        .where('key', 'in', batch)
        .execute<Record<string, unknown>>();
      for (const row of rows) {
        const item = entry(row);
        found.set(item.key, item);
      }
    }
    return found;
  }

  /** Every document above `keys`, with the shortest depth from any of them. */
  async ancestors(
    tx: DatabaseConnection,
    keys: readonly string[],
  ): Promise<{ ancestorKey: string; descendantKey: string; depth: number }[]> {
    const rows: {
      ancestorKey: string;
      descendantKey: string;
      depth: number;
    }[] = [];
    for (const batch of chunks(keys))
      rows.push(
        ...(
          await tx.query
            .selectFrom(CHAIN_TABLES.closure)
            .select(['ancestorKey', 'descendantKey', 'depth'])
            .where('descendantKey', 'in', batch)
            .execute<Record<string, unknown>>()
        ).map((row) => ({
          ancestorKey: String(row.ancestorKey),
          descendantKey: String(row.descendantKey),
          depth: Number(row.depth),
        })),
      );
    return rows;
  }

  async descendants(
    tx: DatabaseConnection,
    keys: readonly string[],
  ): Promise<{ ancestorKey: string; descendantKey: string; depth: number }[]> {
    const rows: {
      ancestorKey: string;
      descendantKey: string;
      depth: number;
    }[] = [];
    for (const batch of chunks(keys))
      rows.push(
        ...(
          await tx.query
            .selectFrom(CHAIN_TABLES.closure)
            .select(['ancestorKey', 'descendantKey', 'depth'])
            .where('ancestorKey', 'in', batch)
            .execute<Record<string, unknown>>()
        ).map((row) => ({
          ancestorKey: String(row.ancestorKey),
          descendantKey: String(row.descendantKey),
          depth: Number(row.depth),
        })),
      );
    return rows;
  }

  /** Inserts the registry row of a new record, with its own people and unit as its first scope. */
  async register(
    tx: DatabaseConnection,
    input: Omit<RegistryEntry, 'key' | 'scopeUserIds' | 'scopeUnitIds'>,
  ): Promise<RegistryEntry> {
    const item: RegistryEntry = {
      ...input,
      key: docKey(input.type, input.recordId),
      scopeUserIds: ownUsers(input),
      scopeUnitIds: input.unitId ? [input.unitId] : [],
    };
    await tx.query
      .insertInto(CHAIN_TABLES.registry)
      .values({ ...item, createdAt: new Date() })
      .execute();
    return item;
  }

  /** Changes the registry's copy of a record's own fields; the caller recomputes when people or unit changed. */
  async touch(
    tx: DatabaseConnection,
    key: string,
    values: Partial<
      Pick<RegistryEntry, 'number' | 'status' | 'unitId' | 'ownerId'>
    >,
  ): Promise<void> {
    if (!Object.keys(values).length) return;
    await tx.query
      .updateTable(CHAIN_TABLES.registry)
      .set(values)
      .where('key', '=', key)
      .execute();
  }

  /**
   * Links a new document below its sources: one closure row to each source and to each of their ancestors. The new
   * document has no descendants yet, so no other pair changes and no cycle can form.
   */
  async link(
    tx: DatabaseConnection,
    targetKey: string,
    sources: readonly ChainLinkInput[],
  ): Promise<string[]> {
    if (!sources.length) return [];
    const sourceKeys = [...new Set(sources.map((source) => source.key))];
    const depthTo = new Map<string, number>(sourceKeys.map((key) => [key, 1]));
    for (const row of await this.ancestors(tx, sourceKeys))
      depthTo.set(
        row.ancestorKey,
        Math.min(depthTo.get(row.ancestorKey) ?? Infinity, row.depth + 1),
      );
    const deepest = Math.max(...depthTo.values());
    if (deepest > MAX_CHAIN_DEPTH)
      throw new ChainError(
        'CHAIN_TOO_DEEP',
        `A chain may be at most ${MAX_CHAIN_DEPTH} documents deep.`,
      );
    const closure = [...depthTo].map(([ancestorKey, depth]) => ({
      ancestorKey,
      descendantKey: targetKey,
      depth,
    }));
    for (const batch of chunks(closure))
      await tx.query.insertInto(CHAIN_TABLES.closure).values(batch).execute();
    await this.insertLinks(tx, targetKey, sources);
    return [...depthTo.keys()];
  }

  private async insertLinks(
    tx: DatabaseConnection,
    targetKey: string,
    sources: readonly ChainLinkInput[],
  ): Promise<void> {
    const now = new Date();
    for (const batch of chunks(sources))
      await tx.query
        .insertInto(CHAIN_TABLES.links)
        .values(
          batch.map((source) => ({
            id: randomUUID(),
            sourceKey: source.key,
            targetKey,
            sourceLineId: source.lineId ?? null,
            targetLineId: source.targetLineId ?? null,
            quantity: source.quantity ?? null,
            createdAt: now,
          })),
        )
        .execute();
  }

  /**
   * Replaces the line links of a document whose lines were edited (phase 8): the document's own links to its sources
   * and the closure stay, only the lines and quantities they carry change.
   */
  async relinkLines(
    tx: DatabaseConnection,
    targetKey: string,
    lines: readonly ChainLinkInput[],
  ): Promise<void> {
    await tx.query
      .deleteFrom(CHAIN_TABLES.links)
      .where('targetKey', '=', targetKey)
      .where('sourceLineId', 'is not', null)
      .execute();
    if (lines.length) await this.insertLinks(tx, targetKey, lines);
  }

  /**
   * Takes a deleted document out of every chain. Only a document with nothing below it can go: a draft never has
   * documents below (they are created from approved sources), and anything else is cancelled, not deleted.
   */
  async unlink(tx: DatabaseConnection, key: string): Promise<string[]> {
    if ((await this.descendants(tx, [key])).length)
      throw new ChainError(
        'HAS_DESCENDANTS',
        'A document with documents below it cannot be deleted.',
      );
    const above = (await this.ancestors(tx, [key])).map(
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
    await tx.query
      .deleteFrom(CHAIN_TABLES.registry)
      .where('key', '=', key)
      .execute();
    return above;
  }

  /** The keys whose scope arrays a change of `key`'s people or unit can change: its whole chain and itself. */
  async chainOf(tx: DatabaseConnection, key: string): Promise<string[]> {
    // One transaction is one connection: queries on it run in turn.
    const up = await this.ancestors(tx, [key]);
    const down = await this.descendants(tx, [key]);
    return [
      key,
      ...up.map((row) => row.ancestorKey),
      ...down.map((row) => row.descendantKey),
    ];
  }

  /**
   * Recomputes the scope arrays of `keys` from their chains and writes the ones that changed, to the registry and to
   * the document table. Reads: closure up, closure down, the registry rows of every chain member; then one write pair
   * per changed document. Returns the number of documents written.
   */
  async recompute(
    tx: DatabaseConnection,
    keys: readonly string[],
  ): Promise<number> {
    const targets = [...new Set(keys)];
    if (!targets.length) return 0;
    const chain = new Map<string, Set<string>>(
      targets.map((key) => [key, new Set([key])]),
    );
    const up = await this.ancestors(tx, targets);
    const down = await this.descendants(tx, targets);
    for (const row of up) chain.get(row.descendantKey)?.add(row.ancestorKey);
    for (const row of down) chain.get(row.ancestorKey)?.add(row.descendantKey);
    const members = await this.entries(
      tx,
      [...chain.values()].flatMap((set) => [...set]),
    );
    let written = 0;
    for (const key of targets) {
      const current = members.get(key);
      if (!current) continue;
      const users = new Set<string>();
      const units = new Set<string>();
      for (const member of chain.get(key) ?? []) {
        const item = members.get(member);
        if (!item) continue;
        for (const user of ownUsers(item)) users.add(user);
        if (item.unitId) units.add(item.unitId);
      }
      const scopeUserIds = [...users].sort();
      const scopeUnitIds = [...units].sort();
      if (
        sameSet(scopeUserIds, [...current.scopeUserIds].sort()) &&
        sameSet(scopeUnitIds, [...current.scopeUnitIds].sort())
      )
        continue;
      const type = this.registry.get(current.type);
      if (!type) continue;
      await tx.query
        .updateTable(CHAIN_TABLES.registry)
        .set({ scopeUserIds, scopeUnitIds })
        .where('key', '=', key)
        .execute();
      await tx.query
        .updateTable(type.collection)
        .set({
          scopeUsers: toTokens(scopeUserIds),
          scopeUnits: toTokens(scopeUnitIds),
        })
        .where('id', '=', parseDocKey(key).id)
        .execute();
      written += 1;
    }
    return written;
  }
}

function ownUsers(item: {
  readonly createdById: string | null;
  readonly ownerId: string | null;
}): string[] {
  return [
    ...new Set(
      [item.createdById, item.ownerId].filter(
        (id): id is string => typeof id === 'string' && id.length > 0,
      ),
    ),
  ].sort();
}
