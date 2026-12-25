import type { DatabaseConnection } from '@nocobase/db';
import type { DocumentFilterCondition } from './service.js';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { DocumentAccountingDefinition } from '../accounting/posting-types.js';
import { checkPattern, type NumberingReset } from '../numbering/pattern.js';
import type { DocumentNaming } from './naming.js';
import { hashedTone, isDocumentTone, type DocumentTone } from './tone.js';
import {
  EXECUTION_ACTIONS,
  normalizeProcess,
  type DocumentProcessDefinition,
  type NormalizedProcess,
  type ProcessSourceDefinition,
} from '../process/declaration.js';
import { withCopyMarks } from './copy-marks.js';

/**
 * Document types and catalogs (docs/design/permissions.md, data-scope.md). A developer declares each one once with
 * `defineDocumentType`; registering it generates the composite resource `doc.<key>` that roles grant.
 */

/** The statuses of client/components/document-status.ts. Phase 8 owns the transitions; phase 6 only reads them. */
export const DOCUMENT_STATUSES = [
  'draft',
  'review',
  'returned',
  'approved',
  'active',
  'paused',
  'completed',
  'closed',
  'cancelled',
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/** Edit and delete only while the document is a draft or was returned (permissions.md, "Thao tác chuẩn"). */
export const EDITABLE_STATUSES: readonly DocumentStatus[] = [
  'draft',
  'returned',
];
/**
 * Cancel from these, when no effective document below remains (process.md, "Huỷ, đóng, xoá"). A draft is not here: Frappe
 * refuses docstatus 0 to 2 ("Cannot change docstatus from 0 (Draft) to 2 (Cancelled)", `document.py:1809`); a draft is deleted.
 */
export const CANCELLABLE_STATUSES: readonly DocumentStatus[] = [
  'review',
  'returned',
  'approved',
  'paused',
];
/** A document below can be created from a source in these statuses (permissions.md, "Lập chứng từ phía dưới"). */
export const SOURCE_STATUSES: readonly DocumentStatus[] = [
  'approved',
  'active',
];
/** Finished: the owner can no longer change (permissions.md, "Đổi người phụ trách"). */
export const FINISHED_STATUSES: readonly DocumentStatus[] = [
  'completed',
  'closed',
  'cancelled',
];

/** The standard actions every type of a kind has, in the order the role page shows them (permissions.md, item 2). */
export const DOCUMENT_ACTIONS = [
  'view',
  'create',
  'update',
  'delete',
  'submit',
  'cancel',
  'duplicate',
  'changeOwner',
  'export',
  'import',
] as const;
export const CATALOG_ACTIONS = [
  'view',
  'create',
  'update',
  'delete',
  'duplicate',
  'changeOwner',
  'export',
  'import',
] as const;
export type StandardAction = (typeof DOCUMENT_ACTIONS)[number];
/** Shown with ⚠ on the role page and in "Chỉ thao tác rủi ro cao" of the role comparison. */
export const HIGH_RISK_ACTIONS: readonly string[] = [
  'delete',
  'cancel',
  'export',
  'import',
];

/** The longest chain the framework follows (build-plan.md, phase 6). */
export const MAX_CHAIN_DEPTH = 12;

export const DOCUMENT_FIELD_TYPES = [
  'string',
  'text',
  'integer',
  'decimal',
  'boolean',
  'date',
  'datetime',
  // The id of a record of another catalog (docs/design/catalogs.md).
  'catalog',
  // One of a fixed list of values.
  'choice',
] as const;
export type DocumentFieldType = (typeof DOCUMENT_FIELD_TYPES)[number];

/** One value of a `choice` field; `title` is a translation key of the application namespace. */
export interface DocumentFieldOption {
  readonly value: string;
  readonly title: string;
}

/** What a string field holds when it holds an id: a person (filters accept `@me`) or a unit (filters may include sub-units). */
export type DocumentFieldRef = 'user' | 'unit';

export interface DocumentFieldDefinition {
  readonly type: DocumentFieldType;
  /** A translation key of the application namespace. */
  readonly title: string;
  readonly required?: boolean;
  /** For string and text; strings default to 255, text to 10 000. */
  readonly maxLength?: number;
  /**
   * The list filters on it (table.md, "Lọc nâng cao"). Declare it on the fields the type shows in its list; the
   * migration then indexes them (`.agents/rules/documents.md`). A field of an information group stays filterable only
   * for people who see the group.
   */
  readonly filterable?: boolean;
  /** Only for `string` fields. */
  readonly ref?: DocumentFieldRef;
  /**
   * Only for `string` fields: the field holds the id of a record of the catalog its type field names (ERPNext's Dynamic Link:
   * `party` of a bank account, by `partyType`). `targets` are the catalog keys the type field may hold. The form's picker reads
   * `GET /documents/:type/options/:field/linked?target=`; the type's own rules check the value.
   */
  readonly dynamicLink?: {
    readonly typeField: string;
    readonly targets: readonly string[];
  };
  /**
   * Only for `catalog` fields, and required there: the key of the catalog the id belongs to. That catalog is registered
   * before this type (the graph of types stays acyclic) and has a `name` string field outside every group.
   */
  readonly catalog?: string;
  /** Only for `choice` fields, and required there. */
  readonly options?: readonly DocumentFieldOption[];
  /**
   * Only for `choice`, `boolean`, `integer` and `decimal` fields: the value a new record or line takes when the field is
   * left out or sent as null (a choice's value, true/false, or a number). A number default is for a NOT NULL column with
   * a database default that a form or a copy may still send as null (`salesOrderItems.workOrderQty`).
   */
  readonly default?: string | boolean | number;
  /**
   * Follows from something else a person entered: stored and kept in the trail as any field, left out of the change logs
   * a person reads (Nhật ký, "sửa và gửi lại"; `server/documents/shown-changes.ts`). `true`: always worked out (the rate
   * with margin, the rate per stock unit). `'shortEntry'`: the full forms let a person type it, so it is left out only
   * while "Ô nhập đầy đủ" (`fullEntry`) is off.
   */
  readonly derived?: true | 'shortEntry';
  /** Written by the server alone: offered in no import template and dropped from what a person sends (the type's rules). */
  readonly serverOnly?: boolean;
  /** Only for `integer` and `decimal` fields: the smallest value taken. */
  readonly min?: number;
  /** Only for `integer` and `decimal` fields: the largest value taken. */
  readonly max?: number;
  /**
   * Only for `decimal` fields: the column's `[precision, scale]` as the migration declares it, e.g. `[18, 2]`. A value
   * with more digits than the column holds is refused instead of being rounded or cut by the database.
   */
  readonly digits?: readonly [number, number];
  /**
   * The search box finds records by it (table.md, "Tìm trong danh sách"): a string or text field outside every
   * information group, since whether a record is found would tell what a hidden group holds. The number and reference
   * (documents) or code (catalogs) are always searched.
   */
  readonly searchable?: boolean;
  /**
   * Only for `catalog` fields naming a catalog with a `tree`: which nodes the field's picker lists (docs/design/
   * accounting.md 2.1). Like ERPNext's `is_group: 0` filter on the customer's group and territory (customer.js 240-254,
   * item.js 76), a field naming a tree lists leaf nodes only unless it says `any`; the server does not refuse a value
   * that is a group, as ERPNext does not. The tree's own parent field lists groups only.
   */
  readonly treeNodes?: 'leaf' | 'any';
  /**
   * Only for `catalog` fields: columns of the named catalog that the field's picker must equal, as ERPNext's `set_query`
   * filters a Link field (customer.js: the receivable account is `account_type: Receivable`, `root_type: Asset`; the default
   * price list is `selling: 1`). The picker only: the value of a form field is not refused for it (the type's own rules decide
   * what is refused), and a list filter ignores it.
   */
  readonly pickWhere?: Readonly<Record<string, PickValue>>;
  /**
   * Only for `catalog` fields: alternatives of which at least one must hold, each a set of conditions like `pickWhere`
   * (ERPNext's `get_expense_account` query: `report_type` is Profit and Loss OR `account_type` is one of a list). Picker only.
   */
  readonly pickWhereAny?: readonly Readonly<Record<string, PickValue>>[];
  /**
   * Only for `catalog` fields: ids of the records the picker lists before the others (a work order's product lists the items
   * that have a BOM first). Order only; nothing is hidden. Picker only.
   */
  readonly pickFirst?: (db: DatabaseConnection) => Promise<readonly string[]>;
  /**
   * Only for `catalog` fields: the named catalog is registered after this type, not before it (ERPNext's item defaults name
   * a price list, whose rows name the item, so one of the two must come second). The registry checks the target when it is
   * added and `unresolvedLateLinks()` lists any that never arrived; nothing else differs, since every read and write of a
   * record happens once the types are all registered.
   */
  readonly late?: boolean;
  /** Frappe's `no_copy`: "Nhân bản" leaves the field empty. Sửa đổi (amend) still carries it, as Frappe does. */
  readonly noCopy?: boolean;
  /** What the documents made from the record have done of it (`copy-marks.ts`): no copy carries it, amend included. */
  readonly figure?: boolean;
}

/** What a picker's condition on a column holds: a value it equals, or a list of which it is one. */
export type PickValue = string | boolean | readonly string[];

/**
 * A catalog kept as a tree, the way ERPNext's NestedSet keeps one (`frappe/utils/nestedset.py`): each record has at most
 * one parent, which is itself a catalog record, and the table keeps `lft` and `rgt` so "everything below" is one range
 * read. The table of such a type has the columns `lft` and `rgt` (integer, not null), `oldParent` (string(64)),
 * indexes on the parent column and on `(lft, rgt)`, and one root record that its migration creates. See
 * `server/documents/tree.ts` and `.agents/rules/documents.md`, "Tree catalogs".
 */
export interface DocumentTreeDefinition {
  /** The `catalog` field that names this same catalog: the record's parent. */
  readonly parentField: string;
  /** The boolean field "is a group": only a group may be a parent. */
  readonly groupField: string;
  /**
   * A record cannot become a group while another catalog's record names it (ERPNext: a customer group that has
   * customers cannot be made a group, customer_group.py 44-50).
   */
  readonly blockGroupWhenUsed?: boolean;
  /**
   * A tree that has many roots, as ERPNext's chart of accounts has one per root type (account.py 264 to 271): a record
   * saved without a parent is a root, and no root is made or required for it. There is no `validate_one_root`. Whoever may
   * make a root is the type's own rule (`DocumentRules`), which accounts and cost centres limit to the chart importer.
   */
  readonly multiRoot?: boolean;
  /**
   * The field a tree screen shows first and orders children by (the account number): children list by it, then by name,
   * a record without it last. Left out, children list by name.
   */
  readonly numberField?: string;
  /** Other fields the tree listing carries for its columns, as text (a choice's value, a decimal). */
  readonly listFields?: readonly string[];
}

/**
 * A table of lines below each document ("dòng hàng") or catalog record. The collection's migration declares a `hasMany`
 * relation named `key` to `collection` (foreign key `documentId`); filters on its fields read `<key>.<field>` and match
 * records with at least one matching line. A catalog's lines are only data that goes with the record: no source, no
 * tracked quantity.
 */
export interface DocumentLineDefinition {
  /** The relation name on the document collection; stable, it is part of saved filters. */
  readonly key: string;
  readonly collection: string;
  readonly title: string;
  readonly fields: Readonly<Record<string, DocumentFieldDefinition>>;
  /**
   * Line fields no two lines of one record may repeat, each on its own. The migration adds a unique index on
   * `(documentId, <field>)` for each.
   */
  readonly unique?: readonly string[];
  /**
   * The table is not carried into a copy of the record (`duplicate`, the variants made from a template): ERPNext's `no_copy` on a
   * child table (an item's barcodes, which name one item each).
   */
  readonly noCopy?: boolean;
  /** The server builds every row of the table: a person's change log says nothing about it. */
  readonly derived?: true;
}

export interface DocumentFieldGroup {
  /** Stable: stored in grants as `group.<key>.view` and `group.<key>.edit`. */
  readonly key: string;
  readonly title: string;
  readonly fields: readonly string[];
  /**
   * Line fields of the group, by line key (the prices of a goods receipt's lines). Hidden from who does not see the
   * group; who may not edit it has what they send left out and the stored value kept (`server/features/hidden.ts`).
   */
  readonly lines?: Readonly<Record<string, readonly string[]>>;
  /** Marked ⚠ on the role page (data-scope.md, "Nhóm thông tin nhạy cảm"). */
  readonly highRisk?: boolean;
}

export interface DocumentCustomAction {
  readonly name: string;
  readonly title: string;
  readonly highRisk?: boolean;
}

export interface DocumentTypeDefinition {
  /** Stable: part of the composite id `doc.<key>`, of every chain key and of every grant. */
  readonly key: string;
  readonly collection: string;
  readonly kind: 'document' | 'catalog';
  readonly title: string;
  /** The subsystem ("phân hệ") the role page groups this type under. */
  readonly subsystem: string;
  /**
   * The type's identity tone (visual-language.md): its tiles in Ctrl+K, the search page and the home page's recent
   * documents. Optional: without it the type takes its subsystem's tone (`DocumentRegistry.declareSubsystemTone`), else
   * a tone hashed from its key. Declare one when two types of a subsystem sit side by side and must differ.
   */
  readonly tone?: DocumentTone;
  /** Business fields the client may write. The common columns are the framework's own. */
  readonly fields: Readonly<Record<string, DocumentFieldDefinition>>;
  readonly fieldGroups?: readonly DocumentFieldGroup[];
  /**
   * A type whose "Hoàn thành" is read by one of its choice fields (a material request: received, transferred or issued in
   * full): the field and, by value, the client key of the words. Excel takes them from `excel.completed.<key>.<value>`.
   */
  readonly completedBy?: {
    readonly field: string;
    readonly titles: Readonly<Record<string, string>>;
  };
  /** Line tables. */
  readonly lines?: readonly DocumentLineDefinition[];
  readonly actions?: readonly DocumentCustomAction[];
  /** The Ctrl+K search and the search page look in this type (sidebar.md, "Tìm kiếm chung"); on unless `false`. */
  readonly globalSearch?: boolean;
  /** Catalogs only: the catalog is a tree (see {@link DocumentTreeDefinition}). */
  readonly tree?: DocumentTreeDefinition;
  /**
   * Fields naming a catalog record whose name a list search also finds: field → the catalog's table, which has
   * `searchText`. Read at search time, so renaming the record needs nothing rewritten.
   */
  readonly searchRefs?: Readonly<Record<string, string>>;
  /**
   * The default numbering pattern (numbering.md), created the first time the type issues a number; administrators add
   * others above it. Defaults: a document `<KEY>-{YYYY}-{#####}` reset each year, a catalog `<KEY>{#####}` never reset.
   * `dateField` (a date or datetime field) is the document's date the period is read from; the creation time otherwise.
   */
  readonly numbering?: {
    readonly pattern?: string;
    readonly reset?: NumberingReset;
    readonly dateField?: string;
  };
  /**
   * Catalogs only: the record is named by its own fields, as ERPNext's `autoname: field:…` names it, and the series never numbers it
   * (see `DocumentNaming`). Without it the catalog is numbered by its pattern.
   */
  readonly naming?: DocumentNaming;
  /**
   * Catalogs only: `false` when the ERPNext doctype has no `disabled` or `enabled` box, so the record cannot be turned off (Tax Rule,
   * Item Group, Territory, Payment Terms Template…). On unless `false`.
   */
  readonly canDisable?: boolean;
  /**
   * Catalogs only: the field whose value names a record wherever another record links to it (Frappe `title_field` with
   * `show_title_field_in_link`, language.json: `language_name`). Without it the `name` field does; the record's code stays what the
   * picker searches and the link stores.
   */
  readonly titleField?: string;
  /** Type keys a document of this type can be created from. Documents only. */
  readonly sources?: readonly string[];
  /**
   * Source types that may also be a source once they are completed or closed (a stock return made against a finished work order:
   * ERPNext "Return Components" is offered only then). Every other source must be approved or in progress. Documents only.
   */
  readonly finishedSources?: readonly string[];
  /**
   * The process (phase 8, `.agents/rules/process.md`): the execution part and its progress columns, the parameters,
   * how the type is created from each source and the quantity tracked, rules and follow-up actions. Documents only;
   * without it a document has the shared approval part and ends at Đã duyệt.
   */
  readonly process?: DocumentProcessDefinition;
  /**
   * What the document posts to the general ledger when it is approved and reverses when it is cancelled (accounting.md 3.3 to
   * 3.6, `.agents/rules/accounting.md`). Documents only. The table then has the column `postingStatus` (`string(16)`, nullable),
   * which the posting path keeps; it is not a field.
   */
  readonly accounting?: DocumentAccountingDefinition;
  /**
   * What an approved document may still be edited in (ERPNext's `allow_on_submit`): header `fields`, and for each line table the
   * columns of its existing rows (a row is named by its `id`; rows are never added or taken away). Anything else is refused with
   * `NOT_EDITABLE`. `onChange` runs in the same transaction after the columns are written, told which of them really changed
   * (`field` or `lines.<key>.<field>`): the posting types ask the ledgers to be written again from it (`on_update_after_submit`).
   * Documents only.
   */
  readonly afterApproval?: {
    readonly fields: readonly string[];
    readonly lines?: Readonly<Record<string, readonly string[]>>;
    readonly onChange?: (
      tx: DatabaseConnection,
      change: {
        readonly id: string;
        readonly changed: readonly string[];
        readonly actorId: string;
        /** The line rows that changed: what each held before and what it was set to (a rule that compares with the old value). */
        readonly rows?: readonly {
          readonly collection: string;
          readonly rowId: string;
          readonly before: Readonly<Record<string, unknown>>;
          readonly set: Readonly<Record<string, unknown>>;
        }[];
      },
    ) => Promise<void>;
  };
  /**
   * What the document does when a step has moved it, in the transaction of the step, after the history, approval and posting
   * hooks have run (docs/design/accounting-fields/so-va-thanh-toan.md 6.1: Unreconcile Payment's `on_submit` has no ledger
   * lines to post, so it has no `accounting` part). A refusal (a thrown `DocumentError`) rolls the step back. Documents only.
   */
  readonly onStep?: (
    tx: DatabaseConnection,
    step: {
      readonly id: string;
      readonly transition: string;
      readonly from: string | null;
      readonly to: string;
      readonly actorId: string;
      readonly system: boolean;
    },
  ) => Promise<void>;
  /**
   * A state the list shows that the status column does not hold: the records of `from` among `records` read as `to`
   * (a work order that is approved while a job card of it is being worked). A status condition of the list, and so its
   * tabs, its count and its export, means what is shown. Documents only.
   */
  /**
   * A state of the list that needs "or" (a quotation lost or past its last day): the condition `<name> eq <value>` reads as
   * any one of the groups, each group all of its conditions. Works with the list, its count and its export.
   */
  readonly virtualFilters?: Readonly<
    Record<
      string,
      (value: string) => readonly (readonly DocumentFilterCondition[])[]
    >
  >;
  readonly shownStatus?: {
    readonly from: DocumentStatus;
    readonly to: DocumentStatus;
    readonly records: (
      connection: DatabaseConnection,
    ) => Promise<readonly string[]>;
  };
  /** What the list's rows carry besides their columns, read for one page of rows at a time. */
  readonly annotate?: (
    connection: DatabaseConnection,
    rows: readonly Readonly<Record<string, unknown>>[],
  ) => Promise<Record<string, unknown>[]>;
}

/** The framework's columns on every document table (build-plan.md, phase 6, "Cột chung"). */
export const DOCUMENT_COLUMNS = [
  'id',
  'number',
  'numberingSeriesId',
  'referenceNo',
  'unitId',
  'ownerId',
  'createdById',
  'updatedById',
  'status',
  'scopeUsers',
  'scopeUnits',
  'viewerUsers',
  'approverUsers',
  'workUnits',
  'paramVersionId',
  'lifecycleVersion',
  // The lifecycle's own (phase 8): when the status last changed, and the definition the document runs.
  'statusChangedAt',
  'processDefinition',
  'searchText',
  'createdAt',
  'updatedAt',
] as const;
/** The columns of a catalog table: no unit and no chain; `active` is turned off instead of deleting a used record. */
export const CATALOG_COLUMNS = [
  'id',
  'code',
  'ownerId',
  'createdById',
  'updatedById',
  'active',
  'searchText',
  'createdAt',
  'updatedAt',
] as const;
/**
 * The columns of a tree catalog's table beyond the catalog columns (`DocumentTreeDefinition`): the nested set and the
 * parent the record had when it was last placed. Never a field: the client neither reads nor writes them.
 */
export const TREE_COLUMNS = ['lft', 'rgt', 'oldParent'] as const;
/** Common columns every list filters on (build-plan.md, phase 6g). */
export const DOCUMENT_FILTERABLE: readonly string[] = [
  'status',
  'number',
  'createdAt',
  'ownerId',
  'unitId',
];
export const CATALOG_FILTERABLE: readonly string[] = [
  'code',
  'active',
  'createdAt',
  'ownerId',
];
/** The common columns that hold ids. */
export const COMMON_REFS: Readonly<Record<string, DocumentFieldRef>> = {
  ownerId: 'user',
  createdById: 'user',
  updatedById: 'user',
  unitId: 'unit',
};

/**
 * Columns that never leave the server: the scope lists decide visibility and would disclose the chain. Each holds ids
 * as `|id1|id2|` text, because a record access scope accepts plain conditions on the record's own columns only (no
 * JSON operator, no relation: `@nocobase/db` repository/policy/normalize.js, `assertScopeNodes`); "contains `|id|`" is
 * such a condition, with LIKE wildcards escaped by the repository.
 */
export const INTERNAL_COLUMNS: readonly string[] = [
  'scopeUsers',
  'scopeUnits',
  'viewerUsers',
  'approverUsers',
  'workUnits',
  // Not a scope, but derived and never shown: what the search box compares with (server/documents/search.ts).
  'searchText',
];

const KEY = /^[A-Za-z][A-Za-z0-9_]{0,47}$/u;
const NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/u;

export class DocumentTypeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocumentTypeError';
  }
}

