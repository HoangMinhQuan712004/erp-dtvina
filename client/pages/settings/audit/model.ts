/** The audit trail as `GET /api/audit/events` returns it (server/audit/service.ts). */
export type AuditCategory = 'data' | 'export' | 'security' | 'admin';
export type AuditResult = 'success' | 'denied' | 'error';
export type AuditSource = 'ui' | 'apiKey' | 'import' | 'system';

export const AUDIT_CATEGORIES: readonly AuditCategory[] = [
  'data',
  'export',
  'security',
  'admin',
];
export const AUDIT_RESULTS: readonly AuditResult[] = [
  'success',
  'denied',
  'error',
];
export const AUDIT_SOURCES: readonly AuditSource[] = [
  'ui',
  'apiKey',
  'import',
  'system',
];
export interface FieldChange {
  readonly from: unknown;
  readonly to: unknown;
}

export interface AuditChanges {
  readonly fields?: Readonly<Record<string, FieldChange>>;
  readonly rows?: Readonly<
    Record<
      string,
      {
        readonly added: readonly unknown[];
        readonly removed: readonly unknown[];
        readonly changed: readonly {
          readonly id: string;
          readonly fields?: Readonly<Record<string, FieldChange>>;
        }[];
      }
    >
  >;
  readonly snapshot?: Readonly<Record<string, unknown>>;
  readonly secrets?: readonly string[];
  readonly details?: Readonly<Record<string, unknown>>;
}

export interface AuditEvent {
  readonly id: string;
  readonly occurredAt: string;
  readonly category: AuditCategory;
  readonly actorType: 'user' | 'system';
  readonly actorId: string | null;
  readonly actorName: string | null;
  readonly onBehalfOfId: string | null;
  readonly onBehalfOfName: string | null;
  readonly action: string;
  readonly objectType: string | null;
  readonly objectId: string | null;
  readonly objectLabel: string | null;
  readonly changes: AuditChanges | null;
  /** Box name → translation key, for the fields of a record the row speaks of. */
  readonly fieldTitles?: Readonly<Record<string, string>>;
  /** Translation key of an object filed under a code of the application (a work step). */
  readonly objectTitle?: string;
  readonly result: AuditResult;
  readonly reason: string | null;
  readonly source: AuditSource;
  readonly ip: string | null;
  readonly userAgent: string | null;
  readonly deviceType: string | null;
  readonly os: string | null;
  readonly browser: string | null;
  readonly sessionId: string | null;
  readonly requestId: string | null;
  readonly importId: string | null;
  /** Version 2 (build-plan.md, 6j): where the row was filed, and who did it as they were at that moment. */
  readonly subsystem?: string | null;
  readonly module?: string | null;
  readonly actorAccount?: string | null;
  readonly actorUnitId?: string | null;
  readonly actorUnitName?: string | null;
  /** Every unit of the actor at that moment, the primary one first; `null` on rows written before version 2. */
  readonly actorUnits?: readonly AuditActorUnit[] | null;
  readonly apiKeyId?: string | null;
  readonly apiKeyName?: string | null;
}

export interface AuditActorUnit {
  readonly id: string;
  readonly name: string;
  readonly primary?: boolean;
}

/** One entry of `GET /api/audit/modules`: `title` is a translation key. */
export interface AuditModule {
  readonly subsystem: string;
  readonly module: string;
  readonly title: string;
}

export interface AuditRetentionRow {
  readonly category: AuditCategory;
  readonly days: number | null;
  readonly updatedById: string | null;
  readonly updatedAt: string | null;
}

/** A day typed as `YYYY-MM-DD` covers that whole local day: `from` its start, `to` its end. */
export function dayBoundary(day: string, end: boolean): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(day)) return undefined;
  const [year, month, date] = day.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const value = end
    ? new Date(year, month - 1, date, 23, 59, 59, 999)
    : new Date(year, month - 1, date);
  return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
}

/** A value hidden because it belongs to an information group the viewer lacks. */
export function hiddenGroup(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || !('hidden' in value))
    return undefined;
  return typeof value.hidden === 'string' ? value.hidden : undefined;
}

export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return JSON.stringify(value);
}

/** The subsystem of the System settings modules (server/audit/modules.ts). */
export const SETTINGS_SUBSYSTEM = 'settings';

/**
 * The action codes the server writes, by the module it files them under (server/audit/modules.ts `classifyAudit`), for
 * the "Action" filter: a person picks names, never codes (audit.md, "Thanh phía trên bảng"). Documents share
 * `record.*`; a refusal (`access.denied`) can land in any module. There is no endpoint listing the codes yet, so a new
 * code is added here and named in the locales; `tests/client/app-locale-coverage.test.ts` compares this list with the
 * codes in the server's source.
 */
