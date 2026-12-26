import { randomUUID } from 'node:crypto';

import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import { LifecycleError, type JsonObject } from '@nocobase/lifecycle';

import type { ChainLinkInput, DocumentChain } from '../documents/chain.js';
import {
  docKey,
  parseDocKey,
  type DocumentRegistry,
  type DocumentType,
} from '../documents/registry.js';
import {
  coerce,
  DocumentError,
  isBlank,
  type DocumentErrorReason,
  type DocumentLineInput,
  type DocumentLinesInput,
} from '../documents/values.js';
import { hiddenColumn } from '../features/hidden.js';
import type { HiddenFields } from '../features/manifest.js';
import type { ProcessCause, ProcessEngine } from './engine.js';
import { collectRuleLocations } from './rule-location.js';
import { directSources, round, type LockedEntry } from './progress.js';

/** One line as it is written: its id, its order and its values. */
export interface PreparedLine {
  readonly id: string;
  readonly sort: number;
  readonly values: Readonly<Record<string, unknown>>;
  readonly source?: DocumentLineInput['source'];
}

export interface PreparedLines {
  /** By line key; a line key absent from the input is absent here and left as it is. */
  readonly lines: Readonly<Record<string, readonly PreparedLine[]>>;
  /** The line links to the source lines, with their quantities. */
  readonly links: readonly ChainLinkInput[];
}

const MAX_LINES = 500;

/** A source line quantity check allows for rounding of decimals. */
const EPSILON = 1e-6;

/** The source line a stored line names (`lines.into`), when the document may take from it and it holds the same item. */
function namedSource(
  type: DocumentType,
  key: string,
  values: Readonly<Record<string, unknown>>,
  sources: readonly { readonly type: string; readonly id: string }[],
  room: readonly {
    readonly sourceKey: string;
    readonly lineId: string;
    readonly values: Readonly<Record<string, unknown>>;
  }[],
): DocumentLineInput['source'] {
  for (const [sourceType, from] of Object.entries(type.processModel.from)) {
    const into = from.lines?.line === key ? from.lines.into : undefined;
    if (!into) continue;
    const id = values[into.document];
    const lineId = values[into.line];
    if (typeof id !== 'string' || typeof lineId !== 'string' || !id || !lineId)
      continue;
    if (!sources.some((one) => one.type === sourceType && one.id === id))
      continue;
    const slot = room.find(
      (item) =>
        item.sourceKey === docKey(sourceType, id) && item.lineId === lineId,
    );
    const item = from.lines?.fields?.itemCode;
    if (slot && item && values.itemCode !== slot.values[item]) continue;
    return { type: sourceType, id, lineId };
  }
  return undefined;
}

/**
 * The parts of a document's write that the process owns (build-plan.md, phase 8): its lines and how much they take
 * from the source lines, the header fields copied from the sources, and the steps, with the lifecycle's refusals as
 * the document service's own. `DocumentService` calls it inside its transactions; its access checks stay there.
 */
export class DocumentProcess {
  constructor(
    private readonly database: DatabaseManager,
    private readonly registry: DocumentRegistry,
    private readonly chain: DocumentChain,
    private readonly engine: () => ProcessEngine | undefined,
  ) {}

  /** Locks the registry rows of `keys` for the rest of the transaction; see `lockEntries`. */
  async lockSources(
    tx: DatabaseConnection,
    keys: readonly string[],
  ): Promise<Map<string, LockedEntry>> {
    const engine = this.engine();
    return engine && keys.length ? engine.lock(tx, keys) : new Map();
  }

  /** The header values a document copies from its sources, read before its transaction. */
  async copiedHeader(
    type: DocumentType,
    sources: readonly { readonly type: string; readonly id: string }[],
  ): Promise<Record<string, unknown>> {
    const values: Record<string, unknown> = {};
    for (const source of sources) {
      const fields = type.processModel.from[source.type]?.fields;
      const sourceType = this.registry.get(source.type);
      if (!fields || !sourceType || !Object.keys(fields).length) continue;
      const row = await this.database
        .connection()
        .query.selectFrom(sourceType.collection)
        .select([...new Set(Object.values(fields))])
        .where('id', '=', source.id)
        .executeTakeFirst<Record<string, unknown>>();
      if (!row) continue;
      for (const [target, field] of Object.entries(fields))
        if (!(target in values)) values[target] = row[field] ?? null;
    }
    return values;
  }

