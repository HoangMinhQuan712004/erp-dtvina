import { randomUUID } from 'node:crypto';

import { draftPapers } from './draft-papers.js';
import { flag } from '../accounting/records.js';
import type { AuthorizationContext } from '@nocobase/app-plugin-authorization/server';
import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import type {
  FilterAst,
  FilterBuilder,
  FilterNode,
  SortBuilder,
} from '@nocobase/repository-input';
import { buildFilter } from '@nocobase/repository-input';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { Knex } from 'knex';

import { diffFields, type AuditService } from '../audit/service.js';
import type { OrganizationService } from '../organization/service.js';
import {
  dispatchedUnits,
  primaryUnitOf,
  type OrgSnapshot,
} from '../organization/tree.js';
import type { NumberingService } from '../numbering/service.js';
import { namingReader, type DocumentNaming } from './naming.js';
import { moneyFieldOf } from '../approval/money.js';
import type { ProcessEngine } from '../process/engine.js';
import type { UserDirectory } from '../users/directory.js';
import { DocumentProcess, type PreparedLines } from '../process/documents.js';
import { memoizePerRequest } from '../telemetry/request-store.js';
import { readColumnsOf } from './access.js';
import { isShortEntry } from '../features/short-entry.js';
import {
  isBookRefusal,
  setupIncompleteReason,
} from '../features/book-refusals.js';
import { companyToday } from '../accounting/company-today.js';
import { defaultItemGroup } from '../features/item-group.js';
import type { Closed } from '../features/closed.js';
import {
  carryHidden,
  withGroups,
  hiddenColumn,
  hiddenHeader,
  hiddenTable,
  namedHidden,
  withoutHidden,
} from '../features/hidden.js';
import { withoutRestingCurrency } from '../features/currency.js';
import { isLent, type HiddenFields } from '../features/manifest.js';
import {
  receiptCall,
  replayReceipt,
  transactionUnder,
  type OperationReceipt,
  type ReceiptCall,
} from '../shared/operation-receipt.js';
import {
  installJoinedTransaction,
  joinTransaction,
} from '../shared/joined-transaction.js';
import {
  EXECUTION_ACTIONS,
  progressColumnOf,
  TRANSITION_ACTIONS,
} from '../process/declaration.js';
import { SYSTEM_TRANSITIONS } from '../process/lifecycle.js';
import { assertSeen, contentMarkOf, type SentMark } from './content-mark.js';
import { normalizeSearch, searchTextOf, searchWords } from './search.js';
import { uniqueTargetOf } from './unique-target.js';
import {
  addNode,
  ancestorsOf,
  assertGroup,
  assertNoLoop,
  assertOneRoot,
  branchIds,
  childrenOf,
  closeGap,
  hasChildren,
  lockTree,
  moveNode,
  readNode,
  rootId,
  treeSql,
  type TreeListing,
  type TreeNode,
  type TreeSql,
} from './tree.js';
import { ChainError, type DocumentChain, type RegistryEntry } from './chain.js';
import type { DocumentRuleContext, DocumentRules } from './rules.js';
import {
  CANCELLABLE_STATUSES,
  catalogFieldsOf,
  catalogRelation,
  docKey,
  EDITABLE_STATUSES,
  FINISHED_STATUSES,
  CATALOG_FILTERABLE,
  COMMON_REFS,
  DOCUMENT_FILTERABLE,
  DOCUMENT_STATUSES,
  INTERNAL_COLUMNS,
  SOURCE_STATUSES,
  fromTokens,
  parseDocKey,
  toTokens,
  token,
  type DocumentFieldDefinition,
  type DocumentFieldOption,
  type DocumentFieldRef,
  type DocumentLineDefinition,
  type DocumentRegistry,
  type DocumentStatus,
  type DocumentType,
  type PickValue,
} from './registry.js';
import { lineChanges, lineKeyField } from './line-changes.js';
import {
  LINKED_TYPES,
  MAX_LINKED_DOCUMENTS,
  orderCandidates,
  type LinkedOutcome,
  type LinkedType,
  type OwnerCandidate,
  type OwnerMove,
} from './owner-transfer.js';
import type { DocumentTone } from './tone.js';
import {
  coerce,
  DocumentError,
  isBlank,
  type DocumentErrorReason,
  type DocumentLineInput,
  type DocumentLinesInput,
} from './values.js';
import {
  assertSourcesInReach,
  pricedSide,
  pricesOfSources,
  unpricedLine,
  mustPrice,
  priceRefusal,
  zeroPriceLines,
} from './source-reach.js';
import { dateText } from '../accounting/records.js';
import { asSystemWrite, isSystemWrite, sourceChange } from './system-write.js';

// Moved to `values.ts` to break the import cycle with `server/process/documents.ts`; re-exported so every importer of
// this module keeps working, with one `DocumentError` class.
export { coerce, DocumentError };
export type { DocumentErrorReason, DocumentLineInput, DocumentLinesInput };

/** What a person may see of one information group (data-scope.md: Ẩn, Xem, Xem và sửa). */
export type GroupLevel = 'hidden' | 'view' | 'edit';

/** What `DocumentService.useRelated` asks: the documents above and below one record, by type and id. */
export type RelatedHook = (
  connection: DatabaseConnection,
  id: string,
) => Promise<{
  readonly ancestors?: readonly { type: string; id: string }[];
  readonly descendants?: readonly { type: string; id: string }[];
}>;

/** What `DocumentService.useBeforeApproval` runs, inside the step's transaction (joined to it), before the step. */
export type BeforeApprovalHook = (
  caller: DocumentCaller,
  step: { readonly id: string },
) => Promise<void>;

/** Told inside the deleting transaction that a document is gone (`DocumentService.onRemoved`). */
export type DocumentRemovedHook = (
  tx: DatabaseConnection,
  record: { readonly type: string; readonly id: string },
) => Promise<void>;

/**
 * Told inside the transaction that deletes a CANCELLED document (`DocumentService.onTrash`), before its row goes: Frappe's
 * `on_trash` (the controller of a voucher, `accounts_controller.py:530`). It refuses by throwing, and may name other documents
 * that go with this one (`also`: the exchange gain or loss journals of a voucher, its unreconcile documents).
 */
export type DocumentTrashHook = (
  tx: DatabaseConnection,
  record: {
    readonly type: DocumentType;
    readonly id: string;
    readonly before: Readonly<Record<string, unknown>>;
  },
) => Promise<readonly { readonly type: string; readonly id: string }[] | void>;

/** The request's authorization and the person it is for. */
export interface DocumentCaller {
  readonly authz: AuthorizationContext;
  readonly userId: string;
}

/** A check that runs on every save of a document of any type (`DocumentService.useSaveCheck`). */
export interface DocumentSaveCheck {
  /** Read before the transaction opens, with the root connection; handed to `run` as `prepared`. */
  readonly prepare?: (
    type: DocumentType,
    caller: DocumentCaller,
  ) => Promise<unknown>;
  /** `record` is the document as it will be saved: what was stored, with what the write sent laid over it. */
  readonly run: (context: {
    readonly tx: DatabaseConnection;
    readonly type: DocumentType;
    readonly caller: DocumentCaller;
    readonly record: Readonly<Record<string, unknown>>;
    readonly prepared: unknown;
  }) => Promise<void>;
  /**
   * The line rows a save writes (`lines` of the type, by key, the values as written), after the rules have made theirs. ERPNext
   * checks the Link fields of child tables as it does those of the head; a check that has a cell on a line table makes it here.
   */
  readonly lines?: (context: {
    readonly tx: DatabaseConnection;
    readonly type: DocumentType;
    readonly caller: DocumentCaller;
    readonly lines: Readonly<
      Record<string, readonly Record<string, unknown>[]>
    >;
    readonly prepared: unknown;
  }) => Promise<void>;
}

export interface DocumentFilterCondition {
  /** A field of the type, or `<line>.<field>` for a field of a line table (documents with a matching line). */
  readonly field: string;
  readonly op:
    | 'eq'
    | 'ne'
    | 'contains'
    | 'gt'
    | 'gte'
    | 'lt'
    | 'lte'
    | 'empty'
    | 'notEmpty'
    | 'in'
    | 'notIn';
  /** A list for `in` and `notIn` (at most {@link MAX_IN_VALUES}). `@me` on a person field is the caller. */
  readonly value?: string | number | boolean | null | readonly string[];
  /**
   * On a unit field: the units below the given ones match too ("gồm cả đơn vị cấp dưới"). On a field naming a tree
   * catalog: the records of the branch, the given ones and everything below (ERPNext's "descendants of (inclusive)").
   */
  readonly descendants?: boolean;
}

/** Choices a person or unit picker gets per request. */
const OPTIONS_PAGE = 20;
/** The longest list of values an `in` or `notIn` condition takes. */
export const MAX_IN_VALUES = 100;
/** At most this many records have exactly the searched number (rankedPage). */
const MAX_EXACT = 50;
/** `@me` in a person condition: the caller, resolved on the server so saved filters and exports mean the same. */
export const ME = '@me';
/** The list's pseudo-field for "made, owned, run or assigned to me" (see `list`). */
export const MINE_FILTER = 'mine';

export interface DocumentListQuery {
  /** Conditions joined with AND. */
  readonly filter?: readonly DocumentFilterCondition[];
  /** Field names, `-` prefix for descending. */
  readonly sort?: readonly string[];
  /** Search words (table.md, "Tìm trong danh sách"); joined with the filter by AND. */
  readonly q?: string;
  readonly limit?: number;
  readonly offset?: number;
  /**
   * Count the matches, up to {@link TOTAL_CAP} (perf-database.md 1a). Off by default: a list asks on its first page
   * and when its filter, search or sort changed, and keeps that total while it turns pages; `hasMore` alone says
   * whether a page follows.
   */
  readonly count?: boolean;
  /** Server callers only: records among these ids (the run history's "failed follow-ups", at most 200). */
  readonly ids?: readonly string[];
  /**
   * `false` leaves the cancelled documents out (`status` is not `cancelled`), as the lists of accounting documents do
   * until a person turns on "Đã huỷ" (docs/design/accounting-ui.md, "Làm lại 3"). Omitted (a server caller) lists them
   * as before; a catalog has no cancelled status and ignores it. The view scope applies the same either way.
   */
  readonly includeCancelled?: boolean;
}

export type DocumentRecord = Record<string, unknown>;

/** One field as the list and its filter see it (build-plan.md, phase 6i). */
export interface DescribedField {
  readonly name: string;
  readonly type: DocumentFieldDefinition['type'];
  /** A translation key: the type's own for business fields, `documents.columns.<name>` for common columns. */
  readonly title: string;
  readonly common: boolean;
  readonly filterable: boolean;
  readonly searchable: boolean;
  readonly ref?: 'user' | 'unit';
  /** The information group, when the field belongs to one. */
  readonly group?: string;
  /** What a form needs; business fields only. */
  readonly required?: boolean;
  readonly maxLength?: number;
  readonly min?: number;
  readonly max?: number;
  /** The catalog a `catalog` field names. */
  readonly catalog?: string;
  readonly options?: readonly DocumentFieldOption[];
  readonly default?: string;
}

/** What a list page needs to know about a type, limited to what the caller may see. */
export interface DocumentTypeDescription {
  readonly key: string;
  readonly kind: 'document' | 'catalog';
  readonly title: string;
  readonly subsystem: string;
  /** The type's identity tone: its own, else its subsystem's, else hashed from its key (`DocumentRegistry.toneOf`). */
  readonly tone: DocumentTone;
  readonly statuses: readonly string[];
  /** Documents only: what sending a draft on is called. */
  readonly submitLabel?: 'submit' | 'confirm';
  readonly fields: readonly DescribedField[];
  readonly lines: readonly {
    readonly key: string;
    readonly title: string;
    readonly fields: readonly DescribedField[];
    /** Fields no two lines of a record may repeat. */
    readonly unique?: readonly string[];
  }[];
}

/** The most records one "Đổi người phụ trách" call takes. */
export const MAX_BULK_OWNER = 500;

/** What {@link DocumentService.changeOwners} did: counts, and each record it refused with the reason. */
export interface OwnerChanges {
  readonly changed: number;
  readonly unchanged: number;
  readonly rejected: readonly {
    readonly id: string;
    readonly reason: string;
  }[];
}

/** {@link OwnerChanges} with what went along (linked documents) and every record that moved, for the undo. */
export interface OwnerTransfer extends OwnerChanges {
  readonly linked: readonly LinkedOutcome[];
  readonly moves: readonly OwnerMove[];
}

export interface DocumentPage {
  readonly items: DocumentRecord[];
  /** Whether a record follows this page (the page read one record more than it returns). */
  readonly hasMore: boolean;
  /**
   * Matching records, counted up to {@link TOTAL_CAP} when the query asked (`count`); past it `totalCapped` is true
   * and the list shows "1 000+". Absent when not counted.
   */
  readonly total?: number;
  readonly totalCapped?: boolean;
  /**
   * Names of the people, units and catalog records the page's id fields hold, so a list shows them without a directory
   * permission or view on the catalog.
   */
  readonly refs: DocumentRefs;
}

/** Display names by id: people by name, units by title. Ids no longer known are absent. */
export interface DocumentRefs {
  readonly users: Readonly<Record<string, string>>;
  readonly units: Readonly<Record<string, string>>;
  /** By catalog key, then record id. */
  readonly catalogs: Readonly<
    Record<string, Readonly<Record<string, CatalogLabel>>>
  >;
}

/** How a record of a catalog is shown where another record names it. */
export interface CatalogLabel {
  readonly code: string | null;
  readonly name: string | null;
  readonly active: boolean;
  /** An account's or cost centre's number: such a record is read as "112 Tiền gửi không kỳ hạn", number first. */
  readonly number?: string | null;
  /** An account's root (`asset`, `liability`, …): the picker colours its number by it. */
  readonly rootType?: string | null;
  /** An item's picture (`ItemThumb`), null when it has none. */
  readonly imageFileId?: string | null;
}

/** One choice of a person or unit field's picker (build-plan.md, phase 6i). */
export interface DocumentRefOption {
  readonly id: string;
  readonly name: string;
  /** Units: the parent, so the picker can show the path. */
  readonly parentId?: string | null;
  /** Catalog records: their code, and whether they are in use. */
  readonly code?: string | null;
  readonly active?: boolean;
  /** An account or cost centre's own number (131, 3331): the picker draws it in a column left of the name. */
  readonly number?: string | null;
  /** An account's root type: the picker colours the number by it. */
  readonly rootType?: string | null;
  /** An item's picture, null when it has none. */
  readonly imageFileId?: string | null;
  /** An item kept in stock; false for a service. */
  readonly stock?: boolean;
}

/** The field that holds the number a ledger catalog is called by (docs/design/accounting-ui.md, "Tài khoản trong ô chọn"). */
const NUMBER_FIELD: Readonly<Record<string, string>> = {
  account: 'accountNumber',
  costCenter: 'costCenterNumber',
};

const textOrNull = (value: unknown) =>
  typeof value === 'string' ? value : null;
/** A boolean column as any dialect returns it. */
const isOn = (value: unknown) => value !== false && value !== 0;

/**
 * A list counts at most this many matches. An exact count over a scope of many units reads every matching row (200 ms
 * at 50 000 of 100 000 on Postgres, scripts/bench/scope.mjs); a capped one stops early (13 ms).
 */
export const TOTAL_CAP = 1000;

export interface CreateDocumentInput {
  readonly values: Readonly<Record<string, unknown>>;
  readonly unitId?: string;
  readonly ownerId?: string;
  readonly referenceNo?: string | null;
  /** A number typed by hand, where the type takes one (numbering.md, "Nhập số tay"); empty is issued. */
  readonly number?: string | null;
  /** A catalog's code; empty is issued from its pattern. */
  readonly code?: string | null;
  readonly sources?: readonly { readonly type: string; readonly id: string }[];
  /** The work item this document does ("Lập B" in the Inbox, assignment.md); found from the sources when left out. */
  readonly workItemId?: string;
  /** Sửa đổi: the id of the cancelled document this one amends (`amended_from`); its number is the cancelled one's with `-1`. */
  readonly amendedFrom?: string;
  /**
   * The lines by line key (phase 8). Created from a source whose lines the type tracks, a line names the source line
   * it takes from; left out, the lines are what the sources still have room for.
   */
  readonly lines?: DocumentLinesInput;
}

type Scope = true | FilterAst;

/** A checked filter field: its column, on the document or on one of its line tables. */
interface FilterTarget {
  readonly line?: DocumentLineDefinition;
  readonly column: string;
  readonly kind: DocumentFieldDefinition['type'];
  readonly ref?: DocumentFieldRef;
}

interface FilterContext {
  readonly userId: string;
  readonly snapshot: OrgSnapshot;
  /** A condition on a tree catalog's field with `descendants`, with the ids it reaches (see {@link DocumentService.branches}). */
  readonly branches?: ReadonlyMap<DocumentFilterCondition, readonly string[]>;
  /** The type's {@link DocumentType.shownStatus}, with the records it names now. */
  readonly shown?: {
    readonly from: DocumentStatus;
    readonly to: DocumentStatus;
    readonly ids: readonly string[];
  };
}

/** What a picker of a tree catalog adds to its query (see {@link DocumentService.treePick}). */
interface TreePick {
  readonly fields: readonly string[];
  readonly nodes: (f: FilterBuilder) => FilterNode[];
}

/** One column's condition of a picker: equals a boolean or a string, or is one of a list. */
function pickNode(
  f: FilterBuilder,
  name: string,
  value: string | boolean | readonly string[],
): FilterNode {
  if (typeof value === 'boolean')
    return value ? f.boolean(name).isTrue() : f.boolean(name).isFalse();
  if (typeof value === 'string') return f.string(name).eq(value);
  return f.or(value.map((item) => f.string(name).eq(item)));
}

/**
 * A picker's own conditions added to the tree's: each column of `where` (`pickWhere`) equals the value declared, and, when
 * `any` (`pickWhereAny`) is given, at least one of its alternatives holds in full.
 */
function wherePick(
  pick: TreePick | undefined,
  where: Readonly<Record<string, PickValue>> | undefined,
  any?: readonly Readonly<Record<string, PickValue>>[],
): TreePick | undefined {
  const entries = Object.entries(where ?? {});
  const alternatives = (any ?? []).map((item) => Object.entries(item));
  if (!entries.length && !alternatives.length) return pick;
  return {
    fields: [
      ...(pick?.fields ?? []),
      ...entries.map(([name]) => name),
      ...alternatives.flatMap((item) => item.map(([name]) => name)),
    ],
    nodes: (f) => [
      ...(pick?.nodes(f) ?? []),
      ...entries.map(([name, value]) => pickNode(f, name, value)),
      ...(alternatives.length
        ? [
            f.or(
              alternatives.map((item) =>
                f.and(item.map(([name, value]) => pickNode(f, name, value))),
              ),
            ),
          ]
        : []),
    ],
  };
}

const MAX_LIMIT = 200;
/** The page of an export's scan (`list(…, { scan: true })`). */
export const MAX_SCAN = 1000;

/**
 * Work a caller joins to a create or an update (an import's record of what it wrote): `check` sees the record as read
 * under the transaction's lock before anything is written, `inTransaction` runs after the write and the audit row, in
 * the same transaction, so the caller's rows and the record commit or roll back together. Either may throw to refuse.
 */
export interface DocumentWriteHooks {
  readonly check?: (before: DocumentRecord) => void;
  readonly inTransaction?: (
    tx: DatabaseConnection,
    saved: DocumentRecord,
  ) => Promise<void>;
}

/** OR of scopes; `false` when there is none, `true` when one is unrestricted. */
function anyScope(scopes: readonly (Scope | false)[]): Scope | false {
  const present = scopes.filter((scope): scope is Scope => scope !== false);
  if (!present.length) return false;
  if (present.includes(true)) return true;
  const filters = present as FilterAst[];
  if (filters.length === 1) return filters[0];
  return {
    kind: 'filter',
    version: 1,
    root: {
      kind: 'group',
      logic: 'or',
      items: filters.map((item) => item.root),
    },
  };
}

export function readScopeOf(policy: unknown): Scope | false {
  if (!policy || typeof policy !== 'object') return false;
  const read: unknown = Reflect.get(policy, 'read');
  if (read === true) return true;
  if (!read || typeof read !== 'object') return false;
  const scope: unknown = Reflect.get(read, 'scope');
  if (scope === true) return true;
  return scope && typeof scope === 'object' ? (scope as FilterAst) : false;
}

/** What a write reads besides the visible columns: the process the document runs and its version counter. */
const PROCESS_COLUMNS = [
  'processDefinition',
  'lifecycleVersion',
  'paramVersionId',
];

/** A paper cannot be made from a document on hold: the refusal names it. */
const sourcePaused = (number: unknown): DocumentError => {
  const named = typeof number === 'string' ? number : '';
  return new DocumentError(
    'SOURCE_PAUSED',
    `${named} is on hold.`,
    undefined,
    undefined,
    { number: named },
  );
};

const isStatus = (value: unknown, list: readonly DocumentStatus[]) =>
  typeof value === 'string' && (list as readonly string[]).includes(value);

/**
 * A step on one document and a step on a document it comes from (a return and its receipt) lock the two in opposite order;
 * PostgreSQL then ends one of them, with everything it wrote rolled back. That one runs again and is judged by what the
 * other left, so the person reads the rule's own refusal, not a server error.
 */
async function againAfterDeadlock<T>(run: () => Promise<T>): Promise<T> {
  for (let left = 2; ; left -= 1) {
    try {
      return await run();
    } catch (error) {
      if (left <= 0 || !isDeadlock(error)) throw error;
      await new Promise((resolve) =>
        setTimeout(resolve, 50 + Math.random() * 150),
      );
    }
  }
}

/** PostgreSQL's `deadlock_detected`, however deep the database layer wrapped it. */
function isDeadlock(error: unknown): boolean {
  for (
    let at = error as { code?: unknown; cause?: unknown } | null | undefined;
    at && typeof at === 'object';
    at = at.cause as typeof at
  )
    if (at.code === '40P01') return true;
  return false;
}

/**
 * Reads and writes documents and catalogs under the person's roles (data-scope.md):
 *
 * - which records: the scope a role gives the action, OR'ed for reads with the automatic sources (approvers, assignees,
 *   coordinators of the units holding unfinished work);
 * - which fields: business fields outside every group always; a group's fields when one role gives the group "Xem",
 *   and on the very documents the person was asked to approve. Hidden fields are dropped server-side and refused in
 *   filters and sorts;
 * - which state: edits and deletes in draft or returned, cancels while nothing effective is below.
 *
 * A record outside the person's scope answers 404, so its existence is not disclosed, and leaves a denied audit row.
 */
/** The catalogs whose names are read on documents without a right on them ({@link DocumentService.namesOnly}). */
const NAMED_CATALOGS: ReadonlySet<string> = new Set([
  'uom',
  'warehouse',
  'item',
]);

const PAYMENT_ENTRY = 'paymentEntry';
/** The two rights a payment's side is told by ({@link DocumentService.roleScope}). */
const MONEY_SIDE_RIGHT = /^(collect|pay)(_|$)/u;

/** Sets what was done of a record (`figure` fields) back to nothing. */
async function clearFigures(
  tx: DatabaseConnection,
  type: DocumentType,
  id: string,
): Promise<void> {
  const emptied = (
    fields: Readonly<Record<string, DocumentFieldDefinition>>,
  ): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(fields)
        .filter(([, field]) => field.figure)
        // Project edition: dtvina, a repair: PostgreSQL refuses nought for a yes or no, so no quotation could be approved.
        .map(([name, field]) => [name, field.type === 'boolean' ? false : 0]),
    );
  for (const [collection, fields, key] of [
    [type.collection, type.fields, 'id'],
    ...type.lines.map(
      (line) => [line.collection, line.fields, 'documentId'] as const,
    ),
  ] as const) {
    const values = emptied(fields);
    if (Object.keys(values).length)
      await tx.query
        .updateTable(collection)
        .set(values)
        .where(key, '=', id)
        .execute();
  }
}

/** A column value as text; nothing for what is not text. */
const textOf = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

export class DocumentService {
  constructor(
    private readonly database: DatabaseManager,
    private readonly registry: DocumentRegistry,
    private readonly chain: DocumentChain,
    private readonly organization: () => OrganizationService,
    private readonly audit: () => AuditService | undefined,
    private readonly users: () => UserAdministrationService | undefined,
    /** Numbers and codes (phase 7); without it a record is saved with none, as before numbering existed. */
    private readonly numbering: () => NumberingService | undefined = () =>
      undefined,
    /** The process (phase 8); without it documents are written as before it, with no lifecycle. */
    private readonly engine: () => ProcessEngine | undefined = () => undefined,
    /**
     * The accent-insensitive person index (server/users/directory.ts); without it a person picker searches through
     * the Users plugin, whose `LIKE` keeps accents.
     */
    private readonly directory: () => UserDirectory | undefined = () =>
      undefined,
    /** What is switched off: types nobody opens, and fields of open types nobody reads or writes. */
    private readonly features: (
      // Inside a transaction, pass it: SQLite holds one connection.
      connection?: DatabaseConnection,
    ) => Promise<
      Pick<Closed, 'types' | 'hiddenFields'> &
        Partial<Pick<Closed, 'currencyFields'>>
    > = async () => ({
      types: new Set(),
      hiddenFields: {},
    }),
    /** Hears what a refusal really said when the answer must not say it (`features/book-refusals.ts`). */
    private readonly refusedInBooks: (
      type: string,
      error: Error,
    ) => void = () => undefined,
  ) {
    installJoinedTransaction(database);
    this.process = new DocumentProcess(database, registry, chain, engine);
  }

  /**
   * Runs `work` joined to the open transaction `tx` of another document: `create`, `transition`, `cancel` and every read they
   * make use `tx`, so what they write commits or rolls back with it (`shared/joined-transaction.ts`; ERPNext makes the child
   * document in the parent's transaction). Permissions are checked as for any call.
   */
  join<T>(tx: DatabaseConnection, work: () => Promise<T>): Promise<T> {
    return joinTransaction(tx, work);
  }

  /** Lines, sources and steps of documents (phase 8, server/process/documents.ts). */
  readonly process: DocumentProcess;

  private readonly removedHooks = new Set<DocumentRemovedHook>();

  /**
   * Runs `hook` inside the transaction that deletes a document (a draft or returned one, `remove`), after its row is
   * gone, so what hangs off the record goes with it or the deletion rolls back. A catalog record is only turned off
   * and keeps everything. Returns the unregistration.
   */
  onRemoved(hook: DocumentRemovedHook): () => void {
    this.removedHooks.add(hook);
    return () => this.removedHooks.delete(hook);
  }

  private readonly trashHooks = new Set<DocumentTrashHook>();

  /**
   * Runs `hook` inside the transaction that deletes a cancelled document (`remove`), before its row goes (Frappe's `on_trash`).
   * Throwing refuses the deletion; the documents it returns are deleted in the same transaction. Returns the unregistration.
   */
  onTrash(hook: DocumentTrashHook): () => void {
    this.trashHooks.add(hook);
    return () => this.trashHooks.delete(hook);
  }

  private readonly beforeApprovals = new Map<string, BeforeApprovalHook[]>();
  private readonly afterCancels = new Map<string, BeforeApprovalHook[]>();
  private readonly beforeFlowApprovals = new Map<
    string,
    BeforeApprovalHook[]
  >();
  private readonly relatedHooks = new Map<string, RelatedHook[]>();

  /**
   * Documents a type shows under "Liên quan" without them being in the document chain (the fixed-asset card: the invoice that bought
   * it, the one that sold it, its depreciation entries and its scrap entry are linked by a field, not by a chain link). They are shown
   * only: they never count towards "a document below is not cancelled", so they do not block Huỷ. Returns the removal.
   */
  useRelated(typeKey: string, hook: RelatedHook): () => void {
    const list = this.relatedHooks.get(typeKey) ?? [];
    list.push(hook);
    this.relatedHooks.set(typeKey, list);
    return () => {
      const at = list.indexOf(hook);
      if (at >= 0) list.splice(at, 1);
    };
  }

  /**
   * Runs `hook` before the step "Gửi duyệt" of a document of `typeKey` when that step approves it at once (no approval flow in the
   * way), in the caller's name, inside the step's own transaction and joined to it (`join`): what it makes or changes (ERPNext's
   * `validate` and `before_submit`, and the documents `on_submit` makes first, such as the split and the depreciation of a sold
   * card) commits or rolls back with the step. Returns the removal.
   */
  useBeforeApproval(typeKey: string, hook: BeforeApprovalHook): () => void {
    const list = this.beforeApprovals.get(typeKey) ?? [];
    list.push(hook);
    this.beforeApprovals.set(typeKey, list);
    return () => {
      const at = list.indexOf(hook);
      if (at >= 0) list.splice(at, 1);
    };
  }

  /**
   * What goes with a cancelled document, in the step's transaction, after its status has moved: the documents made with it
   * are cancelled too, or a refusal rolls the cancel back. Returns the removal.
   */
  useAfterCancel(typeKey: string, hook: BeforeApprovalHook): () => void {
    const list = this.afterCancels.get(typeKey) ?? [];
    list.push(hook);
    this.afterCancels.set(typeKey, list);
    return () => {
      const at = list.indexOf(hook);
      if (at >= 0) list.splice(at, 1);
    };
  }

  /**
   * Like `useBeforeApproval`, for the moment an approval flow ends and approves the document (the last approver's decision),
   * which is the step `validate` runs again in ERPNext (`before_submit` of a submitted-for-approval document). The hook gets
   * the person who sent the document for approval, and may write to the document of `typeKey` as the server (`asSystemWrite`):
   * the approver may hold no grant to edit it. Returns the removal.
   */
  useBeforeFlowApproval(typeKey: string, hook: BeforeApprovalHook): () => void {
    const list = this.beforeFlowApprovals.get(typeKey) ?? [];
    list.push(hook);
    this.beforeFlowApprovals.set(typeKey, list);
    return () => {
      const at = list.indexOf(hook);
      if (at >= 0) list.splice(at, 1);
    };
  }

  /** Runs the `useBeforeFlowApproval` hooks of a type inside `tx`, joined to it; called by the approval service. */
  async runBeforeFlowApproval(
    tx: DatabaseConnection,
    typeKey: string,
    id: string,
    userId: string,
  ): Promise<void> {
    const hooks = this.beforeFlowApprovals.get(typeKey) ?? [];
    if (!hooks.length) return;
    // The submitter's id with every right: the writes are the server's own (`asSystemWrite`), after the flow decided.
    const caller: DocumentCaller = {
      userId,
      authz: {
        authorize: () => Promise.resolve({ effect: 'permit' }),
      } as unknown as DocumentCaller['authz'],
    };
    await this.join(tx, () =>
      asSystemWrite([typeKey], async () => {
        for (const hook of hooks) await hook(caller, { id });
      }),
    );
  }