/** A validated, frozen declaration plus what the framework derives from it. */
export interface DocumentType extends DocumentTypeDefinition {
  readonly numbering: {
    readonly pattern: string;
    readonly reset: NumberingReset;
    readonly dateField?: string;
  };
  readonly fieldGroups: readonly DocumentFieldGroup[];
  readonly lines: readonly DocumentLineDefinition[];
  readonly actions: readonly DocumentCustomAction[];
  readonly sources: readonly string[];
  readonly finishedSources: readonly string[];
  /** The checked process; an empty one (no execution, no parameters) for catalogs and types that declare none. */
  readonly processModel: NormalizedProcess;
  /** Business fields outside every information group. */
  readonly baseFields: readonly string[];
  /** Field name → group key. */
  readonly groupOf: ReadonlyMap<string, string>;
  /** Business fields declared searchable, in declaration order. */
  readonly searchFields: readonly string[];
  /** Standard then custom then group actions: every action name of the composite. */
  readonly actionNames: readonly string[];
  readonly compositeId: string;
}

export function compositeIdOf(key: string): string {
  return `doc.${key}`;
}

/** Validates a declaration on its own; `DocumentRegistry.add` checks it against the other types. */
export function defineDocumentType(
  definition: DocumentTypeDefinition,
): DocumentType {
  const fail = (message: string): never => {
    throw new DocumentTypeError(`Document type ${definition.key}: ${message}`);
  };
  if (!KEY.test(definition.key)) fail('the key must match ' + KEY.source);
  if (definition.tone !== undefined && !isDocumentTone(definition.tone))
    fail(`tone ${String(definition.tone)} is not an identity tone`);
  if (!NAME.test(definition.collection))
    fail('the collection must match ' + NAME.source);
  const reserved = new Set<string>([
    ...(definition.kind === 'document' ? DOCUMENT_COLUMNS : CATALOG_COLUMNS),
    ...TREE_COLUMNS,
  ]);
  const checkField = (
    where: string,
    name: string,
    field: DocumentFieldDefinition,
  ) => {
    if (!NAME.test(name)) fail(`${where}${name} must match ${NAME.source}`);
    if (field.ref && field.type !== 'string')
      fail(`${where}${name}: only a string field holds a ref`);
    if (
      field.searchable &&
      (field.ref || !['string', 'text'].includes(field.type))
    )
      fail(
        `${where}${name}: only a string or text field without a ref is searchable`,
      );
    if (field.type === 'catalog') {
      if (!field.catalog)
        fail(`${where}${name}: a catalog field names its catalog`);
      // Naming its own catalog is the parent field of a tree, and nothing else.
      if (
        field.catalog === definition.key &&
        (where !== 'field ' || definition.tree?.parentField !== name)
      )
        fail(
          `${where}${name}: only the parent field of a tree names its own catalog`,
        );
    } else if (field.catalog !== undefined)
      fail(`${where}${name}: only a catalog field names a catalog`);
    if (field.treeNodes !== undefined && field.type !== 'catalog')
      fail(`${where}${name}: only a catalog field has treeNodes`);
    if (field.pickWhere !== undefined && field.type !== 'catalog')
      fail(`${where}${name}: only a catalog field has pickWhere`);
    if (
      (field.pickWhereAny !== undefined || field.late !== undefined) &&
      field.type !== 'catalog'
    )
      fail(`${where}${name}: only a catalog field has pickWhereAny and late`);
    if (field.type === 'choice') {
      const options = field.options ?? [];
      const values = options.map((option) => option.value);
      if (
        !values.length ||
        values.some((value) => !NAME.test(value)) ||
        new Set(values).size !== values.length ||
        options.some((option) => !option.title)
      )
        fail(
          `${where}${name}: a choice field lists options with distinct values and a title`,
        );
      if (
        field.default !== undefined &&
        (typeof field.default !== 'string' || !values.includes(field.default))
      )
        fail(`${where}${name}: the default is not one of the options`);
    } else if (field.type === 'boolean') {
      if (field.options !== undefined)
        fail(`${where}${name}: only a choice field has options`);
      if (field.default !== undefined && typeof field.default !== 'boolean')
        fail(
          `${where}${name}: the default of a boolean field is true or false`,
        );
    } else if (field.type === 'integer' || field.type === 'decimal') {
      if (field.options !== undefined)
        fail(`${where}${name}: only a choice field has options`);
      if (
        field.default !== undefined &&
        (typeof field.default !== 'number' || !Number.isFinite(field.default))
      )
        fail(`${where}${name}: the default of a number field is a number`);
    } else if (field.options !== undefined || field.default !== undefined)
      fail(`${where}${name}: only a choice field has options and a default`);
    if (
      field.min !== undefined &&
      (!['integer', 'decimal'].includes(field.type) ||
        !Number.isFinite(field.min))
    )
      fail(`${where}${name}: only a number field has a min`);
    if (
      field.max !== undefined &&
      (!['integer', 'decimal'].includes(field.type) ||
        !Number.isFinite(field.max) ||
        (field.min !== undefined && field.max < field.min))
    )
      fail(`${where}${name}: only a number field has a max, not below its min`);
    if (
      field.digits !== undefined &&
      (field.type !== 'decimal' ||
        !Number.isInteger(field.digits[0]) ||
        !Number.isInteger(field.digits[1]) ||
        field.digits[1] < 0 ||
        field.digits[1] >= field.digits[0])
    )
      fail(`${where}${name}: digits are [precision, scale] of a decimal field`);
  };
  for (const [name, field] of Object.entries(definition.fields)) {
    checkField('field ', name, field);
    if (reserved.has(name)) fail(`field ${name} is a framework column`);
  }
  const lines = definition.lines ?? [];
  for (const line of lines) {
    if (!KEY.test(line.key)) fail(`line ${line.key} must match ${KEY.source}`);
    if (line.key in definition.fields || reserved.has(line.key))
      fail(`line ${line.key} has the name of a field`);
    if (!NAME.test(line.collection))
      fail(`line ${line.key}: the collection must match ${NAME.source}`);
    if (line.collection === definition.collection)
      fail(`line ${line.key} uses the document's own collection`);
    if (!Object.keys(line.fields).length) fail(`line ${line.key} has no field`);
    for (const [name, field] of Object.entries(line.fields))
      checkField(`line ${line.key} field `, name, field);
    for (const name of line.unique ?? [])
      if (!(name in line.fields))
        fail(`line ${line.key}: unique names unknown field ${name}`);
  }
  if (new Set(lines.map((line) => line.key)).size !== lines.length)
    fail('line keys repeat');
  const groups = definition.fieldGroups ?? [];
  const groupOf = new Map<string, string>();
  for (const group of groups) {
    if (!KEY.test(group.key))
      fail(`group ${group.key} must match ${KEY.source}`);
    if (
      !group.fields.length &&
      !Object.values(group.lines ?? {}).some((list) => list.length)
    )
      fail(`group ${group.key} has no field`);
    for (const field of group.fields) {
      if (!(field in definition.fields))
        fail(`group ${group.key} lists unknown field ${field}`);
      if (groupOf.has(field)) fail(`field ${field} is in two groups`);
      groupOf.set(field, group.key);
    }
  }
  if (new Set(groups.map((group) => group.key)).size !== groups.length)
    fail('group keys repeat');
  for (const group of groups)
    for (const [key, names] of Object.entries(group.lines ?? {})) {
      const line = definition.lines?.find((item) => item.key === key);
      for (const name of names)
        if (!line || !(name in line.fields))
          fail(`group ${group.key} lists unknown line field ${key}.${name}`);
    }
  const tree = definition.tree;
  if (tree) {
    if (definition.kind !== 'catalog') fail('only a catalog is a tree');
    const parent = definition.fields[tree.parentField];
    if (parent?.type !== 'catalog' || parent.catalog !== definition.key)
      fail(
        `tree.parentField ${tree.parentField} must be a catalog field naming ${definition.key}`,
      );
    // The root has no parent, so the field cannot be required.
    if (parent.required) fail('the parent field of a tree is not required');
    const group = definition.fields[tree.groupField];
    if (group?.type !== 'boolean' || group.required)
      fail(
        `tree.groupField ${tree.groupField} must be an optional boolean field`,
      );
    if (groupOf.has(tree.parentField) || groupOf.has(tree.groupField))
      fail('the fields of a tree are outside every information group');
  }
  const searchFields = Object.entries(definition.fields)
    .filter(([, field]) => field.searchable)
    .map(([name]) => name);
  for (const name of searchFields)
    if (groupOf.has(name))
      fail(
        `field ${name} is in group ${groupOf.get(name)}, so it cannot be searchable`,
      );
  for (const line of lines)
    for (const [name, field] of Object.entries(line.fields))
      if (field.searchable)
        fail(`line ${line.key} field ${name}: line fields are not searched`);
  const standard: readonly string[] =
    definition.kind === 'document' ? DOCUMENT_ACTIONS : CATALOG_ACTIONS;
  const custom = definition.actions ?? [];
  for (const action of custom) {
    if (!NAME.test(action.name) || standard.includes(action.name))
      fail(`custom action ${action.name} is invalid or standard`);
    if (action.name.startsWith('group'))
      fail(`custom action ${action.name} may not start with "group"`);
  }
  if (new Set(custom.map((action) => action.name)).size !== custom.length)
    fail('custom actions repeat');
  const sources = [...new Set(definition.sources ?? [])];
  if (definition.kind === 'catalog' && sources.length)
    fail('a catalog has no chain, so no sources');
  if (definition.kind === 'catalog' && definition.process)
    fail('a catalog has no process');
  if (definition.accounting) {
    if (definition.kind !== 'document')
      fail('a catalog posts nothing to the ledger');
    const date = definition.fields[definition.accounting.postingDate];
    // A datetime field is allowed: ERPNext posts an Asset Repair on its completion date (`asset_repair.py:337`), a datetime.
    if (date?.type !== 'date' && date?.type !== 'datetime')
      fail(
        `accounting.postingDate ${definition.accounting.postingDate} is not a date field`,
      );
    if ('postingStatus' in definition.fields)
      fail("postingStatus is the posting path's column, not a field");
  }
  const process = normalizeProcess(definition.key, definition.process, fail);
  for (const column of process.progressColumns)
    if (reserved.has(column) || column in definition.fields)
      fail(`progress column ${column} has the name of a field`);
  for (const source of Object.keys(process.from))
    if (!sources.includes(source))
      fail(`process.from names ${source}, which is not a source`);
  // A type with an execution part gets Tạm dừng, Tiếp tục and Đóng as actions of its own, unless it declares them.
  const actions = [
    ...custom,
    ...(process.hasExecution
      ? EXECUTION_ACTIONS.filter(
          (name) => !custom.some((action) => action.name === name),
        ).map((name) => ({ name, title: `docs.actions.${name}` }))
      : []),
  ];
  const numbering = {
    pattern:
      definition.numbering?.pattern ??
      (definition.kind === 'document'
        ? `${definition.key.toUpperCase()}-{YYYY}-{#####}`
        : `${definition.key.toUpperCase()}{#####}`),
    reset:
      definition.numbering?.reset ??
      (definition.kind === 'document' ? 'year' : 'never'),
    ...(definition.numbering?.dateField
      ? { dateField: definition.numbering.dateField }
      : {}),
  } as const;
  try {
    checkPattern(numbering.pattern, numbering.reset);
  } catch (error) {
    fail(`numbering pattern: ${(error as Error).message}`);
  }
  if (numbering.dateField) {
    const field = definition.fields[numbering.dateField];
    if (!field || !['date', 'datetime'].includes(field.type))
      fail(`numbering dateField ${numbering.dateField} is not a date field`);
  }
  const type: DocumentType = {
    ...definition,
    numbering,
    fieldGroups: groups,
    lines,
    actions,
    sources,
    finishedSources: [...new Set(definition.finishedSources ?? [])],
    processModel: process,
    baseFields: Object.keys(definition.fields).filter(
      (name) => !groupOf.has(name),
    ),
    groupOf,
    searchFields,
    actionNames: [
      ...standard,
      ...actions.map((action) => action.name),
      ...groups.flatMap((group) => [
        `group.${group.key}.view`,
        `group.${group.key}.edit`,
      ]),
    ],
    compositeId: compositeIdOf(definition.key),
  };
  return Object.freeze(type);
}