  /**
   * Checks the lines of a document being created or edited, inside its transaction, after its sources were locked.
   * A line that takes from a source line names it; together the lines of this type may take what the source line
   * still has room for, past it only as far as the source's overrun parameter allows (process.md, "Cho phép vượt khi
   * lập B"). Without `input` on a new document created from sources, the lines are what remains of each source line.
   */
  async prepareLines(
    tx: DatabaseConnection,
    type: DocumentType,
    sources: readonly { readonly type: string; readonly id: string }[],
    input: DocumentLinesInput | undefined,
    options: { readonly creating: boolean; readonly exclude?: string },
  ): Promise<PreparedLines> {
    for (const key of Object.keys(input ?? {}))
      if (!type.lines.some((line) => line.key === key))
        throw new DocumentError(
          'FIELD_NOT_ALLOWED',
          `Unknown line table ${key}.`,
          `lines.${key}`,
        );
    const engine = this.engine();
    const room = engine
      ? await engine.room(tx, type, sources, options.exclude)
      : [];
    const tracked = new Map<string, string>();
    for (const source of sources) {
      const lines = type.processModel.from[source.type]?.lines;
      if (lines) tracked.set(source.type, lines.line);
    }
    let given: Record<string, readonly DocumentLineInput[]> = {
      ...(input ?? {}),
    };
    if (!input && options.creating && room.length) {
      // Default lines: what remains of every source line, its fields copied.
      const defaults: Record<string, DocumentLineInput[]> = {};
      for (const item of room) {
        if (item.remaining <= 0 || item.service) continue;
        const { type: sourceType, id } = parseDocKey(item.sourceKey);
        const lines = type.processModel.from[sourceType].lines!;
        const values: Record<string, unknown> = {};
        for (const [target, field] of Object.entries(lines.fields ?? {}))
          values[target] = item.values[field] ?? null;
        values[lines.quantity.to] = item.remaining;
        (defaults[lines.line] ??= []).push({
          values,
          source: { type: sourceType, id, lineId: item.lineId },
        });
      }
      given = defaults;
    }
    const prepared: Record<string, PreparedLine[]> = {};
    const taken = new Map<string, number>();
    const links: ChainLinkInput[] = [];
    for (const [key, rows] of Object.entries(given)) {
      const line = type.lines.find((item) => item.key === key)!;
      if (rows.length > MAX_LINES)
        throw new DocumentError(
          'INVALID_VALUE',
          `At most ${MAX_LINES} lines.`,
          `lines.${key}`,
        );
      prepared[key] = rows.map((row, index) => {
        const values: Record<string, unknown> = {};
        for (const [name, raw] of Object.entries(row.values ?? {})) {
          const field = line.fields[name];
          if (!field)
            throw new DocumentError(
              'FIELD_NOT_ALLOWED',
              `Unknown field ${name} of ${key}.`,
              `lines.${key}.${index}.${name}`,
            );
          values[name] = coerce(field, `lines.${key}.${index}.${name}`, raw);
        }
        for (const [name, field] of Object.entries(line.fields))
          if (
            field.default !== undefined &&
            (!(name in values) || values[name] === null)
          )
            values[name] = field.default;
        const id = randomUUID();
        // An edit sends a line back as it was read: the source it names is its source again, checked like one a create
        // names. A line whose item was changed is a new line, and takes from nothing.
        const source =
          row.source ??
          (options.creating
            ? undefined
            : namedSource(type, key, values, sources, room));
        for (const from of Object.values(type.processModel.from)) {
          const into = from.lines?.line === key ? from.lines.into : undefined;
          if (!into) continue;
          values[into.document] = source?.id ?? null;
          values[into.line] = source?.lineId ?? null;
        }
        if (source) {
          if (
            tracked.get(source.type) !== key ||
            !sources.some(
              (item) => item.type === source.type && item.id === source.id,
            )
          )
            throw new DocumentError(
              'LINE_NOT_ALLOWED',
              `Line ${index + 1} of ${key} names a source this document is not created from.`,
              `lines.${key}.${index}`,
            );
          const sourceKey = docKey(source.type, source.id);
          const quantityField =
            type.processModel.from[source.type].lines!.quantity.to;
          const quantity = Number(values[quantityField] ?? 0);
          if (!Number.isFinite(quantity) || quantity < 0)
            throw new DocumentError(
              'INVALID_VALUE',
              `${quantityField} cannot be negative.`,
              `lines.${key}.${index}.${quantityField}`,
            );
          const slot = room.find(
            (item) =>
              item.sourceKey === sourceKey && item.lineId === source.lineId,
          );
          if (!slot)
            throw new DocumentError(
              'LINE_NOT_ALLOWED',
              `Line ${index + 1} of ${key} names a line its source does not have.`,
              `lines.${key}.${index}`,
            );
          const total = round(
            (taken.get(`${sourceKey}|${source.lineId}`) ?? 0) + quantity,
          );
          if (total > slot.limit + EPSILON)
            throw new DocumentError(
              'QUANTITY_EXCEEDED',
              `Line ${index + 1} of ${key}: at most ${slot.limit} remains.`,
              `lines.${key}.${index}.${quantityField}`,
            );
          taken.set(`${sourceKey}|${source.lineId}`, total);
          links.push({
            key: sourceKey,
            lineId: source.lineId,
            targetLineId: id,
            quantity,
          });
        }
        return {
          id,
          sort: index,
          values,
          ...(source ? { source } : {}),
        };
      });
    }
    return { lines: prepared, links };
  }