  private readonly rules = new Map<string, DocumentRules>();
  private readonly saveChecks = new Set<DocumentSaveCheck>();

  /** Every source a write names must be one the caller may open (`source-reach.ts`). */
  private assertSources(
    type: DocumentType,
    caller: DocumentCaller,
    input: Parameters<typeof assertSourcesInReach>[3],
  ): Promise<void> {
    return assertSourcesInReach(
      {
        documents: this,
        registry: this.registry,
        connection: this.database.connection(),
      },
      type,
      caller,
      input,
    );
  }

  /**
   * Adds a feature's rules to a catalog type (`server/documents/rules.ts`); one set per type. Returns the removal.
   */
  useRules(typeKey: string, rules: DocumentRules): () => void {
    if (this.rules.has(typeKey))
      throw new Error(`Document type ${typeKey} already has rules.`);
    this.rules.set(typeKey, rules);
    return () => {
      if (this.rules.get(typeKey) === rules) this.rules.delete(typeKey);
    };
  }

  /**
   * A check every save of a document runs after the type's own rules, whatever the type (ERPNext's `doc_events` of `"*"`: the
   * closed accounting period stops a draft of any of its eighteen types, `validate_accounting_period_on_doc_save`). The type's
   * rules are one set per type; this is the slot that is not. Returns the removal.
   */
  useSaveCheck(check: DocumentSaveCheck): () => void {
    this.saveChecks.add(check);
    return () => {
      this.saveChecks.delete(check);
    };
  }

  private lockGuard?: (typeKey: string, id: string) => Promise<void>;

  /**
   * `check_if_locked` (`model/document.py:1110`): a document whose submit or cancel waits in the submission queue is not saved, deleted,
   * cancelled or stepped by anyone else. One guard (`server/documents/submission-queue.ts`); returns the removal.
   */
  useLockGuard(
    guard: (typeKey: string, id: string) => Promise<void>,
  ): () => void {
    this.lockGuard = guard;
    return () => {
      if (this.lockGuard === guard) this.lockGuard = undefined;
    };
  }

  /** What each save check reads before the transaction. */
  private async prepareSaveChecks(
    type: DocumentType,
    caller: DocumentCaller,
  ): Promise<Map<DocumentSaveCheck, unknown>> {
    const prepared = new Map<DocumentSaveCheck, unknown>();
    for (const check of this.saveChecks)
      prepared.set(check, await check.prepare?.(type, caller));
    return prepared;
  }

  private async runSaveChecks(
    tx: DatabaseConnection,
    type: DocumentType,
    caller: DocumentCaller,
    prepared: Map<DocumentSaveCheck, unknown>,
    record: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    for (const check of this.saveChecks)
      await check.run({
        tx,
        type,
        caller,
        record,
        prepared: prepared.get(check),
      });
  }

  /** The line rows of a save, handed to the checks that look at them (`DocumentSaveCheck.lines`). */
  private async runSaveCheckLines(
    tx: DatabaseConnection,
    type: DocumentType,
    caller: DocumentCaller,
    prepared: Map<DocumentSaveCheck, unknown>,
    lines: Record<string, Record<string, unknown>[]> | undefined,
  ): Promise<void> {
    if (!lines) return;
    for (const check of this.saveChecks)
      await check.lines?.({
        tx,
        type,
        caller,
        lines,
        prepared: prepared.get(check),
      });
  }

  /**
   * The sources of an edit: the ones the document was created from and the ones its lines name now (`lines.into`), so a
   * line keeps its link to the order it takes from. A source not held before must be one a create would take.
   */
  private async sourcesNamed(
    tx: DatabaseConnection,
    caller: DocumentCaller,
    type: DocumentType,
    held: readonly { type: string; id: string }[],
    lines: DocumentLinesInput,
  ): Promise<{ type: string; id: string }[]> {
    const out = [...held];
    for (const [sourceType, from] of Object.entries(type.processModel.from)) {
      const into = from.lines?.into;
      if (!into || !type.sources.includes(sourceType)) continue;
      for (const row of lines[from.lines.line] ?? []) {
        const id = row.values?.[into.document];
        if (typeof id !== 'string' || !id) continue;
        if (out.some((one) => one.type === sourceType && one.id === id))
          continue;
        const source = this.type(sourceType);
        const scope = await this.viewScope(caller, source);
        const found =
          scope === false
            ? undefined
            : ((await tx
                .repository(source.collection)
                .withPolicy(this.policy(scope, ['id', 'status', 'number']))
                .findOne({
                  filter: buildFilter((f) => f.string('id').eq(id)),
                })) as DocumentRecord | undefined);
        if (
          found &&
          (isStatus(found.status, SOURCE_STATUSES) ||
            (type.finishedSources.includes(sourceType) &&
              isStatus(found.status, ['completed', 'closed'])))
        )
          out.push({ type: sourceType, id });
      }
    }
    return out;
  }

  /** What a type's rules read before the transaction (see `DocumentRules.prepare`). */
  private async prepareRules(
    type: DocumentType,
    caller: DocumentCaller,
  ): Promise<unknown> {
    return this.rules.get(type.key)?.prepare?.(caller);
  }

  /** The rules of a type with the context they run in; the tree's lock is taken first, as every write to a tree does. */
  private async ruleContext(
    tx: DatabaseConnection,
    type: DocumentType,
    caller: DocumentCaller,
    prepared: unknown,
  ): Promise<
    { rules: DocumentRules; context: DocumentRuleContext } | undefined
  > {
    const rules = this.rules.get(type.key);
    if (!rules) return undefined;
    if (type.tree) await lockTree(await treeSql(tx, type));
    return { rules, context: { tx, type, caller, prepared } };
  }

  type(key: string): DocumentType {
    const type = this.registry.get(key);
    if (!type)
      throw new DocumentError(
        'DOC_TYPE_NOT_FOUND',
        `There is no document type ${key}.`,
      );
    return type;
  }

  /**
   * Whether the person opens every payment of one side: the view right over every record and that side's right. A person
   * who only collects reads every customer's receipts, though not every payment there is.
   */
  async seesEveryPaymentOf(
    caller: DocumentCaller,
    side: 'collect' | 'pay',
  ): Promise<boolean> {
    const type = this.registry.get(PAYMENT_ENTRY);
    if (!type) return false;
    return (
      (await this.holdsSide(caller, type, side, 'view')) &&
      (await this.grantedScope(caller, type, 'view')) === true
    );
  }

  /** A side does an action with the side's right, or with that one action of it ("thu Làm, trả Xem"). */
  private async holdsSide(
    caller: DocumentCaller,
    payment: DocumentType,
    side: 'collect' | 'pay',
    action: string,
  ): Promise<boolean> {
    if ((await this.roleScope(caller, payment, side)) !== false) return true;
    const own = `${side}_${action}`;
    return (
      payment.actionNames.includes(own) &&
      (await this.roleScope(caller, payment, own)) !== false
    );
  }

  /** The record scope the person's roles give an action, `false` without a grant. Memoised per request. */
  async roleScope(
    caller: DocumentCaller,
    type: DocumentType,
    action: string,
  ): Promise<Scope | false> {
    // A write the server makes itself after its route's own check (documents/system-write.ts); never memoised.
    if (isSystemWrite(type.key)) return true;
    const granted = this.grantedScope(caller, type, action);
    if (type.key !== PAYMENT_ENTRY || MONEY_SIDE_RIGHT.test(action))
      return granted;
    return this.sided(caller, type, action, await granted);
  }

  private grantedScope(
    caller: DocumentCaller,
    type: DocumentType,
    action: string,
  ): Promise<Scope | false> {
    return memoizePerRequest(
      `doc.scope:${caller.userId}:${type.key}:${action}`,
      async (): Promise<Scope | false> => {
        const decision = await caller.authz.authorize({
          resource: { type: 'composite', id: type.compositeId },
          action,
        });
        if (decision.effect === 'deny') return false;
        // Create reads no record, so its policy has no read scope: the grant alone decides.
        if (decision.effect === 'permit' || action === 'create') return true;
        return readScopeOf(decision.conditions?.database?.[type.collection]);
      },
    );
  }

  /**
   * Money in and money out are two rights of a payment (owner, 2026-12-23): `collect` reaches the payments of customers
   * (and their refunds), `pay` those of suppliers. Holding one narrows every other action to that side; a transfer
   * between the company's own accounts, and any payment with no party, needs both.
   */
  private async sided(
    caller: DocumentCaller,
    type: DocumentType,
    action: string,
    scope: Scope | false,
  ): Promise<Scope | false> {
    if (scope === false) return false;
    const collect = await this.holdsSide(caller, type, 'collect', action);
    const pay = await this.holdsSide(caller, type, 'pay', action);
    if (collect && pay) return scope;
    if (!collect && !pay) return false;
    // Create reads no record: the side is checked on the values written ({@link assertMoneySide}).
    if (action === 'create') return scope;
    const side = buildFilter((f) =>
      f.string('partyType').eq(collect ? 'customer' : 'supplier'),
    );
    return scope === true
      ? side
      : {
          kind: 'filter',
          version: 1,
          root: { kind: 'group', logic: 'and', items: [scope.root, side.root] },
        };
  }

  /**
   * Someone who does not see the price cannot confirm a line that has none (H1): they would hand goods over at 0 without
   * knowing. Who sees it may confirm a 0, which is on their screen.
   */
  private async assertPriced(
    type: DocumentType,
    caller: DocumentCaller,
    id: string,
  ): Promise<void> {
    const side = pricedSide(type.key);
    if (!side) return;
    const sees = await this.seesMoney(caller, side);
    if (mustPrice(type.key)) {
      const bare = await zeroPriceLines(
        this.database.connection(),
        type,
        this.registry,
        id,
      );
      if (!bare.length) return;
      throw priceRefusal(bare, sees);
    }
    if (sees) return;
    const item = await unpricedLine(this.database.connection(), type, id);
    if (item !== undefined)
      throw new DocumentError(
        'DOCUMENT_PRICE_MISSING',
        `${item} has no price yet: someone who sees prices must enter it before this is confirmed.`,
        undefined,
        undefined,
        { item },
      );
  }

  /**
   * The side of a payment, and of an invoice paid at once ("Thu tiền luôn", `isPaid`), against the person's rights.
   * `record` is what the write leaves behind.
   */
  private async assertMoneySide(
    type: DocumentType,
    caller: DocumentCaller,
    record: Readonly<Record<string, unknown>>,
    action: 'create' | 'update' | 'submit',
  ): Promise<void> {
    const sides: ('collect' | 'pay')[] = [];
    if (type.key === PAYMENT_ENTRY) {
      if (record.paymentType === 'internalTransfer')
        sides.push('collect', 'pay');
      else if (record.partyType === 'customer') sides.push('collect');
      else if (record.partyType === 'supplier') sides.push('pay');
      else if (record.paymentType === 'receive') sides.push('collect');
      else if (record.paymentType === 'pay') sides.push('pay');
    } else if (type.key === 'salesInvoice' && record.isPos === true)
      sides.push('collect');
    else if (type.key === 'purchaseInvoice' && record.isPaid === true)
      sides.push('pay');
    const payment = this.registry.get(PAYMENT_ENTRY);
    if (!sides.length || !payment || isSystemWrite(type.key)) return;
    for (const side of sides)
      if (!(await this.holdsSide(caller, payment, side, action)))
        throw new DocumentError(
          'ACTION_DENIED',
          side === 'collect'
            ? 'You may not collect money from customers.'
            : 'You may not pay money to suppliers.',
        );
  }

  /**
   * Whether the person reads only the names of this catalog: units, warehouses and items are named on the documents of
   * whoever writes or reads those documents, without a right on the catalog, which stays out of their menu (owner,
   * 2026-12-23).
   */
  async namesOnly(caller: DocumentCaller, typeKey: string): Promise<boolean> {
    if (!NAMED_CATALOGS.has(typeKey)) return false;
    const catalog = this.registry.get(typeKey);
    if (!catalog || (await this.viewScope(caller, catalog)) !== false)
      return false;
    for (const type of this.registry.list())
      if (
        catalogFieldsOf(type).some(([, field]) => field.catalog === typeKey) &&
        (await this.roleScope(caller, type, 'view')) !== false
      )
        return true;
    return false;
  }

  /** The id, code, name and picture of the records asked for; nothing else of the catalog. */
  private async nameList(
    type: DocumentType,
    query: DocumentListQuery,
  ): Promise<DocumentPage> {
    // A filter or a sort on any other field would tell what the field holds, so only code and name order this list.
    const refused =
      query.filter?.[0]?.field ??
      query.sort?.find((item) => !/^-?(code|name)$/u.test(item));
    if (refused)
      throw new DocumentError(
        'FIELD_NOT_FILTERABLE',
        `Only the names of ${type.key} are open to you.`,
      );
    const limit = Math.min(Math.max(query.limit ?? 20, 1), MAX_LIMIT);
    // `code` is every catalog's own column, not one of the type's fields.
    const columns = [
      'id',
      'code',
      'name',
      ...(type.key === 'item' ? ['imageFileId'] : []),
      // Screens round a quantity of a unit counted whole (#313): that is no secret of the catalog.
      ...(type.key === 'uom' ? ['wholeNumber'] : []),
    ];
    let select = this.database
      .connection()
      .query.selectFrom(type.collection)
      .select(columns);
    if (query.ids) {
      if (!query.ids.length)
        return {
          items: [],
          hasMore: false,
          refs: { users: {}, units: {}, catalogs: {} },
        };
      select = select.where('id', 'in', query.ids.slice(0, MAX_LIMIT));
    }
    for (const word of searchWords(query.q, type))
      select = select.where('searchText', 'like', `%${word}%`);
    const rows = await select
      .orderBy('code')
      .orderBy('id')
      .limit(limit + 1)
      .offset(Math.max(query.offset ?? 0, 0))
      .execute<DocumentRecord>();
    return {
      items: rows
        .slice(0, limit)
        .map((row) =>
          type.key === 'uom'
            ? { ...row, wholeNumber: flag(row.wholeNumber) }
            : row,
        ),
      hasMore: rows.length > limit,
      refs: { users: {}, units: {}, catalogs: {} },
    };
  }

  /** Whether a role of the person views any of these types: what it takes to enter a subsystem and read its home. */
  async viewsAny(
    caller: DocumentCaller,
    keys: readonly string[],
  ): Promise<boolean> {
    for (const key of keys) {
      const type = this.registry.get(key);
      if (type && (await this.roleScope(caller, type, 'view')) !== false)
        return true;
    }
    return false;
  }

  /** Throws `ACTION_DENIED` unless the person's roles let them view the type: the check of a read that is no record list. */
  async assertCanView(caller: DocumentCaller, typeKey: string): Promise<void> {
    const type = this.type(typeKey);
    if ((await this.roleScope(caller, type, 'view')) === false)
      throw new DocumentError('ACTION_DENIED', `You may not view ${type.key}.`);
  }

  /**
   * Every registered type the person's roles let them view, with the actions of it they hold, whatever the record scope.
   * The browser's permission snapshot leaves out an action granted only with a condition (view of own records), so
   * this is how a page learns it may open (owner decision 2026-11-25, docs/design/catalogs.md).
   */
  async viewableTypes(
    caller: DocumentCaller,
  ): Promise<{ key: string; actions: string[] }[]> {
    // One authorization answer per type and action: asked together, or every page a plain user opens waits on hundreds
    // of them one after another.
    const found = await Promise.all(
      this.registry.list().map(async (type) => {
        if ((await this.roleScope(caller, type, 'view')) === false) return [];
        const others = type.actionNames.filter((action) => action !== 'view');
        const scopes = await Promise.all(
          others.map((action) => this.roleScope(caller, type, action)),
        );
        const actions = [
          'view',
          ...others.filter((_, i) => scopes[i] !== false),
        ];
        return [{ key: type.key, actions }];
      }),
    );
    return found.flat();
  }

  /** "Ẩn", "Xem" or "Xem và sửa" for each group of the type, from every role the person holds. */
  async groupLevels(
    caller: DocumentCaller,
    type: DocumentType,
  ): Promise<ReadonlyMap<string, GroupLevel>> {
    const levels = new Map<string, GroupLevel>();
    for (const group of type.fieldGroups) {
      const edit = await this.roleScope(
        caller,
        type,
        `group.${group.key}.edit`,
      );
      const view =
        edit !== false ||
        (await this.roleScope(caller, type, `group.${group.key}.view`)) !==
          false;
      levels.set(group.key, edit !== false ? 'edit' : view ? 'view' : 'hidden');
    }
    return levels;
  }

  /**
   * Whether a role of the person shows this money on any type that has it: `price` the selling price, `cost` the buying
   * price and the cost. For what belongs to no one record: reports, the debts of a party, a home figure.
   */
  async seesMoney(
    caller: DocumentCaller,
    key: 'price' | 'cost',
  ): Promise<boolean> {
    for (const type of this.registry.list())
      if (
        type.fieldGroups.some((group) => group.key === key) &&
        (await this.groupLevels(caller, type)).get(key) !== 'hidden'
      )
        return true;
    return false;
  }

  /**
   * Whether the money of documents of a type may be told to the person, outside the documents themselves (a total on a
   * home page, a chip in a list): a sales document by the selling price, a buying one by the buying price and cost. A
   * payment moves both, so it takes both.
   */
  async seesTotal(caller: DocumentCaller, typeKey: string): Promise<boolean> {
    const type = this.registry.get(typeKey);
    if (!type) return false;
    if (typeKey === 'paymentEntry')
      return (
        (await this.seesMoney(caller, 'price')) &&
        (await this.seesMoney(caller, 'cost'))
      );
    const field = moneyFieldOf(type);
    const group = field ? type.groupOf.get(field) : undefined;
    if (group)
      return (await this.groupLevels(caller, type)).get(group) !== 'hidden';
    const side = pricedSide(typeKey);
    if (side) return this.seesMoney(caller, side);
    // The total is in no group of its own (a landed cost voucher): the type's money group decides.
    const money = type.fieldGroups.find(
      ({ key }) => key === 'cost' || key === 'price',
    );
    return money
      ? (await this.groupLevels(caller, type)).get(money.key) !== 'hidden'
      : true;
  }

  /** Units whose unfinished work the person coordinates: head and deputy by default (assignment.md). */
  private coordinatedUnits(snapshot: OrgSnapshot, userId: string): string[] {
    // Head, deputies and the dispatchers named on the unit's "Nhận việc" tab (phase 10).
    return [...dispatchedUnits(snapshot, userId)];
  }

  /** The automatic sources of "Xem" (data-scope.md, "Luật tự động"). Documents only. */
  private async automaticScope(
    caller: DocumentCaller,
    type: DocumentType,
  ): Promise<Scope | false> {
    if (type.kind !== 'document') return false;
    const units = [
      ...this.coordinatedUnits(
        await this.organization().snapshot(),
        caller.userId,
      ),
      // A role's queue is no unit of the organisation; whoever shares it out reads its sources the same way.
      ...((await this.engine()?.workGate()?.roleQueuesOf?.(caller.userId)) ??
        []),
    ];
    const me = caller.userId;
    return buildFilter((f) =>
      f.or([
        f.string('approverUsers').includes(token(me)),
        f.string('viewerUsers').includes(token(me)),
        ...units.map((unit) => f.string('workUnits').includes(token(unit))),
      ]),
    );
  }

  /**
   * The people whose work the role's view of a type reaches, for a report that follows the seller of a line rather than
   * who wrote the paper (#232): "của mình" is the person, "cùng đơn vị" the people of those units. Read off the view
   * scope itself; anything else in it adds nobody, and "tất cả" needs no list.
   */
  async reachedPeople(
    caller: DocumentCaller,
    typeKey: string,
  ): Promise<ReadonlySet<string>> {
    const found = new Set<string>();
    const scope = await this.roleScope(caller, this.type(typeKey), 'view');
    if (typeof scope === 'boolean') return found;
    const snapshot = await this.organization().snapshot();
    const unitsOf = new Map<string, string[]>();
    const belongs = (userId: string, unitId: string): void => {
      unitsOf.set(unitId, [...(unitsOf.get(unitId) ?? []), userId]);
    };
    for (const [userId, rows] of snapshot.membershipsOf)
      for (const row of rows) belongs(userId, row.unitId);
    for (const list of [snapshot.headOf, snapshot.deputyOf])
      for (const [userId, units] of list)
        for (const unitId of units) belongs(userId, unitId);
    const tokens = new Map(
      [...unitsOf.keys()].map((unitId) => [token(unitId), unitId]),
    );
    const walk = (node: FilterNode): void => {
      if (node.kind === 'group') {
        // A scope narrowed by another condition is left alone: only what stands by itself, or beside it with "or".
        if (node.logic === 'or' || node.items.length === 1)
          node.items.forEach(walk);
        return;
      }
      if (node.kind !== 'condition' || typeof node.value !== 'string') return;
      const field = JSON.stringify(node.path);
      if (field.includes('scopeUsers') && node.value === token(caller.userId))
        found.add(caller.userId);
      const unit = field.includes('scopeUnits')
        ? tokens.get(node.value)
        : undefined;
      for (const userId of unit ? (unitsOf.get(unit) ?? []) : [])
        found.add(userId);
    };
    walk(scope.root);
    return found;
  }

  /** Whether a type's part is switched on: nobody opens a type of a part that is off. */
  async isOn(typeKey: string): Promise<boolean> {
    return !(await this.features()).types.has(typeKey);
  }

  /** Records the person may open: the view scope of their roles OR the automatic sources. */
  async viewScope(
    caller: DocumentCaller,
    type: DocumentType,
  ): Promise<Scope | false> {
    if ((await this.features()).types.has(type.key)) return false;
    return anyScope([
      await this.roleScope(caller, type, 'view'),
      await this.automaticScope(caller, type),
    ]);
  }

  private fieldType(
    type: DocumentType,
    field: string,
  ): DocumentFieldDefinition['type'] | undefined {
    if (field in type.fields) return type.fields[field].type;
    if (
      field === 'createdAt' ||
      field === 'updatedAt' ||
      field === 'statusChangedAt'
    )
      return 'datetime';
    if (type.processModel.progressColumns.includes(field)) return 'decimal';
    if (field === 'active') return 'boolean';
    return readColumnsOf(type).includes(field) ? 'string' : undefined;
  }

  /** The fields the person reads on every record they can open. */
  private visibleFields(
    type: DocumentType,
    levels: ReadonlyMap<string, GroupLevel>,
    hidden: HiddenFields | undefined,
  ): string[] {
    return [
      ...readColumnsOf(type),
      // The item's picture travels with the item, so a list needs no request per row (`ItemThumb`).
      ...(type.key === 'item' ? ['imageFileId'] : []),
      ...type.baseFields,
      ...type.fieldGroups
        .filter((group) => levels.get(group.key) !== 'hidden')
        .flatMap((group) => group.fields),
    ].filter((name) => !hiddenHeader(hidden, name));
  }

  private async hiddenOf(
    type: DocumentType,
    connection?: DatabaseConnection,
  ): Promise<HiddenFields | undefined> {
    const hidden = (await this.features(connection)).hiddenFields[type.key];
    // Where the project is hidden with the books, so is every dimension the company made itself.
    if (!hidden?.fields.includes('project')) return hidden;
    const extra = this.registry.extraNames(type.key);
    return {
      fields: [...hidden.fields, ...extra.fields],
      lines: Object.fromEntries(
        [
          ...new Set([
            ...Object.keys(hidden.lines),
            ...Object.keys(extra.lines),
          ]),
        ].map((key) => {
          const own = hidden.lines[key] ?? [];
          return [
            key,
            own === '*' ? own : [...own, ...(extra.lines[key] ?? [])],
          ];
        }),
      ),
    };
  }

  /**
   * What the server puts in a hidden field a record cannot do without: a new item's group while Nhóm hàng is off (the default
   * group of Stock Settings, ERPNext's `item_group`), and the second date of a record that asks for one date only: the purchase
   * date of an asset card is the day it was put to use, the bill date of a purchase invoice the day it is entered under.
   */
  private async hiddenDefaults(
    type: DocumentType,
    hidden: HiddenFields | undefined,
    given: Readonly<Record<string, unknown>>,
    creating: boolean,
  ): Promise<Record<string, unknown>> {
    if (type.key === 'asset' && hiddenHeader(hidden, 'purchaseDate')) {
      const used = given.availableForUseDate;
      if (used) return { purchaseDate: used };
      return creating ? { purchaseDate: companyToday() } : {};
    }
    if (type.key === 'purchaseInvoice' && hiddenHeader(hidden, 'billDate'))
      return given.postingDate ? { billDate: given.postingDate } : {};
    if (!creating) return {};
    if (type.key !== 'item' || !hiddenHeader(hidden, 'itemGroup')) return {};
    const group = await defaultItemGroup(this.database.connection());
    return group ? { itemGroup: group } : {};
  }

  /**
   * What a new record of a short form takes its discount off when nothing says it: what the record it comes from did
   * (duplicate, amendment, return, source), else the goods before tax. The full form keeps the field's own default.
   */
  private async discountBase(
    type: DocumentType,
    given: Readonly<Record<string, unknown>>,
    origins: readonly { readonly type: string; readonly id: string }[],
  ): Promise<Record<string, unknown>> {
    if (!type.fields.applyDiscountOn || given.applyDiscountOn) return {};
    const connection = this.database.connection();
    if (!(await isShortEntry(connection))) return {};
    for (const origin of origins) {
      const from = this.registry.get(origin.type);
      if (!from?.fields.applyDiscountOn) continue;
      const row = await connection.query
        .selectFrom(from.collection)
        .select(['applyDiscountOn'])
        .where('id', '=', origin.id)
        .executeTakeFirst<Record<string, unknown>>();
      if (row?.applyDiscountOn) return { applyDiscountOn: row.applyDiscountOn };
    }
    return { applyDiscountOn: 'netTotal' };
  }

  /** `hiddenOf`, and for this person the header and line fields of the information groups they do not see. */
  private async hiddenFor(
    type: DocumentType,
    levels: ReadonlyMap<string, GroupLevel>,
    connection?: DatabaseConnection,
  ): Promise<HiddenFields | undefined> {
    return withGroups(
      await this.hiddenOf(type, connection),
      type.fieldGroups.filter((group) => levels.get(group.key) === 'hidden'),
    );
  }

  /** The currency catalog is read by every amount and written only while foreign currencies are on. */
  private async assertCurrencyCatalogOpen(type: DocumentType): Promise<void> {
    if (type.key !== 'currency') return;
    const fields = (await this.features()).currencyFields;
    if (fields && Object.keys(fields).length)
      throw new DocumentError(
        'FOREIGN_CURRENCY_OFF',
        'The company does not deal in foreign currencies.',
      );
  }

  /**
   * With foreign currencies switched off (features/currency.ts): the currency and rate fields of a write are dropped when
   * they hold what they would anyway, and a voucher in another currency is refused. `base` is null while the switch is on.
   */
  private async baseCurrencyWrite<L extends DocumentLinesInput | undefined>(
    type: DocumentType,
    values: Readonly<Record<string, unknown>>,
    lines: L,
  ): Promise<{
    values: Record<string, unknown>;
    lines: L;
    base: string | null;
  }> {
    await this.assertCurrencyCatalogOpen(type);
    const fields = (await this.features()).currencyFields?.[type.key];
    if (!fields) return { values: { ...values }, lines, base: null };
    const rows = await this.database
      .connection()
      .query.selectFrom('companies')
      .select(['defaultCurrency'])
      .execute<{ defaultCurrency: string | null }>();
    const base = rows[0]?.defaultCurrency || 'VND';
    const written = withoutRestingCurrency(fields, base, values, lines);
    if (written.foreign)
      throw new DocumentError(
        'FOREIGN_CURRENCY_OFF',
        `The company does not deal in foreign currencies (${written.foreign}).`,
        written.foreign,
      );
    return { values: written.values, lines: written.lines, base };
  }

  /** A client may not name a hidden field or table: it answers as one that does not exist. */
  private assertNotHidden(
    hidden: HiddenFields | undefined,
    values: Readonly<Record<string, unknown>>,
    lines?: DocumentLinesInput,
  ): void {
    const found = namedHidden(hidden, values, lines);
    if (found)
      throw new DocumentError('FIELD_NOT_ALLOWED', found.message, found.field);
  }

  private assertReadable(
    type: DocumentType,
    field: string,
    visible: ReadonlySet<string>,
  ): void {
    if (
      this.fieldType(type, field) === undefined ||
      INTERNAL_COLUMNS.includes(field)
    )
      throw new DocumentError(
        'FIELD_NOT_ALLOWED',
        `Unknown field ${field}.`,
        field,
      );
    if (!visible.has(field) && !type.groupOf.has(field))
      throw new DocumentError(
        'FIELD_NOT_ALLOWED',
        `Unknown field ${field}.`,
        field,
      );
    if (!visible.has(field))
      throw new DocumentError(
        'FIELD_NOT_ALLOWED',
        `Field ${field} belongs to an information group you cannot see.`,
        field,
      );
  }

  /**
   * The field a condition names, checked: readable (hidden groups and internal columns refused with
   * `FIELD_NOT_ALLOWED`), then declared filterable (`FIELD_NOT_FILTERABLE`). `<line>.<field>` names a line field.
   */
  private filterTarget(
    type: DocumentType,
    field: string,
    visible: ReadonlySet<string>,
    hidden?: HiddenFields,
  ): FilterTarget {
    const dot = field.indexOf('.');
    if (dot > 0) {
      const line = type.lines.find((item) => item.key === field.slice(0, dot));
      const name = field.slice(dot + 1);
      const definition = line?.fields[name];
      if (!line || !definition || hiddenColumn(hidden, line.key, name))
        throw new DocumentError(
          'FIELD_NOT_ALLOWED',
          `Unknown field ${field}.`,
          field,
        );
      if (!definition.filterable)
        throw new DocumentError(
          'FIELD_NOT_FILTERABLE',
          `The list does not filter on ${field}.`,
          field,
        );
      return { line, column: name, kind: definition.type, ref: definition.ref };
    }
    this.assertReadable(type, field, visible);
    const common =
      type.kind === 'document' ? DOCUMENT_FILTERABLE : CATALOG_FILTERABLE;
    if (
      !common.includes(field) &&
      !type.processModel.progressColumns.includes(field) &&
      !type.fields[field]?.filterable
    )
      throw new DocumentError(
        'FIELD_NOT_FILTERABLE',
        `The list does not filter on ${field}.`,
        field,
      );
    return {
      column: field,
      kind: this.fieldType(type, field)!,
      ref: COMMON_REFS[field] ?? type.fields[field]?.ref,
    };
  }