/** What `process.from[source]` copies must exist on both types, and the tracked quantity must be a number. */
function checkSourceCopy(
  type: DocumentType,
  source: DocumentType,
  from: ProcessSourceDefinition,
): void {
  const fail = (message: string): never => {
    throw new DocumentTypeError(
      `Document type ${type.key}: process.from.${source.key}: ${message}`,
    );
  };
  for (const [target, field] of Object.entries(from.fields ?? {})) {
    if (!(target in type.fields)) fail(`unknown field ${target}`);
    if (!(field in source.fields)) fail(`${source.key} has no field ${field}`);
  }
  const lines = from.lines;
  if (!lines) return;
  const own = type.lines.find((line) => line.key === lines.line);
  const theirs = source.lines.find((line) => line.key === lines.from);
  if (!own) fail(`unknown line ${lines.line}`);
  if (!theirs) fail(`${source.key} has no line ${lines.from}`);
  for (const [target, field] of Object.entries(lines.fields ?? {})) {
    if (!(target in own!.fields)) fail(`unknown line field ${target}`);
    if (!(field in theirs!.fields))
      fail(`${source.key} line ${lines.from} has no field ${field}`);
  }
  const numeric = (field: DocumentFieldDefinition | undefined) =>
    field?.type === 'integer' || field?.type === 'decimal';
  if (!numeric(own!.fields[lines.quantity.to]))
    fail(`line field ${lines.quantity.to} is not a quantity`);
  if (!numeric(theirs!.fields[lines.quantity.from]))
    fail(`${source.key} line field ${lines.quantity.from} is not a quantity`);
}