  /**
   * The lines of a write without the columns the writer may not edit: the caller puts the stored values back
   * (`carryHidden`).
   */
  withoutLineFields(
    prepared: PreparedLines,
    hidden: HiddenFields,
  ): PreparedLines {
    return {
      ...prepared,
      lines: Object.fromEntries(
        Object.entries(prepared.lines).map(([key, rows]) => [
          key,
          rows.map((row) => ({
            ...row,
            values: Object.fromEntries(
              Object.entries(row.values).filter(
                ([name]) => !hiddenColumn(hidden, key, name),
              ),
            ),
          })),
        ]),
      ),
    };
  }

  /**
   * The lines of a write after a type's rules gave a line table its rows (`DocumentRules.lines`, `replaceLines`): each key in
   * `replaced` takes those rows, typed by the line's fields exactly as a client's rows are, in the order given. The links to
   * source lines are the write's own and stay as they were.
   */
  withReplacedLines(
    type: DocumentType,
    prepared: PreparedLines | undefined,
    replaced: ReadonlyMap<string, readonly Record<string, unknown>[]>,
  ): PreparedLines | undefined {
    if (!replaced.size) return prepared;
    const lines: Record<string, readonly PreparedLine[]> = {
      ...(prepared?.lines ?? {}),
    };
    for (const [key, rows] of replaced) {
      const line = type.lines.find((item) => item.key === key);
      if (!line)
        throw new DocumentError(
          'FIELD_NOT_ALLOWED',
          `Unknown line table ${key}.`,
          `lines.${key}`,
        );
      lines[key] = rows.map((row, index) => {
        const values: Record<string, unknown> = {};
        for (const [name, raw] of Object.entries(row)) {
          const field = line.fields[name];
          if (!field)
            throw new DocumentError(
              'FIELD_NOT_ALLOWED',
              `Unknown field ${name} of ${key}.`,
              `lines.${key}.${index}.${name}`,
            );
          values[name] = coerce(field, `lines.${key}.${index}.${name}`, raw);
        }
        for (const [name, field] of Object.entries(line.fields))
          if (
            field.default !== undefined &&
            (!(name in values) || values[name] === null)
          )
            values[name] = field.default;
        return { id: randomUUID(), sort: index, values };
      });
    }
    return { lines, links: prepared?.links ?? [] };
  }