  /** `@me` for the caller on a person field; on a unit field with `descendants`, every unit below as well. */
  private resolveValues(
    target: FilterTarget,
    item: DocumentFilterCondition,
    context: FilterContext,
  ): DocumentFilterCondition {
    const values = (list: readonly string[]): string[] => {
      let resolved = list.map((value) =>
        target.ref === 'user' && value === ME ? context.userId : value,
      );
      if (target.ref === 'unit' && item.descendants) {
        const seen = new Set<string>();
        const walk = (id: string) => {
          if (seen.has(id)) return;
          seen.add(id);
          for (const child of context.snapshot.children.get(id) ?? [])
            walk(child);
        };
        for (const id of resolved) walk(id);
        resolved = [...seen];
      }
      return resolved;
    };
    const value = item.value;
    if (Array.isArray(value)) return { ...item, value: values(value) };
    if (typeof value !== 'string') return item;
    const resolved = values([value]);
    // A unit with sub-units is a list: "equals" becomes "in", "not equals" becomes "not in".
    if (resolved.length > 1 && (item.op === 'eq' || item.op === 'ne'))
      return {
        ...item,
        op: item.op === 'eq' ? 'in' : 'notIn',
        value: resolved,
      };
    return { ...item, value: resolved[0] };
  }

  /** A condition on the status as the list shows it (see {@link DocumentType.shownStatus}). */
  private shownCondition(
    f: FilterBuilder,
    item: DocumentFilterCondition,
    shown: NonNullable<FilterContext['shown']>,
  ): FilterNode | undefined {
    if (!['eq', 'ne', 'in', 'notIn'].includes(item.op)) return undefined;
    const given = ([] as unknown[]).concat(item.value);
    const wanted =
      item.op === 'eq' || item.op === 'in'
        ? DOCUMENT_STATUSES.filter((status) => given.includes(status))
        : DOCUMENT_STATUSES.filter((status) => !given.includes(status));
    const status = f.string('status');
    const running = () => shown.ids.map((id) => f.string('id').eq(id));
    const idle = () => shown.ids.map((id) => f.string('id').ne(id));
    const parts = wanted.map((value) =>
      value === shown.from
        ? f.and([status.eq(value), ...idle()])
        : value === shown.to
          ? f.or([
              status.eq(value),
              ...(shown.ids.length
                ? [f.and([status.eq(shown.from), f.or(running())])]
                : []),
            ])
          : status.eq(value),
    );
    // Nothing asked for is a state of a document: no row.
    return parts.length ? f.or(parts) : f.string('id').eq('');
  }

  private condition(
    f: FilterBuilder,
    target: FilterTarget,
    raw: DocumentFilterCondition,
    context: FilterContext,
  ): FilterNode {
    if (target.line) {
      const line = target.line;
      return f
        .relation(line.key)
        .some((g) =>
          g.and([
            this.condition(g, { ...target, line: undefined }, raw, context),
          ]),
        );
    }
    // The limit applies to what the person chose; sub-units added by `descendants` come from the tree.
    if (Array.isArray(raw.value) && raw.value.length > MAX_IN_VALUES)
      throw new DocumentError(
        'INVALID_VALUE',
        `At most ${MAX_IN_VALUES} values in one condition.`,
        raw.field,
      );
    const branch = context.branches?.get(raw);
    const item: DocumentFilterCondition = branch
      ? {
          ...raw,
          op: raw.op === 'ne' || raw.op === 'notIn' ? 'notIn' : 'in',
          value: branch,
        }
      : this.resolveValues(target, raw, context);
    const kind = target.kind;
    const field = target.column;
    const value = item.value;
    if (context.shown && field === 'status' && item.op !== 'empty') {
      const node = this.shownCondition(f, item, context.shown);
      if (node) return node;
    }
    const fail = (): never => {
      throw new DocumentError(
        'INVALID_VALUE',
        `Filter ${item.op} does not apply to ${raw.field}.`,
        raw.field,
      );
    };
    if (Array.isArray(value) !== (item.op === 'in' || item.op === 'notIn'))
      fail();
    if (item.op === 'empty' || item.op === 'notEmpty') {
      const node =
        kind === 'integer' || kind === 'decimal'
          ? f.number(field)
          : kind === 'date' || kind === 'datetime'
            ? f.date(field)
            : kind === 'boolean'
              ? f.boolean(field)
              : f.string(field);
      return item.op === 'empty' ? node.empty() : node.notEmpty();
    }
    // An id or an option is chosen from a list: no "contains".
    const chosen = kind === 'catalog' || kind === 'choice';
    if (item.op === 'in' || item.op === 'notIn') {
      const list = value as readonly string[];
      if (
        (kind !== 'string' && kind !== 'text' && !chosen) ||
        !list.length ||
        list.some((entry) => typeof entry !== 'string')
      )
        fail();
      const string = kind === 'text' ? f.text(field) : f.string(field);
      return item.op === 'in'
        ? f.or(list.map((entry) => string.eq(entry)))
        : // "Not one of": rows with no value are not one of them either.
          f.or([string.empty(), f.and(list.map((entry) => string.ne(entry)))]);
    }
    if (kind === 'boolean') {
      if (item.op !== 'eq' || typeof value !== 'boolean') fail();
      return value ? f.boolean(field).isTrue() : f.boolean(field).isFalse();
    }
    if (kind === 'integer' || kind === 'decimal') {
      if (typeof value !== 'number' && typeof value !== 'string') fail();
      const number = f.number(field);
      const operand = value as number | string;
      switch (item.op) {
        case 'eq':
          return number.eq(operand);
        case 'ne':
          return number.ne(operand);
        case 'gt':
          return number.gt(operand);
        case 'gte':
          return number.gte(operand);
        case 'lt':
        case 'lte': {
          const below =
            item.op === 'lt' ? number.lt(operand) : number.lte(operand);
          // A progress nothing has moved yet is stored empty and means 0: "not fully received" includes it.
          return /^progress[A-Z]/.test(field)
            ? f.or([number.empty(), below])
            : below;
        }
        default:
          return fail();
      }
    }
    if (kind === 'date' || kind === 'datetime') {
      if (typeof value !== 'string') fail();
      const date = f.date(field);
      const operand = value as string;
      switch (item.op) {
        case 'eq':
          return date.on(operand);
        case 'ne':
          return date.notOn(operand);
        case 'gt':
          return date.after(operand);
        case 'gte':
          return date.notBefore(operand);
        case 'lt':
          return date.before(operand);
        case 'lte':
          return date.notAfter(operand);
        default:
          return fail();
      }
    }
    if (typeof value !== 'string' && value !== null) fail();
    const string = kind === 'text' ? f.text(field) : f.string(field);
    switch (item.op) {
      case 'eq':
        return string.eq(value as string | null);
      case 'ne':
        return string.ne(value as string | null);
      case 'contains':
        if (typeof value !== 'string' || chosen) fail();
        return string.includes(value as string, { mode: 'insensitive' });
      default:
        return fail();
    }
  }

  /** The read policy's relations for the line tables a filter reaches: their filterable fields, every line. */
  private lineRelations(targets: readonly FilterTarget[]) {
    const relations: Record<string, { scope: true; fields: string[] }> = {};
    for (const target of targets)
      if (target.line)
        relations[target.line.key] = {
          scope: true,
          fields: Object.entries(target.line.fields)
            .filter(([, field]) => field.filterable)
            .map(([name]) => name),
        };
    return relations;
  }

  private policy(
    scope: Scope,
    fields: readonly string[],
    relations: Readonly<Record<string, { scope: true; fields: string[] }>> = {},
  ) {
    return {
      read: {
        scope,
        fields: [...new Set(fields)],
        ...(Object.keys(relations).length ? { relations } : {}),
      },
      create: false,
      update: false,
      delete: false,
    } as const;
  }

  private stripInternal(record: DocumentRecord): DocumentRecord {
    const result: DocumentRecord = {};
    for (const [name, value] of Object.entries(record))
      if (!INTERNAL_COLUMNS.includes(name)) result[name] = value;
    return result;
  }

  /**
   * Fills the groups the person cannot see by role on the documents they were asked to approve: an approver sees every
   * group of that document (data-scope.md, "Luật tự động"). One extra query, only when such rows are on the page.
   */
  private async withApproverGroups(
    connection: DatabaseConnection,
    caller: DocumentCaller,
    type: DocumentType,
    levels: ReadonlyMap<string, GroupLevel>,
    rows: DocumentRecord[],
  ): Promise<DocumentRecord[]> {
    if (type.kind !== 'document') return rows;
    const hidden = type.fieldGroups
      .filter((group) => levels.get(group.key) === 'hidden')
      .flatMap((group) => group.fields);
    if (!hidden.length) return rows;
    const approving = rows
      .filter((row) => fromTokens(row.approverUsers).includes(caller.userId))
      .map((row) => String(row.id));
    if (!approving.length) return rows;
    const extra = await connection.query
      .selectFrom(type.collection)
      .select(['id', ...hidden])
      .where('id', 'in', approving)
      .execute<Record<string, unknown>>();
    const byId = new Map(extra.map((row) => [String(row.id), row]));
    return rows.map((row) => ({ ...row, ...byId.get(String(row.id)) }));
  }