/** The catalog fields of a type, `<field>` or `<line>.<field>`, with their definitions. */
export function catalogFieldsOf(
  type: Pick<DocumentType, 'fields' | 'lines'>,
): [string, DocumentFieldDefinition][] {
  return [
    ...Object.entries(type.fields),
    ...type.lines.flatMap((line) =>
      Object.entries(line.fields).map(
        ([name, field]): [string, DocumentFieldDefinition] => [
          `${line.key}.${name}`,
          field,
        ],
      ),
    ),
  ].filter(([, field]) => field.type === 'catalog');
}

/**
 * The `belongsTo` relation a type's migration declares on its collection for a catalog field, without a foreign key
 * constraint: the list sorts the column by the named record's code through it.
 */
export const catalogRelation = (field: string): string => `${field}Record`;

/** A column that refers to records of a catalog. */
export interface CatalogReference {
  readonly type: DocumentType;
  readonly line?: DocumentLineDefinition;
  readonly field: string;
  readonly collection: string;
}

/**
 * A column of a table that is not a document type (the company's settings row) holding the id of a catalog record. Frappe
 * refuses to delete anything a link field still names (`delete_doc.py check_if_doc_is_linked`), whatever table holds the
 * link, so a catalog record's usage counts these too. Declare one with {@link DocumentRegistry.declareExternalLink}.
 */