  /**
   * What lines a client sent must hold before they are written: every required field, and no value repeated in a field
   * the line table declares unique. Not asked of a draft's proposed lines, which nobody has filled in yet.
   */
  assertLines(type: DocumentType, prepared: PreparedLines): void {
    for (const [key, rows] of Object.entries(prepared.lines)) {
      const line = type.lines.find((item) => item.key === key)!;
      for (const [name, field] of Object.entries(line.fields)) {
        const seen = new Set<string>();
        const unique = line.unique?.includes(name);
        rows.forEach((row, index) => {
          const value = row.values[name];
          const path = `lines.${key}.${index}.${name}`;
          if (isBlank(value)) {
            if (field.required)
              throw new DocumentError(
                'INVALID_VALUE',
                `${path} is required.`,
                path,
              );
            return;
          }
          if (!unique) return;
          // "1.50" and 1.5 are one number.
          const compared =
            field.type === 'integer' || field.type === 'decimal'
              ? String(Number(value))
              : JSON.stringify(value);
          if (seen.has(compared))
            throw new DocumentError(
              'DUPLICATE_LINE',
              `Line ${index + 1} of ${key} repeats the ${name} of a line above.`,
              path,
            );
          seen.add(compared);
        });
      }
    }
  }

  /**
   * Writes the prepared lines of a document; a line key present replaces all its rows. `creating`: the document was
   * inserted in this transaction, so it has no rows to remove yet.
   */
  async writeLines(
    tx: DatabaseConnection,
    type: DocumentType,
    documentId: string,
    prepared: PreparedLines,
    options: { readonly creating?: boolean } = {},
  ): Promise<void> {
    for (const [key, rows] of Object.entries(prepared.lines)) {
      const line = type.lines.find((item) => item.key === key)!;
      if (!options.creating)
        await tx.query
          .deleteFrom(line.collection)
          .where('documentId', '=', documentId)
          .execute();
      for (let at = 0; at < rows.length; at += 200)
        await tx.query
          .insertInto(line.collection)
          .values(
            rows.slice(at, at + 200).map((row) => ({
              ...row.values,
              id: row.id,
              documentId,
              sort: row.sort,
            })),
          )
          .execute();
    }
  }

  /** Every line of the documents `ids`, by document and line key, in their order. One statement per line table. */
  async readLines(
    connection: DatabaseConnection,
    type: DocumentType,
    ids: readonly string[],
  ): Promise<Map<string, Record<string, Record<string, unknown>[]>>> {
    const result = new Map<string, Record<string, Record<string, unknown>[]>>();
    if (!ids.length) return result;
    for (const line of type.lines) {
      const rows = await connection.query
        .selectFrom(line.collection)
        .select(['id', 'documentId', 'sort', ...Object.keys(line.fields)])
        .where('documentId', 'in', [...ids])
        .orderBy('documentId')
        .orderBy('sort')
        .orderBy('id')
        .execute<Record<string, unknown>>();
      for (const id of ids) {
        const own = result.get(id) ?? {};
        own[line.key] = [];
        result.set(id, own);
      }
      for (const row of rows) {
        const { documentId, ...rest } = row;
        result.get(String(documentId))![line.key].push(rest);
      }
    }
    return result;
  }

  /** Deletes every line of a deleted document. */
  async deleteLines(
    tx: DatabaseConnection,
    type: DocumentType,
    documentId: string,
  ): Promise<void> {
    for (const line of type.lines)
      await tx.query
        .deleteFrom(line.collection)
        .where('documentId', '=', documentId)
        .execute();
  }

