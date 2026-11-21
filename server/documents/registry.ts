import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import { checkPattern, type NumberingReset } from '../numbering/pattern.js';
import { hashedTone, isDocumentTone, type DocumentTone } from './tone.js';
import {
  EXECUTION_ACTIONS,
  normalizeProcess,
  type DocumentProcessDefinition,
  type NormalizedProcess,
  type ProcessSourceDefinition,
} from '../process/declaration.js';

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
/** Cancel from these, when no effective document below remains (process.md, "Huỷ, đóng, xoá"). */
export const CANCELLABLE_STATUSES: readonly DocumentStatus[] = [
  'draft',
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

export type DocumentFieldType =
  'string' | 'text' | 'integer' | 'decimal' | 'boolean' | 'date' | 'datetime';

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
   * The search box finds records by it (table.md, "Tìm trong danh sách"): a string or text field outside every
   * information group, since whether a record is found would tell what a hidden group holds. The number and reference
   * (documents) or code (catalogs) are always searched.
   */
  readonly searchable?: boolean;
}

/**
 * A table of lines below each document ("dòng hàng"). The document collection's migration declares a `hasMany`
 * relation named `key` to `collection`; filters on its fields read `<key>.<field>` and match documents with at least one
 * matching line.
 */
export interface DocumentLineDefinition {
  /** The relation name on the document collection; stable, it is part of saved filters. */
  readonly key: string;
  readonly collection: string;
  readonly title: string;
  readonly fields: Readonly<Record<string, DocumentFieldDefinition>>;
}

export interface DocumentFieldGroup {
  /** Stable: stored in grants as `group.<key>.view` and `group.<key>.edit`. */
  readonly key: string;
  readonly title: string;
  readonly fields: readonly string[];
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
  /** Line tables; documents only. */
  readonly lines?: readonly DocumentLineDefinition[];
  readonly actions?: readonly DocumentCustomAction[];
  /** The Ctrl+K search and the search page look in this type (sidebar.md, "Tìm kiếm chung"); on unless `false`. */
  readonly globalSearch?: boolean;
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
  /** Type keys a document of this type can be created from. Documents only. */
  readonly sources?: readonly string[];
  /**
   * The process (phase 8, `.agents/rules/process.md`): the execution part and its progress columns, the parameters,
   * how the type is created from each source and the quantity tracked, rules and follow-up actions. Documents only;
   * without it a document has the shared approval part and ends at Đã duyệt.
   */
  readonly process?: DocumentProcessDefinition;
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
/** The columns of a catalog table: no unit, no chain, "Xoá là tắt" (permissions.md). */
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
  const reserved = new Set<string>(
    definition.kind === 'document' ? DOCUMENT_COLUMNS : CATALOG_COLUMNS,
  );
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
  };
  for (const [name, field] of Object.entries(definition.fields)) {
    checkField('field ', name, field);
    if (reserved.has(name)) fail(`field ${name} is a framework column`);
  }
  const lines = definition.lines ?? [];
  if (definition.kind === 'catalog' && lines.length)
    fail('a catalog has no lines');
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
  }
  if (new Set(lines.map((line) => line.key)).size !== lines.length)
    fail('line keys repeat');
  const groups = definition.fieldGroups ?? [];
  const groupOf = new Map<string, string>();
  for (const group of groups) {
    if (!KEY.test(group.key))
      fail(`group ${group.key} must match ${KEY.source}`);
    if (!group.fields.length) fail(`group ${group.key} has no field`);
    for (const field of group.fields) {
      if (!(field in definition.fields))
        fail(`group ${group.key} lists unknown field ${field}`);
      if (groupOf.has(field)) fail(`field ${field} is in two groups`);
      groupOf.set(field, group.key);
    }
  }
  if (new Set(groups.map((group) => group.key)).size !== groups.length)
    fail('group keys repeat');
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
  private readonly depthOf = new Map<string, number>();
  private readonly subsystemTones = new Map<string, DocumentTone>();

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

  add(type: DocumentType): () => void {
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
    this.types.set(type.key, type);
    this.byCollection.set(type.collection, type);
    for (const line of type.lines)
      this.lineCollections.set(line.collection, type);
    this.depthOf.set(type.key, depth);
    for (const listener of this.listeners) listener(type);
    return () => {
      if (this.types.get(type.key) !== type) return;
      this.types.delete(type.key);
      this.byCollection.delete(type.collection);
      for (const line of type.lines)
        this.lineCollections.delete(line.collection);
      this.depthOf.delete(type.key);
    };
  }

  get(key: string): DocumentType | undefined {
    return this.types.get(key);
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
