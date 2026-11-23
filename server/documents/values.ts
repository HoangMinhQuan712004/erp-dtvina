import type { DocumentFieldDefinition } from './registry.js';

/**
 * The refusal, value check and line input every document write shares. `DocumentService` re-exports all of it; the
 * process (`server/process/documents.ts`) imports it from here, so it and `service.ts` do not import each other.
 * Only types are imported here: keep it that way, or the cycle comes back.
 */

export type DocumentErrorReason =
  | 'DOC_TYPE_NOT_FOUND'
  | 'DOC_NOT_FOUND'
  | 'ACTION_DENIED'
  | 'GROUP_NOT_EDITABLE'
  | 'FIELD_NOT_ALLOWED'
  | 'FIELD_NOT_FILTERABLE'
  | 'INVALID_VALUE'
  | 'NOT_EDITABLE'
  | 'NOT_CANCELLABLE'
  | 'HAS_EFFECTIVE_DESCENDANTS'
  | 'HAS_DESCENDANTS'
  | 'OWNER_LOCKED'
  | 'SOURCE_NOT_ALLOWED'
  | 'SOURCE_NOT_FOUND'
  | 'SOURCE_NOT_READY'
  | 'CHAIN_TOO_DEEP'
  | 'UNIT_NOT_ALLOWED'
  | 'OWNER_NOT_FOUND'
  | 'NUMBER_TAKEN'
  | 'CONFLICT'
  // The process (phase 8).
  | 'INVALID_STEP'
  | 'NOTHING_BELOW'
  | 'RULE_REJECTED'
  | 'TRANSITION_NOT_FOUND'
  | 'LINE_NOT_ALLOWED'
  | 'QUANTITY_EXCEEDED'
  // The approval flows (phase 9): a level found nobody; Rút lại after someone decided, or by someone else.
  | 'APPROVERS_NOT_FOUND'
  | 'APPROVAL_DECIDED'
  | 'NOT_SUBMITTER'
  // Work assignment (phase 10): the source has work of this type and the person is not its assignee or dispatcher.
  | 'WORK_NOT_ASSIGNED';

/** A refusal the audit trail keeps: written after the transaction that found it has ended. */
export interface DeniedAccess {
  readonly type: string;
  readonly id: string;
  readonly action: string;
  readonly reason: string;
}

export class DocumentError extends Error {
  constructor(
    readonly reason: DocumentErrorReason,
    message: string,
    readonly field?: string,
    readonly denied?: DeniedAccess,
  ) {
    super(message);
    this.name = 'DocumentError';
  }
}

/** One line as a client sends it: its values, and the source line it takes its tracked quantity from. */
export interface DocumentLineInput {
  readonly values: Readonly<Record<string, unknown>>;
  readonly source?: {
    readonly type: string;
    readonly id: string;
    readonly lineId: string;
  };
}
export type DocumentLinesInput = Readonly<
  Record<string, readonly DocumentLineInput[]>
>;

const DATE = /^\d{4}-\d{2}-\d{2}$/u;

/** A value as the column of `definition` takes it, or `INVALID_VALUE` naming the field. */
export function coerce(
  definition: DocumentFieldDefinition,
  name: string,
  raw: unknown,
): unknown {
  const fail = (message: string): never => {
    throw new DocumentError('INVALID_VALUE', `${name}: ${message}`, name);
  };
  if (raw === null || raw === undefined) return null;
  switch (definition.type) {
    case 'string':
    case 'text': {
      if (typeof raw !== 'string') return fail('expected text');
      const max =
        definition.maxLength ?? (definition.type === 'string' ? 255 : 10000);
      if (raw.length > max) return fail(`at most ${max} characters`);
      return raw;
    }
    case 'integer':
      if (typeof raw !== 'number' || !Number.isSafeInteger(raw))
        return fail('expected a whole number');
      return raw;
    case 'decimal':
      if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
      if (typeof raw === 'string' && /^-?\d+(\.\d+)?$/u.test(raw)) return raw;
      return fail('expected a number');
    case 'boolean':
      if (typeof raw !== 'boolean') return fail('expected true or false');
      return raw;
    case 'date':
      if (typeof raw !== 'string' || !DATE.test(raw))
        return fail('expected YYYY-MM-DD');
      return raw;
    case 'datetime': {
      if (typeof raw !== 'string' || Number.isNaN(Date.parse(raw)))
        return fail('expected an ISO date and time');
      return new Date(raw);
    }
  }
}
