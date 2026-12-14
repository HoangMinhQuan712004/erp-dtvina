import { randomUUID } from 'node:crypto';

import {
  isUniqueConstraintViolation,
  type DatabaseConnection,
  type DatabaseManager,
} from '@nocobase/db';

import type { AuditService } from '../audit/service.js';
import {
  receiptCall,
  replayReceipt,
  transactionUnder,
  type OperationReceipt,
} from '../shared/operation-receipt.js';
import type { DocumentRegistry, DocumentType } from '../documents/registry.js';
import {
  effectiveParameters,
  parameterValue,
  type ProcessParameterDefinition,
} from './declaration.js';

export const PARAMETER_VERSIONS = 'processParameterVersions';

/** One saved version of a type's parameters. Never changed once saved. */
export interface ParameterVersion {
  readonly id: string;
  readonly type: string;
  readonly version: number;
  readonly values: Readonly<Record<string, number | boolean>>;
  readonly savedById: string | null;
  readonly savedAt: string;
}

export type ParameterErrorReason =
  'DOC_TYPE_NOT_FOUND' | 'PARAMETER_NOT_FOUND' | 'INVALID_VALUE' | 'CONFLICT';

export class ParameterError extends Error {
  constructor(
    readonly reason: ParameterErrorReason,
    message: string,
    readonly field?: string,
    /** A CONFLICT: the version that is in force now, so the page can show it without asking again. */
    readonly current?: ParameterVersion,
  ) {
    super(message);
    this.name = 'ParameterError';
  }
}

function parseValues(value: unknown): Record<string, number | boolean> {
  const parsed: unknown =
    typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
  const result: Record<string, number | boolean> = {};
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
    for (const [name, item] of Object.entries(parsed))
      if (typeof item === 'number' || typeof item === 'boolean')
        result[name] = item;
  return result;
}

const iso = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value);

function versionOf(row: Record<string, unknown>): ParameterVersion {
  return {
    id: String(row.id),
    type: String(row.type),
    version: Number(row.version),
    values: parseValues(row.values),
    savedById: typeof row.savedById === 'string' ? row.savedById : null,
    savedAt: iso(row.savedAt),
  };
}

/**
 * The parameters of each type's process (process.md, "Tham số"): an administrator saves a new version, and every
 * document keeps the version it was created under in `paramVersionId`, so a change applies to new documents only
 * ("Tham số có phiên bản. Mỗi chứng từ giữ phiên bản tham số lúc được tạo"). A document created before any version
 * was saved holds null and runs on the declared defaults.
 */
export class ProcessParameters {
  /** Versions never change, so one read per process is enough. */
  private readonly byIdCache = new Map<string, ParameterVersion>();

  constructor(
    private readonly database: DatabaseManager,
    private readonly registry: DocumentRegistry,
    private readonly audit: () => AuditService | undefined,
  ) {}

  private type(key: string): DocumentType {
    const type = this.registry.get(key);
    if (!type || type.kind !== 'document')
      throw new ParameterError(
        'DOC_TYPE_NOT_FOUND',
        `There is no document type ${key}.`,
      );
    return type;
  }

