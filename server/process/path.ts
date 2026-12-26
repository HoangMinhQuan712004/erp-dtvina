/**
 * The road of a document, before and after it is sent (approval.md, "Đường đi của chứng từ"): which approval steps it
 * takes, who decides them, and which departments get work from it afterwards. The steps come from `prepareSubmit`
 * itself, the very computation Gửi duyệt runs, so what is shown is what happens; nothing here decides anything.
 */
import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import type { DatabaseManager } from '@nocobase/db';
import type { FlowGraph } from '@erp2/approval-graph';

import type { ApprovalService, PlanReport } from '../approval/service.js';
import { describeSources } from '../assignment/describe.js';
import type { AssignmentService, WorkItem } from '../assignment/service.js';
import { documentsBelow, type ItemFacts } from '../assignment/steps.js';
import { readReceivers, roleQueue } from '../assignment/receivers.js';
import { AUDIT_TABLE } from '../audit/service.js';
import type { DocumentRegistry, DocumentType } from '../documents/registry.js';
import {
  DocumentError,
  type DocumentCaller,
  type DocumentService,
} from '../documents/service.js';
import type { OrganizationService } from '../organization/service.js';
import {
  dispatchersOf,
  intakeOf,
  primaryUnitOf,
  type OrgSnapshot,
} from '../organization/tree.js';

type Values = Record<string, unknown>;