  /**
   * Runs a read or a write; a refusal that carries a denied access is written to the audit trail once the work has
   * ended. Writing it from inside the transaction would roll it back with the refused change, and a second connection
   * would wait on the transaction's lock (one writer on SQLite).
   */
  /** With Kế toán off a refusal about the books says only that Mua hàng is not set up. */
  /**
   * The credit limit refusal gives a person who reads no selling price no figure: only that the customer is over the
   * limit and who has to confirm (G10).
   */
  private async withoutFigures<T>(
    caller: DocumentCaller,
    work: () => Promise<T>,
  ): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (
        !(error instanceof DocumentError) ||
        error.reason !== 'SALES_CREDIT_LIMIT_EXCEEDED' ||
        (await this.seesMoney(caller, 'price'))
      )
        throw error;
      const name =
        typeof error.metadata?.customerName === 'string'
          ? error.metadata.customerName
          : '';
      throw new DocumentError(
        'SALES_CREDIT_LIMIT_BLOCKED',
        `Customer ${name} is over the credit limit. A credit controller has to confirm.`,
        error.field,
        undefined,
        {
          customerName: name,
          ...(error.metadata?.context ? { context: 'manager' } : {}),
        },
      );
    }
  }

  private async withoutBookWords<T>(
    typeKey: string,
    work: () => Promise<T>,
  ): Promise<T> {
    try {
      return await work();
    } catch (error) {
      const closed = await this.features();
      if (
        !closed.types.has('account') ||
        !isBookRefusal(typeKey, error, closed.hiddenFields[typeKey])
      )
        throw error;
      this.refusedInBooks(typeKey, error);
      const selling =
        setupIncompleteReason(typeKey) === 'SALES_SETUP_INCOMPLETE';
      throw new DocumentError(
        selling ? 'SALES_SETUP_INCOMPLETE' : 'PURCHASING_SETUP_INCOMPLETE',
        selling
          ? 'Selling is not set up yet. Ask an administrator to check the Company settings.'
          : 'Buying is not set up yet. Ask an administrator to check the Company settings.',
      );
    }
  }

  private async guarded<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof DocumentError && error.denied)
        // The same row the HTTP audit middleware writes for a 403, so "Bị từ chối quyền" lists both; this one names
        // the record, which a 404 response does not let the middleware see.
        await this.audit()?.recordStandalone({
          category: 'security',
          action: 'access.denied',
          result: 'denied',
          reason: error.denied.reason,
          objectType: error.denied.type,
          objectId: error.denied.id,
          changes: { details: { action: error.denied.action } },
        });
      throw error;
    }
  }

  /**
   * A search page when the person has not chosen a sort (table.md, "Tìm trong danh sách", item 4): records whose number
   * (code for catalogs) is exactly the query first, then records with a searched field starting with it, then the
   * rest, each part in the list's default order. The parts never overlap; the pager counts a part only as far as the
   * page needs and reads only the slices the page covers. The exact-number part is small by nature (numbers and codes
   * are unique), so at most `MAX_EXACT` of its ids are kept to exclude them from the next part.
   */
  private async rankedPage(
    find: (
      filter: FilterAst | undefined,
      skip: number,
      take: number,
    ) => Promise<DocumentRecord[]>,
    where: (extra?: (f: FilterBuilder) => FilterNode[]) => FilterAst,
    words: readonly string[],
    offset: number,
    limit: number,
  ): Promise<DocumentRecord[]> {
    const phrase = normalizeSearch(words.join(' '));
    const exactLead = `|${phrase}|`;
    const lead = `|${phrase}`;
    const exact = await find(
      where((f) => [f.string('searchText').startsWith(exactLead)]),
      0,
      MAX_EXACT,
    );
    const exactIds = exact.map((row) => String(row.id));
    const parts: FilterAst[] = [
      where((f) => [
        f.string('searchText').includes(lead),
        ...exactIds.map((id) => f.string('id').ne(id)),
      ]),
      where((f) => [f.string('searchText').notIncludes(lead)]),
    ];
    const rows: DocumentRecord[] = [];
    let skip = offset;
    let remaining = limit;
    if (skip < exact.length) {
      rows.push(...exact.slice(skip, skip + remaining));
      remaining -= rows.length;
      skip = 0;
    } else skip -= exact.length;
    for (const part of parts) {
      if (remaining <= 0) break;
      // Rows of this part from `skip` on; an empty answer means the part ends before the page.
      const slice = await find(part, skip, remaining);
      if (slice.length) {
        rows.push(...slice);
        remaining -= slice.length;
        skip = 0;
        continue;
      }
      if (skip === 0) continue;
      // The page starts after this part: count it (bounded by `skip`) to know how far into the next one.
      const size = (await find(part, 0, skip)).length;
      skip -= size;
    }
    return rows;
  }

  /** The number of records matching the filter, without the page; for exports and "N mục" counters. */
  async list(
    caller: DocumentCaller,
    typeKey: string,
    query: DocumentListQuery = {},
    /** The connection to read through, such as a transaction with a statement timeout (global search). */
    options: {
      readonly connection?: DatabaseConnection;
      /**
       * An export reading every match page by page (phase 12): pages of up to {@link MAX_SCAN} and no count, since
       * the export stops at the first short page.
       */
      readonly scan?: boolean;
      /**
       * Every matching id in the list's order, as `items` of `{ id }` (an export of everything, phase 12): one sorted
       * read instead of a page per offset, which re-sorted the whole table for each page. Not for a ranked search (a
       * search without a sort), whose order is built page by page.
       */
      readonly idsOnly?: boolean;
      /**
       * Only `total` and `totalCapped`, with no items: a board that counts its steps reads no page, no names and no
       * approval groups (.agents/rules/performance.md).
       */
      readonly countOnly?: boolean;
      /** A picker or a screen over HTTP: a caller who only reads names of this catalog gets them ({@link namesOnly}). */
      readonly names?: boolean;
    } = {},
  ): Promise<DocumentPage> {
    const type = this.type(typeKey);
    if (options.names && (await this.namesOnly(caller, type.key)))
      return this.nameList(type, query);
    const scope = await this.viewScope(caller, type);
    if (scope === false)
      throw new DocumentError('ACTION_DENIED', `You may not view ${type.key}.`);
    const levels = await this.groupLevels(caller, type);
    const hidden = await this.hiddenOf(type);
    const visible = this.visibleFields(type, levels, hidden);
    const visibleSet = new Set(visible);
    // `mine` (Frappe's "Assigned To me" together with "Created by me"): one condition the list tab cannot spell, because
    // a quick tab has no OR. A document is mine when I made it, own it, ran it (`lastWorkerId`) or was assigned it (the
    // assignment shares it through `viewerUsers`, server/todo/service.ts). Left out of the targets: it is no column.
    const wantsMine = (query.filter ?? []).some(
      (item) => item.field === MINE_FILTER && item.op === 'eq',
    );
    const virtual = (query.filter ?? []).flatMap((item) => {
      const groups = type.virtualFilters?.[item.field];
      return groups && item.op === 'eq' ? [groups(String(item.value))] : [];
    });
    const conditions = (query.filter ?? []).filter(
      (item) =>
        item.field !== MINE_FILTER && !type.virtualFilters?.[item.field],
    );
    const mineColumns =
      wantsMine && type.kind === 'document'
        ? [
            'createdById',
            'ownerId',
            ...(type.fields.lastWorkerId ? ['lastWorkerId'] : []),
          ]
        : [];
    const targets = conditions.map((item) =>
      this.filterTarget(type, item.field, visibleSet, hidden),
    );
    const lineRelations = this.lineRelations(targets);
    const sort = (query.sort?.length ? query.sort : ['-createdAt']).map(
      (item) => {
        const descending = item.startsWith('-');
        const field = descending ? item.slice(1) : item;
        this.assertReadable(type, field, visibleSet);
        return { field, descending };
      },
    );
    // A catalog column sorts by the code of the record it names, read through the field's relation.
    const byCode = new Set(
      sort
        .map((item) => item.field)
        .filter((field) => type.fields[field]?.type === 'catalog'),
    );
    const relations = {
      ...lineRelations,
      ...Object.fromEntries(
        [...byCode].map((field) => [
          catalogRelation(field),
          { scope: true as const, fields: ['id', 'code'] },
        ]),
      ),
    };
    /**
     * The last key, `id`, runs the way the first one does (perf-database.md 1c): newest first reads the
     * `(created_at, id)` index backwards, which gives `id` descending, so the database needs no extra sort. The order
     * among records with an equal first key is not one anybody relies on; it only has to be total.
     */
    const idDescending = sort[0]?.descending === true;
    const order = (s: SortBuilder) => [
      ...sort.map((item) => {
        const key = s.field(
          byCode.has(item.field)
            ? `${catalogRelation(item.field)}.code`
            : item.field,
        );
        return item.descending ? key.desc() : key.asc();
      }),
      idDescending ? s.field('id').desc() : s.field('id').asc(),
    ];
    const connection = options.connection ?? this.database.connection();
    const context: FilterContext = {
      userId: caller.userId,
      snapshot: await this.organization().snapshot(),
      branches: await this.branches(type, conditions, targets),
      ...(type.shownStatus && conditions.some((item) => item.field === 'status')
        ? {
            shown: {
              from: type.shownStatus.from,
              to: type.shownStatus.to,
              ids: await type.shownStatus.records(connection),
            },
          }
        : {}),
    };
    const words = searchWords(query.q, type);
    // What each word finds among the names the type also searches (an operation's, an item's).
    const named = new Map<string, readonly (readonly [string, string])[]>();
    for (const word of words) {
      const hits: (readonly [string, string])[] = [];
      for (const [field, table] of Object.entries(type.searchRefs ?? {})) {
        const rows = await connection.query
          .selectFrom(table)
          .select(['id'])
          .where('searchText', 'like', `%${word}%`)
          .limit(100)
          .execute<{ id: string }>();
        hits.push(...rows.map((row) => [field, String(row.id)] as const));
      }
      named.set(word, hits);
    }
    const hidesCancelled =
      query.includeCancelled === false && type.kind === 'document';
    /** The filter, the search words and, for a ranking partition, its extra conditions; all joined with AND. */
    const where = (extra?: (f: FilterBuilder) => FilterNode[]) => {
      const nodes = (f: FilterBuilder) => [
        ...conditions.map((item, index) =>
          this.condition(f, targets[index], item, context),
        ),
        ...virtual.map((groups) =>
          f.or(
            groups.map((group) =>
              f.and(
                group.map((item) =>
                  this.condition(
                    f,
                    this.filterTarget(type, item.field, visibleSet, hidden),
                    item,
                    context,
                  ),
                ),
              ),
            ),
          ),
        ),
        ...words.map((word) => {
          const text = f.string('searchText').includes(word);
          const hits = named.get(word);
          return hits?.length
            ? f.or([text, ...hits.map(([field, id]) => f.string(field).eq(id))])
            : text;
        }),
        ...(wantsMine && type.kind === 'document'
          ? [
              f.or([
                ...mineColumns.map((column) =>
                  f.string(column).eq(caller.userId),
                ),
                f.string('viewerUsers').includes(token(caller.userId)),
              ]),
            ]
          : []),
        ...(hidesCancelled ? [f.string('status').ne('cancelled')] : []),
        ...(query.ids
          ? [f.or(query.ids.slice(0, 200).map((id) => f.string('id').eq(id)))]
          : []),
        ...(extra?.(f) ?? []),
      ];
      return buildFilter((f) => f.and(nodes(f)));
    };
    if (query.ids && !query.ids.length)
      return {
        items: [],
        hasMore: false,
        ...(query.count ? { total: 0, totalCapped: false } : {}),
        refs: { users: {}, units: {}, catalogs: {} },
      };
    const filtered =
      conditions.length > 0 ||
      virtual.length > 0 ||
      words.length > 0 ||
      hidesCancelled ||
      query.ids !== undefined;
    // Approvers see every group of their document; catalogs have no approval.
    const needsApprover =
      type.kind === 'document' &&
      type.fieldGroups.some((group) => levels.get(group.key) === 'hidden');
    // The filter's and the search's columns must be readable for the repository to filter on them.
    const searchColumns = [
      ...(words.length ? ['searchText'] : []),
      // The ids a searched name stands for (`searchRefs`).
      ...[...named.values()].flat().map(([field]) => field),
      ...(mineColumns.length ? [...mineColumns, 'viewerUsers'] : []),
      ...(hidesCancelled ? ['status'] : []),
      ...virtual.flatMap((groups) =>
        groups.flatMap((group) => group.map((item) => item.field)),
      ),
    ];
    const repository = connection
      .repository(type.collection)
      .withPolicy(
        this.policy(
          scope,
          [
            ...(needsApprover ? [...visible, 'approverUsers'] : visible),
            ...searchColumns,
          ],
          relations,
        ),
      );
    const limit = Math.min(
      Math.max(query.limit ?? 20, 1),
      options.scan ? MAX_SCAN : MAX_LIMIT,
    );
    const offset = Math.max(query.offset ?? 0, 0);
    if (options.idsOnly) {
      if (words.length && !query.sort?.length)
        throw new Error('idsOnly cannot follow a ranked search.');
      const ids = (await connection
        .repository(type.collection)
        .withPolicy(
          this.policy(
            scope,
            [
              ...new Set([
                'id',
                ...sort.map((item) => item.field),
                ...searchColumns,
                ...targets
                  .filter((target) => !target.line)
                  .map((target) => target.column),
              ]),
            ],
            relations,
          ),
        )
        .findMany({
          ...(filtered ? { filter: where() } : {}),
          sort: order,
        })) as DocumentRecord[];
      const items: DocumentRecord[] = ids.map((row) => ({ id: row.id }));
      return {
        items,
        hasMore: false,
        total: items.length,
        totalCapped: false,
        refs: { users: {}, units: {}, catalogs: {} },
      };
    }
    const find = async (
      filter: FilterAst | undefined,
      skip: number,
      take: number,
    ) =>
      (await repository.findMany({
        ...(filter ? { filter } : {}),
        sort: order,
        limit: take,
        offset: skip,
      })) as DocumentRecord[];
    const page = (take: number) =>
      words.length && !query.sort?.length
        ? this.rankedPage(find, where, words, offset, take)
        : find(filtered ? where() : undefined, offset, take);
    if (options.scan) {
      const items = (
        await this.withApproverGroups(
          connection,
          caller,
          type,
          levels,
          await page(limit),
        )
      ).map((row) => this.stripInternal(row));
      // An export writes the state the screen shows.
      const shown = type.shownStatus;
      if (shown) {
        const ids = new Set(await shown.records(connection));
        for (const [index, row] of items.entries())
          if (row.status === shown.from && ids.has(String(row.id)))
            items[index] = { ...row, status: shown.to };
      }
      return {
        items,
        hasMore: false,
        total: items.length,
        totalCapped: false,
        refs: await this.refsOf(type, items, context.snapshot, connection),
      };
    }
    /** The capped count (perf-database.md 1a): at most `TOTAL_CAP + 1` ids, only when the caller asked. */
    const count = async () =>
      (
        (await connection
          .repository(type.collection)
          .withPolicy(
            this.policy(
              scope,
              [
                'id',
                ...searchColumns,
                ...targets
                  .filter((target) => !target.line)
                  .map((target) => target.column),
              ],
              relations,
            ),
          )
          .findMany({
            ...(filtered ? { filter: where() } : {}),
            limit: TOTAL_CAP + 1,
          })) as DocumentRecord[]
      ).length;
    if (options.countOnly) {
      const counted = await count();
      return {
        items: [],
        hasMore: false,
        total: Math.min(counted, TOTAL_CAP),
        totalCapped: counted > TOTAL_CAP,
        refs: { users: {}, units: {}, catalogs: {} },
      };
    }
    // On PostgreSQL the count runs beside the page, on a connection of its own from the pool, as the audit trail's
    // does; on SQLite (one connection) and inside a caller's transaction it runs after the page.
    const beside =
      query.count === true &&
      !options.connection &&
      connection.dialect === 'postgres';
    const counting = beside ? count() : undefined;
    counting?.catch(() => undefined);
    // One record more than the page shows says whether another page follows.
    const read = await page(limit + 1);
    const hasMore = read.length > limit;
    const counted = counting
      ? await counting
      : query.count === true
        ? await count()
        : undefined;
    const items = await this.withApproverGroups(
      connection,
      caller,
      type,
      levels,
      read.slice(0, limit),
    );
    const plain = items.map((row) => this.stripInternal(row));
    const stripped = type.annotate
      ? ((await type.annotate(connection, plain)) as DocumentRecord[])
      : plain;
    return {
      items: stripped,
      hasMore,
      ...(counted === undefined
        ? {}
        : {
            total: Math.min(counted, TOTAL_CAP),
            totalCapped: counted > TOTAL_CAP,
          }),
      refs: await this.refsOf(type, stripped, context.snapshot, connection),
    };
  }

  /**
   * A condition with `descendants` on a field that names a tree catalog stands for the whole branch: the ids given and
   * every record below them, read from the nested set in one query (ERPNext expands the same way, `get_descendants_of`).
   * Conditions on any other field keep their meaning (`descendants` is for units there, and ignored elsewhere).
   */
  private async branches(
    type: DocumentType,
    conditions: readonly DocumentFilterCondition[],
    targets: readonly FilterTarget[],
  ): Promise<Map<DocumentFilterCondition, readonly string[]> | undefined> {
    let found: Map<DocumentFilterCondition, readonly string[]> | undefined;
    for (const [index, item] of conditions.entries()) {
      if (!item.descendants || targets[index].line) continue;
      const catalog = type.fields[item.field]?.catalog;
      const target = catalog ? this.registry.get(catalog) : undefined;
      if (!target?.tree) continue;
      if (!['eq', 'ne', 'in', 'notIn'].includes(item.op)) continue;
      const given =
        typeof item.value === 'string'
          ? [item.value]
          : Array.isArray(item.value)
            ? (item.value as readonly string[])
            : [];
      const sql = await treeSql(this.database.connection(), target);
      found ??= new Map();
      found.set(item, await branchIds(sql, given));
    }
    return found;
  }

  /** The id fields of a type and what they hold: the common ones and the business fields declared with `ref`. */
  private refFields(type: DocumentType): [string, DocumentFieldRef][] {
    return [
      ...Object.entries(COMMON_REFS).filter(([name]) =>
        readColumnsOf(type).includes(name),
      ),
      ...Object.entries(type.fields)
        .filter(([, field]) => field.ref)
        .map(([name, field]): [string, DocumentFieldRef] => [name, field.ref!]),
    ];
  }

  /**
   * Names for the ids on returned records: units from the organisation snapshot in memory, people in one read of the
   * Users service. Only fields present on the records count, so a hidden group's ids are never named.
   */
  private async refsOf(
    type: DocumentType,
    records: readonly DocumentRecord[],
    snapshot: OrgSnapshot,
    connection?: DatabaseConnection,
  ): Promise<DocumentRefs> {
    const userIds = new Set<string>();
    const units: Record<string, string> = {};
    for (const [name, ref] of this.refFields(type))
      for (const record of records) {
        const value = record[name];
        if (typeof value !== 'string' || !value) continue;
        if (ref === 'user') userIds.add(value);
        else {
          const unit = snapshot.units.get(value);
          if (unit) units[value] = unit.title;
        }
      }
    const users: Record<string, string> = {};
    const service = this.users();
    if (service && userIds.size) {
      const scoped = connection ? service.withConnection(connection) : service;
      const page = await scoped.list({
        userIds: [...userIds],
        pageSize: userIds.size,
        kind: 'all',
      });
      for (const user of page.items) users[user.id] = user.name;
    }
    return {
      users,
      units,
      catalogs: await this.catalogLabels(
        connection ?? this.database.connection(),
        type,
        records,
      ),
    };
  }

  /**
   * Code and name of every catalog record the returned records and their lines name: one read per catalog. No
   * permission on that catalog is asked, since a label is reference data; only ids already on a record the caller reads
   * are looked up.
   */
  /**
   * The names of the catalog records some values of a type's own fields (and, under `lines`, of its line fields) name, by id: a change log's old and new values
   * (`{ customer: "<id>" }`), so the Nhật ký tab reads "Thuế GTGT 10%", never the id (owner 2026-12-21). Like
   * `catalogLabels`, no right on the named catalog is asked; only ids the caller's readable rows hold are looked up.
   */
  async catalogNames(
    typeKey: string,
    rows: readonly Readonly<Record<string, unknown>>[],
  ): Promise<Record<string, string>> {
    const type = this.registry.get(typeKey);
    if (!type || !rows.length) return {};
    const labels = await this.catalogLabels(
      this.database.connection(),
      type,
      rows,
    );
    const names: Record<string, string> = {};
    for (const found of Object.values(labels))
      for (const [id, label] of Object.entries(found)) {
        const name = [label.number, label.name ?? label.code]
          .filter(Boolean)
          .join(' ');
        if (name) names[id] = name;
      }
    return names;
  }

  private async catalogLabels(
    connection: DatabaseConnection,
    type: DocumentType,
    records: readonly DocumentRecord[],
  ): Promise<DocumentRefs['catalogs']> {
    const wanted = new Map<string, Set<string>>();
    const collect = (
      fields: Readonly<Record<string, DocumentFieldDefinition>>,
      row: Readonly<Record<string, unknown>>,
    ) => {
      for (const [name, field] of Object.entries(fields)) {
        const value = row[name];
        if (!field.catalog || typeof value !== 'string' || !value) continue;
        const ids = wanted.get(field.catalog) ?? new Set<string>();
        wanted.set(field.catalog, ids.add(value));
      }
    };
    for (const record of records) {
      collect(type.fields, record);
      const lines = record.lines as
        Record<string, Record<string, unknown>[]> | undefined;
      for (const line of type.lines)
        for (const row of lines?.[line.key] ?? []) collect(line.fields, row);
    }
    const result: Record<string, Record<string, CatalogLabel>> = {};
    for (const [key, set] of wanted) {
      const target = this.registry.get(key);
      if (!target) continue;
      const ids = [...set];
      const labels: Record<string, CatalogLabel> = {};
      const numberField = NUMBER_FIELD[key];
      for (let at = 0; at < ids.length; at += 500)
        for (const row of await connection.query
          .selectFrom(target.collection)
          .select([
            'id',
            'code',
            'name',
            'active',
            ...(target.titleField ? [target.titleField] : []),
            ...(numberField ? [numberField] : []),
            ...(key === 'account' ? ['rootType'] : []),
            ...(key === 'item' ? ['imageFileId', 'isStockItem'] : []),
          ])
          .where('id', 'in', ids.slice(at, at + 500))
          .execute<Record<string, unknown>>())
          labels[String(row.id)] = {
            code: textOrNull(row.code),
            name: textOrNull(row[target.titleField ?? 'name']),
            active: isOn(row.active),
            ...(numberField ? { number: textOrNull(row[numberField]) } : {}),
            ...(key === 'account'
              ? { rootType: textOrNull(row.rootType) || null }
              : {}),
            ...(key === 'item'
              ? {
                  imageFileId: textOrNull(row.imageFileId) || null,
                  // A service is neither received nor delivered (#277).
                  stock: isOn(row.isStockItem),
                }
              : {}),
          };
      result[key] = labels;
    }
    return result;
  }

  /** The countries, as a picker reads them. No right is checked here: callers do (the company screen). */
  countryOptions(
    search: string,
    ids: readonly string[],
  ): Promise<DocumentRefOption[]> {
    const country = this.type('country');
    return this.catalogOptions(
      country,
      country,
      search.trim(),
      [...new Set(ids)].slice(0, MAX_IN_VALUES),
    );
  }

  /**
   * The choices of a catalog field: records in use by code, searched like the catalog's own list with an exact code
   * first, or the chosen `ids` whatever their state.
   */
  private async catalogOptions(
    asking: DocumentType,
    target: DocumentType,
    search: string,
    ids: readonly string[],
    pick?: TreePick,
    first: readonly string[] = [],
  ): Promise<DocumentRefOption[]> {
    // An open form's field may point at a switched-off catalog (an item's account): it offers nothing.
    // Accounting documents still pick a party when Bán hàng or Mua hàng is off (an accounting document is refused
    // itself when Kế toán is).
    if (
      !isLent(asking.key, target.key) &&
      (await this.features()).types.has(target.key)
    )
      return [];
    const words = searchWords(search, target);
    const repository = this.database
      .connection()
      .repository(target.collection)
      .withPolicy(
        this.policy(true, [
          'id',
          'code',
          'name',
          'active',
          'searchText',
          ...(target.titleField ? [target.titleField] : []),
          ...(NUMBER_FIELD[target.key] ? [NUMBER_FIELD[target.key]] : []),
          ...(target.key === 'account' ? ['rootType'] : []),
          ...(target.key === 'item' ? ['imageFileId'] : []),
          ...(pick?.fields ?? []),
        ]),
      );
    const find = async (
      text: readonly string[],
      limit: number,
      only: readonly string[] = [],
    ): Promise<DocumentRecord[]> =>
      await repository.findMany({
        filter: buildFilter((f) =>
          f.and(
            ids.length
              ? [f.or(ids.map((id) => f.string('id').eq(id)))]
              : [
                  f.boolean('active').isTrue(),
                  ...text.map((part) => f.string('searchText').includes(part)),
                  ...(pick?.nodes(f) ?? []),
                  ...(only.length
                    ? [f.or(only.map((id) => f.string('id').eq(id)))]
                    : []),
                ],
          ),
        ),
        sort: (s) => [s.field('code').asc(), s.field('id').asc()],
        limit,
      });
    let rows = await find(words, ids.length || OPTIONS_PAGE);
    if (first.length) {
      const ahead = await find(
        words,
        OPTIONS_PAGE,
        first.slice(0, MAX_IN_VALUES),
      );
      rows = [
        ...ahead,
        ...rows.filter((row) => !ahead.some((match) => match.id === row.id)),
      ].slice(0, OPTIONS_PAGE);
    }
    const typed = normalizeSearch(search);
    if (typed && !ids.length) {
      // A record whose code is exactly the typed text comes first, even past the first page: `searchText` of a
      // catalog starts with `|code|`.
      const isCode = (row: DocumentRecord) =>
        normalizeSearch(textOrNull(row.code) ?? '') === typed;
      const exact = (await find([`|${typed}|`], OPTIONS_PAGE)).filter(isCode);
      // Then by how the typed words stand in a searched field: at its start, at the start of a word, together, and only
      // then apart or inside a word ("ro nhua tron": "Rổ nhựa tròn" before "Hạt nhựa PC trong").
      const tiers: DocumentRecord[] = [...exact];
      for (const lead of [`|${typed}`, ` ${typed}`, typed])
        tiers.push(...(await find([...words, lead], OPTIONS_PAGE)));
      rows = [
        ...new Map(
          [...tiers, ...rows].map((row) => [String(row.id), row] as const),
        ).values(),
      ].slice(0, OPTIONS_PAGE);
    }
    const numberField = NUMBER_FIELD[target.key];
    return rows.map((row) => ({
      id: String(row.id),
      name:
        textOrNull(row[target.titleField ?? 'name']) ??
        textOrNull(row.name) ??
        textOrNull(row.code) ??
        String(row.id),
      code: textOrNull(row.code),
      active: isOn(row.active),
      ...(numberField ? { number: textOrNull(row[numberField]) || null } : {}),
      ...(target.key === 'account'
        ? { rootType: textOrNull(row.rootType) || null }
        : {}),
      ...(target.key === 'item'
        ? { imageFileId: textOrNull(row.imageFileId) || null }
        : {}),
    }));
  }

  /**
   * Which records of a tree catalog a field's picker lists (ERPNext filters the picker only and the server accepts the
   * rest): the tree's own parent field lists groups, without the record being edited (customer_group.js 5 to 13,
   * territory.js 15 to 20, item_group.js 12; the owner asked for what lies below it to be left out as well, which
   * ERPNext refuses only on save); another field lists leaves (`is_group: 0`, customer.js 240 to 254,
   * item.js 76) unless it says `treeNodes: 'any'`, and a list filter picks any node.
   */
  private async treePick(
    type: DocumentType,
    field: string,
    definition: DocumentFieldDefinition,
    target: DocumentType,
    input: { readonly exclude?: string; readonly purpose?: 'edit' | 'filter' },
  ): Promise<TreePick | undefined> {
    const tree = target.tree;
    if (!tree) return undefined;
    const own = type.key === target.key && field === tree.parentField;
    const mode = own
      ? 'group'
      : input.purpose === 'filter' || definition.treeNodes === 'any'
        ? 'any'
        : 'leaf';
    let outside: TreeNode | undefined;
    if (own && input.exclude)
      outside = await readNode(
        await treeSql(this.database.connection(), target),
        input.exclude,
      );
    if (mode === 'any' && !outside) return undefined;
    return {
      fields: [tree.groupField, 'lft'],
      nodes: (f) => [
        ...(mode === 'group'
          ? [f.boolean(tree.groupField).isTrue()]
          : mode === 'leaf'
            ? [f.boolean(tree.groupField).isFalse()]
            : []),
        // Everything below the record has its `lft` inside the record's range.
        ...(outside
          ? [
              f.or([
                f.number('lft').lt(outside.lft),
                f.number('lft').gt(outside.rgt),
              ]),
            ]
          : []),
      ],
    };
  }

  /**
   * The children of a node of a tree catalog (the roots when `parentId` is left out), in tree order, for a tree that
   * loads level by level. Anyone whose role may view the catalog reads it, as with a picker.
   */
  async treeChildren(
    caller: DocumentCaller,
    typeKey: string,
    parentId: string | undefined,
    limit: number,
  ): Promise<{ items: TreeListing[]; hasMore: boolean }> {
    const { type, sql } = await this.treeReader(caller, typeKey);
    if (parentId && !(await readNode(sql, parentId)))
      throw new DocumentError(
        'DOC_NOT_FOUND',
        `There is no ${type.key} ${parentId}.`,
      );
    return childrenOf(sql, parentId ?? null, limit);
  }

  /** The ancestors of a node of a tree catalog, the root first and the node's parent last. */
  async treeAncestors(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
  ): Promise<TreeListing[]> {
    const { type, sql } = await this.treeReader(caller, typeKey);
    const node = await readNode(sql, id);
    if (!node)
      throw new DocumentError(
        'DOC_NOT_FOUND',
        `There is no ${type.key} ${id}.`,
      );
    return ancestorsOf(sql, node);
  }

  private async treeReader(
    caller: DocumentCaller,
    typeKey: string,
  ): Promise<{ type: DocumentType; sql: TreeSql }> {
    const type = this.type(typeKey);
    if (!type.tree)
      throw new DocumentError(
        'DOC_TYPE_NOT_FOUND',
        `${type.key} is not a tree catalog.`,
      );
    if ((await this.roleScope(caller, type, 'view')) === false)
      throw new DocumentError('ACTION_DENIED', `You may not view ${type.key}.`);
    return { type, sql: await treeSql(this.database.connection(), type) };
  }

  /** {@link refsOf} for one record the caller has already read (the record page). */
  async refsFor(
    typeKey: string,
    records: readonly DocumentRecord[],
  ): Promise<DocumentRefs> {
    return this.refsOf(
      this.type(typeKey),
      records,
      await this.organization().snapshot(),
    );
  }

  /**
   * The choices of a person, unit or catalog field for its filter and its editor, to anyone whose role views the type:
   * enabled people by name (name only, no address), active units by title without accents, or catalog records in use
   * (`<line>.<field>` for a line field). `ids` names chosen values that a link carries. A field outside the caller's groups is refused like a filter on it.
   */
  async refOptions(
    caller: DocumentCaller,
    typeKey: string,
    field: string,
    input: {
      readonly search?: string;
      readonly ids?: readonly string[];
      /** A tree catalog's parent picker: the record being edited, which it and its descendants cannot be the parent of. */
      readonly exclude?: string;
      /** `filter`: a list filter, which may pick any node of a tree. Anything else is a form field. */
      readonly purpose?: 'edit' | 'filter';
      /** An account field only: the types of account the picker offers (the money side of a payment is cash or bank). */
      readonly accountType?: readonly string[];
      /** A letter head field only: what the letter heads offered are for, as the company's two pickers narrow them (`company.js:79-95`). */
      readonly letterHeadFor?: 'docType' | 'report';
    },
  ): Promise<DocumentRefOption[]> {
    const type = this.type(typeKey);
    // A role's view, not the automatic sources: everyone has those on a document, and the picker lists the directory.
    if ((await this.roleScope(caller, type, 'view')) === false)
      throw new DocumentError('ACTION_DENIED', `You may not view ${type.key}.`);
    const ref = this.refFields(type).find(([name]) => name === field)?.[1];
    const catalog = catalogFieldsOf(type).find(([name]) => name === field)?.[1]
      .catalog;
    if (!ref && !catalog)
      throw new DocumentError(
        'FIELD_NOT_ALLOWED',
        `${field} does not hold a person, a unit or a catalog record.`,
        field,
      );
    // A line field belongs to no information group.
    if (!field.includes('.'))
      this.assertReadable(
        type,
        field,
        new Set(
          this.visibleFields(
            type,
            await this.groupLevels(caller, type),
            await this.hiddenOf(type),
          ),
        ),
      );
    const ids = [...new Set(input.ids ?? [])].slice(0, MAX_IN_VALUES);
    const search = input.search?.trim() ?? '';
    if (catalog) {
      const target = this.type(catalog);
      const definition = catalogFieldsOf(type).find(
        ([name]) => name === field,
      )![1];
      return this.catalogOptions(
        type,
        target,
        search,
        ids,
        wherePick(
          wherePick(
            await this.treePick(type, field, definition, target, input),
            input.purpose === 'filter' ? undefined : definition.pickWhere,
            input.purpose === 'filter' ? undefined : definition.pickWhereAny,
          ),
          target.key === 'account' && input.accountType?.length
            ? { accountType: input.accountType }
            : target.key === 'letterHead' && input.letterHeadFor
              ? { letterHeadFor: input.letterHeadFor }
              : undefined,
        ),
        ids.length || !definition.pickFirst
          ? []
          : await definition.pickFirst(this.database.connection()),
      );
    }
    if (ref === 'unit') {
      const snapshot = await this.organization().snapshot();
      const words = searchWords(search);
      return [...snapshot.units.values()]
        .filter((unit) =>
          ids.length
            ? ids.includes(unit.id)
            : snapshot.effective.has(unit.id) &&
              words.every((word) =>
                normalizeSearch(`${unit.title} ${unit.id}`).includes(word),
              ),
        )
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .slice(0, ids.length || OPTIONS_PAGE)
        .map((unit) => ({
          id: unit.id,
          name: unit.title,
          parentId: unit.parentId,
        }));
    }
    if (!ids.length) return this.searchPeople(search, OPTIONS_PAGE);
    const service = this.users();
    if (!service) return [];
    const page = await service.list({
      userIds: ids,
      pageSize: ids.length,
      kind: 'all',
    });
    return page.items.map((user) => ({ id: user.id, name: user.name }));
  }

  /**
   * The records of one target catalog for a dynamic link field (`party`, by the `partyType` the form holds): active ones by name
   * and code, twenty at a time, or those `ids` name. To anyone whose role views the type, as `refOptions` is.
   */
  async dynamicLinkOptions(
    caller: DocumentCaller,
    typeKey: string,
    field: string,
    target: string,
    input: { readonly search?: string; readonly ids?: readonly string[] },
  ): Promise<DocumentRefOption[]> {
    await this.assertCanView(caller, typeKey);
    const type = this.type(typeKey);
    // `<line>.<field>` names a dynamic link of a line table (the party of a journal entry line); a line field belongs to no
    // information group, as in `refOptions`.
    const [lineKey, lineField] = field.split('.');
    const link = lineField
      ? type.lines.find((line) => line.key === lineKey)?.fields[lineField]
          ?.dynamicLink
      : type.fields[field]?.dynamicLink;
    if (!link)
      throw new DocumentError(
        'FIELD_NOT_ALLOWED',
        `${field} is not a dynamic link.`,
        field,
      );
    if (!lineField)
      this.assertReadable(
        type,
        field,
        new Set(
          this.visibleFields(
            type,
            await this.groupLevels(caller, type),
            await this.hiddenOf(type),
          ),
        ),
      );
    if (!link.targets.includes(target))
      throw new DocumentError(
        'INVALID_VALUE',
        `${field} cannot name a ${target}.`,
        link.typeField,
      );
    return this.catalogOptions(
      type,
      this.type(target),
      input.search?.trim() ?? '',
      [...new Set(input.ids ?? [])].slice(0, MAX_IN_VALUES),
    );
  }

  /**
   * Enabled people matching a typed name, `limit` at most, by name. A search ignores accents and case, as every other
   * person picker does (UX review F6): "tran" finds "Trần". No view right is checked here: callers do.
   */
  async searchPeople(
    search: string,
    limit: number,
  ): Promise<DocumentRefOption[]> {
    const directory = this.directory();
    if (directory) {
      const { items } = await directory.options({
        search,
        page: 1,
        pageSize: limit,
      });
      return items.map((person) => ({ id: person.id, name: person.name }));
    }
    const service = this.users();
    if (!service) return [];
    const page = await service.list({
      search: search || undefined,
      status: 'enabled',
      pageSize: limit,
      sort: 'name',
      order: 'asc',
    });
    return page.items.map((user) => ({ id: user.id, name: user.name }));
  }

  /**
   * What a new record's form needs of its number: whether one may be typed by hand ("Cho nhập tay" on the numbering page). A
   * catalog named by its own fields never takes a number, so it says no. Anyone who may view the type may ask.
   */
  async numberingOf(
    caller: DocumentCaller,
    typeKey: string,
  ): Promise<{ readonly manualNumber: boolean }> {
    const type = this.type(typeKey);
    if ((await this.viewScope(caller, type)) === false)
      throw new DocumentError('ACTION_DENIED', `You may not view ${type.key}.`);
    if (type.kind === 'catalog' && type.naming) return { manualNumber: false };
    const numbering = this.numbering();
    return {
      manualNumber: numbering
        ? await numbering.manualNumber(type.key)
        : type.kind === 'catalog',
    };
  }

  /**
   * The type as a list page sees it: the common columns and the business fields the caller can read (fields of hidden
   * groups are left out, so their names do not leak either), which of them filter and search, and the line tables.
   */
  async describe(
    caller: DocumentCaller,
    typeKey: string,
  ): Promise<DocumentTypeDescription> {
    const type = this.type(typeKey);
    if ((await this.viewScope(caller, type)) === false)
      throw new DocumentError('ACTION_DENIED', `You may not view ${type.key}.`);
    const levels = await this.groupLevels(caller, type);
    const hidden = await this.hiddenFor(type, levels);
    const visible = new Set(this.visibleFields(type, levels, hidden));
    const filterable = new Set([
      ...(type.kind === 'document' ? DOCUMENT_FILTERABLE : CATALOG_FILTERABLE),
      ...type.processModel.progressColumns,
    ]);
    // A progress column is titled by its part ("Tiến độ" of what the part makes).
    const partTitles = new Map(
      type.processModel.parts.map((part) => [
        `progress${part.key.charAt(0).toUpperCase()}${part.key.slice(1)}`,
        part.title,
      ]),
    );
    const common = readColumnsOf(type)
      .filter((name) => name !== 'id')
      .map((name): DescribedField => ({
        name,
        type: this.fieldType(type, name)!,
        title: partTitles.get(name) ?? `documents.columns.${name}`,
        common: true,
        filterable: filterable.has(name),
        searchable: ['number', 'referenceNo', 'code'].includes(name),
        ...(COMMON_REFS[name] ? { ref: COMMON_REFS[name] } : {}),
      }));
    const offered = (await this.rules.get(type.key)?.offeredOptions?.()) ?? {};
    // The short forms have no box to choose it: a new record takes the discount off the goods, before tax, so the
    // figures of the totals strip add up (owner, 2026-12-26).
    const short = await isShortEntry(this.database.connection());
    const defaultOf = (name: string, field: DocumentFieldDefinition) =>
      short && name === 'applyDiscountOn' ? 'netTotal' : field.default;
    const business = (
      fields: Readonly<Record<string, DocumentFieldDefinition>>,
      groupOf?: ReadonlyMap<string, string>,
      narrowed: Readonly<Record<string, readonly string[]>> = {},
    ) =>
      Object.entries(fields).map(([name, field]): DescribedField => ({
        name,
        type: field.type,
        title: field.title,
        common: false,
        filterable: field.filterable === true,
        searchable: field.searchable === true,
        ...(field.ref ? { ref: field.ref } : {}),
        ...(groupOf?.get(name) ? { group: groupOf.get(name) } : {}),
        ...(field.required ? { required: true } : {}),
        ...(field.maxLength ? { maxLength: field.maxLength } : {}),
        ...(field.min !== undefined ? { min: field.min } : {}),
        ...(field.max !== undefined ? { max: field.max } : {}),
        ...(field.catalog ? { catalog: field.catalog } : {}),
        ...(field.dynamicLink ? { dynamicLink: field.dynamicLink } : {}),
        ...(field.options
          ? {
              options: narrowed[name]
                ? field.options.filter((one) =>
                    narrowed[name].includes(one.value),
                  )
                : field.options,
            }
          : {}),
        // A form holds every value as text, so a boolean's default is described as "true" or "false".
        ...(defaultOf(name, field) !== undefined
          ? { default: String(defaultOf(name, field)) }
          : {}),
      }));
    return {
      key: type.key,
      kind: type.kind,
      title: type.title,
      subsystem: type.subsystem,
      tone: this.registry.toneOf(type),
      statuses: type.kind === 'document' ? [...DOCUMENT_STATUSES] : [],
      // What the button of a new document reads: "Gửi duyệt" while a flow takes the type, else "Xác nhận".
      ...(type.kind === 'document'
        ? {
            submitLabel:
              (await this.engine()?.approvalGate().submitLabel(type.key)) ??
              ('confirm' as const),
          }
        : {}),
      fields: [
        ...common,
        ...business(type.fields, type.groupOf, offered).filter((field) =>
          visible.has(field.name),
        ),
      ],
      lines: type.lines
        .filter((line) => !hiddenTable(hidden, line.key))
        .map((line) => ({
          key: line.key,
          title: line.title,
          fields: business(line.fields).filter(
            (field) => !hiddenColumn(hidden, line.key, field.name),
          ),
          ...(line.unique?.length ? { unique: line.unique } : {}),
        })),
    };
  }

  /** One record, or 404 with a denied audit row when it exists outside the person's scope. */
  /**
   * What the person reads and writes of a type (phase 12, Excel): `visible` the fields of every record they open,
   * `writable` the business fields they may set (outside every group, or in a group they have at "Xem và sửa"), and the
   * level of each information group. Hidden groups are in neither list, so they are absent from files and templates.
   */
  async fieldAccess(
    caller: DocumentCaller,
    typeKey: string,
  ): Promise<{
    readonly visible: readonly string[];
    readonly writable: readonly string[];
    /** The columns of the first line table a file may hold: all of them unless a part switched off hides some. */
    readonly lineFields: readonly string[];
    readonly levels: ReadonlyMap<string, GroupLevel>;
  }> {
    const type = this.type(typeKey);
    const levels = await this.groupLevels(caller, type);
    const hidden = await this.hiddenFor(type, levels);
    return {
      visible: this.visibleFields(type, levels, hidden),
      writable: Object.keys(type.fields).filter((name) => {
        if (hiddenHeader(hidden, name) || type.fields[name].serverOnly)
          return false;
        const group = type.groupOf.get(name);
        return !group || levels.get(group) === 'edit';
      }),
      lineFields: type.lines.length
        ? Object.keys(type.lines[0].fields).filter(
            (name) => !hiddenColumn(hidden, type.lines[0].key, name),
          )
        : [],
      levels,
    };
  }

  /**
   * The records an Excel import names by key (permissions.md, "Nhập theo mã"): the code of a catalog, the reference
   * number of a document. For each key found: its id, whether the person may open it and update it, and, when they may
   * open it, its visible fields (and its lines, for a document). A key held by a record outside the person's view is
   * reported as `hidden`, so the import neither updates it nor creates a second record with the same key.
   */
  async importLookup(
    caller: DocumentCaller,
    typeKey: string,
    keys: readonly string[],
  ): Promise<
    Map<
      string,
      | { readonly hidden: true; readonly ids: readonly string[] }
      | {
          readonly hidden: false;
          readonly ids: readonly string[];
          readonly record: DocumentRecord;
          readonly updatable: boolean;
        }
    >
  > {
    const type = this.type(typeKey);
    const keyColumn = type.kind === 'catalog' ? 'code' : 'referenceNo';
    const result = new Map<
      string,
      | { hidden: true; ids: string[] }
      | {
          hidden: false;
          ids: string[];
          record: DocumentRecord;
          updatable: boolean;
        }
    >();
    const wanted = [...new Set(keys.filter(Boolean))];
    if (!wanted.length) return result;
    const connection = this.database.connection();
    const byKey = new Map<string, string[]>();
    for (let at = 0; at < wanted.length; at += 500) {
      const rows = await connection.query
        .selectFrom(type.collection)
        .select(['id', keyColumn])
        .where(keyColumn, 'in', wanted.slice(at, at + 500))
        .execute<Record<string, unknown>>();
      for (const row of rows) {
        const key = String(row[keyColumn]);
        byKey.set(key, [...(byKey.get(key) ?? []), String(row.id)]);
      }
    }
    if (!byKey.size) return result;
    const view = await this.viewScope(caller, type);
    const update = await this.roleScope(caller, type, 'update');
    const levels = await this.groupLevels(caller, type);
    const visible = this.visibleFields(type, levels, await this.hiddenOf(type));
    const ids = [...byKey.values()].flat();
    const seen = new Map<string, DocumentRecord>();
    const updatable = new Set<string>();
    for (let at = 0; at < ids.length; at += 200) {
      const chunk = ids.slice(at, at + 200);
      const filter = buildFilter((f) =>
        f.or(chunk.map((id) => f.string('id').eq(id))),
      );
      if (view !== false)
        for (const row of (await connection
          .repository(type.collection)
          .withPolicy(this.policy(view, visible))
          .findMany({ filter })) as DocumentRecord[])
          seen.set(String(row.id), this.stripInternal(row));
      if (update !== false)
        for (const row of (await connection
          .repository(type.collection)
          .withPolicy(this.policy(update, ['id']))
          .findMany({ filter })) as DocumentRecord[])
          updatable.add(String(row.id));
    }
    const lines =
      type.kind === 'document' && type.lines.length
        ? await this.process.readLines(connection, type, [...seen.keys()])
        : undefined;
    for (const [key, found] of byKey) {
      const record = found.length === 1 ? seen.get(found[0]) : undefined;
      if (!record) {
        result.set(key, { hidden: true, ids: found });
        continue;
      }
      if (lines) record.lines = lines.get(found[0]) ?? {};
      result.set(key, {
        hidden: false,
        ids: found,
        record: withoutHidden(await this.hiddenFor(type, levels), record),
        updatable: updatable.has(found[0]),
      });
    }
    return result;
  }

  /** The mark a form keeps of a record it has read; reading the record is the caller's to check first. */
  contentMark(typeKey: string, id: string): Promise<string> {
    return contentMarkOf(this.database.connection(), typeKey, id);
  }

  async get(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
  ): Promise<DocumentRecord> {
    // Never the names-only answer: opening a record of a catalog needs the right on the catalog ({@link namesOnly}).
    return this.guarded(() => this.getRecord(caller, typeKey, id));
  }

  /**
   * {@link get} for several records of one type at once, in the order asked: one read of the records and one per line
   * table, whatever their number (the rows of an overview). A record outside the person's view is left out.
   */
  async getMany(
    caller: DocumentCaller,
    typeKey: string,
    ids: readonly string[],
  ): Promise<DocumentRecord[]> {
    return this.guarded(async () => {
      if (!ids.length) return [];
      const type = this.type(typeKey);
      const scope = await this.viewScope(caller, type);
      if (scope === false) return [];
      const levels = await this.groupLevels(caller, type);
      const visible = this.visibleFields(
        type,
        levels,
        await this.hiddenOf(type),
      );
      const connection = this.database.connection();
      const found = (await connection
        .repository(type.collection)
        .withPolicy(
          this.policy(
            scope,
            type.kind === 'document' ? [...visible, 'approverUsers'] : visible,
          ),
        )
        .findMany({
          filter: buildFilter((f) =>
            f.or(ids.map((id) => f.string('id').eq(id))),
          ),
        })) as DocumentRecord[];
      const approving = new Set(
        found
          .filter((record) =>
            fromTokens(record.approverUsers).includes(caller.userId),
          )
          .map((record) => String(record.id)),
      );
      const records = await this.withApproverGroups(
        connection,
        caller,
        type,
        levels,
        found,
      );
      const lines = type.lines.length
        ? await this.process.readLines(
            connection,
            type,
            records.map((record) => String(record.id)),
          )
        : undefined;
      const forViewer = await this.hiddenFor(type, levels);
      const forApprover = approving.size
        ? await this.hiddenOf(type)
        : forViewer;
      const byId = new Map(
        records.map((record): [string, DocumentRecord] => {
          const id = String(record.id);
          if (lines) record.lines = lines.get(id) ?? {};
          return [
            id,
            withoutHidden(
              approving.has(id) ? forApprover : forViewer,
              this.stripInternal(record),
            ),
          ];
        }),
      );
      return ids.flatMap((id): DocumentRecord[] => {
        const record = byId.get(id);
        return record ? [record] : [];
      });
    });
  }

  private async getRecord(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
  ): Promise<DocumentRecord> {
    const type = this.type(typeKey);
    const scope = await this.viewScope(caller, type);
    const levels = await this.groupLevels(caller, type);
    const visible = this.visibleFields(type, levels, await this.hiddenOf(type));
    const connection = this.database.connection();
    const found =
      scope === false
        ? undefined
        : ((await connection
            .repository(type.collection)
            .withPolicy(
              this.policy(
                scope,
                type.kind === 'document'
                  ? [...visible, 'approverUsers']
                  : visible,
              ),
            )
            .findOne({ filter: buildFilter((f) => f.string('id').eq(id)) })) as
            DocumentRecord | undefined);
    if (!found) await this.notFound(connection, type, id, 'view');
    const [record] = await this.withApproverGroups(
      connection,
      caller,
      type,
      levels,
      [found!],
    );
    // The lines come with one record, never with a list (phase 8): one read per line table.
    if (type.lines.length)
      record.lines =
        (await this.process.readLines(connection, type, [id])).get(id) ?? {};
    // A credit limit is selling money: whoever sees no selling price and may not edit the party is not sent it (a
    // driver reads the customer with the delivery note's page). An editor keeps the rows, or saving would drop them.
    if (
      (type.key === 'customer' || type.key === 'customerGroup') &&
      !(await this.canAct(caller, type, id, 'update')) &&
      !(await this.seesMoney(caller, 'price'))
    )
      record.lines = {
        ...(record.lines as Record<string, unknown>),
        creditLimits: [],
      };
    const approving = fromTokens(found!.approverUsers).includes(caller.userId);
    return withoutHidden(
      await (approving ? this.hiddenOf(type) : this.hiddenFor(type, levels)),
      this.stripInternal(record),
    );
  }

  /** Throws 404; when the record exists, first leaves the denied row of "Gọi thẳng API ngoài phạm vi". */
  private async notFound(
    connection: DatabaseConnection,
    type: DocumentType,
    id: string,
    action: string,
  ): Promise<never> {
    const exists = await connection.query
      .selectFrom(type.collection)
      .select(['id'])
      .where('id', '=', id)
      .executeTakeFirst<{ id: string }>();
    throw new DocumentError(
      'DOC_NOT_FOUND',
      `Record ${id} of ${type.key} was not found.`,
      undefined,
      exists
        ? { type: type.key, id, action, reason: 'OUT_OF_SCOPE' }
        : undefined,
    );
  }

  /**
   * The scopes a write needs, resolved before its transaction opens: authorization and the organisation read through
   * the root connection, which a transaction holding the only SQLite connection would wait on forever.
   */
  private async scopesFor(
    caller: DocumentCaller,
    type: DocumentType,
    action: string,
  ): Promise<{ action: Scope | false; view: Scope | false }> {
    return {
      action: await this.roleScope(caller, type, action),
      view: await this.viewScope(caller, type),
    };
  }

  /** Reads a record for an action inside a transaction: within the action's scope, every column. */
  private async forAction(
    tx: DatabaseConnection,
    scopes: { action: Scope | false; view: Scope | false },
    type: DocumentType,
    id: string,
    action: string,
  ): Promise<DocumentRecord> {
    const scope = scopes.action;
    const columns = [
      ...readColumnsOf(type),
      ...Object.keys(type.fields),
      ...(type.kind === 'document'
        ? [...INTERNAL_COLUMNS, ...PROCESS_COLUMNS]
        : []),
    ];
    const found =
      scope === false
        ? undefined
        : ((await tx
            .repository(type.collection)
            .withPolicy(this.policy(scope, columns))
            .findOne({ filter: buildFilter((f) => f.string('id').eq(id)) })) as
            DocumentRecord | undefined);
    if (found) return found;
    // Visible but not actionable: say so; invisible: 404 as if it did not exist.
    const viewScope = scopes.view;
    const visible =
      viewScope !== false &&
      (await tx
        .repository(type.collection)
        .withPolicy(this.policy(viewScope, ['id']))
        .findOne({ filter: buildFilter((f) => f.string('id').eq(id)) }));
    if (visible)
      // A 403: the HTTP audit middleware records it.
      throw new DocumentError(
        'ACTION_DENIED',
        `You may not ${action} this record.`,
      );
    return this.notFound(tx, type, id, action);
  }

  private validate(
    type: DocumentType,
    values: Readonly<Record<string, unknown>>,
    creating: boolean,
  ): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const [name, raw] of Object.entries(values)) {
      const definition = type.fields[name];
      if (!definition)
        throw new DocumentError(
          'FIELD_NOT_ALLOWED',
          `Unknown field ${name}.`,
          name,
        );
      result[name] = coerce(definition, name, raw);
    }
    if (creating)
      for (const [name, definition] of Object.entries(type.fields))
        // A value sent as null on a new record is a value not given: the default stands.
        if (
          definition.default !== undefined &&
          (!(name in result) || result[name] === null)
        )
          result[name] = definition.default;
    // A required field is there on a new record, and no edit empties it.
    for (const [name, definition] of Object.entries(type.fields))
      if (
        definition.required &&
        (creating || name in result) &&
        isBlank(result[name])
      )
        throw new DocumentError('INVALID_VALUE', `${name} is required.`, name);
    return result;
  }

  /**
   * Every record the written values and lines name must exist and be in use, except a value the record already held
   * (`held`), which stays while other things change. The named rows are locked until the transaction ends
   * (`FOR SHARE`), so none is deleted between this check and the commit: deleting locks the row before it counts who
   * names it. Catalogs are locked in the order of their keys and their rows in the order of their ids.
   */
  private async assertCatalogRefs(
    tx: DatabaseConnection,
    type: DocumentType,
    values: Readonly<Record<string, unknown>>,
    lines: PreparedLines | undefined,
    held?: {
      readonly values: Readonly<Record<string, unknown>>;
      readonly lines?: Readonly<Record<string, Record<string, unknown>[]>>;
    },
  ): Promise<void> {
    const wanted = new Map<
      string,
      Map<string, { path: string; held: boolean }>
    >();
    const want = (
      catalog: string,
      id: unknown,
      path: string,
      kept: boolean,
    ) => {
      if (typeof id !== 'string' || !id) return;
      const ids =
        wanted.get(catalog) ??
        new Map<string, { path: string; held: boolean }>();
      const known = ids.get(id);
      // One new use of an id is enough to ask that it is in use.
      if (!known || (known.held && !kept)) ids.set(id, { path, held: kept });
      wanted.set(catalog, ids);
    };
    for (const [name, value] of Object.entries(values)) {
      const catalog = type.fields[name]?.catalog;
      if (catalog) want(catalog, value, name, held?.values[name] === value);
    }
    for (const line of type.lines)
      for (const [name, field] of Object.entries(line.fields)) {
        if (!field.catalog) continue;
        const before = new Set(
          (held?.lines?.[line.key] ?? []).map((row) => row[name]),
        );
        (lines?.lines[line.key] ?? []).forEach((row, index) =>
          want(
            field.catalog!,
            row.values[name],
            `lines.${line.key}.${index}.${name}`,
            before.has(row.values[name]),
          ),
        );
      }
    for (const key of [...wanted.keys()].sort()) {
      const uses = wanted.get(key)!;
      const found = await this.lockRecords(
        tx,
        this.type(key),
        [...uses.keys()].sort(),
        'share',
      );
      for (const [id, use] of uses) {
        const active = found.get(id);
        if (active === undefined)
          throw new DocumentError(
            'REF_NOT_FOUND',
            `${use.path}: there is no ${key} ${id}.`,
            use.path,
          );
        if (!active && !use.held)
          throw new DocumentError(
            'REF_INACTIVE',
            `${use.path}: this ${key} is turned off.`,
            use.path,
          );
      }
    }
  }

  /**
   * Whether each catalog record of `ids` that exists is in use, its row locked on PostgreSQL and MySQL; SQLite runs one
   * writer at a time.
   */
  private async lockRecords(
    tx: DatabaseConnection,
    type: DocumentType,
    ids: readonly string[],
    mode: 'share' | 'update',
  ): Promise<Map<string, boolean>> {
    const found = new Map<string, boolean>();
    const knex = tx.dialect === 'sqlite' ? undefined : await tx.client<Knex>();
    const physical = knex
      ? await tx.collections.getPhysical(type.collection)
      : undefined;
    if (knex && !physical)
      throw new Error(`The table of ${type.collection} is unavailable.`);
    for (let at = 0; at < ids.length; at += 500) {
      const chunk = ids.slice(at, at + 500);
      let rows: Record<string, unknown>[];
      if (knex) {
        const query = knex(physical!.tableName)
          .select('id', 'active')
          .whereIn('id', chunk)
          .orderBy('id');
        void (mode === 'share' ? query.forShare() : query.forUpdate());
        rows = (await query) as Record<string, unknown>[];
      } else
        rows = await tx.query
          .selectFrom(type.collection)
          .select(['id', 'active'])
          .where('id', 'in', chunk)
          .execute<Record<string, unknown>>();
      for (const row of rows) found.set(String(row.id), isOn(row.active));
    }
    return found;
  }

  /**
   * Where a catalog record is named, as `assertNotInUse` counts it: by record type and line table, each up to the cap. Read
   * only; the delete dialog asks it first so a record in use never offers "Xoá" (docs/design/accounting-ui.md, "Làm lại 4").
   */
  private async usageOf(
    tx: DatabaseConnection,
    type: DocumentType,
    id: string,
  ): Promise<{
    count: number;
    capped: boolean;
    usages: {
      type: string;
      title: string;
      line: string | null;
      /** The line table's own name (a translation key), for the words of the dialog. */
      lineTitle: string | null;
      field: string;
      count: number;
    }[];
  }> {
    const usages: {
      type: string;
      title: string;
      line: string | null;
      /** The line table's own name (a translation key), for the words of the dialog. */
      lineTitle: string | null;
      field: string;
      count: number;
    }[] = [];
    let count = 0;
    for (const reference of this.registry.referencesTo(type.key)) {
      // Read through the column's index, and only as far as the answer shows.
      const found = (
        await tx.query
          .selectFrom(reference.collection)
          .select(['id'])
          .where(reference.field, '=', id)
          .limit(TOTAL_CAP + 1)
          .execute()
      ).length;
      if (!found) continue;
      count += found;
      usages.push({
        type: reference.type.key,
        title: reference.type.title,
        line: reference.line?.key ?? null,
        lineTitle: reference.line?.title ?? null,
        field: reference.field,
        count: Math.min(found, TOTAL_CAP),
      });
    }
    // Tables no document type owns (the company's settings row) name catalog records too; Frappe refuses on any link.
    for (const link of this.registry.externalLinksTo(type.key)) {
      const found = (
        await tx.query
          .selectFrom(link.collection)
          .select(['id'])
          .where(link.field, '=', id)
          .limit(TOTAL_CAP + 1)
          .execute()
      ).length;
      if (!found) continue;
      count += found;
      usages.push({
        type: link.key,
        title: this.registry.get(link.key)?.title ?? link.title,
        line: null,
        lineTitle: null,
        field: link.field,
        count: Math.min(found, TOTAL_CAP),
      });
    }
    return {
      count: Math.min(count, TOTAL_CAP),
      capped: count > TOTAL_CAP,
      usages,
    };
  }

  /** Refuses to delete a catalog record any record or line names, saying how many places do. */
  private async assertNotInUse(
    tx: DatabaseConnection,
    type: DocumentType,
    id: string,
  ): Promise<void> {
    const { count, capped, usages } = await this.usageOf(tx, type, id);
    if (!count) return;
    throw new DocumentError(
      'RECORD_IN_USE',
      `This record is used in ${count}${capped ? '+' : ''} place(s). Turn it off instead of deleting it.`,
      undefined,
      undefined,
      { count, capped, usages },
    );
  }

  /**
   * Where a catalog record is named (`GET …/usage`), for someone who may delete it: the same count `remove` refuses on, read
   * without changing anything. A document type has no usage to ask for.
   */
  async usage(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
  ): Promise<{
    count: number;
    capped: boolean;
    usages: {
      type: string;
      title: string;
      line: string | null;
      field: string;
      count: number;
    }[];
  }> {
    const type = this.type(typeKey);
    if (type.kind !== 'catalog')
      throw new DocumentError(
        'ACTION_DENIED',
        'Only a catalog record has a usage.',
      );
    const scopes = await this.scopesFor(caller, type, 'delete');
    return this.guarded(async () => {
      const connection = this.database.connection();
      await this.forAction(connection, scopes, type, id, 'delete');
      return this.usageOf(connection, type, id);
    });
  }

  /**
   * A new record of a tree catalog (nestedset.py, and `validate` of customer_group.py 39 to 41, item_group.py 33 to 37,
   * territory.py 36 to 39): takes the tree's lock, gives a record with no parent the root as its parent, and checks that
   * the parent is a group. Writes the parent back into `values`. The place in the tree is made at the insert.
   */
  private async placeInTree(
    tx: DatabaseConnection,
    type: DocumentType,
    values: Record<string, unknown>,
  ): Promise<{ sql: TreeSql; parentId: string | null } | undefined> {
    if (!type.tree) return undefined;
    const sql = await treeSql(tx, type);
    await lockTree(sql);
    const field = type.tree.parentField;
    let parentId = isBlank(values[field]) ? null : String(values[field]);
    // A tree with many roots (accounts) has no default parent: a record with none is a root.
    if (!type.tree.multiRoot) parentId ??= (await rootId(sql)) ?? null;
    if (parentId) {
      const parent = await readNode(sql, parentId);
      if (!parent)
        throw new DocumentError(
          'REF_NOT_FOUND',
          `${field}: there is no ${type.key} ${parentId}.`,
          field,
        );
      assertGroup(sql, parent);
    }
    values[field] = parentId;
    return { sql, parentId };
  }

  /**
   * The tree rules of an edit that touches the parent or the group flag of a tree catalog's record (`update_nsm`,
   * nestedset.py 42 to 68). A cleared parent becomes the root again, except for the root itself; a new parent must exist,
   * be a group and not lie below the record (`validate_nsm_parent`, 299 to 318); a record with children stays a group
   * (`validate_ledger`, 399 to 404); and a changed parent moves the record with its subtree (`update_move_node`).
   * Returns the parent the record now has, or nothing when the edit leaves the tree alone.
   */
  private async reshapeTree(
    tx: DatabaseConnection,
    type: DocumentType,
    id: string,
    values: Record<string, unknown>,
  ): Promise<{ parentId: string | null } | undefined> {
    const tree = type.tree;
    if (!tree || !(tree.parentField in values || tree.groupField in values))
      return undefined;
    const sql = await treeSql(tx, type);
    await lockTree(sql);
    // Read again under the lock: the row `forAction` read may have been moved since.
    const node = await readNode(sql, id);
    if (!node)
      throw new DocumentError(
        'CONFLICT',
        'The record changed meanwhile; reload it.',
      );
    const field = tree.parentField;
    let parentId =
      tree.parentField in values
        ? isBlank(values[field])
          ? null
          : String(values[field])
        : node.parentId;
    if (!parentId && !tree.multiRoot) {
      const root = await rootId(sql);
      parentId = root && root !== id ? root : null;
    }
    if (field in values) values[field] = parentId;
    if (parentId !== node.parentId && parentId) {
      const parent = await readNode(sql, parentId);
      if (!parent)
        throw new DocumentError(
          'REF_NOT_FOUND',
          `${field}: there is no ${type.key} ${parentId}.`,
          field,
        );
      assertNoLoop(sql, node, parent);
      assertGroup(sql, parent);
    }
    const group =
      tree.groupField in values
        ? values[tree.groupField] === true
        : node.isGroup;
    if (!group && (await hasChildren(sql, id)))
      throw new DocumentError(
        'TREE_GROUP_HAS_CHILDREN',
        'A record with children is a group.',
        tree.groupField,
      );
    if (group && !node.isGroup && tree.blockGroupWhenUsed)
      await this.assertNotNamed(tx, type, id);
    if (parentId !== node.parentId) {
      await moveNode(sql, node, parentId);
      if (!parentId && !tree.multiRoot) await assertOneRoot(sql);
    }
    return { parentId };
  }

  /** A record that other catalogs name cannot become a group (customer_group.py 44 to 50). */
  private async assertNotNamed(
    tx: DatabaseConnection,
    type: DocumentType,
    id: string,
  ): Promise<void> {
    for (const reference of this.registry.referencesTo(type.key)) {
      // The tree's own parent field is the tree, not a use.
      if (
        reference.type.key === type.key &&
        reference.field === type.tree?.parentField
      )
        continue;
      const used = await tx.query
        .selectFrom(reference.collection)
        .select(['id'])
        .where(reference.field, '=', id)
        .limit(1)
        .execute();
      if (used.length)
        throw new DocumentError(
          'TREE_GROUP_IN_USE',
          'A record that is already used cannot become a group.',
          type.tree?.groupField,
        );
    }
  }

  /**
   * Deleting a tree catalog's record (`on_trash`, nestedset.py 320 to 352): the tree's lock, then a record that has
   * children stays. The caller closes the gap once the row is gone.
   */
  private async leaveTree(
    tx: DatabaseConnection,
    type: DocumentType,
    id: string,
  ): Promise<{ sql: TreeSql; node: TreeNode } | undefined> {
    if (!type.tree) return undefined;
    const sql = await treeSql(tx, type);
    await lockTree(sql);
    const node = await readNode(sql, id);
    if (!node)
      throw new DocumentError(
        'CONFLICT',
        'The record changed meanwhile; reload it.',
      );
    if (await hasChildren(sql, id))
      throw new DocumentError(
        'TREE_HAS_CHILDREN',
        'This record has children; move or delete them first.',
      );
    return { sql, node };
  }

  /** Every written field of a group needs "Xem và sửa" on that group. */
  private assertGroupsWritable(
    type: DocumentType,
    levels: ReadonlyMap<string, GroupLevel>,
    fields: readonly string[],
  ): void {
    for (const field of fields) {
      const group = type.groupOf.get(field);
      if (group && levels.get(group) !== 'edit')
        throw new DocumentError(
          'GROUP_NOT_EDITABLE',
          `Editing ${field} needs the information group ${group} at "view and edit".`,
          field,
        );
    }
  }

  create(
    ...args: Parameters<DocumentService['createChecked']>
  ): Promise<DocumentRecord> {
    return this.withoutFigures(args[0], () =>
      this.withoutBookWords(args[1], () => this.createChecked(...args)),
    );
  }

  private async createChecked(
    caller: DocumentCaller,
    typeKey: string,
    input: CreateDocumentInput,
    /**
     * Kept on the audit row: the document this one duplicates. `amendedFrom` is Frappe's Amend: the registry keeps the
     * cancelled document's key and `number` (its name with `-1`, `-2`…) is the new document's, taken without the numbering.
     */
    origin?: {
      readonly duplicateOf: string;
      readonly amendedFrom?: { readonly key: string; readonly number: string };
    },
    hooks?: DocumentWriteHooks,
    /** The caller's operation key (a route), or the operation of a duplicate; none for the Excel import. */
    receipt?: OperationReceipt | ReceiptCall,
  ): Promise<DocumentRecord> {
    const type = this.type(typeKey);
    if ((await this.roleScope(caller, type, 'create')) === false)
      throw new DocumentError(
        'ACTION_DENIED',
        `You may not create ${type.key}.`,
      );
    const call = receiptCall(receipt, {
      operation: `documents.create:${type.key}`,
      input,
      authorize: this.stillMay(caller, type, 'create'),
    });
    const prior = await replayReceipt<DocumentRecord>(
      this.database.connection(),
      call,
    );
    if (prior) return prior.data;
    // Sửa đổi: the form of `amendDraft` is saved; the document it amends is checked again as a duplicate would be.
    const amendedByInput = input.amendedFrom
      ? await this.guarded(() =>
          this.amendOrigin(caller, type, input.amendedFrom as string),
        )
      : undefined;
    const sources = input.sources ?? [];
    if (type.kind === 'catalog' && sources.length)
      throw new DocumentError(
        'SOURCE_NOT_ALLOWED',
        'A catalog has no sources.',
      );
    const hidden = await this.hiddenOf(type);
    const money = await this.baseCurrencyWrite(type, input.values, input.lines);
    // Both are what the rest of this create reads.
    input = {
      ...input,
      values: money.values,
      ...(money.lines ? { lines: money.lines } : {}),
    };
    // A write the server makes itself may fill what is hidden from people (an opening debt with the books off).
    if (!isSystemWrite(type.key))
      this.assertNotHidden(hidden, input.values, input.lines);
    const levels = await this.groupLevels(caller, type);
    this.assertGroupsWritable(type, levels, Object.keys(input.values));
    // Fields the type copies from its sources (process.md, "Chuỗi chứng từ"), under what was typed, and only where the
    // person may write: a copied value of a group they cannot edit is left out.
    const copied =
      type.kind === 'document' && sources.length
        ? Object.fromEntries(
            Object.entries(await this.process.copiedHeader(type, sources))
              .filter(([name]) => {
                const group = type.groupOf.get(name);
                return !group || levels.get(group) === 'edit';
              })
              .map(([name, value]) => [
                name,
                copiedValue(type.fields[name], value),
              ]),
          )
        : {};
    const values = this.validate(
      type,
      {
        ...(await this.hiddenDefaults(type, hidden, input.values, true)),
        ...copied,
        ...(await this.discountBase(type, { ...copied, ...input.values }, [
          ...(origin ? [{ type: typeKey, id: origin.duplicateOf }] : []),
          ...(input.amendedFrom
            ? [{ type: typeKey, id: input.amendedFrom }]
            : []),
          ...(typeof input.values.returnAgainst === 'string'
            ? [{ type: typeKey, id: input.values.returnAgainst }]
            : []),
          ...sources,
        ])),
        ...input.values,
        // The party may have a billing currency of its own from before the switch: the voucher is in the company's.
        ...(money.base && type.fields.currency ? { currency: money.base } : {}),
      },
      true,
    );
    await this.assertMoneySide(type, caller, values, 'create');
    const snapshot = await this.organization().snapshot();
    const id = randomUUID();
    const now = new Date();
    const kept =
      input.ownerId === undefined
        ? await this.rules
            .get(type.key)
            ?.keptOwner?.(this.database.connection(), input)
        : null;
    const ownerId = input.ownerId ?? kept?.ownerId ?? caller.userId;
    if (ownerId !== caller.userId) await this.assertUser(undefined, ownerId);
    const unitId =
      type.kind === 'document'
        ? // The unit goes with the owner, so who saw the paper before sees the new one.
          ((input.unitId === undefined ? kept?.unitId : null) ??
          this.unitFor(snapshot, caller.userId, input.unitId))
        : null;
    // The number is planned before the transaction (patterns, period, unit) and issued as its last step.
    const numbering = this.numbering();
    const numberField = type.kind === 'document' ? 'number' : 'code';
    const amended = origin?.amendedFrom ?? amendedByInput?.origin;
    // A catalog named by its fields (ERPNext's `autoname: field:…`): its code is that name, never typed and never numbered.
    const naming = type.kind === 'catalog' ? type.naming : undefined;
    const keyed = naming
      ? await naming.key(values, namingReader(this.database.connection()))
      : null;
    const typed = amended
      ? amended.number
      : keyed !== null
        ? null
        : (type.kind === 'document' ? input.number : input.code)?.trim() ||
          null;
    if (typed && typed.length > (type.kind === 'document' ? 64 : 100))
      throw new DocumentError(
        'INVALID_VALUE',
        `${numberField} is too long.`,
        numberField,
      );
    // A number the type's rules give instead of the series' (`DocumentRules.fixedNumber`), unless one was typed.
    const fixedRule = !typed
      ? this.rules.get(type.key)?.fixedNumber
      : undefined;
    const fixedNumber = fixedRule?.applies(values) ? fixedRule : undefined;
    const plan =
      numbering && keyed === null
        ? typed
          ? (amended
              ? undefined
              : await numbering.assertManualAllowed(type.key, numberField),
            undefined)
          : fixedNumber
            ? undefined
            : await numbering.plan(type.key, {
                ...values,
                ...((await this.rules.get(type.key)?.forNumbering?.(values)) ??
                  {}),
                unitId,
                ownerId,
                referenceNo: input.referenceNo ?? null,
              })
        : undefined;
    const sourceScopes = new Map<string, Scope | false>();
    for (const source of sources)
      if (type.sources.includes(source.type) && !sourceScopes.has(source.type))
        sourceScopes.set(
          source.type,
          await this.viewScope(caller, this.type(source.type)),
        );

    if (!isSystemWrite(type.key))
      await this.assertSources(type, caller, {
        values: input.values,
        lines: input.lines,
      });
    const ruleInput = await this.prepareRules(type, caller);
    const checkInput = await this.prepareSaveChecks(type, caller);
    const engine = this.engine();
    // Work assignment: a source with work of this type is done by its assignee (assignment.md, "Ai lập được").
    // An invoice or a work order has no chain source: the order or note it names is its source for the gate.
    const workSources = sources.length
      ? sources
      : (engine
          ?.workGate()
          ?.namedSources?.(type.key, input.values, input.lines) ?? []);
    // A return is not the work its source asked for (the goods going out): it passes on the role's permission alone,
    // also when that work is done or was cancelled with the source, and it does not take the work.
    const returning =
      input.values.isReturn === true || input.values.isReturn === 'true';
    const work =
      type.kind === 'document' && workSources.length && !returning
        ? await engine?.workGate()?.prepareCreate({
            userId: caller.userId,
            type: type.key,
            sources: workSources,
            ...(input.workItemId ? { workItemId: input.workItemId } : {}),
          })
        : undefined;
    const save = () =>
      transactionUnder(this.database.connection(), call, async (tx) => {
        const sourceKeys: string[] = [];
        // The sources are locked before anything is read of them, so what remains of them and their status hold until
        // this document is saved (build-plan.md, phase 8: "khoá dòng FOR UPDATE").
        const locked = engine
          ? await this.process.lockSources(
              tx,
              sources
                .filter((source) => type.sources.includes(source.type))
                .map((source) => docKey(source.type, source.id)),
            )
          : undefined;
        for (const source of sources) {
          if (!type.sources.includes(source.type))
            throw new DocumentError(
              'SOURCE_NOT_ALLOWED',
              `${type.key} cannot be created from ${source.type}.`,
            );
          const sourceType = this.type(source.type);
          const scope = sourceScopes.get(source.type) ?? false;
          const row =
            scope === false
              ? undefined
              : ((await tx
                  .repository(sourceType.collection)
                  .withPolicy(this.policy(scope, ['id', 'status', 'number']))
                  .findOne({
                    filter: buildFilter((f) => f.string('id').eq(source.id)),
                  })) as DocumentRecord | undefined);
          if (!row)
            throw new DocumentError(
              'SOURCE_NOT_FOUND',
              `Source ${source.type} ${source.id} was not found.`,
            );
          const status =
            locked?.get(docKey(source.type, source.id))?.status ?? row.status;
          if (status === 'paused')
            throw sourcePaused((row as Record<string, unknown>).number);
          if (
            !isStatus(status, SOURCE_STATUSES) &&
            !(
              type.finishedSources.includes(source.type) &&
              isStatus(status, ['completed', 'closed'])
            )
          )
            throw new DocumentError(
              'SOURCE_NOT_READY',
              `Source ${source.type} ${source.id} is not approved or in progress.`,
            );
          sourceKeys.push(docKey(source.type, source.id));
        }
        // Work split by lines (assignment.md, "Tách theo dòng"): the default lines are the item's, and no other.
        const only = work?.lineIds;
        let lineInput = input.lines;
        if (type.kind === 'document' && only && !lineInput) {
          const all = await this.process.prepareLines(
            tx,
            type,
            sources,
            undefined,
            { creating: true },
          );
          lineInput = Object.fromEntries(
            Object.entries(all.lines).map(([key, rows]) => [
              key,
              rows
                .filter((row) => row.source && only.includes(row.source.lineId))
                .map((row) => ({
                  values: row.values,
                  ...(row.source ? { source: row.source } : {}),
                })),
            ]),
          );
        }
        let prepared =
          type.kind === 'document' || lineInput
            ? await this.process.prepareLines(tx, type, sources, lineInput, {
                creating: true,
              })
            : undefined;
        // Money the person may not write is not taken from them (H1): the source says it, else the price list.
        const unwritable = isSystemWrite(type.key)
          ? undefined
          : withGroups(
              undefined,
              type.fieldGroups.filter(
                (group) => levels.get(group.key) !== 'edit',
              ),
            );
        if (prepared && unwritable && Object.keys(unwritable.lines).length) {
          const stripped = this.process.withoutLineFields(prepared, unwritable);
          prepared = await pricesOfSources(
            { registry: this.registry, connection: tx },
            type,
            {
              ...stripped,
              lines: Object.fromEntries(
                Object.entries(stripped.lines).map(([name, rows]) => [
                  name,
                  // A table of nothing but money (charges, taxes) is not the person's to fill at all.
                  ['taxes', 'charges', 'additionalCosts', 'advances'].includes(
                    name,
                  ) && unwritable.lines[name]
                    ? []
                    : rows,
                ]),
              ),
            },
          );
        }
        // A tree catalog takes the tree's lock before any other row, then checks and defaults the parent.
        const placed = await this.placeInTree(tx, type, values);
        // The type's own rules (accounts, cost centres), under the tree's lock and before the values are used.
        const own = await this.ruleContext(tx, type, caller, ruleInput);
        await own?.rules.beforeCreate?.(own.context, values);
        await this.runSaveChecks(tx, type, caller, checkInput, values);
        // The rules see the lines before their required fields are checked (a row that fetches its fields from a record).
        const made = new Map<string, readonly Record<string, unknown>[]>();
        await own?.rules.lines?.(own.context, {
          values,
          lines: editableLines(prepared),
          replaceLines: (key, rows) => made.set(key, rows),
        });
        prepared = this.process.withReplacedLines(type, prepared, made);
        if (prepared && (lineInput || made.size))
          this.process.assertLines(type, prepared);
        await this.runSaveCheckLines(
          tx,
          type,
          caller,
          checkInput,
          editableLines(prepared),
        );
        // Before the number is issued, so catalog rows are always locked ahead of the counter.
        await this.assertCatalogRefs(tx, type, values, prepared);
        if (
          only &&
          prepared?.links.some(
            (link) => link.lineId !== undefined && !only.includes(link.lineId),
          )
        )
          throw new DocumentError(
            'WORK_NOT_ASSIGNED',
            'A line outside the work given to you.',
            'lines',
          );
        // The parameters new documents take; the document keeps this version (process.md, "Tham số").
        const paramVersionId =
          type.kind === 'document' && engine
            ? ((await engine.parameters.current(tx, type.key))?.id ?? null)
            : null;

        // The last step before the insert, so the counter's row is locked as briefly as the save allows.
        let issued: { number: string | null; seriesId: string | null } = {
          number: typed,
          seriesId: null,
        };
        if (keyed !== null && naming)
          issued = {
            // A copy (Nhân bản) of a record named by its field cannot take its source's name: it takes the next ` - N`.
            number: await this.claimName(
              tx,
              type,
              values,
              keyed,
              origin && !origin.amendedFrom
                ? { ...naming, onTaken: 'suffix' }
                : naming,
            ),
            seriesId: null,
          };
        else if (numbering && typed && amended)
          await numbering.assertFree(tx, type.key, typed, numberField);
        else if (numbering && typed)
          await numbering.useManual(tx, type.key, typed, numberField);
        else if (numbering && fixedNumber) {
          const next = await fixedNumber.next(tx, values);
          await numbering.assertFree(tx, type.key, next, numberField);
          issued = { number: next, seriesId: null };
        } else if (numbering && plan) issued = await numbering.issue(tx, plan);
        let record: DocumentRecord;
        if (type.kind === 'document') {
          record = {
            id,
            ...values,
            number: issued.number,
            numberingSeriesId: issued.seriesId,
            referenceNo: input.referenceNo ?? null,
            unitId,
            ownerId,
            createdById: caller.userId,
            updatedById: caller.userId,
            status: 'draft',
            scopeUsers: toTokens([caller.userId, ownerId]),
            scopeUnits: toTokens(unitId ? [unitId] : []),
            viewerUsers: '',
            approverUsers: '',
            workUnits: '',
            paramVersionId,
            lifecycleVersion: null,
            createdAt: now,
            updatedAt: now,
          };
          record.searchText = searchTextOf(type, record);
          // Through the lifecycle when there is one: it writes the status, its time, the version and the definition.
          if (engine)
            record = await engine.create(tx, type, record, caller.userId);
          else
            await tx.query.insertInto(type.collection).values(record).execute();
          const key = (
            await this.chain.register(tx, {
              type: type.key,
              recordId: id,
              number: issued.number,
              status: 'draft',
              unitId,
              ownerId,
              createdById: caller.userId,
              ...(amended ? { amendedFrom: amended.key } : {}),
            })
          ).key;
          const above = await this.chain.link(tx, key, [
            ...sourceKeys.map((sourceKey) => ({ key: sourceKey })),
            ...(prepared?.links ?? []),
          ]);
          // A document linked to nothing has no chain beyond itself: its registry row already holds its own scope, so
          // reading its (empty) ancestors and descendants again would change nothing.
          if (above.length) await this.chain.recompute(tx, [key, ...above]);
          if (prepared) {
            await this.process.writeLines(tx, type, id, prepared, {
              creating: true,
            });
            record.lines = linesOf(type, prepared);
          }
          // The sources start, or move their progress (process.md, "Phần thực hiện").
          await this.process.settle(tx, sourceKeys, {
            type: type.key,
            id,
            number: issued.number,
          });
          if (work)
            await engine!.workGate()!.created(tx, work, {
              type: type.key,
              id,
              number: issued.number,
            });
        } else {
          record = {
            id,
            ...values,
            code: issued.number,
            ownerId,
            createdById: caller.userId,
            updatedById: caller.userId,
            active: true,
            createdAt: now,
            updatedAt: now,
          };
          record.searchText = searchTextOf(type, record);
          // update_add_node (nestedset.py 83 to 115): the new node is the parent's last child.
          const lft = placed ? await addNode(placed.sql, placed.parentId) : 0;
          await tx.query
            .insertInto(type.collection)
            .values(
              placed
                ? { ...record, lft, rgt: lft + 1, oldParent: placed.parentId }
                : record,
            )
            .execute();
          if (placed && !placed.parentId && !type.tree?.multiRoot)
            await assertOneRoot(placed.sql);
          if (prepared) {
            await this.process.writeLines(tx, type, id, prepared, {
              creating: true,
            });
            record.lines = linesOf(type, prepared);
          }
        }
        await own?.rules.afterCreate?.(own.context, { id });
        await this.audit()?.record(tx, {
          category: 'data',
          action: 'record.create',
          objectType: type.key,
          objectId: id,
          objectLabel: issued.number ?? undefined,
          changes: {
            fields: diffFields(undefined, values),
            ...(sources.length || origin
              ? {
                  details: {
                    ...(sources.length ? { sources } : {}),
                    ...(origin
                      ? {
                          duplicateOf: origin.duplicateOf,
                          ...(amended ? { amendedFrom: amended.key } : {}),
                        }
                      : {}),
                  },
                }
              : {}),
          },
        });
        const saved = withoutHidden(
          await this.hiddenFor(type, levels, tx),
          this.stripInternal(record),
        );
        await hooks?.inTransaction?.(tx, saved);
        return saved;
      });
    try {
      return await save();
    } catch (error) {
      // The unique (type, number) of the registry, or `code` of a catalog's table: a typed number taken meanwhile, or
      // a generated one taken by a typed one that another process saved within the numbering cache time. Forgetting
      // the cache makes the next save check generated numbers against typed ones.
      // Only a key of the number or the name is "taken" (`unique-target.ts`); any other unique key is a fault of the server and
      // goes on as one, with its log, instead of being told to the user as a number already used.
      const target = uniqueTargetOf(error);
      if (target === 'einvoice')
        throw new DocumentError(
          'EINVOICE_NUMBER_TAKEN',
          'This electronic invoice number is already used for the same template and series.',
          'einvoiceNumber',
        );
      if (target === 'number' || target === 'name') {
        numbering?.invalidate(type.key);
        // A numbered catalog (a group, a location) has a unique name too: a taken name is told as a name, not as its code.
        if (keyed !== null || target === 'name')
          throw new DocumentError(
            'NAME_TAKEN',
            `The name is already used by another ${type.key}.`,
            'name',
          );
        throw new DocumentError(
          'NUMBER_TAKEN',
          `The ${numberField} is already used by another ${type.key}.`,
          numberField,
        );
      }
      throw error;
    }
  }

  /**
   * The name a record named by its fields takes (`DocumentNaming`): refused when another record has it, compared without regard to
   * case as MariaDB does; or, for a customer, the next ` - N` (`customer.py:144-160`), which also becomes the record's name field.
   */
  private async claimName(
    tx: DatabaseConnection,
    type: DocumentType,
    values: Record<string, unknown>,
    key: string,
    naming: DocumentNaming,
    exceptId?: string,
  ): Promise<string> {
    // Compared as MariaDB's utf8mb4_unicode_ci does, without case and without accents: the normalised code opens `searchText`.
    const candidates = async (
      code: string,
      pattern: (normal: string) => string,
    ): Promise<{ id: string; code: string }[]> =>
      (
        await tx.query
          .selectFrom(type.collection)
          .select(['id', 'code'])
          .where('searchText', 'like', pattern(normalizeSearch(code)))
          .execute<{ id: string; code: string }>()
      ).filter((row) => row.id !== exceptId);
    const taken = async (code: string): Promise<boolean> =>
      (await candidates(code, (normal) => `|${normal}|%`)).some(
        (row) => normalizeSearch(String(row.code)) === normalizeSearch(code),
      );
    let result = key;
    if (await taken(key)) {
      if (naming.onTaken !== 'suffix')
        throw new DocumentError(
          'NAME_TAKEN',
          `${key} is already used by another ${type.key}.`,
          'name',
        );
      const base = normalizeSearch(key);
      let highest = 0;
      for (const row of await candidates(key, (normal) => `|${normal} - %`)) {
        const code = normalizeSearch(String(row.code));
        if (!code.startsWith(`${base} - `)) continue;
        const last = Number.parseInt(code.split(' ').pop() ?? '', 10);
        if (Number.isFinite(last) && last > highest) highest = last;
      }
      result = `${key} - ${highest + 1}`;
      values.name = result;
    }
    if (result.length > 100)
      throw new DocumentError('INVALID_VALUE', 'The name is too long.', 'name');
    return result;
  }

  /** The document's unit: the one asked for if the person belongs to it, else their primary unit. */
  private unitFor(
    snapshot: OrgSnapshot,
    userId: string,
    wanted?: string,
  ): string | null {
    if (!wanted) return primaryUnitOf(snapshot, userId) ?? null;
    const mine = (snapshot.membershipsOf.get(userId) ?? [])
      .map((row) => row.unitId)
      .filter((unitId) => snapshot.effective.has(unitId));
    if (!mine.includes(wanted))
      throw new DocumentError(
        'UNIT_NOT_ALLOWED',
        `You are not a member of unit ${wanted}.`,
        'unitId',
      );
    return wanted;
  }

  private async assertUser(
    tx: DatabaseConnection | undefined,
    userId: string,
  ): Promise<void> {
    const users = this.users();
    if (!users) return;
    const scoped = tx ? users.withConnection(tx) : users;
    const user = await scoped.get(userId).catch(() => undefined);
    if (!user || user.disabledAt)
      throw new DocumentError(
        'OWNER_NOT_FOUND',
        `There is no active user ${userId}.`,
        'ownerId',
      );
  }

  update(
    ...args: Parameters<DocumentService['updateChecked']>
  ): Promise<DocumentRecord> {
    return this.withoutFigures(args[0], () =>
      this.withoutBookWords(args[1], () => this.updateChecked(...args)),
    );
  }

  private async updateChecked(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    input: Readonly<Record<string, unknown>>,
    /** Line tables to replace (phase 8): each one given is written anew, with its quantities checked again. */
    lines?: DocumentLinesInput,
    hooks?: DocumentWriteHooks,
    receipt?: OperationReceipt,
    mark?: SentMark,
  ): Promise<DocumentRecord> {
    const type = this.type(typeKey);
    await this.lockGuard?.(type.key, id);
    const call = receiptCall(receipt, {
      operation: `documents.update:${type.key}:${id}`,
      input: {
        values: input,
        ...(lines ? { lines } : {}),
        ...(mark ? { mark } : {}),
      },
      authorize: this.stillMay(caller, type, 'update'),
    });
    const prior = await replayReceipt<DocumentRecord>(
      this.database.connection(),
      call,
    );
    if (prior) return prior.data;
    const hidden = await this.hiddenOf(type);
    const money = await this.baseCurrencyWrite(type, input, lines);
    input = money.values;
    lines = money.lines;
    this.assertNotHidden(hidden, input, lines);
    const values = this.validate(
      type,
      { ...input, ...(await this.hiddenDefaults(type, hidden, input, false)) },
      false,
    );
    if (!Object.keys(values).length && !lines)
      throw new DocumentError('INVALID_VALUE', 'Nothing to change.');
    if (!isSystemWrite(type.key))
      await this.assertSources(type, caller, { id, values, lines });
    const ruleInput = await this.prepareRules(type, caller);
    const checkInput = await this.prepareSaveChecks(type, caller);
    const levels = await this.groupLevels(caller, type);
    const scopes = await this.scopesFor(caller, type, 'update');
    // Whether the person sees the record at all comes first: an unseen record stays unseen.
    await this.forAction(
      this.database.connection(),
      scopes,
      type,
      id,
      'update',
    );
    if (!isSystemWrite(type.key))
      await this.assertNotReturned(caller, type, id);
    return this.guarded(() =>
      transactionUnder(this.database.connection(), call, async (tx) => {
        const before = await this.forAction(tx, scopes, type, id, 'update');
        // Before anything is written: somebody else's save since the form read the record refuses this one.
        await assertSeen(tx, type.key, id, caller.userId, mark);
        await this.assertMoneySide(
          type,
          caller,
          { ...before, ...values },
          'update',
        );
        hooks?.check?.(before);
        this.assertGroupsWritable(type, levels, Object.keys(values));
        if (
          type.kind === 'document' &&
          !isStatus(before.status, EDITABLE_STATUSES)
        ) {
          if (type.afterApproval && before.status === 'approved')
            return this.updateApproved(
              tx,
              levels,
              caller,
              type,
              id,
              before,
              values,
              lines,
            );
          throw new DocumentError(
            'NOT_EDITABLE',
            'Only a draft or returned document can be edited.',
          );
        }
        if (type.kind === 'catalog' && before.active === false)
          throw new DocumentError(
            'NOT_EDITABLE',
            'A turned-off record cannot be edited.',
          );
        const key = docKey(type.key, id);
        // The type's own rules (accounts, cost centres), which may derive values, then the tree's own.
        const own = await this.ruleContext(tx, type, caller, ruleInput);
        await own?.rules.beforeUpdate?.(own.context, { id, before, values });
        await this.runSaveChecks(tx, type, caller, checkInput, {
          ...before,
          ...values,
        });
        // A tree catalog whose parent or group flag changes: the tree's lock, the rules, and the move of the subtree.
        const moved = await this.reshapeTree(tx, type, id, values);
        let prepared: PreparedLines | undefined;
        if (lines) {
          // What its sources still have room for, with this document's own lines left out, under their lock.
          const sources =
            type.kind === 'document'
              ? await this.sourcesNamed(
                  tx,
                  caller,
                  type,
                  await this.process.sourcesOf(tx, type, id),
                  lines,
                )
              : [];
          await this.process.lockSources(
            tx,
            sources.map((source) => docKey(source.type, source.id)),
          );
          prepared = await this.process.prepareLines(tx, type, sources, lines, {
            creating: false,
            exclude: key,
          });
        }
        const kept = withGroups(
          hidden,
          type.fieldGroups.filter((group) => levels.get(group.key) !== 'edit'),
        );
        if (prepared && kept && Object.keys(kept.lines).length) {
          const stored = (await this.process.readLines(tx, type, [id])).get(id);
          prepared = this.process.withoutLineFields(prepared, kept);
          prepared = {
            ...prepared,
            lines: Object.fromEntries(
              Object.entries(prepared.lines).map(([key, rows]) => [
                key,
                carryHidden(kept, key, stored?.[key] ?? [], rows),
              ]),
            ),
          };
        }
        const made = new Map<string, readonly Record<string, unknown>[]>();
        await own?.rules.lines?.(own.context, {
          id,
          before,
          values,
          lines: editableLines(prepared),
          replaceLines: (key, rows) => made.set(key, rows),
        });
        prepared = this.process.withReplacedLines(type, prepared, made);
        if (prepared) this.process.assertLines(type, prepared);
        await this.runSaveCheckLines(
          tx,
          type,
          caller,
          checkInput,
          editableLines(prepared),
        );
        // What the record already named stays usable, turned off or not.
        await this.assertCatalogRefs(tx, type, values, prepared, {
          values: before,
          ...(prepared &&
          catalogFieldsOf(type).some(([name]) => name.includes('.'))
            ? {
                lines: (await this.process.readLines(tx, type, [id])).get(id),
              }
            : {}),
        });
        // The lines as they were, for the trail: the write replaces the rows.
        let was: Record<string, Record<string, unknown>[]> | undefined;
        const writeLines = async () => {
          if (!prepared) return undefined;
          was = (await this.process.readLines(tx, type, [id])).get(id);
          await this.process.writeLines(tx, type, id, prepared);
          if (type.kind === 'document')
            await this.chain.relinkLines(tx, key, prepared.links);
          return linesOf(type, prepared);
        };
        let written = type.kind === 'document' ? await writeLines() : undefined;
        const now = new Date();
        // A record named by its fields follows them when they change (ERPNext's rename): the key is checked as a new one is.
        let renamed: string | undefined;
        if (type.kind === 'catalog' && type.naming) {
          const reader = namingReader(tx);
          const was = await type.naming.key(before, reader);
          const next = await type.naming.key({ ...before, ...values }, reader);
          if (
            was !== null &&
            was === before.code &&
            next !== null &&
            next !== was
          )
            renamed = await this.claimName(
              tx,
              type,
              {},
              next,
              { ...type.naming, onTaken: 'refuse' },
              id,
            );
        }
        let statement = tx.query
          .updateTable(type.collection)
          .set({
            ...values,
            ...(renamed ? { code: renamed } : {}),
            ...(moved ? { oldParent: moved.parentId } : {}),
            searchText: searchTextOf(type, {
              ...before,
              ...values,
              ...(renamed ? { code: renamed } : {}),
            }),
            updatedById: caller.userId,
            updatedAt: now,
          })
          .where('id', '=', id);
        // The state checked above must still hold when the row is written.
        if (type.kind === 'document')
          statement = statement.where('status', '=', String(before.status));
        else statement = statement.where('active', '=', true);
        const result = await statement.execute();
        if (!updated(result))
          throw new DocumentError(
            'CONFLICT',
            'The record changed meanwhile; reload it.',
          );
        // A catalog's lines after its own row, whose lock puts two edits of one record in turn.
        if (type.kind === 'catalog') written = await writeLines();
        await own?.rules.afterUpdate?.(own.context, { id, before, values });
        const rowChanges = written
          ? lineChanges(
              type.lines,
              was ?? {},
              written,
              Object.fromEntries(
                Object.entries(lines ?? {}).map(([name, rows]) => [
                  name,
                  new Set(rows.flatMap((row) => Object.keys(row.values ?? {}))),
                ]),
              ),
            )
          : undefined;
        await this.audit()?.record(tx, {
          category: 'data',
          action: 'record.update',
          objectType: type.key,
          objectId: id,
          objectLabel:
            typeof before.number === 'string' ? before.number : undefined,
          ...(sourceChange() ? { reason: sourceChange() } : {}),
          changes: {
            fields: diffFields(
              before,
              { ...before, ...values },
              Object.keys(values),
            ),
            ...(rowChanges ? { rows: rowChanges } : {}),
            // `typed`: what the request carried; the Nhật ký shows those, not what the server worked out from them.
            details: {
              typed: Object.keys(input),
              ...(written ? { lines: Object.keys(written) } : {}),
            },
          },
        });
        const saved = withoutHidden(
          await this.hiddenFor(type, levels, tx),
          this.stripInternal({
            ...before,
            ...values,
            updatedById: caller.userId,
            updatedAt: now,
            ...(written ? { lines: written } : {}),
          }),
        );
        await hooks?.inTransaction?.(tx, saved);
        return saved;
      }),
    );
  }

  /**
   * An approved document edited in what `afterApproval` allows (ERPNext's `allow_on_submit`, `on_update_after_submit`): the
   * header fields it names and the named columns of its existing line rows; nothing else. The type's own rules do not run again (the
   * totals, the schedule and the entries are not recomputed from what was sent); what the change does to the ledgers is the type's
   * `onChange`, in this transaction.
   */
  private async updateApproved(
    tx: DatabaseConnection,
    levels: ReadonlyMap<string, GroupLevel>,
    caller: DocumentCaller,
    type: DocumentType,
    id: string,
    before: DocumentRecord,
    values: Record<string, unknown>,
    lines: DocumentLinesInput | undefined,
  ): Promise<DocumentRecord> {
    const allowed = type.afterApproval!;
    const outside = Object.keys(values).filter(
      (name) => !allowed.fields.includes(name),
    );
    if (outside.length)
      throw new DocumentError(
        'NOT_EDITABLE',
        `${outside[0]} cannot be edited after approval; only ${allowed.fields.join(', ')} can.`,
        outside[0],
      );
    const same = (a: unknown, b: unknown): boolean =>
      (a ?? null) === (b ?? null) ||
      (a instanceof Date &&
        String(b).slice(0, 10) === a.toISOString().slice(0, 10));
    const changed: string[] = Object.keys(values).filter(
      (name) => !same(before[name], values[name]),
    );
    await this.assertCatalogRefs(tx, type, values, undefined, {
      values: before,
    });
    const patches: {
      readonly collection: string;
      readonly rowId: string;
      readonly set: Record<string, unknown>;
      readonly before: Record<string, unknown>;
    }[] = [];
    for (const [key, rows] of Object.entries(lines ?? {})) {
      const columns = allowed.lines?.[key];
      const definition = type.lines.find((line) => line.key === key);
      if (!columns || !definition)
        throw new DocumentError(
          'NOT_EDITABLE',
          `The lines ${key} cannot be edited after approval.`,
          `lines.${key}`,
        );
      const stored = await tx.query
        .selectFrom(definition.collection)
        .selectAll()
        .where('documentId', '=', id)
        .execute<Record<string, unknown>>();
      for (const [index, row] of rows.entries()) {
        const rowId = typeof row.values.id === 'string' ? row.values.id : '';
        const current = stored.find((item) => String(item.id) === rowId);
        if (!current)
          throw new DocumentError(
            'INVALID_VALUE',
            `Line ${index + 1} of ${key} is not a line of this document.`,
            `lines.${key}.${index}.id`,
          );
        const set: Record<string, unknown> = {};
        for (const [name, raw] of Object.entries(row.values)) {
          if (name === 'id') continue;
          const field = definition.fields[name];
          if (!columns.includes(name) || !field)
            throw new DocumentError(
              'NOT_EDITABLE',
              `${name} of the lines ${key} cannot be edited after approval.`,
              `lines.${key}.${index}.${name}`,
            );
          const value = coerce(field, name, raw);
          if (field.catalog && typeof value === 'string' && value) {
            const target = this.type(field.catalog);
            const found = await tx.query
              .selectFrom(target.collection)
              .select(['id'])
              .where('id', '=', value)
              .executeTakeFirst<Record<string, unknown>>();
            if (!found)
              throw new DocumentError(
                'INVALID_VALUE',
                `${value} does not exist.`,
                `lines.${key}.${index}.${name}`,
              );
          }
          if (!same(current[name], value)) {
            set[name] = value;
            changed.push(`lines.${key}.${name}`);
          }
        }
        if (Object.keys(set).length)
          patches.push({
            collection: definition.collection,
            rowId,
            set,
            before: current,
          });
      }
    }
    if (!changed.length)
      return withoutHidden(
        await this.hiddenFor(type, levels, tx),
        this.stripInternal({ ...before }),
      );
    for (const patch of patches)
      await tx.query
        .updateTable(patch.collection)
        .set(patch.set)
        .where('id', '=', patch.rowId)
        .execute();
    const now = new Date();
    const result = await tx.query
      .updateTable(type.collection)
      .set({
        ...values,
        searchText: searchTextOf(type, { ...before, ...values }),
        updatedById: caller.userId,
        updatedAt: now,
      })
      .where('id', '=', id)
      .where('status', '=', 'approved')
      .execute();
    if (!updated(result))
      throw new DocumentError(
        'CONFLICT',
        'The record changed meanwhile; reload it.',
      );
    await allowed.onChange?.(tx, {
      id,
      changed: [...new Set(changed)],
      actorId: caller.userId,
      rows: patches,
    });
    await this.audit()?.record(tx, {
      category: 'data',
      action: 'record.update',
      objectType: type.key,
      objectId: id,
      objectLabel:
        typeof before.number === 'string' ? before.number : undefined,
      changes: {
        fields: diffFields(
          before,
          { ...before, ...values },
          Object.keys(values),
        ),
        ...(patches.length
          ? {
              rows: Object.fromEntries(
                type.lines.flatMap((line) => {
                  const own = patches.filter(
                    (patch) => patch.collection === line.collection,
                  );
                  return own.length
                    ? [
                        [
                          line.key,
                          {
                            added: [],
                            removed: [],
                            changed: own.map((patch) => ({
                              id: patch.rowId,
                              label:
                                patch.before.itemName ??
                                patch.before[lineKeyField(line)],
                              fields: diffFields(
                                patch.before,
                                { ...patch.before, ...patch.set },
                                Object.keys(patch.set),
                              ),
                            })),
                          },
                        ],
                      ]
                    : [];
                }),
              ),
            }
          : {}),
        details: {
          typed: Object.keys(values),
          afterApproval: [...new Set(changed)],
        },
      },
    });
    return withoutHidden(
      await this.hiddenFor(type, levels, tx),
      this.stripInternal({
        ...before,
        ...values,
        updatedById: caller.userId,
        updatedAt: now,
      }),
    );
  }

  /**
   * Documents: delete a draft or returned one, leaving every chain. Catalogs: delete a record nothing names
   * (`RECORD_IN_USE` otherwise); turning one off is `setActive`.
   */
  async remove(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    receipt?: OperationReceipt,
  ): Promise<void> {
    const type = this.type(typeKey);
    await this.assertCurrencyCatalogOpen(type);
    await this.lockGuard?.(type.key, id);
    const call = receiptCall(receipt, {
      operation: `documents.delete:${type.key}:${id}`,
      input: {},
      authorize: this.stillMay(caller, type, 'delete'),
    });
    if (await replayReceipt(this.database.connection(), call)) return;
    const scopes = await this.scopesFor(caller, type, 'delete');
    const ruleInput = await this.prepareRules(type, caller);
    await this.guarded(() =>
      transactionUnder(this.database.connection(), call, async (tx) => {
        const before = await this.forAction(tx, scopes, type, id, 'delete');
        let lines: Record<string, Record<string, unknown>[]> | undefined;
        if (type.kind === 'catalog') {
          // A tree catalog: the tree's lock first, and a record with children stays (validate_if_child_exists).
          const leaving = await this.leaveTree(tx, type, id);
          const own = await this.ruleContext(tx, type, caller, ruleInput);
          await own?.rules.beforeRemove?.(own.context, { id, before });
          // Locked before the count: a write naming it has committed, or waits and then finds it gone.
          await this.lockRecords(tx, type, [id], 'update');
          await this.assertNotInUse(tx, type, id);
          if (type.lines.length) {
            lines = (await this.process.readLines(tx, type, [id])).get(id);
            await this.process.deleteLines(tx, type, id);
          }
          const result = await tx.query
            .deleteFrom(type.collection)
            .where('id', '=', id)
            .execute();
          if (!deleted(result))
            throw new DocumentError(
              'CONFLICT',
              'The record changed meanwhile; reload it.',
            );
          if (leaving) await closeGap(leaving.sql, leaving.node);
          for (const hook of this.removedHooks)
            await hook(tx, { type: type.key, id });
        } else {
          // Frappe deletes a draft and a cancelled document, never a submitted one (`delete_doc.py`, check_permission_and_not_submitted).
          if (
            !isStatus(before.status, EDITABLE_STATUSES) &&
            before.status !== 'cancelled'
          )
            throw new DocumentError(
              'NOT_EDITABLE',
              'Only a draft, returned or cancelled document can be deleted.',
            );
          await this.removeDocument(tx, type, id, before);
        }
        await this.audit()?.record(tx, {
          ...(sourceChange() ? { reason: sourceChange() } : {}),
          category: 'data',
          action: 'record.delete',
          objectType: type.key,
          objectId: id,
          objectLabel:
            typeof before.number === 'string' ? before.number : undefined,
          changes: {
            snapshot: {
              ...this.stripInternal(before),
              ...(lines ? { lines } : {}),
            },
          },
        });
      }),
    );
  }

  /**
   * Deletes one document row with everything the chain and the process keep about it: a draft or returned document, or a
   * cancelled one (then the `onTrash` hooks run first, and the documents they name go in the same transaction, each with its own
   * audit row). The caller has checked the permission and the status; a document a trash hook named is deleted whatever its status
   * (Frappe deletes the unreconcile documents of a voucher after cancelling them). A cancelled document with documents below it stays (`HAS_DESCENDANTS`): the chain closure cannot lose a middle node.
   */
  private async removeDocument(
    tx: DatabaseConnection,
    type: DocumentType,
    id: string,
    before: DocumentRecord,
    depth = 0,
  ): Promise<void> {
    const cancelled = before.status === 'cancelled';
    let also: readonly { readonly type: string; readonly id: string }[] = [];
    if (cancelled)
      for (const hook of this.trashHooks)
        also = [...also, ...((await hook(tx, { type, id, before })) ?? [])];
    // Its sources, before the links go: they get back what it took (process.md, "Huỷ, Đóng, Xoá").
    const sources = await this.process.sourcesOf(tx, type, id);
    const above = await this.chain.unlink(tx, docKey(type.key, id));
    await this.process.deleteLines(tx, type, id);
    const result = await tx.query
      .deleteFrom(type.collection)
      .where('id', '=', id)
      .where('status', '=', String(before.status))
      .execute();
    if (!deleted(result))
      throw new DocumentError(
        'CONFLICT',
        'The record changed meanwhile; reload it.',
      );
    await this.chain.recompute(tx, above);
    await this.engine()?.workGate()?.removed(tx, { type: type.key, id });
    for (const hook of this.removedHooks)
      await hook(tx, { type: type.key, id });
    await this.process.settle(
      tx,
      sources.map((source) => docKey(source.type, source.id)),
      {
        type: type.key,
        id,
        number: typeof before.number === 'string' ? before.number : null,
      },
    );
    if (depth > 0)
      await this.audit()?.record(tx, {
        category: 'data',
        action: 'record.delete',
        objectType: type.key,
        objectId: id,
        objectLabel:
          typeof before.number === 'string' ? before.number : undefined,
        changes: { snapshot: this.stripInternal(before) },
      });
    for (const item of also) {
      const named = this.type(item.type);
      const row = await tx.query
        .selectFrom(named.collection)
        .selectAll()
        .where('id', '=', item.id)
        .executeTakeFirst<DocumentRecord>();
      // Named twice, or gone with another: nothing left to do.
      if (!row) continue;
      await this.removeDocument(tx, named, item.id, row, depth + 1);
    }
  }

  /**
   * "Ngừng dùng" and "Dùng lại" of a catalog record, for whoever may update it. A turned-off record keeps what names it
   * and cannot be named anew. Setting the state it already has changes nothing.
   */
  async setActive(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    active: boolean,
  ): Promise<void> {
    const type = this.type(typeKey);
    if (type.kind !== 'catalog')
      throw new DocumentError(
        'FIELD_NOT_ALLOWED',
        'Only a catalog record is turned off; a document is cancelled.',
        'active',
      );
    // A doctype with no `disabled` or `enabled` box has no such state (`DocumentTypeDefinition.canDisable`).
    if (!active && type.canDisable === false)
      throw new DocumentError(
        'FIELD_NOT_ALLOWED',
        'This record cannot be turned off.',
        'active',
      );
    const scopes = await this.scopesFor(caller, type, 'update');
    const ruleInput = await this.prepareRules(type, caller);
    await this.guarded(() =>
      this.database.connection().transaction(async (tx) => {
        const before = await this.forAction(tx, scopes, type, id, 'update');
        if (isOn(before.active) === active) return;
        const own = await this.ruleContext(tx, type, caller, ruleInput);
        await own?.rules.beforeActive?.(own.context, { id, before, active });
        await tx.query
          .updateTable(type.collection)
          .set({ active, updatedById: caller.userId, updatedAt: new Date() })
          .where('id', '=', id)
          .execute();
        await this.audit()?.record(tx, {
          category: 'data',
          action: 'record.update',
          objectType: type.key,
          objectId: id,
          objectLabel:
            typeof before.code === 'string' ? before.code : undefined,
          changes: { fields: { active: { from: !active, to: active } } },
        });
      }),
    );
  }

  cancel(...args: Parameters<DocumentService['cancelChecked']>): Promise<void> {
    return this.withoutBookWords(args[1], () => this.cancelChecked(...args));
  }

  private async cancelChecked(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    reason: string,
    /** The caller's key, or the call of `transition('cancel')`, whose operation it joins. */
    receipt?: OperationReceipt | ReceiptCall,
    mark?: SentMark,
  ): Promise<void> {
    const type = this.type(typeKey);
    if (type.kind !== 'document')
      throw new DocumentError(
        'NOT_CANCELLABLE',
        'A catalog record is turned off, not cancelled.',
      );
    await this.lockGuard?.(type.key, id);
    const call = receiptCall(receipt, {
      operation: `documents.cancel:${type.key}:${id}`,
      input: { reason },
      authorize: this.stillMay(caller, type, 'cancel'),
    });
    if (await replayReceipt(this.database.connection(), call)) return;
    const scopes = await this.scopesFor(caller, type, 'cancel');
    // What the ledger reads outside a transaction (it reverses the document's entries when the step ends at Đã huỷ).
    const posting =
      (await this.engine()?.preparePosting(type, caller.userId)) ?? {};
    await this.guarded(() =>
      transactionUnder(this.database.connection(), call, async (tx) => {
        const before = await this.forAction(tx, scopes, type, id, 'cancel');
        if (mark) await assertSeen(tx, type.key, id, caller.userId, mark);
        const key = docKey(type.key, id);
        // What is below first: a document in progress has something effective below, and that is the reason to give
        // (process.md, "Huỷ, Đóng, Xoá": "Huỷ ... với điều kiện chưa có chứng từ phía dưới nào còn hiệu lực").
        const below = await this.chain.descendants(tx, [key]);
        const entries = await this.chain.entries(
          tx,
          below.map((row) => row.descendantKey),
        );
        // A type that does not count drafts refuses through its own `cancel` rule, naming the documents.
        const own = type.processModel.draftsBelowDoNotCount;
        if (
          (!own || type.processModel.draftsBelowStopCancel) &&
          [...entries.values()].some((item) => item.status !== 'cancelled')
        )
          throw new DocumentError(
            'HAS_EFFECTIVE_DESCENDANTS',
            'Cancel the documents below it first.',
          );
        if (
          !isStatus(before.status, CANCELLABLE_STATUSES) &&
          !(own && before.status === 'active')
        )
          throw new DocumentError(
            'NOT_CANCELLABLE',
            'This document cannot be cancelled in its status.',
          );
        if (this.engine()) {
          // The lifecycle's step: the status, its log, the registry, the audit row and the sources above.
          await this.process.fire(tx, type, before, 'cancel', {
            userId: caller.userId,
            input: { reason: reason.slice(0, 500), ...posting },
          });
          await this.join(tx, async () => {
            for (const hook of this.afterCancels.get(type.key) ?? [])
              await hook(caller, { id });
          });
          return;
        }
        const result = await tx.query
          .updateTable(type.collection)
          .set({
            status: 'cancelled',
            updatedById: caller.userId,
            updatedAt: new Date(),
          })
          .where('id', '=', id)
          .where('status', '=', String(before.status))
          .execute();
        if (!updated(result))
          throw new DocumentError(
            'CONFLICT',
            'The record changed meanwhile; reload it.',
          );
        await this.chain.touch(tx, key, { status: 'cancelled' });
        await this.audit()?.record(tx, {
          category: 'data',
          action: 'record.cancel',
          objectType: type.key,
          objectId: id,
          objectLabel:
            typeof before.number === 'string' ? before.number : undefined,
          reason: reason.slice(0, 500),
          changes: {
            fields: { status: { from: before.status, to: 'cancelled' } },
          },
        });
      }),
    );
  }

  /** "Đổi người phụ trách": until the document is finished; the chain's personal scopes follow. */
  async changeOwner(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    ownerId: string,
  ): Promise<void> {
    const type = this.type(typeKey);
    const scopes = await this.scopesFor(caller, type, 'changeOwner');
    await this.guarded(() =>
      this.database
        .connection()
        .transaction((tx) =>
          this.applyOwner(tx, scopes, type, id, ownerId, caller),
        ),
    );
  }

  /**
   * One record's new owner inside the caller's transaction: the record must be in the caller's `changeOwner` scope, a
   * finished document keeps its owner, and the trail gets its `record.changeOwner` row. False when the record already
   * had that owner (nothing written); `from` is the owner it had.
   */
  private async applyOwner(
    tx: DatabaseConnection,
    scopes: { action: Scope | false; view: Scope | false },
    type: DocumentType,
    id: string,
    ownerId: string,
    caller: DocumentCaller,
    /** The new owner was already found to be an active person (a bulk call checks once). */
    ownerChecked = false,
    /** An undo: the owner the record must still have, or someone changed it since and nothing is written. */
    expect?: string,
  ): Promise<{ readonly changed: boolean; readonly from: string | null }> {
    const before = await this.forAction(tx, scopes, type, id, 'changeOwner');
    const from = typeof before.ownerId === 'string' ? before.ownerId : null;
    if (type.kind === 'document' && isStatus(before.status, FINISHED_STATUSES))
      throw new DocumentError(
        'OWNER_LOCKED',
        'A finished document keeps its owner.',
      );
    if (before.ownerId === ownerId) return { changed: false, from };
    if (expect !== undefined && from !== expect)
      throw new DocumentError(
        'CONFLICT',
        'Someone else changed the owner since.',
      );
    if (!ownerChecked) await this.assertUser(tx, ownerId);
    await tx.query
      .updateTable(type.collection)
      .set({ ownerId, updatedById: caller.userId, updatedAt: new Date() })
      .where('id', '=', id)
      .execute();
    if (type.kind === 'document') {
      const key = docKey(type.key, id);
      await this.chain.touch(tx, key, { ownerId });
      await this.chain.recompute(tx, await this.chain.chainOf(tx, key));
    }
    const label = type.kind === 'document' ? before.number : before.code;
    await this.audit()?.record(tx, {
      category: 'data',
      action: 'record.changeOwner',
      objectType: type.key,
      objectId: id,
      objectLabel: typeof label === 'string' ? label : undefined,
      changes: {
        fields: { ownerId: { from: before.ownerId ?? null, to: ownerId } },
      },
    });
    return { changed: true, from };
  }

  /**
   * "Chuyển người phụ trách" of many records at once (at most {@link MAX_BULK_OWNER}). Each record is judged on its own,
   * with the caller's `changeOwner` scope on that record, in a savepoint of one transaction: a record the caller may
   * not change, cannot see, or that is finished is listed in `rejected` with the reason and the others are changed. A
   * record that already has the owner counts as `unchanged`. Every change writes the record's own trail row. The
   * whole call runs once under the caller's operation key.
   *
   * With `options.linked` the open documents that follow the record (a customer's quotations and sales orders,
   * {@link LINKED_TYPES}) change in the same transaction: only those the caller may change, only those the previous
   * owner of the customer still holds, and only for a type the new owner could open. `moves` is every record that
   * changed, with its previous owner, for {@link restoreOwners}.
   */
  async changeOwners(
    caller: DocumentCaller,
    typeKey: string,
    ids: readonly string[],
    ownerId: string,
    receipt?: OperationReceipt,
    options: {
      readonly linked?: boolean;
      /** Whether the new owner could open this type's records (a role of theirs views it). */
      readonly mayOwn?: (type: string) => Promise<boolean>;
    } = {},
  ): Promise<OwnerTransfer> {
    const type = this.type(typeKey);
    const unique = [...new Set(ids)];
    const links = options.linked ? await this.linkedTypesOf(type.key) : [];
    const call = receiptCall(receipt, {
      operation: `documents.changeOwners:${type.key}:${ownerId}`,
      input: { ids: [...unique].sort(), linked: links.length > 0 },
      authorize: this.stillMay(caller, type, 'changeOwner'),
    });
    const replayed = await replayReceipt<OwnerTransfer>(
      this.database.connection(),
      call,
    );
    if (replayed) return replayed.data;
    const scopes = await this.scopesFor(caller, type, 'changeOwner');
    // Resolved before the transaction opens: authorization reads through the root connection.
    const plans: {
      readonly link: LinkedType;
      readonly linkedType: DocumentType;
      readonly linkedScopes: { action: Scope | false; view: Scope | false };
      readonly skipped: LinkedOutcome['skipped'];
    }[] = [];
    for (const link of links) {
      const linkedType = this.type(link.type);
      const linkedScopes = await this.scopesFor(
        caller,
        linkedType,
        'changeOwner',
      );
      const skipped: LinkedOutcome['skipped'] =
        linkedScopes.action === false
          ? 'ACTION_DENIED'
          : options.mayOwn && !(await options.mayOwn(link.type))
            ? 'OWNER_CANNOT_VIEW'
            : undefined;
      plans.push({ link, linkedType, linkedScopes, skipped });
    }
    return this.guarded(() =>
      transactionUnder(this.database.connection(), call, async (tx) => {
        // The new owner is judged once: a person who is not there fails the call, not each record.
        await this.assertUser(tx, ownerId);
        const result = {
          changed: 0,
          unchanged: 0,
          rejected: [] as OwnerChanges['rejected'][number][],
        };
        const moves: OwnerMove[] = [];
        /** The customers that changed hands, with the owner they had: the linked documents follow only those. */
        const handed = new Map<string, string | null>();
        for (const id of unique) {
          try {
            const did = await tx.transaction((inner) =>
              this.applyOwner(inner, scopes, type, id, ownerId, caller, true),
            );
            if (did.changed) {
              result.changed += 1;
              handed.set(id, did.from);
              moves.push({ type: type.key, id, from: did.from, to: ownerId });
            } else result.unchanged += 1;
          } catch (caught) {
            if (!(caught instanceof DocumentError)) throw caught;
            result.rejected.push({ id, reason: caught.reason });
          }
        }
        const linked: LinkedOutcome[] = [];
        for (const plan of plans) {
          const outcome = {
            type: plan.link.type,
            changed: 0,
            unchanged: 0,
            rejected: [] as OwnerChanges['rejected'][number][],
          };
          if (plan.skipped) {
            linked.push({ ...outcome, skipped: plan.skipped });
            continue;
          }
          const found = await this.openLinked(
            tx,
            plan.linkedType,
            plan.link,
            plan.linkedScopes.action,
            [...handed.keys()],
          );
          for (const row of found) {
            const before = handed.get(String(row[plan.link.field]));
            const held = typeof row.ownerId === 'string' ? row.ownerId : null;
            // A document of someone else stays where it is.
            if (before === undefined || held !== before) continue;
            const id = String(row.id);
            try {
              const did = await tx.transaction((inner) =>
                this.applyOwner(
                  inner,
                  plan.linkedScopes,
                  plan.linkedType,
                  id,
                  ownerId,
                  caller,
                  true,
                ),
              );
              if (did.changed) {
                outcome.changed += 1;
                moves.push({
                  type: plan.link.type,
                  id,
                  from: did.from,
                  to: ownerId,
                });
              } else outcome.unchanged += 1;
            } catch (caught) {
              if (!(caught instanceof DocumentError)) throw caught;
              outcome.rejected.push({ id, reason: caught.reason });
            }
          }
          linked.push(outcome);
        }
        return { ...result, linked, moves };
      }),
    );
  }

  /** The linked types that exist in this project and are not switched off. */
  private async linkedTypesOf(typeKey: string): Promise<readonly LinkedType[]> {
    const closed = (await this.features()).types;
    return (LINKED_TYPES[typeKey] ?? []).filter(
      (link) => this.registry.get(link.type) && !closed.has(link.type),
    );
  }

  /**
   * The documents of a linked type that are still open and name one of these records, read inside the caller's
   * `changeOwner` scope on the linked type, with the columns the owner comparison needs. At most
   * {@link MAX_LINKED_DOCUMENTS}: past that the call stops (`INVALID_VALUE`) rather than moving part of them.
   */
  private async openLinked(
    connection: DatabaseConnection,
    linkedType: DocumentType,
    link: LinkedType,
    scope: Scope | false,
    recordIds: readonly string[],
  ): Promise<DocumentRecord[]> {
    if (scope === false || !recordIds.length) return [];
    const found: DocumentRecord[] = [];
    for (let at = 0; at < recordIds.length; at += MAX_IN_VALUES) {
      const part = recordIds.slice(at, at + MAX_IN_VALUES);
      const rows = (await connection
        .repository(linkedType.collection)
        .withPolicy(
          this.policy(scope, [
            'id',
            'ownerId',
            'status',
            link.field,
            ...(link.endedBy ?? []),
          ]),
        )
        .findMany({
          filter: buildFilter((f) =>
            f.and([
              f.or(part.map((id) => f.string(link.field).eq(id))),
              ...FINISHED_STATUSES.map((status) =>
                f.string('status').ne(status),
              ),
              ...(link.endedBy ?? []).map((flag) => f.boolean(flag).isFalse()),
            ]),
          ),
          limit: MAX_LINKED_DOCUMENTS + 1,
        })) as DocumentRecord[];
      found.push(...rows);
      if (found.length > MAX_LINKED_DOCUMENTS)
        throw new DocumentError(
          'INVALID_VALUE',
          `More than ${MAX_LINKED_DOCUMENTS} open documents follow these records: move fewer at a time.`,
          'ids',
        );
    }
    return found;
  }

  /**
   * What "Chuyển cả N báo giá đang mở" would take along for these records: per record, the open documents of each linked
   * type that the owner of the record still holds and the caller may change. A type the caller may not change is not
   * counted. Reads only; the caller must hold `changeOwner` on the type.
   */
  async ownerImpact(
    caller: DocumentCaller,
    typeKey: string,
    ids: readonly string[],
  ): Promise<{
    readonly perRecord: Readonly<
      Record<string, Readonly<Record<string, number>>>
    >;
    readonly totals: Readonly<Record<string, number>>;
  }> {
    const type = this.type(typeKey);
    const scope = await this.roleScope(caller, type, 'changeOwner');
    if (scope === false)
      throw new DocumentError(
        'ACTION_DENIED',
        `You may not change the owner in ${type.key}.`,
      );
    const links = await this.linkedTypesOf(type.key);
    const unique = [...new Set(ids)].slice(0, MAX_BULK_OWNER);
    const connection = this.database.connection();
    const perRecord: Record<string, Record<string, number>> = {};
    const totals: Record<string, number> = {};
    if (!links.length || !unique.length) return { perRecord, totals };
    const owners = new Map<string, string | null>();
    for (let at = 0; at < unique.length; at += MAX_IN_VALUES) {
      const part = unique.slice(at, at + MAX_IN_VALUES);
      const rows = (await connection
        .repository(type.collection)
        .withPolicy(this.policy(scope, ['id', 'ownerId']))
        .findMany({
          filter: buildFilter((f) =>
            f.or(part.map((id) => f.string('id').eq(id))),
          ),
          limit: part.length,
        })) as DocumentRecord[];
      for (const row of rows)
        owners.set(
          String(row.id),
          typeof row.ownerId === 'string' ? row.ownerId : null,
        );
    }
    for (const link of links) {
      const linkedType = this.type(link.type);
      const linkedScope = await this.roleScope(
        caller,
        linkedType,
        'changeOwner',
      );
      const rows = await this.openLinked(
        connection,
        linkedType,
        link,
        linkedScope,
        [...owners.keys()],
      );
      for (const row of rows) {
        const record = String(row[link.field]);
        const held = typeof row.ownerId === 'string' ? row.ownerId : null;
        if (!owners.has(record) || owners.get(record) !== held) continue;
        perRecord[record] ??= {};
        perRecord[record][link.type] = (perRecord[record][link.type] ?? 0) + 1;
        totals[link.type] = (totals[link.type] ?? 0) + 1;
      }
    }
    return { perRecord, totals };
  }

  /**
   * "Hoàn tác": gives each record back the owner it had, in one transaction under the caller's operation key. Each record
   * is judged as a normal change is (the caller's `changeOwner` scope on it, the person must be active and able to open
   * the type) and is left alone when its owner is no longer the one the move gave it: someone changed it since.
   */
  async restoreOwners(
    caller: DocumentCaller,
    moves: readonly OwnerMove[],
    receipt?: OperationReceipt,
    mayOwn?: (userId: string, type: string) => Promise<boolean>,
  ): Promise<{
    readonly restored: number;
    readonly unchanged: number;
    readonly rejected: readonly {
      readonly type: string;
      readonly id: string;
      readonly reason: string;
    }[];
  }> {
    const call = receiptCall(receipt, {
      operation: 'documents.restoreOwners',
      input: {
        moves: moves
          .map((move) => `${move.type}:${move.id}:${move.from}:${move.to}`)
          .sort(),
      },
    });
    const replayed = await replayReceipt<{
      restored: number;
      unchanged: number;
      rejected: { type: string; id: string; reason: string }[];
    }>(this.database.connection(), call);
    if (replayed) return replayed.data;
    const scopes = new Map<
      string,
      { action: Scope | false; view: Scope | false }
    >();
    const may = new Map<string, boolean>();
    for (const move of moves) {
      if (!scopes.has(move.type))
        scopes.set(
          move.type,
          await this.scopesFor(caller, this.type(move.type), 'changeOwner'),
        );
      const key = `${move.from}:${move.type}`;
      if (move.from && !may.has(key))
        may.set(key, mayOwn ? await mayOwn(move.from, move.type) : true);
    }
    return this.guarded(() =>
      transactionUnder(this.database.connection(), call, async (tx) => {
        const result = {
          restored: 0,
          unchanged: 0,
          rejected: [] as { type: string; id: string; reason: string }[],
        };
        const checked = new Set<string>();
        for (const move of moves) {
          const refuse = (reason: string) =>
            result.rejected.push({ type: move.type, id: move.id, reason });
          if (!move.from) {
            refuse('OWNER_NOT_RESTORABLE');
            continue;
          }
          if (!may.get(`${move.from}:${move.type}`)) {
            refuse('OWNER_CANNOT_VIEW');
            continue;
          }
          try {
            if (!checked.has(move.from)) {
              await this.assertUser(tx, move.from);
              checked.add(move.from);
            }
            const did = await tx.transaction((inner) =>
              this.applyOwner(
                inner,
                scopes.get(move.type)!,
                this.type(move.type),
                move.id,
                move.from!,
                caller,
                true,
                move.to,
              ),
            );
            if (did.changed) result.restored += 1;
            else result.unchanged += 1;
          } catch (caught) {
            if (!(caught instanceof DocumentError)) throw caught;
            refuse(caught.reason);
          }
        }
        return result;
      }),
    );
  }

  /**
   * How many records of the type each person holds, within what the caller may open (active catalog records, documents
   * that are not cancelled): one grouped read, never one per person.
   */
  async ownerCounts(
    caller: DocumentCaller,
    typeKey: string,
  ): Promise<Map<string, number>> {
    const type = this.type(typeKey);
    const scope = await this.viewScope(caller, type);
    if (scope === false)
      throw new DocumentError('ACTION_DENIED', `You may not view ${type.key}.`);
    const rows = (await this.database
      .connection()
      .repository(type.collection)
      .withPolicy(
        this.policy(scope, [
          'ownerId',
          type.kind === 'document' ? 'status' : 'active',
        ]),
      )
      .groupBy({
        by: ['ownerId'],
        filter: buildFilter((f) =>
          type.kind === 'document'
            ? f.string('status').ne('cancelled')
            : f.boolean('active').isTrue(),
        ),
        aggregate: (aggregate) => ({ n: aggregate.count() }),
      })) as unknown as { ownerId: unknown; n: unknown }[];
    const counts = new Map<string, number>();
    for (const row of rows)
      if (typeof row.ownerId === 'string')
        counts.set(row.ownerId, Number(row.n));
    return counts;
  }

  /**
   * The records one person holds, as many as the caller may open, for "Lấy cả N khách": at most
   * {@link MAX_BULK_OWNER} + 1 with their code and name, and the number there are. Active catalog records only, as the
   * list shows them.
   */
  async heldBy(
    caller: DocumentCaller,
    typeKey: string,
    ownerId: string,
  ): Promise<{
    readonly items: readonly {
      readonly id: string;
      readonly code: string;
      readonly name: string;
    }[];
    readonly total: number;
  }> {
    const type = this.type(typeKey);
    const scope = await this.viewScope(caller, type);
    if (scope === false)
      throw new DocumentError('ACTION_DENIED', `You may not view ${type.key}.`);
    const codeColumn = type.kind === 'document' ? 'number' : 'code';
    const nameColumn = type.titleField ?? 'name';
    const columns = [
      'id',
      'ownerId',
      codeColumn,
      ...(nameColumn in type.fields || readColumnsOf(type).includes(nameColumn)
        ? [nameColumn]
        : []),
      ...(type.kind === 'document' ? ['status'] : ['active']),
    ];
    const repository = this.database
      .connection()
      .repository(type.collection)
      .withPolicy(this.policy(scope, columns));
    const filter = buildFilter((f) =>
      f.and([
        f.string('ownerId').eq(ownerId),
        type.kind === 'document'
          ? f.string('status').ne('cancelled')
          : f.boolean('active').isTrue(),
      ]),
    );
    const total = await repository.count({ filter });
    const rows = (await repository.findMany({
      filter,
      sort: (s) => [s.field(codeColumn).asc(), s.field('id').asc()],
      limit: MAX_BULK_OWNER + 1,
    })) as DocumentRecord[];
    return {
      total,
      items: rows.map((row) => ({
        id: String(row.id),
        code: textOf(row[codeColumn]),
        name: textOf(row[nameColumn]) || textOf(row[codeColumn]),
      })),
    };
  }

  /**
   * The people who may receive records of this type, for the new-owner list: every enabled person whose roles open the
   * type (`mayOwn`), units with the most records first, a page at a time; `search` looks through all of them. Needs
   * `changeOwner` on the type.
   */
  async ownerCandidates(
    caller: DocumentCaller,
    typeKey: string,
    input: {
      readonly search: string;
      readonly cursor: number;
      readonly limit: number;
      readonly mayOwn: (userId: string) => Promise<boolean>;
    },
  ): Promise<{
    readonly people: readonly OwnerCandidate[];
    readonly nextCursor: number | null;
  }> {
    const type = this.type(typeKey);
    if ((await this.roleScope(caller, type, 'changeOwner')) === false)
      throw new DocumentError(
        'ACTION_DENIED',
        `You may not change the owner in ${type.key}.`,
      );
    const directory = this.directory();
    if (!directory) return { people: [], nextCursor: null };
    const [counts, snapshot, everyone] = await Promise.all([
      this.ownerCounts(caller, typeKey),
      this.organization().snapshot(),
      directory.people(),
    ]);
    const ordered = orderCandidates(
      everyone.filter((person) => !person.disabled),
      snapshot,
      counts,
      input.search,
    );
    // Walk the order a batch at a time, keeping those whose roles open the type, until the page is full.
    const people: OwnerCandidate[] = [];
    let at = input.cursor;
    while (at < ordered.length && people.length < input.limit) {
      const batch = ordered.slice(at, at + 20);
      const may = await Promise.all(
        batch.map((person) => input.mayOwn(person.id)),
      );
      for (let index = 0; index < batch.length; index += 1) {
        at += 1;
        if (may[index]) people.push(batch[index]);
        if (people.length >= input.limit) break;
      }
    }
    return { people, nextCursor: at < ordered.length ? at : null };
  }

  /**
   * A step a person fires on a document (process.md, "Thao tác và quyền"): Gửi duyệt and Rút lại need `submit`, Huỷ
   * `cancel`, Tạm dừng, Tiếp tục and Đóng the type's actions of the same names. The system's steps (the approval
   * engine's, and the automatic ones of the execution part) are refused: nobody fires them by hand.
   */
  transition(
    ...args: Parameters<DocumentService['transitionChecked']>
  ): Promise<DocumentStep> {
    return this.withoutFigures(args[0], () =>
      this.withoutBookWords(args[1], () =>
        againAfterDeadlock(() => this.transitionChecked(...args)),
      ),
    );
  }

  private async transitionChecked(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    transition: string,
    options: {
      readonly reason?: string;
      readonly expectVersion?: number;
      readonly requestId?: string;
      /** The form's mark of what the person has on screen (#283); left out, nothing is compared. */
      readonly mark?: SentMark;
    } = {},
    receipt?: OperationReceipt,
  ): Promise<DocumentStep> {
    const type = this.type(typeKey);
    await this.lockGuard?.(type.key, id);
    const engine = this.engine();
    if (type.kind !== 'document' || !engine)
      throw new DocumentError(
        'TRANSITION_NOT_FOUND',
        `${type.key} has no process.`,
      );
    if ((SYSTEM_TRANSITIONS as readonly string[]).includes(transition))
      throw new DocumentError(
        'INVALID_STEP',
        'This step is the system’s; nobody fires it by hand.',
      );
    const action = TRANSITION_ACTIONS[transition];
    if (
      !action ||
      ((EXECUTION_ACTIONS as readonly string[]).includes(transition) &&
        !type.processModel.hasExecution)
    )
      throw new DocumentError(
        'TRANSITION_NOT_FOUND',
        `${type.key} has no step ${transition}.`,
      );
    const call = receiptCall(receipt, {
      operation: `documents.transition:${type.key}:${id}:${transition}`,
      input: options,
      authorize: this.stillMay(caller, type, action),
    });
    if (transition === 'cancel') {
      // Cancel writes under this operation; its answer is the step the document is at now, first time or replay.
      await this.cancel(
        caller,
        typeKey,
        id,
        options.reason ?? '',
        call,
        options.mark,
      );
      return this.stepOf(type, id);
    }
    const prior = await replayReceipt<DocumentStep>(
      this.database.connection(),
      call,
    );
    if (prior) return prior.data;
    const scopes = await this.scopesFor(caller, type, action);
    // Permission before any business rule: neither the approval plan nor a hook answers someone who may not act (T2).
    const acted = await this.forAction(
      this.database.connection(),
      scopes,
      type,
      id,
      action,
    );
    if (transition === 'submit') {
      await this.assertNotReturned(caller, type, id);
      await this.assertMoneySide(type, caller, acted, 'submit');
      await this.assertPriced(type, caller, id);
    }
    // Where Gửi duyệt goes, and the approval run it opens, is the approval flow's to say (phase 9), planned before
    // the transaction: the flow, the levels it takes and their approvers, read through the root connection.
    const plan =
      transition === 'submit'
        ? await engine.prepareSubmit(
            type,
            (await this.database
              .connection()
              .query.selectFrom(type.collection)
              .selectAll()
              .where('id', '=', id)
              .executeTakeFirst<Record<string, unknown>>()) ?? { id },
            caller.userId,
          )
        : undefined;
    const target = plan?.target;
    // What the ledger reads outside a transaction (it posts when the step ends at Đã duyệt).
    // Also at "resume": a held order is checked against the credit limit again, and only the credit controller passes it over.
    const posting =
      transition === 'submit' || transition === 'resume'
        ? await engine.preparePosting(type, caller.userId)
        : {};
    // The lifecycle's own request id is the operation key when the caller gave none (submission.md: a lifecycle
    // action passes `requestId: key`), so its transition history agrees with the receipt.
    const requestId = options.requestId ?? call?.receipt.key;
    const fire = () =>
      transactionUnder(this.database.connection(), call, async (tx) => {
        if (options.mark && transition !== 'withdraw')
          await assertSeen(tx, type.key, id, caller.userId, options.mark);
        // What a type does before the step that approves it (`useBeforeApproval`), in this transaction.
        if (transition === 'submit' && (target ?? 'approved') === 'approved')
          await this.join(tx, async () => {
            for (const hook of this.beforeApprovals.get(type.key) ?? [])
              await hook(caller, { id });
          });
        // Nothing has been made from a record not yet approved: whatever figure it was given is not true.
        if (transition === 'submit') await clearFigures(tx, type, id);
        const before = await this.forAction(tx, scopes, type, id, action);
        const record = await this.process.fire(tx, type, before, transition, {
          userId: caller.userId,
          input: {
            ...(options.reason?.trim()
              ? { reason: options.reason.slice(0, 500) }
              : {}),
            ...(target ? { $target: target } : {}),
            ...posting,
          },
          ...(options.expectVersion !== undefined
            ? { expectVersion: options.expectVersion }
            : {}),
          ...(requestId ? { requestId } : {}),
        });
        if (plan)
          await engine.approvalGate().openRun?.(tx, plan, {
            type: type.key,
            id,
            userId: caller.userId,
            ...(options.reason?.trim() ? { message: options.reason } : {}),
          });
        return {
          status: String(record.status),
          lifecycleVersion: Number(record.lifecycleVersion ?? 0),
        };
      });
    return this.guarded(fire);
  }

  /** Current access to an action on a type, for a replay: the role must still give it (403 otherwise). */
  private stillMay(
    caller: DocumentCaller,
    type: DocumentType,
    action: string,
  ): () => Promise<void> {
    return async () => {
      if ((await this.roleScope(caller, type, action)) === false)
        throw new DocumentError(
          'ACTION_DENIED',
          `You may not ${action} ${type.key}.`,
        );
    };
  }

  private async stepOf(type: DocumentType, id: string): Promise<DocumentStep> {
    const row = await this.database
      .connection()
      .query.selectFrom(type.collection)
      .select(['status', 'lifecycleVersion'])
      .where('id', '=', id)
      .executeTakeFirst<{ status: string; lifecycleVersion: number | null }>();
    return {
      status: String(row?.status),
      lifecycleVersion: Number(row?.lifecycleVersion ?? 0),
    };
  }

  /**
   * The maker a returned document waits for, when this person may not edit or send it: only the maker does, or somebody
   * with the type's managing right (Huỷ) while the maker is away, never the one who returned it.
   */
  private async returnedTo(
    caller: DocumentCaller,
    type: DocumentType,
    id: string,
  ): Promise<{ readonly id: string; readonly name: string | null } | null> {
    if (type.kind !== 'document') return null;
    const row = await this.database
      .connection()
      .query.selectFrom(type.collection)
      .select(['status', 'createdById'])
      .where('id', '=', id)
      .executeTakeFirst<{ status: string; createdById: string | null }>();
    const maker = row?.createdById;
    if (row?.status !== 'returned' || !maker || maker === caller.userId)
      return null;
    if (
      (await this.canAct(caller, type, id, 'cancel')) &&
      (await this.engine()
        ?.approvalGate()
        .standsIn?.(type.key, id, maker, caller.userId))
    )
      return null;
    const person = (await this.directory()?.people())?.find(
      (item) => item.id === maker,
    );
    return { id: maker, name: person?.name ?? null };
  }

  private async assertNotReturned(
    caller: DocumentCaller,
    type: DocumentType,
    id: string,
  ): Promise<void> {
    if (sourceChange()) return;
    const maker = await this.returnedTo(caller, type, id);
    if (maker)
      throw new DocumentError(
        'RETURNED_TO_MAKER',
        `It was returned to ${maker.name ?? 'its maker'}, who edits and sends it again.`,
        undefined,
        undefined,
        { name: maker.name ?? '' },
      );
  }

  /** Whether the person's roles give `action` on this very record. One read when the scope is a filter. */
  async canAct(
    caller: DocumentCaller,
    type: DocumentType,
    id: string,
    action: string,
  ): Promise<boolean> {
    const scope = await this.roleScope(caller, type, action);
    if (scope === false) return false;
    if (scope === true) return true;
    return !!(await this.database
      .connection()
      .repository(type.collection)
      .withPolicy(this.policy(scope, ['id']))
      .findOne({ filter: buildFilter((f) => f.string('id').eq(id)) }));
  }

  /**
   * Whether the person may open this record, like {@link get} but without the denied audit row: for a check made about
   * someone other than the caller, such as a person named in a comment (record-page.md, "Bình luận"). One read.
   */
  async canView(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
  ): Promise<boolean> {
    const type = this.registry.get(typeKey);
    if (!type) return false;
    return (await this.viewableIds(caller, type, [id])).has(id);
  }

  /** Of these ids of one type, the ones the person may open, without denied rows: one read per 200 ids. */
  async viewable(
    caller: DocumentCaller,
    typeKey: string,
    ids: readonly string[],
  ): Promise<Set<string>> {
    const type = this.registry.get(typeKey);
    return type ? this.viewableIds(caller, type, ids) : new Set();
  }

  /** Of these ids of one type, the ones the person may open: one read per 200 ids, through the view scope. */
  private async viewableIds(
    caller: DocumentCaller,
    type: DocumentType,
    ids: readonly string[],
  ): Promise<Set<string>> {
    return new Set((await this.viewableNumbers(caller, type, ids)).keys());
  }

  /** As {@link viewable}, with the number each record carries (`null` when it has none): one read per 200 ids. */
  async viewableNumbers(
    caller: DocumentCaller,
    type: DocumentType,
    ids: readonly string[],
  ): Promise<Map<string, string | null>> {
    const found = new Map<string, string | null>();
    if (!ids.length) return found;
    const scope = await this.viewScope(caller, type);
    if (scope === false) return found;
    const repository = this.database
      .connection()
      .repository(type.collection)
      .withPolicy(
        this.policy(
          scope,
          type.kind === 'document' ? ['id', 'number'] : ['id'],
        ),
      );
    const unique = [...new Set(ids)];
    for (let at = 0; at < unique.length; at += 200) {
      const batch = unique.slice(at, at + 200);
      const rows = (await repository.findMany({
        filter: buildFilter((f) =>
          f.or(batch.map((item) => f.string('id').eq(item))),
        ),
        limit: batch.length,
      })) as DocumentRecord[];
      for (const row of rows)
        found.set(
          String(row.id),
          typeof row.number === 'string' && row.number ? row.number : null,
        );
    }
    return found;
  }

  /**
   * "Chứng từ liên quan" of the record page (record-page.md): the documents above and below one document, nearest
   * first, at most {@link RELATED_CAP} each way. A neighbour the person may not open keeps only its type
   * (`forbidden`, "Không có quyền xem"): no id, number or status. Reads: the closure up, the closure down, the
   * registry rows, and one visibility read per type met (never one per document). The caller has read the record
   * itself, so this does not check its scope again.
   */
  async related(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
  ): Promise<RelatedDocuments> {
    const type = this.type(typeKey);
    if (type.kind !== 'document')
      return {
        ancestors: [],
        descendants: [],
        truncated: false,
        effectiveBelow: false,
      };
    const connection = this.database.connection();
    const key = docKey(type.key, id);
    const nearest = (
      rows: readonly { key: string; depth: number }[],
    ): { key: string; depth: number }[] => {
      const depth = new Map<string, number>();
      for (const row of rows)
        depth.set(row.key, Math.min(depth.get(row.key) ?? Infinity, row.depth));
      return [...depth]
        .map(([item, value]) => ({ key: item, depth: value }))
        .sort((a, b) => a.depth - b.depth || a.key.localeCompare(b.key));
    };
    const up = nearest(
      (await this.chain.ancestors(connection, [key])).map((row) => ({
        key: row.ancestorKey,
        depth: row.depth,
      })),
    );
    const down = nearest(
      (await this.chain.descendants(connection, [key])).map((row) => ({
        key: row.descendantKey,
        depth: row.depth,
      })),
    );
    // Linked by a field, not by the chain (`useRelated`): shown beside the chain's, after it, and never counted for Huỷ.
    const extraUp: { key: string; depth: number }[] = [];
    const extraDown: { key: string; depth: number }[] = [];
    for (const hook of this.relatedHooks.get(type.key) ?? []) {
      const found = await hook(connection, id);
      const add = (
        into: { key: string; depth: number }[],
        from: readonly { type: string; id: string }[] | undefined,
        chain: readonly { key: string }[],
      ): void => {
        for (const item of from ?? []) {
          const itemKey = docKey(item.type, item.id);
          if (
            !into.some((row) => row.key === itemKey) &&
            !chain.some((row) => row.key === itemKey)
          )
            into.push({ key: itemKey, depth: 1 });
        }
      };
      add(extraUp, found.ancestors, up);
      add(extraDown, found.descendants, down);
    }
    const truncated = up.length > RELATED_CAP || down.length > RELATED_CAP;
    const shown = [
      ...up.slice(0, RELATED_CAP),
      ...down.slice(0, RELATED_CAP),
      ...extraUp,
      ...extraDown,
    ];
    const entries = await this.chain.entries(
      connection,
      shown.map((row) => row.key),
    );
    const idsByType = new Map<string, string[]>();
    for (const entry of entries.values())
      idsByType.set(entry.type, [
        ...(idsByType.get(entry.type) ?? []),
        entry.recordId,
      ]);
    const visible = new Set<string>();
    for (const [other, recordIds] of idsByType) {
      const otherType = this.registry.get(other);
      if (!otherType) continue;
      for (const item of await this.viewableIds(caller, otherType, recordIds))
        visible.add(docKey(other, item));
    }
    const facts = await this.relatedFacts(connection, caller, entries, visible);
    const item = (row: { key: string; depth: number }): RelatedDocument => {
      const entry = entries.get(row.key);
      const other = entry?.type ?? parseDocKey(row.key).type;
      const otherType = this.registry.get(other);
      const open = !!entry && visible.has(row.key);
      return {
        type: other,
        typeTitle: otherType?.title ?? other,
        tone: otherType ? this.registry.toneOf(otherType) : null,
        depth: row.depth,
        id: open ? entry.recordId : null,
        number: open ? entry.number : null,
        status: open ? entry.status : null,
        date: null,
        amount: null,
        ...(open ? facts.get(row.key) : undefined),
        forbidden: !open,
      };
    };
    return {
      ancestors: [...up.slice(0, RELATED_CAP), ...extraUp].map(item),
      descendants: [...down.slice(0, RELATED_CAP), ...extraDown].map(item),
      truncated,
      // Whatever the person may open: the same fact Huỷ answers with HAS_EFFECTIVE_DESCENDANTS. Past the cap, assumed.
      effectiveBelow:
        down.length > RELATED_CAP ||
        down.some((row) => entries.get(row.key)?.status !== 'cancelled'),
    };
  }

  /**
   * The date and the money of the neighbours the person may open, one read per type. The money is left out, not sent,
   * for someone who does not see that side's price on that type.
   */
  private async relatedFacts(
    connection: DatabaseConnection,
    caller: DocumentCaller,
    entries: ReadonlyMap<string, { type: string; recordId: string }>,
    visible: ReadonlySet<string>,
  ): Promise<Map<string, { date: string | null; amount: string | null }>> {
    const byType = new Map<string, Map<string, string>>();
    for (const [key, entry] of entries) {
      if (!visible.has(key)) continue;
      const ids = byType.get(entry.type) ?? new Map<string, string>();
      byType.set(entry.type, ids.set(entry.recordId, key));
    }
    const facts = new Map<
      string,
      { date: string | null; amount: string | null }
    >();
    for (const [typeKey, ids] of byType) {
      const type = this.registry.get(typeKey);
      if (!type) continue;
      const date = ['transactionDate', 'postingDate'].find(
        (name) => name in type.fields,
      );
      // The company-currency total where the type has one: the list writes no currency.
      const total = [
        'baseGrandTotal',
        'grandTotal',
        'basePaidAmount',
        'paidAmount',
      ].find((name) => name in type.fields);
      // A payment says which side its money is on; the other types are priced by what they are.
      const paid = 'paymentType' in type.fields;
      const side = pricedSide(typeKey);
      const levels = await this.groupLevels(caller, type);
      const sees = async (key: 'price' | 'cost'): Promise<boolean> =>
        type.fieldGroups.some((group) => group.key === key)
          ? levels.get(key) !== 'hidden'
          : this.seesMoney(caller, key);
      const price = paid ? await sees('price') : false;
      const cost = paid ? await sees('cost') : false;
      const own = !paid && side ? await sees(side) : false;
      const columns = [
        'id',
        ...(date ? [date] : []),
        ...(total && (own || price || cost) ? [total] : []),
        ...(paid ? ['paymentType'] : []),
      ];
      if (columns.length === 1) continue;
      const rows = await connection.query
        .selectFrom(type.collection)
        .select(columns)
        .where('id', 'in', [...ids.keys()])
        .execute<Record<string, unknown>>();
      for (const row of rows) {
        const key = ids.get(String(row.id));
        if (!key) continue;
        const day = date ? row[date] : null;
        const value = total ? row[total] : null;
        const shown = paid
          ? row.paymentType === 'receive'
            ? price
            : cost
          : own;
        facts.set(key, {
          date: dateText(day),
          amount:
            shown && (typeof value === 'string' || typeof value === 'number')
              ? String(value)
              : null,
        });
      }
    }
    return facts;
  }

  /** "Xác nhận" when the flow this very document takes has nobody to ask, else "Gửi duyệt". */
  private async submitLabelOf(
    engine: ProcessEngine,
    type: DocumentType,
    id: string,
    userId: string,
  ): Promise<'submit' | 'confirm'> {
    if ((await engine.approvalGate().submitLabel(type.key)) === 'confirm')
      return 'confirm';
    const record = await this.database
      .connection()
      .query.selectFrom(type.collection)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
    if (!record) return 'submit';
    try {
      const plan = await engine.prepareSubmit(type, record, userId);
      return plan.target === 'approved' ? 'confirm' : 'submit';
    } catch {
      // A level that finds nobody refuses the send: there is somebody to ask, and the refusal is said then.
      return 'submit';
    }
  }

  /**
   * The process of one document for its page (process.md, "Màn hình chi tiết"): its step and version, the steps the
   * person may fire now and why not, the log, the follow-up actions, the progress of each part and the parameters of
   * its own version. 404 outside the person's scope.
   */
  async processView(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
  ): Promise<DocumentProcessView> {
    const type = this.type(typeKey);
    const engine = this.engine();
    if (type.kind !== 'document' || !engine)
      throw new DocumentError(
        'TRANSITION_NOT_FOUND',
        `${type.key} has no process.`,
      );
    await this.get(caller, typeKey, id);
    const connection = this.database.connection();
    const raw = (await connection.query
      .selectFrom(type.collection)
      .select([
        'id',
        'status',
        'processDefinition',
        'lifecycleVersion',
        'paramVersionId',
        ...type.processModel.progressColumns,
      ])
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>())!;
    const name = engine.lifecycleOf(type, raw);
    const view = await engine.runtime.view(name, id, { id: caller.userId });
    const returnedTo = await this.returnedTo(caller, type, id);
    const permitted = new Map<string, boolean>();
    const transitions = [];
    for (const item of view.available) {
      const action = TRANSITION_ACTIONS[item.name];
      if (!action) continue;
      if (!permitted.has(action))
        permitted.set(action, await this.canAct(caller, type, id, action));
      transitions.push({
        name: item.name,
        title: item.title,
        to: [...item.to],
        action,
        permitted:
          permitted.get(action)! && !(returnedTo && item.name === 'submit'),
        allowed:
          item.allowed &&
          permitted.get(action)! &&
          !(returnedTo && item.name === 'submit'),
        blockers: item.blockers.map((blocker) => ({
          code: blocker.code,
          message: blocker.message,
        })),
      });
    }
    const version = engine.versionOf(type, raw);
    const parameterVersion =
      typeof raw.paramVersionId === 'string' && raw.paramVersionId
        ? await engine.parameters.byId(connection, raw.paramVersionId)
        : undefined;
    return {
      lifecycle: name,
      processVersion: version.version,
      status: String(view.state),
      version: Number(view.version ?? 0),
      transitions,
      returnedTo,
      // What "send" will do to this document, not to the type: a branch with no level approves at once.
      submitLabel: transitions.some((item) => item.name === 'submit')
        ? await this.submitLabelOf(engine, type, id, caller.userId)
        : await engine.approvalGate().submitLabel(type.key),
      // Whether the type has an execution part: without one a document never reaches "Đang thực hiện" or "Hoàn thành", so
      // the status road does not list them (U11-B12, step 0.4).
      hasExecution: Boolean(version.execution),
      history: view.history.transitions.map((entry) => ({
        id: entry.id,
        transition: entry.transition,
        from: entry.from,
        to: entry.to,
        actorId: entry.actorId,
        at: entry.at,
        version: entry.version,
        input: entry.input,
      })),
      followUps: view.history.effectRuns.map((run) => ({
        id: run.id,
        effect: run.effect,
        status: run.status,
        attempts: run.attempts,
        maxAttempts: run.maxAttempts,
        error: run.error,
        createdAt: run.createdAt,
        updatedAt: run.updatedAt,
      })),
      progress: await Promise.all(
        (version.execution?.parts ?? []).map(async (part) => ({
          key: part.key,
          type: part.type,
          title: part.title,
          percent: Number(raw[progressColumnOf(part.key)] ?? 0),
          creatable:
            (await engine
              .workGate()
              ?.creatable(caller.userId, { type: type.key, id }, part.type)) ??
            true,
          mine:
            (await engine
              .workGate()
              ?.holdsOpen(caller.userId, { type: type.key, id }, part.type)) ??
            false,
        })),
      ),
      parameters: {
        versionId: parameterVersion?.id ?? null,
        version: parameterVersion?.version ?? 0,
        values: await engine.parameters.valuesFor(
          connection,
          type,
          raw.paramVersionId,
        ),
      },
    };
  }

  /** What a copy of record `id` starts with: the fields the caller may write and the lines (Nhân bản and Sửa đổi). */
  private async copyOf(
    caller: DocumentCaller,
    type: DocumentType,
    id: string,
    /** What the reader needs on the source: a copy of the record, or only to see it (the variants made from a template). */
    action: 'duplicate' | 'view' = 'duplicate',
    /** Sửa đổi: `noCopy` stays, as Frappe's `copy_doc(from_amend)`; what was done of the record never does. */
    amending = false,
  ): Promise<{
    readonly source: Record<string, unknown>;
    readonly values: Record<string, unknown>;
    readonly lines: Record<string, DocumentLineInput[]>;
  }> {
    const scopes = await this.scopesFor(caller, type, action);
    const levels = await this.groupLevels(caller, type);
    const connection = this.database.connection();
    const source = await this.guarded(() =>
      this.forAction(connection, scopes, type, id, action),
    );
    const values: Record<string, unknown> = {};
    const hidden = withGroups(
      await this.hiddenOf(type),
      type.fieldGroups.filter((group) => levels.get(group.key) !== 'edit'),
    );
    const left = (field: DocumentFieldDefinition): boolean =>
      field.figure === true || (!amending && field.noCopy === true);
    for (const [name, field] of Object.entries(type.fields)) {
      if (hiddenHeader(hidden, name) || left(field)) continue;
      const group = type.groupOf.get(name);
      if (group && levels.get(group) !== 'edit') continue;
      const value = source[name];
      if (value !== null && value !== undefined)
        values[name] = copiedValue(field, value);
    }
    const lines: Record<string, DocumentLineInput[]> = {};
    if (type.lines.length) {
      const own = (await this.process.readLines(connection, type, [id])).get(
        id,
      );
      for (const line of type.lines.filter(
        (item) => (amending || !item.noCopy) && !hiddenTable(hidden, item.key),
      ))
        lines[line.key] = (own?.[line.key] ?? []).map((row) => ({
          values: Object.fromEntries(
            Object.entries(line.fields)
              .filter(([name]) => !hiddenColumn(hidden, line.key, name))
              .filter(([name]) => row[name] !== null && row[name] !== undefined)
              .filter(([, field]) => !left(field))
              .map(([name, field]) => [name, copiedValue(field, row[name])]),
          ),
        }));
    }
    return { source, values, lines };
  }

  /**
   * The values and lines of a record as a new one starts from them (the fields and tables a copy takes), read for a person who may
   * see it. The variants of an item template are made from it (`server/stock/variants.ts`); the caller drops what a variant does not
   * take and creates the record with `create`.
   */
  async copyValues(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
  ): Promise<{
    readonly values: Record<string, unknown>;
    readonly lines: Record<string, DocumentLineInput[]>;
  }> {
    const { values, lines } = await this.copyOf(
      caller,
      this.type(typeKey),
      id,
      'view',
    );
    return { values, lines };
  }

  /**
   * Frappe's Amend (`form.js` amend_doc, `naming.py` _set_amended_name): the cancelled document `id` that has not been amended
   * yet, and the name its amendment takes: like it with `-1` (`-2` after an amendment of an amendment).
   */
  private async amendOrigin(
    caller: DocumentCaller,
    type: DocumentType,
    id: string,
  ): Promise<{
    readonly origin: { readonly key: string; readonly number: string };
    readonly copy: Awaited<ReturnType<DocumentService['copyOf']>>;
  }> {
    const connection = this.database.connection();
    const copy = await this.copyOf(caller, type, id, 'duplicate', true);
    const { source } = copy;
    if (type.kind !== 'document' || source.status !== 'cancelled')
      throw new DocumentError(
        'ACTION_DENIED',
        'Only a cancelled document can be amended.',
      );
    const key = docKey(type.key, id);
    const own = await connection.query
      .selectFrom('docRegistry')
      .select(['number', 'amendedFrom'])
      .where('key', '=', key)
      .executeTakeFirst<{
        number: string | null;
        amendedFrom: string | null;
      }>();
    const done = await connection.query
      .selectFrom('docRegistry')
      .select(['key'])
      .where('amendedFrom', '=', key)
      .executeTakeFirst();
    if (done)
      throw new DocumentError(
        'ALREADY_AMENDED',
        'This document is already amended; it cannot be amended again.',
      );
    const name =
      own?.number ?? (typeof source.number === 'string' ? source.number : '');
    const counted = own?.amendedFrom ? /^(.*)-(\d+)$/u.exec(name) : null;
    return {
      origin: {
        key,
        number: counted
          ? `${counted[1]}-${Number(counted[2]) + 1}`
          : `${name}-1`,
      },
      copy,
    };
  }

  /**
   * What the form of Sửa đổi opens with (`amend_doc` opens a new form and saves nothing): the cancelled document's values and
   * lines without its number, and the name the amendment takes when it is saved. Saving sends `amendedFrom` to `create`.
   */
  async amendDraft(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
  ): Promise<{
    readonly values: Record<string, unknown>;
    readonly lines: Record<string, DocumentLineInput[]>;
    readonly amendedFrom: { readonly id: string; readonly number: string };
    readonly number: string;
  }> {
    const type = this.type(typeKey);
    if ((await this.roleScope(caller, type, 'create')) === false)
      throw new DocumentError(
        'ACTION_DENIED',
        `You may not create ${type.key}.`,
      );
    const { origin, copy } = await this.guarded(() =>
      this.amendOrigin(caller, type, id),
    );
    const values = { ...copy.values };
    delete values.number;
    return {
      values,
      lines: copy.lines,
      amendedFrom: {
        id,
        number:
          typeof copy.source.number === 'string' ? copy.source.number : '',
      },
      number: origin.number,
    };
  }

  /**
   * "Nhân bản" (process.md, "Huỷ, Đóng, Xoá"): a new document with what the person may write of this one and its
   * lines; a new number, Nháp, the person's unit and ownership, the current parameters, and no link to any source.
   */
  async duplicate(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    receipt?: OperationReceipt,
  ): Promise<DocumentRecord> {
    const type = this.type(typeKey);
    // The copy is written under this operation: its input is the source, not the values read from it, so a retry
    // after the source changed still answers the first copy.
    const call = receiptCall(receipt, {
      operation: `documents.duplicate:${type.key}:${id}`,
      input: {},
      authorize: this.stillMay(caller, type, 'duplicate'),
    });
    const prior = await replayReceipt<DocumentRecord>(
      this.database.connection(),
      call,
    );
    if (prior) return prior.data;
    const { values, lines } = await this.copyOf(caller, type, id);
    return this.create(
      caller,
      typeKey,
      { values, ...(type.lines.length ? { lines } : {}) },
      { duplicateOf: id },
      undefined,
      call,
    );
  }

  /**
   * The amendment links of a document (Frappe's `amended_from` and `is_document_amended`): the cancelled document it amends
   * and the document that amends it, each with its id and number; `null` for the side that does not exist.
   */
  async amendmentOf(
    typeKey: string,
    id: string,
  ): Promise<{
    readonly from: { readonly id: string; readonly number: string } | null;
    readonly to: { readonly id: string; readonly number: string } | null;
  }> {
    const type = this.type(typeKey);
    if (type.kind !== 'document') return { from: null, to: null };
    const key = docKey(type.key, id);
    const query = this.database.connection().query;
    const side = (
      row: { recordId: string; number: string | null } | undefined,
    ) => (row ? { id: row.recordId, number: row.number ?? '' } : null);
    const own = await query
      .selectFrom('docRegistry')
      .select(['amendedFrom'])
      .where('key', '=', key)
      .executeTakeFirst<{ amendedFrom: string | null }>();
    const from = own?.amendedFrom
      ? await query
          .selectFrom('docRegistry')
          .select(['recordId', 'number'])
          .where('key', '=', own.amendedFrom)
          .executeTakeFirst<{ recordId: string; number: string | null }>()
      : undefined;
    const to = await query
      .selectFrom('docRegistry')
      .select(['recordId', 'number'])
      .where('amendedFrom', '=', key)
      .executeTakeFirst<{ recordId: string; number: string | null }>();
    return { from: side(from), to: side(to) };
  }

  /**
   * What a new document created from `sources` starts with, for its form (process.md, "Lập tiếp"): the copied header
   * fields and, per source line, what remains and how far the overrun parameter lets it go. Nothing is saved.
   */
  /**
   * Who has the work of making this new `typeKey`, when the caller may not make it: the form says so as it opens
   * instead of at "Xác nhận" (#309). Asked with what the form would send, so the same sources are judged as by
   * `create`. Null when nothing holds them back.
   */
  async workHolder(
    caller: DocumentCaller,
    typeKey: string,
    input: {
      readonly values?: Readonly<Record<string, unknown>>;
      readonly lines?: Readonly<Record<string, unknown>>;
      readonly sources?: readonly {
        readonly type: string;
        readonly id: string;
      }[];
    },
  ) {
    const type = this.type(typeKey);
    const values = input.values ?? {};
    const gate = this.engine()?.workGate();
    if (
      !gate?.holders ||
      type.kind !== 'document' ||
      values.isReturn === true ||
      values.isReturn === 'true' ||
      (await this.roleScope(caller, type, 'create')) === false
    )
      return null;
    // Also the sources named by a field or a line: a form that has not read its source's rows yet sends it alone.
    const sources = [
      ...(input.sources ?? []),
      ...(gate.namedSources?.(type.key, values, input.lines) ?? []),
    ];
    for (const source of sources) {
      const found = (
        await gate.holders(caller.userId, source.type, [source.id], type.key)
      ).get(source.id);
      if (found && !found.may) {
        // A draft of the holder's own already says who is on it: the form shows that one line, not two (#309).
        const drafts = await draftPapers(
          this.database.connection(),
          source.type,
          source.id,
          type.key,
        );
        return {
          ...found,
          drafted: drafts.papers.some((paper) => paper.maker === found.holder),
        };
      }
    }
    return null;
  }

  async draftFrom(
    caller: DocumentCaller,
    typeKey: string,
    sources: readonly { readonly type: string; readonly id: string }[],
    /** "Lập B" of one item split by lines: only its lines (assignment.md, "Tách theo dòng"). */
    workItemId?: string,
  ): Promise<DocumentDraft> {
    const type = this.type(typeKey);
    if (type.kind !== 'document')
      throw new DocumentError(
        'SOURCE_NOT_ALLOWED',
        'A catalog has no sources.',
      );
    if ((await this.roleScope(caller, type, 'create')) === false)
      throw new DocumentError(
        'ACTION_DENIED',
        `You may not create ${type.key}.`,
      );
    const connection = this.database.connection();
    for (const source of sources) {
      if (!type.sources.includes(source.type))
        throw new DocumentError(
          'SOURCE_NOT_ALLOWED',
          `${type.key} cannot be created from ${source.type}.`,
        );
      const sourceType = this.type(source.type);
      const scope = await this.viewScope(caller, sourceType);
      const row =
        scope === false
          ? undefined
          : ((await connection
              .repository(sourceType.collection)
              .withPolicy(this.policy(scope, ['id', 'status', 'number']))
              .findOne({
                filter: buildFilter((f) => f.string('id').eq(source.id)),
              })) as DocumentRecord | undefined);
      if (!row)
        throw new DocumentError(
          'SOURCE_NOT_FOUND',
          `Source ${source.type} ${source.id} was not found.`,
        );
      if (row.status === 'paused')
        throw sourcePaused((row as Record<string, unknown>).number);
      if (
        !isStatus(row.status, SOURCE_STATUSES) &&
        !(
          type.finishedSources.includes(source.type) &&
          isStatus(row.status, ['completed', 'closed'])
        )
      )
        throw new DocumentError(
          'SOURCE_NOT_READY',
          `Source ${source.type} ${source.id} is not approved or in progress.`,
        );
    }
    const levels = await this.groupLevels(caller, type);
    const values = Object.fromEntries(
      Object.entries(await this.process.copiedHeader(type, sources)).filter(
        ([name]) => {
          const group = type.groupOf.get(name);
          return !group || levels.get(group) === 'edit';
        },
      ),
    );
    const prepared = await this.process.prepareLines(
      connection,
      type,
      sources,
      undefined,
      { creating: true },
    );
    const room = await this.engine()?.room(connection, type, sources);
    const only =
      workItemId && sources.length === 1
        ? await this.engine()
            ?.workGate()
            ?.itemLines(caller.userId, workItemId, sources[0])
        : undefined;
    const hidden = await this.hiddenFor(type, levels);
    const lines: Record<string, DocumentLineInput[]> = {};
    for (const [key, rows] of Object.entries(prepared.lines).filter(
      ([name]) => !hiddenTable(hidden, name),
    ))
      lines[key] = rows
        .filter(
          (row) => !only || (row.source && only.includes(row.source.lineId)),
        )
        .map((row) => ({
          values: Object.fromEntries(
            Object.entries(row.values).filter(
              ([name]) => !hiddenColumn(hidden, key, name),
            ),
          ),
          ...(row.source ? { source: row.source } : {}),
        }));
    return {
      values: withoutHidden(hidden, values),
      lines,
      room: (room ?? [])
        .filter((item) => !item.service)
        .map((item) => ({
          source: parseDocKey(item.sourceKey),
          lineId: item.lineId,
          quantity: item.quantity,
          allocated: item.allocated,
          remaining: item.remaining,
          limit: item.limit,
        })),
    };
  }

  /** The registry row of a document by number, for "Kiểm tra một chứng từ". */
  async findByNumber(number: string): Promise<RegistryEntry[]> {
    const rows = await this.database
      .connection()
      .query.selectFrom('docRegistry')
      .select(['key'])
      .where('number', '=', number)
      .limit(20)
      .execute<{ key: string }>();
    return [
      ...(
        await this.chain.entries(
          this.database.connection(),
          rows.map((row) => row.key),
        )
      ).values(),
    ];
  }

  /** Translates the chain's refusals for callers outside this module. */
  static fromChain(error: unknown): unknown {
    if (error instanceof ChainError)
      return new DocumentError(error.reason, error.message);
    return error;
  }
}