export interface ExternalCatalogLink {
  /** The table that holds the column. */
  readonly collection: string;
  readonly field: string;
  /** The catalog type key the column names. */
  readonly catalog: string;
  /** Locale key of what the table is, shown in the delete dialog ("1 công ty"). */
  readonly title: string;
  /** Stable key of what the table is, for the usage rows. */
  readonly key: string;
}

export type DocumentTypeListener = (type: DocumentType) => void;

/**
 * Every registered type. Types may register at any time; listeners (the authorization registration) see each one
 * once. Sources must name types already registered, which keeps the graph of sources acyclic by construction; the
 * longest path is bounded by `MAX_CHAIN_DEPTH` so a chain can never outgrow what the closure follows.
 */
export class DocumentRegistry {
  private readonly types = new Map<string, DocumentType>();
  private readonly byCollection = new Map<string, DocumentType>();
  private readonly lineCollections = new Map<string, DocumentType>();
  private readonly listeners = new Set<DocumentTypeListener>();
  /** The types as they were added, before {@link applyExtras} gave them fields; a rebuild always starts from these. */
  private readonly declared = new Map<string, DocumentType>();
  private readonly depthOf = new Map<string, number>();
  private readonly subsystemTones = new Map<string, DocumentTone>();
  /** Fields declared `late` whose catalog has not been added yet. */
  private lateLinks: { type: string; where: string; catalog: string }[] = [];
  private readonly externalLinks: ExternalCatalogLink[] = [];