export interface PathDependencies {
  readonly database: DatabaseManager;
  readonly registry: DocumentRegistry;
  readonly documents: DocumentService;
  readonly approval: ApprovalService;
  readonly work: AssignmentService;
  readonly organization: OrganizationService;
  readonly users?: UserAdministrationService;
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

/** The header fields of a type the caller's roles hide (their group is "Ẩn"), so their values never leave here. */
async function hiddenFields(
  deps: PathDependencies,
  caller: DocumentCaller,
  type: DocumentType,
): Promise<ReadonlySet<string>> {
  if (!type.fieldGroups.length) return new Set();
  const levels = await deps.documents.groupLevels(caller, type);
  return new Set(
    [...type.groupOf]
      .filter(([, group]) => levels.get(group) === 'hidden')
      .map(([field]) => field),
  );
}

/** The diagram with what the units its conditions compare with are called. */
function named(
  graph: FlowGraph | null,
  units: ReadonlyMap<string, { readonly title: string }>,
): (FlowGraph & { readonly names: Record<string, string> }) | null {
  if (!graph) return null;
  const names: Record<string, string> = {};
  for (const node of graph.nodes) {
    if (node.kind !== 'condition') continue;
    for (const branch of node.branches)
      for (const item of branch.when ?? [])
        for (const value of [item.value].flat()) {
          const unit = typeof value === 'string' ? units.get(value) : undefined;
          if (unit) names[value as string] = unit.title;
        }
  }
  return { ...graph, names };
}

/** A diagram without the figures of the hidden fields: their bounds, compared values and branch names. */
function redact(
  graph: FlowGraph | null,
  hidden: ReadonlySet<string>,
): FlowGraph | null {
  if (!graph || !hidden.size) return graph;
  return {
    ...graph,
    nodes: graph.nodes.map((node) => {
      if (node.kind !== 'condition') return node;
      const secret =
        node.rule.kind === 'ranges'
          ? hidden.has(node.rule.field)
          : node.branches.some((branch) =>
              branch.when?.some((item) => hidden.has(item.field)),
            );
      if (!secret) return node;
      return {
        ...node,
        rule:
          node.rule.kind === 'ranges'
            ? { ...node.rule, bounds: [] }
            : node.rule,
        branches: node.branches.map(({ label: _label, ...branch }) => ({
          ...branch,
          ...(branch.when
            ? {
                when: branch.when.map((item) =>
                  hidden.has(item.field)
                    ? { field: item.field, op: item.op }
                    : item,
                ),
              }
            : {}),
        })),
      };
    }),
  };
}

function redactRoute<R extends { readonly values?: Values }>(
  route: R | null | undefined,
  hidden: ReadonlySet<string>,
): R | null {
  if (!route) return null;
  if (!route.values) return route;
  return {
    ...route,
    values: Object.fromEntries(
      Object.entries(route.values).filter(([field]) => !hidden.has(field)),
    ),
  };
}

/** Names, and the unit each person is in ("Trưởng phòng Mua hàng" is the screen's to word). */
async function people(
  deps: PathDependencies,
  snapshot: OrgSnapshot,
  ids: readonly (string | null | undefined)[],
) {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  const names = new Map<string, string>();
  for (let at = 0; at < wanted.length && deps.users; at += 100) {
    const page = await deps.users.list({
      userIds: wanted.slice(at, at + 100),
      pageSize: 100,
      kind: 'all',
    });
    for (const user of page.items) names.set(user.id, user.name);
  }
  return (id: string | null | undefined) => {
    if (!id) return null;
    const rows = snapshot.membershipsOf.get(id) ?? [];
    const unitId =
      [...snapshot.units.values()].find((unit) => unit.headId === id)?.id ??
      rows[0]?.unitId;
    const unit = unitId ? snapshot.units.get(unitId) : undefined;
    return {
      id,
      name: names.get(id) ?? null,
      unit: unit
        ? { id: unit.id, title: unit.title, head: unit.headId === id }
        : null,
    };
  };
}

/** The steps that make work, each with the role that receives it (assignment.md, "Nhận việc theo module"). */
async function downstream(
  deps: PathDependencies,
  snapshot: OrgSnapshot,
  typeKey: string,
  record: Values | null,
  sourceId: string | null,
  deeper: boolean,
  /** The goods of a paper being typed: only the steps they give work to are named. */
  goods?: ItemFacts,
): Promise<Record<string, unknown>[]> {
  // A step nobody has set is on; only one switched off in Quy trình is not.
  const steps = (await deps.work.steps(typeKey)).filter(
    (step) => step.enabled || !step.version,
  );
  if (!steps.length) return [];
  const receivers = await readReceivers(deps.database.connection());
  // The receiving roles stand in this one as units of their own.
  const queues = await deps.work.snapshot();
  const declared = new Map(
    deps.work.declaredSteps(typeKey).map((step) => [step.id, step]),
  );
  const result: Record<string, unknown>[] = [];
  for (const step of steps) {
    const own = declared.get(step.id);
    if (record && own?.may && !own.may(record)) continue;
    if (goods && !sourceId && !(own?.applies?.(goods) ?? goods.any)) continue;
    // A saved document says exactly whether there is anything to do.
    if (sourceId) {
      const measure = (await deps.work.measure(step.id, [sourceId])).get(
        sourceId,
      );
      if (!measure || measure.left <= 0) continue;
    }
    const receiver = receivers.find((item) => item.docType === step.targetType);
    // With no receiving role the step makes no work, so there is nothing to show.
    if (!receiver) continue;
    const unitId = roleQueue(receiver.roleKey);
    const dispatchers = dispatchersOf(queues, unitId);
    const person = await people(deps, snapshot, [
      receiver.assigneeId,
      ...dispatchers,
    ]);
    result.push({
      stepId: step.id,
      title: step.title,
      target: {
        type: step.targetType,
        typeTitle: deps.registry.get(step.targetType)?.title ?? step.targetType,
      },
      unit: {
        id: unitId,
        title: queues.units.get(unitId)?.title ?? receiver.roleKey,
      },
      targetRule: 'fixed',
      mode: receiver.mode,
      assignee: receiver.mode === 'direct' ? person(receiver.assigneeId) : null,
      dispatchers: dispatchers.map((id) => person(id)),
      dispatchDueHours: step.dispatchDueHours,
      workDueHours: step.workDueHours,
      next: deeper
        ? await downstream(deps, snapshot, step.targetType, null, null, false)
        : [],
    });
  }
  return result;
}

export interface PreviewInput {
  readonly type: string;
  readonly id?: string;
  readonly values?: Values;
  /** The goods on the lines being typed; absent for a paper without lines. */
  readonly items?: readonly string[];
}

/** "Gửi đi sẽ qua ai": the path of the document being typed. The caller must be able to create or send it. */
export async function previewPath(
  deps: PathDependencies,
  caller: DocumentCaller,
  input: PreviewInput,
) {
  const type = deps.documents.type(input.type);
  if (type.kind !== 'document')
    throw new DocumentError(
      'DOC_TYPE_NOT_FOUND',
      `${input.type} is no document.`,
    );
  const allowed = input.id
    ? (await deps.documents.canAct(caller, type, input.id, 'submit')) ||
      (await deps.documents.canAct(caller, type, input.id, 'update'))
    : (await deps.documents.roleScope(caller, type, 'create')) !== false;
  if (!allowed)
    throw new DocumentError('ACTION_DENIED', `You may not send ${type.key}.`);
  const snapshot = await deps.organization.snapshot();
  const stored = input.id
    ? await deps.database
        .connection()
        .query.selectFrom(type.collection)
        .selectAll()
        .where('id', '=', input.id)
        .executeTakeFirst<Values>()
    : {
        ownerId: caller.userId,
        unitId: primaryUnitOf(snapshot, caller.userId) ?? null,
      };
  const hidden = await hiddenFields(deps, caller, type);
  const typed = Object.fromEntries(
    Object.entries(input.values ?? {}).filter(
      ([field]) =>
        (field in type.fields || field === 'unitId') && !hidden.has(field),
    ),
  );
  const record: Values = { ...stored, ...typed, id: input.id ?? '' };
  const report: PlanReport = { problems: [] };
  const plan = await deps.approval.prepareSubmit({
    type: type.key,
    record,
    userId: caller.userId,
    report,
  });
  const approval = plan.approval;
  const levels = approval?.levels ?? [];
  const members = levels.flatMap((level) =>
    level.groups.flatMap((group) => group.members),
  );
  const delegates = await deps.approval.delegatesNow(
    type.key,
    members,
    caller.userId,
  );
  // The road starts at the maker of the document, whoever sends it.
  const maker = approval?.submitterId ?? caller.userId;
  const person = await people(deps, snapshot, [
    caller.userId,
    maker,
    ...members,
    ...[...delegates.values()].map((item) => item.userId),
  ]);
  const graph = approval
    ? ((await deps.approval.versionGraphs([approval.flow.versionId])).get(
        approval.flow.versionId,
      ) ?? null)
    : null;
  // The unit a head-based step looked in, so the screen can say which one has no head.
  const unit = text(record.unitId);
  const missing = unit ? snapshot.units.get(unit) : undefined;
  const steps = levels.map((level) => {
    const problem = report.problems.find((item) => item.level === level.index);
    return {
      index: level.index,
      node: level.node ?? null,
      title: level.title,
      after: level.after ?? (level.index === 0 ? [] : [level.index - 1]),
      status: problem
        ? 'error'
        : level.status === 'skipped'
          ? 'skipped'
          : 'waiting',
      reason: level.skipReason ?? null,
      error: problem
        ? {
            code: problem.code,
            message: problem.message,
            unit:
              missing && !missing.headId
                ? { id: missing.id, title: missing.title }
                : null,
          }
        : null,
      groups: level.groups.map((group) => ({
        mode: group.mode,
        quorum: group.quorum ?? null,
        members: group.members.map((id) => {
          const delegate = delegates.get(id);
          return {
            ...person(id)!,
            delegate: delegate
              ? { ...person(delegate.userId)!, until: delegate.until }
              : null,
          };
        }),
      })),
      dueAfterHours: level.dueAfterHours,
      returnTo: level.returnTo,
      resubmit: level.resubmit,
    };
  });
  const after = await downstream(
    deps,
    snapshot,
    type.key,
    record,
    input.id ?? null,
    true,
    input.items && !input.id
      ? await deps.work.itemFacts(input.items)
      : undefined,
  );
  const fields = new Set(await deps.approval.flowFields(type.key));
  return {
    /** A translation key or the words themselves, as `typeTitle` elsewhere. */
    typeTitle: type.title,
    submitter: person(maker),
    /** Null when the type has no flow: Gửi duyệt approves at once. */
    approval: approval
      ? {
          flow: approval.flow,
          target: plan.target,
          steps,
          graph: named(redact(graph, hidden), snapshot.units),
          route: redactRoute(approval.route, hidden),
        }
      : null,
    /** Whether Gửi duyệt would be refused as things are. */
    blocked: report.problems.length > 0,
    problems: report.problems.map(({ code, message, node }) => ({
      code,
      message,
      node,
    })),
    downstream: after,
    /** Ask again when one of these header fields changes. */
    fields: [...fields],
  };
}

/** The road of a saved document: every round with its diagram, and the work it sent on, down to each person. */
export async function documentPath(
  deps: PathDependencies,
  caller: DocumentCaller,
  typeKey: string,
  id: string,
) {
  const type = deps.documents.type(typeKey);
  // Whoever may open the document may read its road.
  await deps.documents.get(caller, typeKey, id);
  if (type.kind !== 'document')
    throw new DocumentError('DOC_TYPE_NOT_FOUND', `${typeKey} is no document.`);
  const connection = deps.database.connection();
  const snapshot = await deps.work.snapshot();
  const record = await connection.query
    .selectFrom(type.collection)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Values>();
  const hidden = await hiddenFields(deps, caller, type);
  const notes = await deps.approval.roundNotes(typeKey, id);
  const rounds = await deps.approval.documentProgress(typeKey, id);
  const graphs = await deps.approval.versionGraphs(
    notes.map((note) => note.versionId),
  );
  const items = await deps.work.ofSource(typeKey, id);
  const summaries = await describeSources(deps, caller, items);
  const events = items.length
    ? await connection.query
        .selectFrom(AUDIT_TABLE)
        .selectAll()
        .where('objectType', '=', typeKey)
        .where('objectId', '=', id)
        .where('action', 'like', 'work.%')
        .orderBy('occurredAt')
        .execute<Record<string, unknown>>()
    : [];
  const person = await people(deps, snapshot, [
    ...notes.map((note) => note.returned?.byId),
    ...items.flatMap((item) => [item.assigneeId, item.assignedById]),
    ...events.map((event) => text(event.actorId)),
  ]);
  const secretLines = new Set<string>();
  // A line's prices share the header's group (documents.md, "Nhóm thông tin").
  if (hidden.size)
    for (const table of type.lines)
      for (const [field, definition] of Object.entries(table.fields))
        if (definition.type === 'decimal' && /rate|amount|price/iu.test(field))
          secretLines.add(field);
  const work = await workOf(deps, caller, typeKey, id, items);
  // An approved paper with no work yet names only the steps its goods give work to (#277: services get no receipt).
  const goodsIds: string[] = [];
  if (!items.length)
    for (const table of type.lines)
      if ('itemCode' in table.fields) {
        const lines = await connection.query
          .selectFrom(table.collection)
          .select(['itemCode'])
          .where('documentId', '=', id)
          .execute<{ itemCode: string | null }>();
        goodsIds.push(...lines.flatMap((line) => line.itemCode ?? []));
      }
  const goods = goodsIds.length
    ? await deps.work.itemFacts(goodsIds)
    : undefined;
  return {
    rounds: rounds.map((round) => {
      const note = notes.find((item) => item.runId === round.runId);
      const graph = note ? (graphs.get(note.versionId) ?? null) : null;
      return {
        ...round,
        route: redactRoute(round.route as { values?: Values } | null, hidden),
        graph: named(redact(graph, hidden), snapshot.units),
        message: note?.message ?? null,
        returned: note?.returned
          ? { ...note.returned, by: person(note.returned.byId) }
          : null,
        changes: note?.changes
          ? {
              matched: note.changes.matched,
              fields: note.changes.fields.filter(
                (change) => !hidden.has(change.field),
              ),
              lines: note.changes.lines.map((line) => ({
                ...line,
                fields: line.fields.filter(
                  (change) => !secretLines.has(change.field),
                ),
              })),
            }
          : null,
      };
    }),
    work: items.map((item: WorkItem) => ({
      id: item.id,
      stepId: item.stepId,
      title:
        deps.work.declaredSteps(typeKey).find((step) => step.id === item.stepId)
          ?.title ?? null,
      status: item.status,
      target: {
        type: item.targetType,
        typeTitle: deps.registry.get(item.targetType)?.title ?? item.targetType,
      },
      unit: item.holderUnitId
        ? {
            id: item.holderUnitId,
            title:
              snapshot.units.get(item.holderUnitId)?.title ?? item.holderUnitId,
            mode: snapshot.units.has(item.holderUnitId)
              ? intakeOf(snapshot, item.holderUnitId).mode
              : null,
          }
        : null,
      assignee: person(item.assigneeId),
      assignedBy: person(item.assignedById),
      arrivedAt: item.arrivedAt.toISOString(),
      assignedAt: item.assignedAt?.toISOString() ?? null,
      dueAt: item.dueAt?.toISOString() ?? null,
      doneAt: item.doneAt?.toISOString() ?? null,
      cancelledAt: item.cancelledAt?.toISOString() ?? null,
      note: item.note,
      summary: summaries.get(item.id) ?? null,
      documents: work.get(item.id) ?? [],
      next: [] as Record<string, unknown>[],
    })),
    /** The steps that follow each kind of work, for "bước sau". */
    next: await Promise.all(
      [...new Set(items.map((item) => item.targetType))].map(
        async (target) => ({
          type: target,
          steps: await downstream(deps, snapshot, target, null, null, false),
        }),
      ),
    ),
    /** What happened to the work, oldest first; a null person is the system ("Máy tự gửi"). */
    events: events.map((event) => ({
      at: new Date(event.occurredAt as string).toISOString(),
      action: String(event.action),
      by: person(text(event.actorId)),
    })),
    /** What is still to come when the document has no work yet. */
    pending: items.length
      ? await waitingSteps(deps, snapshot, typeKey, id, record, items)
      : await downstream(
          deps,
          snapshot,
          typeKey,
          record ?? null,
          record?.status === 'draft' || record?.status === 'review' ? id : null,
          true,
          goods,
        ),
  };
}

/** Beside work already made: the steps that wait for something before they make theirs (goods in after material out). */
async function waitingSteps(
  deps: PathDependencies,
  snapshot: OrgSnapshot,
  typeKey: string,
  id: string,
  record: Values | undefined,
  items: readonly WorkItem[],
): Promise<Record<string, unknown>[]> {
  if (!['approved', 'active', 'paused'].includes(String(record?.status)))
    return [];
  const made = new Set(items.map((item) => item.stepId));
  const waiting = new Set(
    deps.work
      .declaredSteps(typeKey)
      .filter((step) => step.ready && !made.has(step.id))
      .map((step) => step.id),
  );
  if (!waiting.size) return [];
  return (
    await downstream(deps, snapshot, typeKey, record ?? null, id, false)
  ).filter((step) => waiting.has(String(step.stepId)));
}

/** The documents below each item's source of the kind it asks for; one the caller may not open keeps no number. */
async function workOf(
  deps: PathDependencies,
  caller: DocumentCaller,
  typeKey: string,
  id: string,
  items: readonly WorkItem[],
) {
  const result = new Map<string, Record<string, unknown>[]>();
  const connection = deps.database.connection();
  for (const target of new Set(items.map((item) => item.targetType))) {
    const below =
      (
        await documentsBelow(connection, deps.registry, typeKey, [id], target)
      ).get(id) ?? [];
    const visible = await deps.documents.viewable(
      caller,
      target,
      below.map((doc) => doc.id),
    );
    for (const item of items.filter((own) => own.targetType === target))
      result.set(
        item.id,
        below.map((doc) =>
          visible.has(doc.id)
            ? { ...doc }
            : { type: doc.type, id: null, number: null, status: doc.status },
        ),
      );
  }
  return result;
}
