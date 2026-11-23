import { randomUUID } from 'node:crypto';

import type { AuthorizationContext } from '@nocobase/app-plugin-authorization/server';
import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import {
  isUniqueConstraintViolation,
  type DatabaseConnection,
  type DatabaseManager,
} from '@nocobase/db';
import type {
  FilterAst,
  FilterBuilder,
  FilterNode,
} from '@nocobase/repository-input';
import { buildFilter } from '@nocobase/repository-input';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import { diffFields, type AuditService } from '../audit/service.js';
import type { OrganizationService } from '../organization/service.js';
import {
  dispatchedUnits,
  primaryUnitOf,
  type OrgSnapshot,
} from '../organization/tree.js';
import type { NumberingService } from '../numbering/service.js';
import type { ProcessEngine } from '../process/engine.js';
import type { UserDirectory } from '../users/directory.js';
import { DocumentProcess } from '../process/documents.js';
import { memoizePerRequest } from '../telemetry/request-store.js';
import { readColumnsOf } from './access.js';
import {
  receiptCall,
  replayReceipt,
  transactionUnder,
  type OperationReceipt,
  type ReceiptCall,
} from '../shared/operation-receipt.js';
import {
  EXECUTION_ACTIONS,
  progressColumnOf,
  TRANSITION_ACTIONS,
} from '../process/declaration.js';
import { SYSTEM_TRANSITIONS } from '../process/lifecycle.js';
import { normalizeSearch, searchTextOf, searchWords } from './search.js';
import { ChainError, type DocumentChain, type RegistryEntry } from './chain.js';
import {
  CANCELLABLE_STATUSES,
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
  type DocumentFieldRef,
  type DocumentLineDefinition,
  type DocumentRegistry,
  type DocumentStatus,
  type DocumentType,
} from './registry.js';
import type { DocumentTone } from './tone.js';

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
interface DeniedAccess {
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

/** What a person may see of one information group (data-scope.md: Ẩn, Xem, Xem và sửa). */
export type GroupLevel = 'hidden' | 'view' | 'edit';

/** Told inside the deleting transaction that a document is gone (`DocumentService.onRemoved`). */
export type DocumentRemovedHook = (
  tx: DatabaseConnection,
  record: { readonly type: string; readonly id: string },
) => Promise<void>;

/** The request's authorization and the person it is for. */
export interface DocumentCaller {
  readonly authz: AuthorizationContext;
  readonly userId: string;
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
  /** On a unit field: the units below the given ones match too ("gồm cả đơn vị cấp dưới"). */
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

export interface DocumentListQuery {
  /** Conditions joined with AND. */
  readonly filter?: readonly DocumentFilterCondition[];
  /** Field names, `-` prefix for descending. */
  readonly sort?: readonly string[];
  /** Search words (table.md, "Tìm trong danh sách"); joined with the filter by AND. */
  readonly q?: string;
  readonly limit?: number;
  readonly offset?: number;
  /** Server callers only: records among these ids (the run history's "failed follow-ups", at most 200). */
  readonly ids?: readonly string[];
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
  readonly fields: readonly DescribedField[];
  readonly lines: readonly {
    readonly key: string;
    readonly title: string;
    readonly fields: readonly DescribedField[];
  }[];
}

export interface DocumentPage {
  readonly items: DocumentRecord[];
  /** Matching records, counted up to {@link TOTAL_CAP}; past it `totalCapped` is true and the list shows "1 000+". */
  readonly total: number;
  readonly totalCapped: boolean;
  /** Names of the people and units the page's id fields hold, so a list shows names without a directory permission. */
  readonly refs: DocumentRefs;
}

/** Display names by id: people by name, units by title. Ids no longer known are absent. */
export interface DocumentRefs {
  readonly users: Readonly<Record<string, string>>;
  readonly units: Readonly<Record<string, string>>;
}

/** One choice of a person or unit field's picker (build-plan.md, phase 6i). */
export interface DocumentRefOption {
  readonly id: string;
  readonly name: string;
  /** Units: the parent, so the picker can show the path. */
  readonly parentId?: string | null;
}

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
  /**
   * The lines by line key (phase 8). Created from a source whose lines the type tracks, a line names the source line
   * it takes from; left out, the lines are what the sources still have room for.
   */
  readonly lines?: DocumentLinesInput;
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

function readScopeOf(policy: unknown): Scope | false {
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

const isStatus = (value: unknown, list: readonly DocumentStatus[]) =>
  typeof value === 'string' && (list as readonly string[]).includes(value);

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
  ) {
    this.process = new DocumentProcess(database, registry, chain, engine);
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

  type(key: string): DocumentType {
    const type = this.registry.get(key);
    if (!type)
      throw new DocumentError(
        'DOC_TYPE_NOT_FOUND',
        `There is no document type ${key}.`,
      );
    return type;
  }

  /** The record scope the person's roles give an action, `false` without a grant. Memoised per request. */
  async roleScope(
    caller: DocumentCaller,
    type: DocumentType,
    action: string,
  ): Promise<Scope | false> {
    return memoizePerRequest(
      `doc.scope:${caller.userId}:${type.key}:${action}`,
      async () => {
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
    const units = this.coordinatedUnits(
      await this.organization().snapshot(),
      caller.userId,
    );
    const me = caller.userId;
    return buildFilter((f) =>
      f.or([
        f.string('approverUsers').includes(token(me)),
        f.string('viewerUsers').includes(token(me)),
        ...units.map((unit) => f.string('workUnits').includes(token(unit))),
      ]),
    );
  }

  /** Records the person may open: the view scope of their roles OR the automatic sources. */
  async viewScope(
    caller: DocumentCaller,
    type: DocumentType,
  ): Promise<Scope | false> {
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
  ): string[] {
    return [
      ...readColumnsOf(type),
      ...type.baseFields,
      ...type.fieldGroups
        .filter((group) => levels.get(group.key) !== 'hidden')
        .flatMap((group) => group.fields),
    ];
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
  ): FilterTarget {
    const dot = field.indexOf('.');
    if (dot > 0) {
      const line = type.lines.find((item) => item.key === field.slice(0, dot));
      const name = field.slice(dot + 1);
      const definition = line?.fields[name];
      if (!line || !definition)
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
    const item = this.resolveValues(target, raw, context);
    const kind = target.kind;
    const field = target.column;
    const value = item.value;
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
    if (item.op === 'in' || item.op === 'notIn') {
      const list = value as readonly string[];
      if (
        (kind !== 'string' && kind !== 'text') ||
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
          return number.lt(operand);
        case 'lte':
          return number.lte(operand);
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
        if (typeof value !== 'string') fail();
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
    } = {},
  ): Promise<DocumentPage> {
    const type = this.type(typeKey);
    const scope = await this.viewScope(caller, type);
    if (scope === false)
      throw new DocumentError('ACTION_DENIED', `You may not view ${type.key}.`);
    const levels = await this.groupLevels(caller, type);
    const visible = this.visibleFields(type, levels);
    const visibleSet = new Set(visible);
    const conditions = query.filter ?? [];
    const targets = conditions.map((item) =>
      this.filterTarget(type, item.field, visibleSet),
    );
    const relations = this.lineRelations(targets);
    const sort = (query.sort?.length ? query.sort : ['-createdAt']).map(
      (item) => {
        const descending = item.startsWith('-');
        const field = descending ? item.slice(1) : item;
        this.assertReadable(type, field, visibleSet);
        return { field, descending };
      },
    );
    const context: FilterContext = {
      userId: caller.userId,
      snapshot: await this.organization().snapshot(),
    };
    const words = searchWords(query.q);
    /** The filter, the search words and, for a ranking partition, its extra conditions; all joined with AND. */
    const where = (extra?: (f: FilterBuilder) => FilterNode[]) => {
      const nodes = (f: FilterBuilder) => [
        ...conditions.map((item, index) =>
          this.condition(f, targets[index], item, context),
        ),
        ...words.map((word) => f.string('searchText').includes(word)),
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
        total: 0,
        totalCapped: false,
        refs: { users: {}, units: {} },
      };
    const filtered =
      conditions.length > 0 || words.length > 0 || query.ids !== undefined;
    // Approvers see every group of their document; catalogs have no approval.
    const needsApprover =
      type.kind === 'document' &&
      type.fieldGroups.some((group) => levels.get(group.key) === 'hidden');
    const connection = options.connection ?? this.database.connection();
    // The filter's and the search's columns must be readable for the repository to filter on them.
    const searchColumns = words.length ? ['searchText'] : [];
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
          sort: (s) => [
            ...sort.map((item) =>
              item.descending
                ? s.field(item.field).desc()
                : s.field(item.field).asc(),
            ),
            s.field('id').asc(),
          ],
        })) as DocumentRecord[];
      const items: DocumentRecord[] = ids.map((row) => ({ id: row.id }));
      return {
        items,
        total: items.length,
        totalCapped: false,
        refs: { users: {}, units: {} },
      };
    }
    const find = async (
      filter: FilterAst | undefined,
      skip: number,
      take: number,
    ) =>
      (await repository.findMany({
        ...(filter ? { filter } : {}),
        sort: (s) => [
          ...sort.map((item) =>
            item.descending
              ? s.field(item.field).desc()
              : s.field(item.field).asc(),
          ),
          s.field('id').asc(),
        ],
        limit: take,
        offset: skip,
      })) as DocumentRecord[];
    const rows =
      words.length && !query.sort?.length
        ? await this.rankedPage(find, where, words, offset, limit)
        : await find(filtered ? where() : undefined, offset, limit);
    if (options.scan) {
      const items = (
        await this.withApproverGroups(connection, caller, type, levels, rows)
      ).map((row) => this.stripInternal(row));
      return {
        items,
        total: items.length,
        totalCapped: false,
        refs: await this.refsOf(type, items, context.snapshot, connection),
      };
    }
    const counted = (await connection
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
      })) as DocumentRecord[];
    const items = await this.withApproverGroups(
      connection,
      caller,
      type,
      levels,
      rows,
    );
    const stripped = items.map((row) => this.stripInternal(row));
    return {
      items: stripped,
      total: Math.min(counted.length, TOTAL_CAP),
      totalCapped: counted.length > TOTAL_CAP,
      refs: await this.refsOf(type, stripped, context.snapshot, connection),
    };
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
    return { users, units };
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
   * The choices of a person or unit field for its filter and its editor, to anyone whose role views the type: enabled
   * people by name (name only, no address), or active units by title without accents. `ids` names chosen values that
   * a link carries. A field outside the caller's groups is refused like a filter on it.
   */
  async refOptions(
    caller: DocumentCaller,
    typeKey: string,
    field: string,
    input: { readonly search?: string; readonly ids?: readonly string[] },
  ): Promise<DocumentRefOption[]> {
    const type = this.type(typeKey);
    // A role's view, not the automatic sources: everyone has those on a document, and the picker lists the directory.
    if ((await this.roleScope(caller, type, 'view')) === false)
      throw new DocumentError('ACTION_DENIED', `You may not view ${type.key}.`);
    const ref = this.refFields(type).find(([name]) => name === field)?.[1];
    if (!ref)
      throw new DocumentError(
        'FIELD_NOT_ALLOWED',
        `${field} does not hold a person or a unit.`,
        field,
      );
    const visible = new Set(
      this.visibleFields(type, await this.groupLevels(caller, type)),
    );
    this.assertReadable(type, field, visible);
    const ids = [...new Set(input.ids ?? [])].slice(0, MAX_IN_VALUES);
    const search = input.search?.trim() ?? '';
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
    // A search ignores accents and case, as every other person picker does (UX review F6): "tran" finds "Trần".
    const directory = this.directory();
    if (!ids.length && directory) {
      const { items } = await directory.options({
        search,
        page: 1,
        pageSize: OPTIONS_PAGE,
      });
      return items.map((person) => ({ id: person.id, name: person.name }));
    }
    const service = this.users();
    if (!service) return [];
    const page = await service.list(
      ids.length
        ? { userIds: ids, pageSize: ids.length, kind: 'all' }
        : {
            search: search || undefined,
            status: 'enabled',
            pageSize: OPTIONS_PAGE,
            sort: 'name',
            order: 'asc',
          },
    );
    return page.items.map((user) => ({ id: user.id, name: user.name }));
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
    const visible = new Set(this.visibleFields(type, levels));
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
    const business = (
      fields: Readonly<Record<string, DocumentFieldDefinition>>,
      groupOf?: ReadonlyMap<string, string>,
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
      }));
    return {
      key: type.key,
      kind: type.kind,
      title: type.title,
      subsystem: type.subsystem,
      tone: this.registry.toneOf(type),
      statuses: type.kind === 'document' ? [...DOCUMENT_STATUSES] : [],
      fields: [
        ...common,
        ...business(type.fields, type.groupOf).filter((field) =>
          visible.has(field.name),
        ),
      ],
      lines: type.lines.map((line) => ({
        key: line.key,
        title: line.title,
        fields: business(line.fields),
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
    readonly levels: ReadonlyMap<string, GroupLevel>;
  }> {
    const type = this.type(typeKey);
    const levels = await this.groupLevels(caller, type);
    return {
      visible: this.visibleFields(type, levels),
      writable: Object.keys(type.fields).filter((name) => {
        const group = type.groupOf.get(name);
        return !group || levels.get(group) === 'edit';
      }),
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
    const visible = this.visibleFields(type, levels);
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
        record,
        updatable: updatable.has(found[0]),
      });
    }
    return result;
  }

  async get(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
  ): Promise<DocumentRecord> {
    return this.guarded(() => this.getRecord(caller, typeKey, id));
  }

  private async getRecord(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
  ): Promise<DocumentRecord> {
    const type = this.type(typeKey);
    const scope = await this.viewScope(caller, type);
    const levels = await this.groupLevels(caller, type);
    const visible = this.visibleFields(type, levels);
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
    if (type.kind === 'document' && type.lines.length)
      record.lines =
        (await this.process.readLines(connection, type, [id])).get(id) ?? {};
    return this.stripInternal(record);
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
        if (
          definition.required &&
          (result[name] === undefined ||
            result[name] === null ||
            result[name] === '')
        )
          throw new DocumentError(
            'INVALID_VALUE',
            `${name} is required.`,
            name,
          );
    return result;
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

  async create(
    caller: DocumentCaller,
    typeKey: string,
    input: CreateDocumentInput,
    /** Kept on the audit row: the document this one duplicates. */
    origin?: { readonly duplicateOf: string },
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
    const sources = input.sources ?? [];
    if (type.kind === 'catalog' && sources.length)
      throw new DocumentError(
        'SOURCE_NOT_ALLOWED',
        'A catalog has no sources.',
      );
    if (type.kind === 'catalog' && input.lines)
      throw new DocumentError(
        'FIELD_NOT_ALLOWED',
        'A catalog has no lines.',
        'lines',
      );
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
    const values = this.validate(type, { ...copied, ...input.values }, true);
    const snapshot = await this.organization().snapshot();
    const id = randomUUID();
    const now = new Date();
    const ownerId = input.ownerId ?? caller.userId;
    if (ownerId !== caller.userId) await this.assertUser(undefined, ownerId);
    const unitId =
      type.kind === 'document'
        ? this.unitFor(snapshot, caller.userId, input.unitId)
        : null;
    // The number is planned before the transaction (patterns, period, unit) and issued as its last step.
    const numbering = this.numbering();
    const numberField = type.kind === 'document' ? 'number' : 'code';
    const typed =
      (type.kind === 'document' ? input.number : input.code)?.trim() || null;
    if (typed && typed.length > (type.kind === 'document' ? 64 : 100))
      throw new DocumentError(
        'INVALID_VALUE',
        `${numberField} is too long.`,
        numberField,
      );
    const plan = numbering
      ? typed
        ? (await numbering.assertManualAllowed(type.key, numberField),
          undefined)
        : await numbering.plan(type.key, {
            ...values,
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

    const engine = this.engine();
    // Work assignment: a source with work of this type is done by its assignee (assignment.md, "Ai lập được").
    const work =
      type.kind === 'document' && sources.length
        ? await engine?.workGate()?.prepareCreate({
            userId: caller.userId,
            type: type.key,
            sources,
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
                  .withPolicy(this.policy(scope, ['id', 'status']))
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
          if (!isStatus(status, SOURCE_STATUSES))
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
        const prepared =
          type.kind === 'document'
            ? await this.process.prepareLines(tx, type, sources, lineInput, {
                creating: true,
              })
            : undefined;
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
        if (numbering && typed)
          await numbering.useManual(tx, type.key, typed, numberField);
        else if (numbering && plan) issued = await numbering.issue(tx, plan);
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
          await tx.query.insertInto(type.collection).values(record).execute();
        }
        await this.audit()?.record(tx, {
          category: 'data',
          action: 'record.create',
          objectType: type.key,
          objectId: id,
          changes: {
            fields: diffFields(undefined, values),
            ...(sources.length || origin
              ? {
                  details: {
                    ...(sources.length ? { sources } : {}),
                    ...(origin ? { duplicateOf: origin.duplicateOf } : {}),
                  },
                }
              : {}),
          },
        });
        const saved = this.stripInternal(record);
        await hooks?.inTransaction?.(tx, saved);
        return saved;
      });
    try {
      return await save();
    } catch (error) {
      // The unique (type, number) of the registry, or `code` of a catalog's table: a typed number taken meanwhile, or
      // a generated one taken by a typed one that another process saved within the numbering cache time. Forgetting
      // the cache makes the next save check generated numbers against typed ones.
      if (isUniqueConstraintViolation(error)) {
        numbering?.invalidate(type.key);
        throw new DocumentError(
          'NUMBER_TAKEN',
          `The ${numberField} is already used by another ${type.key}.`,
          numberField,
        );
      }
      throw error;
    }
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

  async update(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    input: Readonly<Record<string, unknown>>,
    /** Line tables to replace (phase 8): each one given is written anew, with its quantities checked again. */
    lines?: DocumentLinesInput,
    hooks?: DocumentWriteHooks,
    receipt?: OperationReceipt,
  ): Promise<DocumentRecord> {
    const type = this.type(typeKey);
    const call = receiptCall(receipt, {
      operation: `documents.update:${type.key}:${id}`,
      input: { values: input, ...(lines ? { lines } : {}) },
      authorize: this.stillMay(caller, type, 'update'),
    });
    const prior = await replayReceipt<DocumentRecord>(
      this.database.connection(),
      call,
    );
    if (prior) return prior.data;
    const values = this.validate(type, input, false);
    if (lines && type.kind === 'catalog')
      throw new DocumentError(
        'FIELD_NOT_ALLOWED',
        'A catalog has no lines.',
        'lines',
      );
    if (!Object.keys(values).length && !lines)
      throw new DocumentError('INVALID_VALUE', 'Nothing to change.');
    const levels = await this.groupLevels(caller, type);
    const scopes = await this.scopesFor(caller, type, 'update');
    return this.guarded(() =>
      transactionUnder(this.database.connection(), call, async (tx) => {
        const before = await this.forAction(tx, scopes, type, id, 'update');
        hooks?.check?.(before);
        this.assertGroupsWritable(type, levels, Object.keys(values));
        if (
          type.kind === 'document' &&
          !isStatus(before.status, EDITABLE_STATUSES)
        )
          throw new DocumentError(
            'NOT_EDITABLE',
            'Only a draft or returned document can be edited.',
          );
        if (type.kind === 'catalog' && before.active === false)
          throw new DocumentError(
            'NOT_EDITABLE',
            'A turned-off record cannot be edited.',
          );
        let written: Record<string, Record<string, unknown>[]> | undefined;
        if (lines) {
          // What its sources still have room for, with this document's own lines left out, under their lock.
          const key = docKey(type.key, id);
          const sources = await this.process.sourcesOf(tx, type, id);
          await this.process.lockSources(
            tx,
            sources.map((source) => docKey(source.type, source.id)),
          );
          const prepared = await this.process.prepareLines(
            tx,
            type,
            sources,
            lines,
            { creating: false, exclude: key },
          );
          await this.process.writeLines(tx, type, id, prepared);
          await this.chain.relinkLines(tx, key, prepared.links);
          written = linesOf(type, prepared);
        }
        const now = new Date();
        let statement = tx.query
          .updateTable(type.collection)
          .set({
            ...values,
            searchText: searchTextOf(type, { ...before, ...values }),
            updatedById: caller.userId,
            updatedAt: now,
          })
          .where('id', '=', id);
        // The state checked above must still hold when the row is written.
        if (type.kind === 'document')
          statement = statement.where('status', '=', String(before.status));
        const result = await statement.execute();
        if (!updated(result))
          throw new DocumentError(
            'CONFLICT',
            'The record changed meanwhile; reload it.',
          );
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
            ...(written ? { details: { lines: Object.keys(written) } } : {}),
          },
        });
        const saved = this.stripInternal({
          ...before,
          ...values,
          updatedById: caller.userId,
          updatedAt: now,
          ...(written ? { lines: written } : {}),
        });
        await hooks?.inTransaction?.(tx, saved);
        return saved;
      }),
    );
  }

  /** Documents: delete a draft or returned one, leaving every chain. Catalogs: "Xoá là tắt". */
  async remove(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    receipt?: OperationReceipt,
  ): Promise<void> {
    const type = this.type(typeKey);
    const call = receiptCall(receipt, {
      operation: `documents.delete:${type.key}:${id}`,
      input: {},
      authorize: this.stillMay(caller, type, 'delete'),
    });
    if (await replayReceipt(this.database.connection(), call)) return;
    const scopes = await this.scopesFor(caller, type, 'delete');
    await this.guarded(() =>
      transactionUnder(this.database.connection(), call, async (tx) => {
        const before = await this.forAction(tx, scopes, type, id, 'delete');
        if (type.kind === 'catalog') {
          await tx.query
            .updateTable(type.collection)
            .set({
              active: false,
              updatedById: caller.userId,
              updatedAt: new Date(),
            })
            .where('id', '=', id)
            .execute();
        } else {
          if (!isStatus(before.status, EDITABLE_STATUSES))
            throw new DocumentError(
              'NOT_EDITABLE',
              'Only a draft or returned document can be deleted.',
            );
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
        }
        await this.audit()?.record(tx, {
          category: 'data',
          action: 'record.delete',
          objectType: type.key,
          objectId: id,
          objectLabel:
            typeof before.number === 'string' ? before.number : undefined,
          changes: { snapshot: this.stripInternal(before) },
        });
      }),
    );
  }

  async cancel(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    reason: string,
    /** The caller's key, or the call of `transition('cancel')`, whose operation it joins. */
    receipt?: OperationReceipt | ReceiptCall,
  ): Promise<void> {
    const type = this.type(typeKey);
    if (type.kind !== 'document')
      throw new DocumentError(
        'NOT_CANCELLABLE',
        'A catalog record is turned off, not cancelled.',
      );
    const call = receiptCall(receipt, {
      operation: `documents.cancel:${type.key}:${id}`,
      input: { reason },
      authorize: this.stillMay(caller, type, 'cancel'),
    });
    if (await replayReceipt(this.database.connection(), call)) return;
    const scopes = await this.scopesFor(caller, type, 'cancel');
    await this.guarded(() =>
      transactionUnder(this.database.connection(), call, async (tx) => {
        const before = await this.forAction(tx, scopes, type, id, 'cancel');
        const key = docKey(type.key, id);
        // What is below first: a document in progress has something effective below, and that is the reason to give
        // (process.md, "Huỷ, Đóng, Xoá": "Huỷ ... với điều kiện chưa có chứng từ phía dưới nào còn hiệu lực").
        const below = await this.chain.descendants(tx, [key]);
        const entries = await this.chain.entries(
          tx,
          below.map((row) => row.descendantKey),
        );
        if ([...entries.values()].some((item) => item.status !== 'cancelled'))
          throw new DocumentError(
            'HAS_EFFECTIVE_DESCENDANTS',
            'Cancel the documents below it first.',
          );
        if (!isStatus(before.status, CANCELLABLE_STATUSES))
          throw new DocumentError(
            'NOT_CANCELLABLE',
            'This document cannot be cancelled in its status.',
          );
        if (this.engine()) {
          // The lifecycle's step: the status, its log, the registry, the audit row and the sources above.
          await this.process.fire(tx, type, before, 'cancel', {
            userId: caller.userId,
            input: { reason: reason.slice(0, 500) },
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
      this.database.connection().transaction(async (tx) => {
        const before = await this.forAction(
          tx,
          scopes,
          type,
          id,
          'changeOwner',
        );
        if (
          type.kind === 'document' &&
          isStatus(before.status, FINISHED_STATUSES)
        )
          throw new DocumentError(
            'OWNER_LOCKED',
            'A finished document keeps its owner.',
          );
        if (before.ownerId === ownerId) return;
        await this.assertUser(tx, ownerId);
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
        await this.audit()?.record(tx, {
          category: 'data',
          action: 'record.changeOwner',
          objectType: type.key,
          objectId: id,
          objectLabel:
            typeof before.number === 'string' ? before.number : undefined,
          changes: {
            fields: { ownerId: { from: before.ownerId ?? null, to: ownerId } },
          },
        });
      }),
    );
  }

  /**
   * A step a person fires on a document (process.md, "Thao tác và quyền"): Gửi duyệt and Rút lại need `submit`, Huỷ
   * `cancel`, Tạm dừng, Tiếp tục and Đóng the type's actions of the same names. The system's steps (the approval
   * engine's, and the automatic ones of the execution part) are refused: nobody fires them by hand.
   */
  async transition(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    transition: string,
    options: {
      readonly reason?: string;
      readonly expectVersion?: number;
      readonly requestId?: string;
    } = {},
    receipt?: OperationReceipt,
  ): Promise<DocumentStep> {
    const type = this.type(typeKey);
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
      if (!options.reason?.trim())
        throw new DocumentError('INVALID_VALUE', 'Give a reason.', 'reason');
      // Cancel writes under this operation; its answer is the step the document is at now, first time or replay.
      await this.cancel(caller, typeKey, id, options.reason, call);
      return this.stepOf(type, id);
    }
    const prior = await replayReceipt<DocumentStep>(
      this.database.connection(),
      call,
    );
    if (prior) return prior.data;
    const scopes = await this.scopesFor(caller, type, action);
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
    // The lifecycle's own request id is the operation key when the caller gave none (submission.md: a lifecycle
    // action passes `requestId: key`), so its transition history agrees with the receipt.
    const requestId = options.requestId ?? call?.receipt.key;
    return this.guarded(() =>
      transactionUnder(this.database.connection(), call, async (tx) => {
        const before = await this.forAction(tx, scopes, type, id, action);
        const record = await this.process.fire(tx, type, before, transition, {
          userId: caller.userId,
          input: {
            ...(options.reason?.trim()
              ? { reason: options.reason.slice(0, 500) }
              : {}),
            ...(target ? { $target: target } : {}),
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
          });
        return {
          status: String(record.status),
          lifecycleVersion: Number(record.lifecycleVersion ?? 0),
        };
      }),
    );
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
    const found = new Set<string>();
    if (!ids.length) return found;
    const scope = await this.viewScope(caller, type);
    if (scope === false) return found;
    const repository = this.database
      .connection()
      .repository(type.collection)
      .withPolicy(this.policy(scope, ['id']));
    const unique = [...new Set(ids)];
    for (let at = 0; at < unique.length; at += 200) {
      const batch = unique.slice(at, at + 200);
      const rows = (await repository.findMany({
        filter: buildFilter((f) =>
          f.or(batch.map((item) => f.string('id').eq(item))),
        ),
        limit: batch.length,
      })) as DocumentRecord[];
      for (const row of rows) found.add(String(row.id));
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
    const truncated = up.length > RELATED_CAP || down.length > RELATED_CAP;
    const shown = [...up.slice(0, RELATED_CAP), ...down.slice(0, RELATED_CAP)];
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
        forbidden: !open,
      };
    };
    return {
      ancestors: up.slice(0, RELATED_CAP).map(item),
      descendants: down.slice(0, RELATED_CAP).map(item),
      truncated,
      // Whatever the person may open: the same fact Huỷ answers with HAS_EFFECTIVE_DESCENDANTS. Past the cap, assumed.
      effectiveBelow:
        down.length > RELATED_CAP ||
        down.some((row) => entries.get(row.key)?.status !== 'cancelled'),
    };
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
        permitted: permitted.get(action)!,
        allowed: item.allowed && permitted.get(action)!,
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
      submitLabel: await engine.approvalGate().submitLabel(type.key),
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
    const scopes = await this.scopesFor(caller, type, 'duplicate');
    const levels = await this.groupLevels(caller, type);
    const connection = this.database.connection();
    const source = await this.guarded(() =>
      this.forAction(connection, scopes, type, id, 'duplicate'),
    );
    const values: Record<string, unknown> = {};
    for (const [name, field] of Object.entries(type.fields)) {
      const group = type.groupOf.get(name);
      if (group && levels.get(group) !== 'edit') continue;
      const value = source[name];
      if (value !== null && value !== undefined)
        values[name] = copiedValue(field, value);
    }
    const lines: Record<string, DocumentLineInput[]> = {};
    if (type.kind === 'document' && type.lines.length) {
      const own = (await this.process.readLines(connection, type, [id])).get(
        id,
      );
      for (const line of type.lines)
        lines[line.key] = (own?.[line.key] ?? []).map((row) => ({
          values: Object.fromEntries(
            Object.entries(line.fields)
              .filter(([name]) => row[name] !== null && row[name] !== undefined)
              .map(([name, field]) => [name, copiedValue(field, row[name])]),
          ),
        }));
    }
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
   * What a new document created from `sources` starts with, for its form (process.md, "Lập tiếp"): the copied header
   * fields and, per source line, what remains and how far the overrun parameter lets it go. Nothing is saved.
   */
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
              .withPolicy(this.policy(scope, ['id', 'status']))
              .findOne({
                filter: buildFilter((f) => f.string('id').eq(source.id)),
              })) as DocumentRecord | undefined);
      if (!row)
        throw new DocumentError(
          'SOURCE_NOT_FOUND',
          `Source ${source.type} ${source.id} was not found.`,
        );
      if (!isStatus(row.status, SOURCE_STATUSES))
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
    const lines: Record<string, DocumentLineInput[]> = {};
    for (const [key, rows] of Object.entries(prepared.lines))
      lines[key] = rows
        .filter(
          (row) => !only || (row.source && only.includes(row.source.lineId)),
        )
        .map((row) => ({
          values: row.values,
          ...(row.source ? { source: row.source } : {}),
        }));
    return {
      values,
      lines,
      room: (room ?? []).map((item) => ({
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

const DATE = /^\d{4}-\d{2}-\d{2}$/u;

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
