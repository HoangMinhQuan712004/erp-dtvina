import type { UomErrorReason } from '../catalogs/uom-errors.js';
import type { PurchasingErrorReason } from '../purchasing/errors.js';
import type { SalesErrorReason } from '../sales/errors.js';
import type { SalesReceiptReason } from '../sales/receipt-errors.js';
import type { SalesInvoiceErrorReason } from '../sales/invoice-errors.js';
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
  | PurchasingErrorReason
  | SalesErrorReason
  | SalesInvoiceErrorReason
  | SalesReceiptReason
  | 'PURCHASING_SETUP_INCOMPLETE'
  | 'SALES_SETUP_INCOMPLETE'
  | 'EINVOICE_NUMBER_TAKEN'
  | 'SALES_CREDIT_LIMIT_EXCEEDED'
  | 'SALES_CREDIT_LIMIT_BLOCKED'
  | 'DOCUMENT_PRICE_MISSING'
  | 'DOCUMENT_PRICE_ZERO'
  | 'PURCHASING_PAYMENT_KIND'
  | 'PURCHASING_ITEM_TAX_ONE_RATE'
  | 'FIELD_NOT_FILTERABLE'
  | 'INVALID_VALUE'
  | 'NOT_EDITABLE'
  | 'NOT_CANCELLABLE'
  | 'HAS_EFFECTIVE_DESCENDANTS'
  | 'HAS_DESCENDANTS'
  | 'OWNER_LOCKED'
  | 'OWNER_CANNOT_VIEW'
  | 'SOURCE_NOT_ALLOWED'
  | 'SOURCE_NOT_FOUND'
  | 'SOURCE_NOT_READY'
  | 'SOURCE_PAUSED'
  | 'ALREADY_AMENDED'
  | 'CHAIN_TOO_DEEP'
  | 'UNIT_NOT_ALLOWED'
  | 'OWNER_NOT_FOUND'
  /** A voucher or a record in another currency while the company does not deal in one. */
  | 'FOREIGN_CURRENCY_OFF'
  | 'NUMBER_TAKEN'
  | 'NAME_TAKEN'
  | 'CONFLICT'
  // A document whose submit or cancel waits in the submission queue (`check_if_locked`, `DocumentLockedError`).
  | 'DOCUMENT_LOCKED'
  // The process (phase 8).
  | 'INVALID_STEP'
  | 'NOTHING_BELOW'
  | 'RULE_REJECTED'
  | 'TRANSITION_NOT_FOUND'
  | 'LINE_NOT_ALLOWED'
  | 'QUANTITY_EXCEEDED'
  // The approval flows (phase 9): a level found nobody; Rút lại after someone decided, or by someone else.
  | 'APPROVERS_NOT_FOUND'
  // A flow is on and none of its steps on this path finds anybody.
  | 'NOBODY_APPROVES'
  // A returned document is edited and sent again by its maker.
  | 'RETURNED_TO_MAKER'
  // A branch of the flow set to "Không cho gửi" (docs/design/luong-duyet-dag.md, 3.1).
  | 'APPROVAL_REFUSED'
  | 'APPROVAL_DECIDED'
  | 'NOT_SUBMITTER'
  // Catalogs (docs/design/catalogs.md): a catalog field naming a record that is not there or is turned off, two lines
  // repeating a value that must be unique, and deleting a record something still names.
  | 'REF_NOT_FOUND'
  | 'REF_INACTIVE'
  | 'DUPLICATE_LINE'
  | 'RECORD_IN_USE'
  // Tree catalogs (server/documents/tree.ts, ERPNext nestedset.py): a loop, a parent that is no group, deleting a record
  // that has children, making a group with children a leaf, making a used record a group, a second root.
  | 'TREE_LOOP'
  | 'TREE_PARENT_NOT_GROUP'
  | 'TREE_HAS_CHILDREN'
  | 'TREE_GROUP_HAS_CHILDREN'
  | 'TREE_GROUP_IN_USE'
  | 'TREE_MULTIPLE_ROOTS'
  // The accounting rules of a type (`server/accounting/rules.ts`): each has a reason of its own, `ACCOUNTING_<NAME>`, whose
  // status is in `ACCOUNTING_ERRORS` (`server/accounting/errors.ts`).
  | `ACCOUNTING_${string}`
  // Units of measure of an item (server/catalogs/uom-errors.ts).
  | UomErrorReason
  // Somebody else saved the record since the form read it (`content-mark.ts`).
  | 'RECORD_MODIFIED'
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
    /** Further facts the API answers with, such as where a record in use is named. */
    readonly metadata?: Readonly<Record<string, unknown>>,
  ) {
    super(message);
    this.name = 'DocumentError';
  }
}

/**
 * Where a refusal points, for a form to show it in the cell: `field` is the header field, or the line field when `line` is
 * set; `row` counts from 1, as the form shows it. A field named `lines.<line>.<index>.<field>` (how every rule names a line
 * cell; the index counts from 0) is a line cell, anything else is a header field.
 */
export interface FieldLocation {
  readonly field: string;
  readonly line?: string;
  readonly row?: number;
}

export function fieldLocation(path: string): FieldLocation {
  const match = /^lines\.([^.]+)\.(\d+)\.(.+)$/u.exec(path);
  return match
    ? { field: match[3], line: match[1], row: Number(match[2]) + 1 }
    : { field: path };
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

/** Nothing in a field. */
export const isBlank = (value: unknown): boolean =>
  value === undefined || value === null || value === '';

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
  const atLeast = <T extends number | string>(value: T): T => {
    if (definition.min !== undefined && Number(value) < definition.min)
      return fail(`at least ${definition.min}`);
    if (definition.max !== undefined && Number(value) > definition.max)
      return fail(`at most ${definition.max}`);
    return value;
  };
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
      return atLeast(raw);
    case 'decimal': {
      let text: string;
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        // Past 2^53 a JSON number has already lost digits; such a value must come as a string.
        if (Math.abs(raw) > Number.MAX_SAFE_INTEGER)
          return fail('too large to send as a number; send it as text');
        text = String(raw);
      } else if (typeof raw === 'string' && /^-?\d+(\.\d+)?$/u.test(raw))
        text = raw;
      else return fail('expected a number');
      if (definition.digits) {
        const [precision, scale] = definition.digits;
        // A tiny or huge number prints as 1e-7 or 1e+21: neither fits the column's digits.
        if (/e/iu.test(text)) return fail('outside the digits of the column');
        const [whole = '', fraction = ''] = text.replace('-', '').split('.');
        if (fraction.length > scale)
          return fail(`at most ${scale} digits after the point`);
        if (whole.replace(/^0+(?=\d)/u, '').length > precision - scale)
          return fail(`at most ${precision - scale} digits before the point`);
      }
      return atLeast(raw);
    }
    case 'catalog':
      // Whether the record exists and is in use is checked in the write's transaction (service.ts).
      if (typeof raw !== 'string') return fail('expected the id of a record');
      if (raw.length > 64) return fail('at most 64 characters');
      return raw || null;
    case 'choice':
      if (raw === '') return null;
      if (
        typeof raw !== 'string' ||
        !definition.options?.some((option) => option.value === raw)
      )
        return fail('not one of the options');
      return raw;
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