function updated(result: unknown): boolean {
  const count: unknown =
    result && typeof result === 'object'
      ? Reflect.get(result, 'updatedCount')
      : undefined;
  return typeof count !== 'number' || count > 0;
}

function deleted(result: unknown): boolean {
  const count: unknown =
    result && typeof result === 'object'
      ? Reflect.get(result, 'deletedCount')
      : undefined;
  return typeof count !== 'number' || count > 0;
}

/** A value read from a source's column, in the form `coerce` takes for the target's field. */
function copiedValue(
  definition: DocumentFieldDefinition | undefined,
  value: unknown,
): unknown {
  if (!(value instanceof Date)) return value;
  return definition?.type === 'date'
    ? value.toISOString().slice(0, 10)
    : value.toISOString();
}

/** The written lines of a document as the API returns them: by line key, each row's id, order and values. */
/** The prepared lines as rows a rule may change: the same objects that are written. */
function editableLines(
  prepared: PreparedLines | undefined,
): Record<string, Record<string, unknown>[]> | undefined {
  if (!prepared) return undefined;
  return Object.fromEntries(
    Object.entries(prepared.lines).map(([key, rows]) => [
      key,
      rows.map((row) => row.values as Record<string, unknown>),
    ]),
  );
}

function linesOf(
  type: DocumentType,
  prepared: {
    readonly lines: Readonly<
      Record<
        string,
        readonly {
          id: string;
          sort: number;
          values: Readonly<Record<string, unknown>>;
        }[]
      >
    >;
  },
): Record<string, Record<string, unknown>[]> {
  const result: Record<string, Record<string, unknown>[]> = {};
  for (const line of type.lines)
    if (prepared.lines[line.key])
      result[line.key] = prepared.lines[line.key].map((row) => ({
        id: row.id,
        sort: row.sort,
        ...row.values,
      }));
  return result;
}