  /** Declares a catalog link held by a table no document type owns; returns its release. */
  declareExternalLink(link: ExternalCatalogLink): () => void {
    this.externalLinks.push(link);
    return () => {
      const at = this.externalLinks.indexOf(link);
      if (at >= 0) this.externalLinks.splice(at, 1);
    };
  }

  /** The columns of tables no document type owns that name a record of the catalog `key`. */
  externalLinksTo(key: string): readonly ExternalCatalogLink[] {
    return this.externalLinks.filter((link) => link.catalog === key);
  }

  /** Every declared external link. */
  allExternalLinks(): readonly ExternalCatalogLink[] {
    return [...this.externalLinks];
  }

  /**
   * The tone of a subsystem's types that declare none: the tone of the subsystem's module on the rail, declared by the
   * feature that registers the subsystem. It may come before or after its types; each subsystem declares one.
   */
  declareSubsystemTone(subsystem: string, tone: DocumentTone): () => void {
    if (!isDocumentTone(tone))
      throw new DocumentTypeError(
        `Subsystem ${subsystem}: tone ${String(tone)} is not an identity tone`,
      );
    const declared = this.subsystemTones.get(subsystem);
    if (declared && declared !== tone)
      throw new DocumentTypeError(
        `Subsystem ${subsystem} already has the tone ${declared}`,
      );
    this.subsystemTones.set(subsystem, tone);
    return () => {
      if (this.subsystemTones.get(subsystem) === tone)
        this.subsystemTones.delete(subsystem);
    };
  }