  /** The newest version of a type, which new documents take; undefined before the first save. One indexed read. */
  async current(
    connection: DatabaseConnection,
    typeKey: string,
  ): Promise<ParameterVersion | undefined> {
    const row = await connection.query
      .selectFrom(PARAMETER_VERSIONS)
      .selectAll()
      .where('type', '=', typeKey)
      .orderBy('version', 'desc')
      .limit(1)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row) return undefined;
    const version = versionOf(row);
    this.byIdCache.set(version.id, version);
    return version;
  }

  async byId(
    connection: DatabaseConnection,
    id: string,
  ): Promise<ParameterVersion | undefined> {
    const cached = this.byIdCache.get(id);
    if (cached) return cached;
    const row = await connection.query
      .selectFrom(PARAMETER_VERSIONS)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row) return undefined;
    const version = versionOf(row);
    this.byIdCache.set(id, version);
    return version;
  }

  /** The values a document runs on: its own version over the declared defaults. */
  async valuesFor(
    connection: DatabaseConnection,
    type: DocumentType,
    paramVersionId: unknown,
  ): Promise<Record<string, number | boolean>> {
    const declared = type.processModel.parameters;
    if (!Object.keys(declared).length) return {};
    const saved =
      typeof paramVersionId === 'string' && paramVersionId
        ? await this.byId(connection, paramVersionId)
        : undefined;
    return effectiveParameters(declared, saved?.values);
  }

  /** Every saved version of a type, newest first. */
  async list(typeKey: string, limit = 50): Promise<ParameterVersion[]> {
    this.type(typeKey);
    const rows = await this.database
      .connection()
      .query.selectFrom(PARAMETER_VERSIONS)
      .selectAll()
      .where('type', '=', typeKey)
      .orderBy('version', 'desc')
      .limit(Math.min(Math.max(limit, 1), 200))
      .execute<Record<string, unknown>>();
    return rows.map(versionOf);
  }

  /**
   * Saves a new version. `expectedVersion` is the version the page showed (0 before the first): a save over a newer
   * one is refused with CONFLICT, so two administrators never overwrite each other unseen. Parameters left out keep
   * their current value. The audit row lists each change, old → new. With a receipt (the caller's `Idempotency-Key`) a
   * retry answers the first result and the version, the audit row and the receipt commit together.
   */
  async save(
    typeKey: string,
    input: Readonly<Record<string, unknown>>,
    expectedVersion: number,
    userId: string,
    receipt?: OperationReceipt,
  ): Promise<ParameterVersion> {
    const type = this.type(typeKey);
    const declared = type.processModel.parameters;
    const given: Record<string, number | boolean> = {};
    for (const [name, raw] of Object.entries(input)) {
      const parameter: ProcessParameterDefinition | undefined = declared[name];
      if (!parameter)
        throw new ParameterError(
          'PARAMETER_NOT_FOUND',
          `${type.key} has no parameter ${name}.`,
          name,
        );
      const value = parameterValue(parameter, raw);
      if (value === undefined)
        throw new ParameterError(
          'INVALID_VALUE',
          `${name}: a value of type ${parameter.type} within its bounds.`,
          name,
        );
      given[name] = value;
    }
    const call = receiptCall(receipt, {
      operation: `process.parametersSave:${type.key}`,
      input: { values: input, expectedVersion },
    });
    // Before the version check: the first save moved the version past `expectedVersion`.
    const prior = await replayReceipt<ParameterVersion>(
      this.database.connection(),
      call,
    );
    if (prior) return prior.data;
    try {
      return await transactionUnder(this.database.connection(), call, async (tx) => {
        const current = await this.current(tx, type.key);
        if ((current?.version ?? 0) !== expectedVersion)
          throw new ParameterError(
            'CONFLICT',
            'The parameters changed meanwhile; reload them.',
            undefined,
            current,
          );
        const before = effectiveParameters(declared, current?.values);
        const values = { ...before, ...given };
        const fields: Record<string, { from: unknown; to: unknown }> = {};
        for (const name of Object.keys(values))
          if (before[name] !== values[name])
            fields[name] = { from: before[name], to: values[name] };
        const version: ParameterVersion = {
          id: randomUUID(),
          type: type.key,
          version: (current?.version ?? 0) + 1,
          values,
          savedById: userId,
          savedAt: new Date().toISOString(),
        };
        await tx.query
          .insertInto(PARAMETER_VERSIONS)
          .values({
            ...version,
            values: JSON.stringify(values),
            savedAt: new Date(version.savedAt),
          })
          .execute();
        await this.audit()?.record(tx, {
          category: 'admin',
          action: 'process.parametersUpdate',
          objectType: 'process.parameters',
          objectId: type.key,
          objectLabel: `${type.key} v${version.version}`,
          changes: {
            fields,
            details: {
              version: version.version,
              previous: current?.version ?? 0,
            },
          },
        });
        this.byIdCache.set(version.id, version);
        return version;
      });
    } catch (error) {
      // Two saves over the same version: the unique (type, version) lets one through.
      if (isUniqueConstraintViolation(error))
        throw new ParameterError(
          'CONFLICT',
          'The parameters changed meanwhile; reload them.',
          undefined,
          await this.current(this.database.connection(), type.key),
        );
      throw error;
    }
  }
}