/** At most this many documents above, and as many below, on a record page; the nearest first. */
export const RELATED_CAP = 100;

/** A document of the chain around another (record-page.md, "Chứng từ liên quan"). */
export interface RelatedDocument {
  readonly type: string;
  /** The type's title, a translation key. */
  readonly typeTitle: string;
  readonly tone: DocumentTone | null;
  /** 1 for a direct source or a document made from this one. */
  readonly depth: number;
  /** Null, like the number and the status, when the person may not open it. */
  readonly id: string | null;
  readonly number: string | null;
  readonly status: string | null;
  /** The document's day (`YYYY-MM-DD`); null when it has none or may not be opened. */
  readonly date: string | null;
  /** Its total as a decimal; null also for someone who does not see the price. */
  readonly amount: string | null;
  /** "Không có quyền xem". */
  readonly forbidden: boolean;
}

export interface RelatedDocuments {
  readonly ancestors: readonly RelatedDocument[];
  readonly descendants: readonly RelatedDocument[];
  /** More than {@link RELATED_CAP} documents one way; the farthest are left out. */
  readonly truncated: boolean;
  /** A document below is not cancelled, so this one cannot be cancelled (process.md, "Huỷ, Đóng, Xoá"). */
  readonly effectiveBelow: boolean;
}