  /** The documents a document was created from, as type and id. */
  async sourcesOf(
    tx: DatabaseConnection,
    type: DocumentType,
    id: string,
  ): Promise<{ type: string; id: string }[]> {
    return (await directSources(tx, docKey(type.key, id))).map(parseDocKey);
  }

  /** Brings the documents above up to date after a change below them; see `ProcessEngine.settle`. */
  async settle(
    tx: DatabaseConnection,
    keys: readonly string[],
    cause: ProcessCause,
  ): Promise<void> {
    if (keys.length) await this.engine()?.settle(tx, keys, cause);
  }

  /** Fires a step of a document, its refusals as the service's own. */
  async fire(
    tx: DatabaseConnection,
    type: DocumentType,
    record: Readonly<Record<string, unknown>>,
    transition: string,
    options: {
      readonly userId: string;
      readonly input?: JsonObject;
      readonly expectVersion?: number;
      readonly requestId?: string;
    },
  ): Promise<Record<string, unknown>> {
    const engine = this.engine();
    if (!engine)
      throw new DocumentError(
        'TRANSITION_NOT_FOUND',
        'Documents have no process here.',
      );
    const locations = new Map<string, string>();
    try {
      // The document's registry row first, as every change that moves it or what depends on it does (progress.ts):
      // an approval decision takes it before the approval run's row, so a step and a decision never wait on each other.
      await engine.lock(tx, [docKey(type.key, String(record.id))]);
      const result = await collectRuleLocations(locations, () =>
        engine.fire(tx, type, record, transition, {
          actor: { id: options.userId },
          ...(options.input ? { input: options.input } : {}),
          ...(options.expectVersion !== undefined
            ? { expectVersion: options.expectVersion }
            : {}),
          ...(options.requestId ? { requestId: options.requestId } : {}),
        }),
      );
      return { ...result.record };
    } catch (error) {
      throw processError(error, locations);
    }
  }

  /** The chain, for callers that link a new document. */
  get links(): DocumentChain {
    return this.chain;
  }
}

/** The lifecycle's refusals as document errors whose reason the client translates; anything else as it is. */
export function processError(
  error: unknown,
  locations?: ReadonlyMap<string, string>,
): unknown {
  if (!(error instanceof LifecycleError)) return error;
  const blocker = error.blockers[0];
  switch (error.code) {
    case 'GUARD_REJECTED': {
      const code = blocker?.code;
      if (
        code === 'HAS_EFFECTIVE_DESCENDANTS' ||
        code === 'NOTHING_BELOW' ||
        code === 'APPROVAL_DECIDED' ||
        code === 'NOT_SUBMITTER'
      )
        return new DocumentError(code, blocker.message);
      // A rule's own reason (the accounting rules') goes through with the field it named, so a form shows the refusal at
      // the cell; a rule that gave none is `RULE_REJECTED`, as before.
      if (
        blocker &&
        (blocker.code.startsWith('ACCOUNTING_') ||
          blocker.code.startsWith('PURCHASING_'))
      )
        return new DocumentError(
          blocker.code as DocumentErrorReason,
          blocker.message,
          locations?.get(blocker.code),
        );
      return new DocumentError(
        'RULE_REJECTED',
        blocker?.message ?? error.message,
      );
    }
    case 'INVALID_STATE':
      return new DocumentError(
        'INVALID_STEP',
        'This step is not possible in the current status.',
      );
    case 'INVALID_INPUT': {
      const problem = error.problems[0];
      return new DocumentError(
        'INVALID_VALUE',
        problem?.message ?? error.message,
        problem?.field,
      );
    }
    case 'NOT_MANUAL':
      return new DocumentError(
        'INVALID_STEP',
        'This step is the system’s; nobody fires it by hand.',
      );
    case 'UNKNOWN_TRANSITION':
      return new DocumentError('TRANSITION_NOT_FOUND', error.message);
    case 'CONFLICT':
    case 'REQUEST_REUSED':
      return new DocumentError(
        'CONFLICT',
        'The document changed meanwhile; reload it.',
      );
    default:
      return error;
  }
}