export const AUDIT_ACTIONS = {
  accounts: [
    'auth.signIn',
    'auth.signOut',
    'auth.passwordChange',
    'auth.passwordReset',
    'auth.passwordSet',
    'auth.sessionRevoke',
    'auth.sessionsRevoke',
    'auth.otherSessionsRevoke',
    'auth.deviceNotMine',
    'apiKey.create',
    'apiKey.update',
    'apiKey.delete',
    'apiKey.permissionAdd',
  ],
  users: [
    'user.create',
    'user.update',
    'user.delete',
    'user.ban',
    'user.unban',
    'user.disable',
    'user.enable',
    // Xác thực (xac-thuc/brief-dung.md): unlock a locked account; send the reset link in the person's place.
    'user.unlock',
    'user.sendResetLink',
    // A person edits their own name and picture (`PATCH /api/me/profile`).
    'user.profileUpdate',
  ],
  permissions: [
    'permission.roleCreate',
    'permission.roleUpdate',
    'permission.roleDelete',
    'permission.assign',
    'permission.unassign',
    'permission.userRoles',
    'permission.orgChange',
    'authorization.create',
    'authorization.update',
    'authorization.delete',
    'authorization.*',
  ],
  organization: [
    'org.unitCreate',
    'org.unitUpdate',
    'org.unitMove',
    'org.unitActivate',
    'org.unitDeactivate',
    'org.unitDelete',
    'org.memberAdd',
    'org.memberRemove',
    'org.primarySet',
    'org.memberTransfer',
    'org.memberTransferUndo',
    // Phase 10 (docs/design/assignment.md): a unit's "Nhận việc".
    'org.intake',
  ],
  // Phase 12: an Excel export of the trail itself.
  audit: ['audit.retentionUpdate', 'audit.purge', 'audit.export'],
  // Phase 12 (.agents/rules/import-export.md): System settings › Nhập và xuất Excel.
  excel: ['excel.settingsUpdate'],
  // System settings › Phân hệ và tính năng.
  features: ['features.update', 'features.companyTypeUpdate'],
  // System settings › Mẫu in (.agents/rules/print.md).
  print: [
    'print.templateUpload',
    'print.templateRevision',
    'print.templateUpdate',
    'print.templateDefault',
    'print.templateActive',
    'print.templateDelete',
    'print.settingsUpdate',
  ],
  accounting: [
    'accounting.companyUpdate',
    'accounting.settingsUpdate',
    'accounting.chartLoad',
    'accounting.aiReportRead',
    'accounting.noteText',
    'accounting.noteCell',
    'accounting.noteFinalize',
    'accounting.noteReopen',
    'accounting.accountMerge',
    'accounting.reconcile',
    'accounting.unreconcile',
    'accounting.invoiceHold',
    'accounting.invoiceRelease',
  ],
  numbering: [
    'numbering.seriesCreate',
    'numbering.seriesUpdate',
    'numbering.seriesDelete',
    'numbering.seriesOrder',
    'numbering.counterSet',
    'numbering.settingsUpdate',
  ],
  // Phase 8 (docs/design/process.md): System settings › Document process.
  // Phase 9 (docs/design/approval.md): approval flows and delegations, under the same module.
  process: [
    'process.parametersUpdate',
    'process.runRetry',
    'approval.flowCreate',
    'approval.flowUpdate',
    'approval.flowOrder',
    'approval.flowDelete',
    'approval.delegationCreate',
    'approval.delegationCancel',
    // Phase 10: Quy trình › Phân việc.
    'work.stepUpdate',
  ],
  documents: [
    'record.create',
    'record.update',
    'record.delete',
    'record.cancel',
    'record.transition',
    'record.changeOwner',
    // An email with the record's file sent to someone outside (báo giá, yêu cầu báo giá).
    'record.emailSent',
    'record.view',
    'record.export',
    // Phase 12: an Excel export, import and its undo, filed under the document type or catalog.
    'excel.export',
    'excel.import',
    'excel.importUndo',
    // A print of a record, filed under the document type (.agents/rules/print.md).
    'print.render',
    // Phase 11 (docs/design/record-page.md): comments on the record page.
    'record.comment',
    'record.commentEdit',
    'record.commentDelete',
    // Assign To (docs/design/assign-to.md): a record given to a person, completed, taken back.
    'record.assign',
    'record.assignClose',
    'record.assignCancel',
    // Phase 11: the record's attachments (server/documents/attachments.ts).
    'record.attach',
    'record.detach',
    // The picture of an item (server/documents/attachments.ts).
    'record.image',
    // Phase 9: what approvers do on a document, and what the deadline sweep does for them.
    'approval.approve',
    'approval.reject',
    'approval.consult',
    'approval.answer',
    'approval.addAfter',
    'approval.addWith',
    'approval.transfer',
    'approval.comment',
    'approval.remind',
    'approval.escalate',
    'approval.overdue',
    'approval.delegate',
    'approval.lockTransfer',
    'approval.selfConfirm',
    // Phase 10 (docs/design/assignment.md): each move of a work item, on its source document.
    'work.create',
    'work.dispatch',
    'work.selfAssign',
    'work.claim',
    'work.return',
    'work.takeBack',
    'work.split',
    'work.done',
    'work.cancel',
    'work.reopen',
    'work.overdue',
    'work.escalate',
    'work.requeue',
  ],
} as const satisfies Record<string, readonly string[]>;