/** A document's step after a transition, and the version to send with the next one. */
export interface DocumentStep {
  readonly status: string;
  readonly lifecycleVersion: number;
}

export interface DocumentProcessView {
  /** The definition it runs, `doc.<type>.v<n>`, and that version's number. */
  readonly lifecycle: string;
  readonly processVersion: number;
  readonly status: string;
  /** Send it back as `expectVersion`, so a step taken on a stale page is refused. */
  readonly version: number;
  /** A returned document this person may not edit or send: who it waits for. */
  readonly returnedTo: {
    readonly id: string;
    readonly name: string | null;
  } | null;
  readonly transitions: readonly {
    readonly name: string;
    readonly title: string;
    readonly to: readonly string[];
    readonly action: string;
    /** The person's roles give the action on this document. */
    readonly permitted: boolean;
    /** Permitted, and nothing in the document or below it stands in the way. */
    readonly allowed: boolean;
    readonly blockers: readonly {
      readonly code: string;
      readonly message: string;
    }[];
  }[];
  readonly submitLabel: 'submit' | 'confirm';
  readonly hasExecution: boolean;
  readonly history: readonly {
    readonly id: string;
    readonly transition: string;
    readonly from: string | null;
    readonly to: string;
    readonly actorId: string;
    readonly at: string;
    readonly version: number;
    readonly input: unknown;
  }[];
  readonly followUps: readonly {
    readonly id: string;
    readonly effect: string;
    readonly status: string;
    readonly attempts: number;
    readonly maxAttempts: number;
    readonly error: string | null;
    readonly createdAt: string;
    readonly updatedAt: string;
  }[];
  readonly progress: readonly {
    readonly key: string;
    readonly type: string;
    readonly title: string;
    readonly percent: number;
    /**
     * Whether "Tạo ▾" offers this type to the person as far as work assignment goes (assignment.md, "Ai lập được"):
     * false when the source has work of this type and the person is neither its assignee nor a dispatcher holding it.
     * Create permission on the type is still needed.
     */
    readonly creatable: boolean;
    /** The person holds this type's work on the source, or may claim it: the page leads with it. */
    readonly mine: boolean;
  }[];
  readonly parameters: {
    readonly versionId: string | null;
    readonly version: number;
    readonly values: Readonly<Record<string, number | boolean>>;
  };
}

export interface DocumentDraft {
  readonly values: Readonly<Record<string, unknown>>;
  readonly lines: Readonly<Record<string, readonly DocumentLineInput[]>>;
  readonly room: readonly {
    readonly source: { readonly type: string; readonly id: string };
    readonly lineId: string;
    readonly quantity: number;
    readonly allocated: number;
    readonly remaining: number;
    readonly limit: number;
  }[];
}

export const documentServiceToken: ServiceToken<DocumentService> =
  createServiceToken<DocumentService>('erp2.documents');