  /** A type's tone: its own, else its subsystem's, else hashed from its key as the client's `toneOf` does. */
  toneOf(type: Pick<DocumentType, 'key' | 'subsystem' | 'tone'>): DocumentTone {
    return (
      type.tone ??
      this.subsystemTones.get(type.subsystem) ??
      hashedTone(type.key)
    );
  }

  add(declared: DocumentType): () => void {
    const type = withCopyMarks(declared);
    if (this.types.has(type.key))
      throw new DocumentTypeError(`Document type ${type.key} already exists`);
    // A collection, document or line table, belongs to one type only.
    for (const collection of [
      type.collection,
      ...type.lines.map((line) => line.collection),
    ])
      if (
        this.byCollection.has(collection) ||
        this.lineCollections.has(collection)
      )
        throw new DocumentTypeError(
          `Collection ${collection} already belongs to ${(this.byCollection.get(collection) ?? this.lineCollections.get(collection))?.key}`,
        );
    for (const [where, field] of catalogFieldsOf(type)) {
      const label = `Document type ${type.key}: field ${where}`;
      // A tree's parent field names the type itself, which is not registered yet (defineDocumentType checked it).
      const target =
        field.catalog === type.key ? type : this.types.get(field.catalog!);
      if (!target && field.late) {
        this.lateLinks.push({ type: type.key, where, catalog: field.catalog! });
        continue;
      }
      if (!target)
        throw new DocumentTypeError(
          `${label}: catalog ${field.catalog} is not registered; register it first, which also rules out a cycle`,
        );
      if (target.kind !== 'catalog')
        throw new DocumentTypeError(`${label}: ${target.key} is not a catalog`);
      if (target.fields.name?.type !== 'string' || target.groupOf.has('name'))
        throw new DocumentTypeError(
          `${label}: catalog ${target.key} needs a string field "name" outside every group, which labels its records`,
        );
    }
    let depth = 0;
    for (const source of type.sources) {
      const found = this.types.get(source);
      if (!found)
        throw new DocumentTypeError(
          `Document type ${type.key}: source ${source} is not registered; register sources first, which also rules out a cycle`,
        );
      if (found.kind !== 'document')
        throw new DocumentTypeError(
          `Document type ${type.key}: source ${source} is a catalog`,
        );
      depth = Math.max(depth, (this.depthOf.get(source) ?? 0) + 1);
      const from = type.processModel.from[source];
      if (from) checkSourceCopy(type, found, from);
      // A step that splits by lines needs this type to take a line quantity from the source (assignment.md).
      const part = found.processModel.parts.find(
        (item) => item.type === type.key,
      );
      if (part?.work?.splitLines && !from?.lines)
        throw new DocumentTypeError(
          `Document type ${type.key}: ${source} splits its work by lines, so ${type.key} must copy lines from it`,
        );
    }
    if (depth >= MAX_CHAIN_DEPTH)
      throw new DocumentTypeError(
        `Document type ${type.key}: a chain through it would be deeper than ${MAX_CHAIN_DEPTH}`,
      );
    // A type that an earlier one named as a late link: it must be a catalog with a plain `name` (the check a link gets).
    for (const link of this.lateLinks.filter(
      (item) => item.catalog === type.key,
    )) {
      if (type.kind !== 'catalog')
        throw new DocumentTypeError(
          `Document type ${link.type}: field ${link.where}: ${type.key} is not a catalog`,
        );
      if (type.fields.name?.type !== 'string' || type.groupOf.has('name'))
        throw new DocumentTypeError(
          `Document type ${link.type}: field ${link.where}: catalog ${type.key} needs a string field "name" outside every group, which labels its records`,
        );
    }
    this.lateLinks = this.lateLinks.filter((item) => item.catalog !== type.key);
    this.types.set(type.key, type);
    this.declared.set(type.key, type);
    this.byCollection.set(type.collection, type);
    for (const line of type.lines)
      this.lineCollections.set(line.collection, type);
    this.depthOf.set(type.key, depth);
    for (const listener of this.listeners) listener(type);
    return () => {
      if (this.declared.get(type.key) !== type) return;
      this.declared.delete(type.key);
      this.types.delete(type.key);
      this.lateLinks = this.lateLinks.filter((link) => link.type !== type.key);
      this.byCollection.delete(type.collection);
      for (const line of type.lines)
        this.lineCollections.delete(line.collection);
      this.depthOf.delete(type.key);
    };
  }