/** A refusal, filed under the module of the route or document it was refused on. */
export const DENIED_ACTION = 'access.denied';

/** Every code the "Action" filter knows. */
export function allAuditActions(): string[] {
  return [...Object.values(AUDIT_ACTIONS).flat(), DENIED_ACTION];
}

/** The codes the "Action" filter offers under the chosen subsystem or module; all of them when neither is chosen. */
export function auditActionsFor(scope: AuditScope): string[] {
  const settings = (module: string): readonly string[] =>
    (AUDIT_ACTIONS as Record<string, readonly string[]>)[module] ?? [];
  let codes: readonly string[];
  if (scope.module)
    codes = scope.module.startsWith('doc.')
      ? AUDIT_ACTIONS.documents
      : settings(scope.module);
  else if (scope.subsystem)
    codes =
      scope.subsystem === SETTINGS_SUBSYSTEM
        ? Object.entries(AUDIT_ACTIONS)
            .filter(([key]) => key !== 'documents')
            .flatMap(([, list]) => list)
        : AUDIT_ACTIONS.documents;
  else return allAuditActions();
  return [...codes, DENIED_ACTION];
}

/** Column ids that are also the server's sort keys (`AUDIT_SORTS` in server/audit/service.ts). */
export const AUDIT_SORTS = [
  'time',
  'actor',
  'module',
  'action',
  'object',
  'result',
  'ip',
  'device',
  'source',
  'unit',
  'category',
] as const;
export type AuditSort = (typeof AUDIT_SORTS)[number];

export const AUDIT_PAGE_SIZES = [20, 50, 100] as const;
export const AUDIT_DEFAULT_PAGE_SIZE = 50;

/** Filters that come from the detail drawer's links, not from the toolbar: each shows as a removable chip. */
export const AUDIT_LINK_FILTERS = [
  'sessionId',
  'objectType',
  'objectId',
  'actorId',
] as const;
export type AuditLinkFilter = (typeof AUDIT_LINK_FILTERS)[number];

export interface AuditScope {
  readonly subsystem?: string;
  readonly module?: string;
}

/** Where the list is: the page number shown, and the cursor that reads it. */
export interface AuditPosition {
  readonly page: number;
  readonly cursor?: string;
  readonly direction?: 'next' | 'prev' | 'last';
}

/**
 * Everything of the list that the URL holds besides the advanced filter's `filter` and `q`. The cursor counts only
 * with a `page`: whatever drops `page`, such as a new filter or search, goes back to the first page, and the stale
 * cursor is never sent under the new filter.
 */
export interface AuditListState {
  readonly scope: AuditScope;
  readonly links: Partial<Record<AuditLinkFilter, string>>;
  readonly sort?: { readonly id: AuditSort; readonly desc: boolean };
  readonly pageSize: number;
  readonly position: AuditPosition;
}

export function readAuditListState(params: URLSearchParams): AuditListState {
  const text = (key: string) => params.get(key)?.trim() || undefined;
  const sort = text('sort');
  const order = text('order');
  const size = Number(params.get('pageSize'));
  const page = Number(params.get('page'));
  const direction = text('direction');
  const onPage = Number.isSafeInteger(page) && page > 1;
  const module = text('module');
  return {
    // A module belongs to one subsystem, so a module wins over a subsystem left on the URL.
    scope: module ? { module } : { subsystem: text('subsystem') },
    links: Object.fromEntries(
      AUDIT_LINK_FILTERS.flatMap((key) => {
        const value = text(key);
        return value ? [[key, value]] : [];
      }),
    ),
    sort:
      AUDIT_SORTS.includes(sort as AuditSort) &&
      (order === 'asc' || order === 'desc')
        ? { id: sort as AuditSort, desc: order === 'desc' }
        : undefined,
    pageSize: (AUDIT_PAGE_SIZES as readonly number[]).includes(size)
      ? size
      : AUDIT_DEFAULT_PAGE_SIZE,
    position:
      onPage && direction === 'last'
        ? { page, direction: 'last' }
        : onPage &&
            (direction === 'next' || direction === 'prev') &&
            text('cursor')
          ? { page, cursor: text('cursor'), direction }
          : { page: 1 },
  };
}

/** The URL keys of the list's position; every other change of the list removes them. */
export const AUDIT_POSITION_KEYS = ['page', 'cursor', 'direction'] as const;

/** The audit query of the advanced filter's conditions, already turned into the server's form by `toServerConditions`. */
export interface AuditConditionQuery {
  readonly from?: string;
  readonly to?: string;
  readonly lists: Partial<
    Record<
      'actorIds' | 'unitIds' | 'actions' | 'categories' | 'results' | 'sources',
      string[]
    >
  >;
  readonly unitDescendants?: boolean;
  readonly ip?: string;
}

/** The condition fields of the audit list and the query parameter each one fills. */
export const AUDIT_CONDITION_FIELDS = {
  occurredAt: 'range',
  actorIds: 'actorIds',
  unitIds: 'unitIds',
  actions: 'actions',
  categories: 'categories',
  result: 'results',
  source: 'sources',
  ip: 'ip',
} as const;

/**
 * The server's conditions as audit query parameters. Several conditions on one field must all hold: lists intersect
 * and ranges narrow, as the documents API would combine them.
 */
export function auditConditionQuery(
  conditions: readonly {
    readonly field: string;
    readonly op: string;
    readonly value?: unknown;
    readonly descendants?: boolean;
  }[],
): AuditConditionQuery {
  let from: string | undefined;
  let to: string | undefined;
  const lists: Record<string, string[]> = {};
  let unitDescendants: boolean | undefined;
  const single: Record<string, string> = {};
  for (const condition of conditions) {
    const target =
      AUDIT_CONDITION_FIELDS[
        condition.field as keyof typeof AUDIT_CONDITION_FIELDS
      ];
    if (!target) continue;
    const value = condition.value;
    if (target === 'range') {
      if (typeof value !== 'string') continue;
      if (condition.op === 'gte' && (!from || value > from)) from = value;
      if (condition.op === 'lte' && (!to || value < to)) to = value;
      continue;
    }
    const values = Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : typeof value === 'string'
        ? [value]
        : [];
    if (target === 'ip') {
      if (values[0]) single[target] = values[0];
      continue;
    }
    lists[target] = lists[target]
      ? lists[target].filter((item) => values.includes(item))
      : values;
    if (target === 'unitIds' && condition.descendants === false)
      unitDescendants = false;
  }
  return {
    from,
    to,
    lists,
    unitDescendants,
    ip: single.ip,
  };
}

/** `GET /api/audit/events` for the list's state, conditions and search. */
export function eventsQuery(
  state: AuditListState,
  conditions: AuditConditionQuery,
  q: string,
  hideRoutine = false,
): URLSearchParams {
  const query = new URLSearchParams({ pageSize: String(state.pageSize) });
  if (hideRoutine) query.set('hideRoutine', 'true');
  if (state.scope.module) query.set('module', state.scope.module);
  else if (state.scope.subsystem) query.set('subsystem', state.scope.subsystem);
  for (const [key, value] of Object.entries(state.links))
    if (value) query.set(key, value);
  if (q) query.set('q', q);
  if (conditions.from) query.set('from', conditions.from);
  if (conditions.to) query.set('to', conditions.to);
  for (const [key, values] of Object.entries(conditions.lists))
    // An intersection that came out empty is sent empty, which the server reads as "matches nothing".
    query.set(key, values.join(','));
  if (conditions.unitDescendants === false && conditions.lists.unitIds)
    query.set('unitDescendants', 'false');
  if (conditions.ip) query.set('ip', conditions.ip);
  if (state.sort) {
    query.set('sort', state.sort.id);
    query.set('order', state.sort.desc ? 'desc' : 'asc');
  }
  const { cursor, direction } = state.position;
  if (direction === 'last') query.set('direction', 'last');
  else if (cursor && direction) {
    query.set('cursor', cursor);
    query.set('direction', direction);
  }
  return query;
}