  get(key: string): DocumentType | undefined {
    return this.types.get(key);
  }

  /**
   * Gives registered types fields that exist only while the application runs (one column per accounting dimension, added to
   * the tables as the dimension is created; .agents/rules/accounting.md, "Chiều kế toán"). `extras` is keyed by the collection of a
   * type's head or of one of its line tables: the fields to add to it, and `options` the choices to append to a `choice` field
   * it already has. The call replaces what an earlier call added, so a field leaves when its dimension does; a collection no
   * type owns is ignored. Every type is rebuilt from the definition it was added with, so the result depends on `extras` alone.
   * The authorization and audit listeners are not called again: neither reads these fields.
   */
  applyExtras(
    extras: ReadonlyMap<
      string,
      {
        readonly fields: Readonly<Record<string, DocumentFieldDefinition>>;
        readonly options?: Readonly<
          Record<string, readonly DocumentFieldOption[]>
        >;
      }
    >,
  ): void {
    const changed = new Set<string>();
    for (const type of this.declared.values()) {
      const head = extras.get(type.collection);
      const lines = type.lines.map((line) => extras.get(line.collection));
      const had = this.types.get(type.key) !== type;
      if (!head && !lines.some(Boolean) && !had) continue;
      if (!head && !lines.some(Boolean)) {
        this.swap(type.key, type);
        changed.add(type.key);
        continue;
      }
      const widen = (
        fields: Readonly<Record<string, DocumentFieldDefinition>>,
        extra: typeof head | undefined,
      ): Record<string, DocumentFieldDefinition> => {
        const next: Record<string, DocumentFieldDefinition> = { ...fields };
        for (const [name, options] of Object.entries(extra?.options ?? {})) {
          const field = next[name];
          if (field?.type === 'choice')
            next[name] = {
              ...field,
              options: [...(field.options ?? []), ...options],
            };
        }
        return { ...next, ...(extra?.fields ?? {}) };
      };
      const rebuilt = defineDocumentType({
        ...type,
        fields: widen(type.fields, head),
        lines: type.lines.map((line, index) => ({
          ...line,
          fields: widen(line.fields, lines[index]),
        })),
      });
      this.swap(type.key, rebuilt);
      changed.add(type.key);
    }
  }

  /** What {@link applyExtras} added to a type (the cells of the dimensions): head names, and names by line key. */
  extraNames(key: string): {
    readonly fields: readonly string[];
    readonly lines: Readonly<Record<string, readonly string[]>>;
  } {
    const type = this.types.get(key);
    const declared = this.declared.get(key);
    if (!type || !declared || type === declared)
      return { fields: [], lines: {} };
    const added = (now: object, before: object): string[] =>
      Object.keys(now).filter((name) => !(name in before));
    return {
      fields: added(type.fields, declared.fields),
      lines: Object.fromEntries(
        type.lines.map((line) => [
          line.key,
          added(
            line.fields,
            declared.lines.find((item) => item.key === line.key)?.fields ?? {},
          ),
        ]),
      ),
    };
  }

  private swap(key: string, type: DocumentType): void {
    this.types.set(key, type);
    this.byCollection.set(type.collection, type);
    for (const line of type.lines)
      this.lineCollections.set(line.collection, type);
  }

  /** The `late` links whose catalog is still not registered, `<type>.<field> → <catalog>`; empty once everything is. */
  unresolvedLateLinks(): readonly string[] {
    return this.lateLinks.map(
      (link) => `${link.type}.${link.where} → ${link.catalog}`,
    );
  }

  /** Every column, of a record or of a line, that holds the id of a record of the catalog `key`. */
  referencesTo(key: string): readonly CatalogReference[] {
    const found: CatalogReference[] = [];
    for (const type of this.types.values()) {
      for (const [field, definition] of Object.entries(type.fields))
        if (definition.catalog === key)
          found.push({ type, field, collection: type.collection });
      for (const line of type.lines)
        for (const [field, definition] of Object.entries(line.fields))
          if (definition.catalog === key)
            found.push({ type, line, field, collection: line.collection });
    }
    return found;
  }

  forCollection(collection: string): DocumentType | undefined {
    return this.byCollection.get(collection);
  }

  list(): readonly DocumentType[] {
    return [...this.types.values()];
  }

  /** Calls the listener for every type already registered and every later one. */
  subscribe(listener: DocumentTypeListener): () => void {
    for (const type of this.types.values()) listener(type);
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const documentRegistryToken: ServiceToken<DocumentRegistry> =
  createServiceToken<DocumentRegistry>('erp2.documentRegistry');

/** `|a|b|` for a list of ids, `''` for none. Ids never contain `|` (user ids, unit codes, uuids). */
export function toTokens(ids: Iterable<string>): string {
  const list = [...new Set(ids)].filter(Boolean).sort();
  return list.length ? `|${list.join('|')}|` : '';
}

export function fromTokens(value: unknown): string[] {
  return typeof value === 'string' ? value.split('|').filter(Boolean) : [];
}

/** The scope condition "the list holds this id". */
export const token = (id: string) => `|${id}|`;

/** `<type>:<id>`, the key of a record in `docRegistry`, `docLinks` and `docChainClosure`. */
export function docKey(type: string, id: string): string {
  return `${type}:${id}`;
}

export function parseDocKey(key: string): { type: string; id: string } {
  const at = key.indexOf(':');
  return { type: key.slice(0, at), id: key.slice(at + 1) };
}
