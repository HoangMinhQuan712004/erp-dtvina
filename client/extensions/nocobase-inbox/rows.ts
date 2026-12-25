/**
 * The rows of the Inbox page (docs/design/inbox-redo.md, direction A): approval tasks, assigned work and in-app
 * messages as one list, with the rules the list follows: which tab and chip show what, the day groups, identical
 * messages merged into one row, search, and the total of a batch. Pure functions; the page reads the data and
 * `use-inbox-data.ts` assembles it.
 */
import type { InboxItem } from '@nocobase/app-plugin-notification-in-app/client/inbox';

import {
  runStatusKey,
  taskStatusKey,
  waitingTitles,
  type SubmittedItem,
  type TaskItem,
} from '#components/approval/model';
import {
  typeLabel,
  typeWord,
  type WorkItem,
} from '#components/assignment/model';
import { searchWords, foldSearchText } from '#lib/search-text';

/**
 * The tabs of the page, left to right: everything, what needs me, what is unread, and what is done. Owner 2026-12-03:
 * "Tất cả" stands first. Which tab opens is decided by the page (what needs me when anything waits), not by this order.
 */
export const INBOX_TABS = ['all', 'todo', 'unread', 'done'] as const;
export type InboxTab = (typeof INBOX_TABS)[number];

/**
 * The chips: a row is an approval (a task, or a notice about one: forwarded, reminder, result), assigned work (a task
 * or a notice of work or of a record handed over by Assign To), a mention in a comment, an Excel notice, an accounting
 * notice (mail, repeats, depreciation, posting queue), a customer's answer to a quotation, any other (system) notice,
 * or (in Done) a round I sent
 * (inbox.md rule 24). The older `?kind=info` meant every notice and now reads as `system`.
 */
export const INBOX_KINDS = [
  'approval',
  'work',
  'mention',
  'reply',
  'excel',
  'accounting',
  'system',
  'sent',
] as const;
export type InboxKind = (typeof INBOX_KINDS)[number];

/** What opens in the drawer for a row. */
export type InboxSelection =
  | { readonly kind: 'task'; readonly id: string }
  | { readonly kind: 'work'; readonly id: string }
  | {
      readonly kind: 'run';
      readonly type: string;
      readonly recordId: string;
      readonly runId: string;
    }
  | { readonly kind: 'item'; readonly id: string };

export interface InboxRow {
  /** Unique in the list: `task:<id>`, `work:<id>`, `run:<id>`, or `item:<first in-app id>`. */
  readonly key: string;
  readonly kind: InboxKind;
  readonly selection: InboxSelection;
  /** The time the row sorts and groups by. */
  readonly at: string;
  readonly title: string;
  readonly sentence: string | null;
  /** An approval waiting on me or work open on me. */
  readonly needsAction: boolean;
  /** Unread: any of its in-app messages is unread. Tasks and work without a message are never unread. */
  readonly unread: boolean;
  /** The in-app messages behind the row (read, unread, delete act on all of them). */
  readonly itemIds: readonly string[];
  /** The same message sent N times, merged. */
  readonly count: number;
  readonly amount: number | null;
  readonly dueAt: string | null;
  readonly overdue: boolean;
  readonly sender: { readonly id: string; readonly name: string | null } | null;
  /** Where the message's own route goes, for a plain notification. */
  readonly link: string | null;
  /**
   * Where the row itself leads when it has a target page of its own (owner 2026-12-04: the record of a row is always
   * one action away): a notice whose route is not the Inbox's and not a file. A row with an `href` is a real link;
   * rows without one open the drawer.
   */
  readonly href: string | null;
  /** The document or record the row is about, so its title can lead to it (tasks, work, rounds I sent). */
  readonly doc: { readonly type: string; readonly id: string } | null;
  /** The status word key of a handled row, such as `approval.taskStatus.approved`. */
  readonly statusKey: string | null;
  /** Set while an approval waits out its undo window: the row already reads approved. */
  readonly decision?: 'approved';
  readonly task?: TaskItem;
  readonly work?: WorkItem;
  readonly run?: SubmittedItem;
  readonly item?: InboxItem;
  /**
   * The notices a merged row stands for, newest first (inbox.md rule 21): the pane lists each of them. Only a row of
   * plain notices has it; `item` is the newest of them.
   */
  readonly members?: readonly InboxItem[];
  /** A notice of an approval's end (`result` of its route): how it ended, and the round it is about. */
  readonly result?: ApprovalResult;
}

/** What an approval's own end notice says: the round and how it ended (`approved`, or `returned` to the submitter). */
export interface ApprovalResult {
  readonly type: string;
  readonly recordId: string;
  readonly runId: string;
  readonly outcome: 'returned' | 'approved' | null;
}

/** What a message's route says it is about: `?approvalTask=<id>`, `?workItem=<id>`. */
export function classifyItem(
  item: InboxItem,
): { readonly kind: 'task' | 'work'; readonly id: string } | null {
  const path = item.target?.type === 'route' ? item.target.path : null;
  if (!path) return null;
  const query = path.split('?')[1];
  if (!query) return null;
  const params = new URLSearchParams(query);
  const task = params.get('approvalTask');
  if (task) return { kind: 'task', id: task };
  const work = params.get('workItem');
  if (work) return { kind: 'work', id: work };
  return null;
}

/** A notice of the record page's comments: `/records/<type>/<id>?comment=<id>` (server/record-page/notify.ts). */
export function isMention(item: InboxItem): boolean {
  const path = itemLink(item);
  return (
    path !== null &&
    /^\/records\/[^/?#]+\/[^/?#]+\?(?:.*&)?comment=/u.test(path)
  );
}

/** The page a notice leads to, or null when it is the Inbox's own, a file, or has no route. */
export function itemHref(item: InboxItem): string | null {
  const path = itemLink(item);
  if (!path || excelTaskOf(item)) return null;
  if (path === '/inbox' || path.startsWith('/inbox?')) return null;
  return path;
}

/**
 * The end of an approval round as a notice names it: `/inbox?kind=approval&approvalItem=run:<type>:<record>:<run>` with
 * `&result=returned|approved` (server/approval/service.ts `runPath`). Notices sent before `result` existed carry only the
 * run, so their outcome is read from the title's first words, which is only ever used to pick the icon: the pane reads
 * the true state of the round when it opens.
 */
export function resultOf(item: InboxItem): ApprovalResult | null {
  const path = itemLink(item);
  const query = path?.split('?')[1];
  if (!query) return null;
  const params = new URLSearchParams(query);
  const parts = (params.get('approvalItem') ?? '').split(':');
  if (parts[0] !== 'run' || !parts[1] || !parts[2] || !parts[3]) return null;
  const named = params.get('result');
  const outcome =
    named === 'returned' || named === 'approved'
      ? named
      : /^(bị trả lại|returned|已退回)/iu.test(item.title)
        ? 'returned'
        : /^(đã duyệt|approved|已审批通过)/iu.test(item.title)
          ? 'approved'
          : null;
  return { type: parts[1], recordId: parts[2], runId: parts[3], outcome };
}

/**
 * Which chip a plain notice belongs to, from its route alone (the notice carries no other mark): an approval's notice
 * names `approvalTask`, `approvalItem` or `approvalView`; a work notice `workItem`, and an Assign To notice is a plain
 * record route (`/records/<type>/<id>`, with no `?comment=` which is a mention); accounting leads under `/accounting/`
 * or `/settings/accounting`. Everything else (the settings' test messages…) is the system's.
 */
export function noticeKind(item: InboxItem): InboxKind {
  if (excelTaskOf(item)) return 'excel';
  if (isMention(item)) return 'mention';
  const path = itemLink(item);
  if (!path) return 'system';
  const [route = '', query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  // A customer answered a quotation, or its letter did not arrive (`server/sales/reply-notify.ts`).
  if (params.has('mail') && /^\/sales\/quotations\/[^/]+$/u.test(route))
    return 'reply';
  if (
    params.has('approvalTask') ||
    params.has('approvalItem') ||
    params.has('approvalView')
  )
    return 'approval';
  if (params.has('workItem') || params.has('workEntry')) return 'work';
  if (/^\/records\/[^/]+(?:\/[^/]+)?\/?$/u.test(route)) return 'work';
  if (
    route.startsWith('/accounting/') ||
    route.startsWith('/settings/accounting')
  )
    return 'accounting';
  return 'system';
}

export function itemLink(item: InboxItem): string | null {
  return item.target?.type === 'route' ? item.target.path : null;
}

/** The excel task a notification is about (`/excel/tasks/<id>`), for the file card. */
export function excelTaskOf(item: InboxItem): string | null {
  const path = itemLink(item);
  const match = path ? /^\/excel\/tasks\/([^/?#]+)/u.exec(path) : null;
  return match ? decodeURIComponent(match[1]) : null;
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * "Đề nghị mua hàng A-2026-00002": the type's title and the number, but never the same code twice. A type whose title
 * is still its key ("A") and a number that starts with it would read "A A-2026-00002" (inbox-redo.md, problem 9).
 */
export function documentTitle(
  type: string,
  typeTitle: string,
  number: string | null,
  t: Translate,
): string {
  const label = typeLabel(type, typeTitle, t);
  const bare = !label || (number !== null && number.startsWith(`${label}-`));
  const parts = [bare ? '' : label, number ?? ''].filter(Boolean);
  return parts.length ? parts.join(' ') : type;
}

export { typeLabel };

export interface RowSources {
  readonly items: readonly InboxItem[];
  readonly tasks: readonly TaskItem[];
  readonly work: readonly WorkItem[];
  readonly handled: readonly TaskItem[];
  readonly doneWork: readonly WorkItem[];
  readonly sent: readonly SubmittedItem[];
  readonly t: Translate;
}

/** The label of a work item: "Lập B từ A-001". */
function workTitle(item: WorkItem, t: Translate): string {
  const parts = {
    target: typeWord(item.target.type, item.target.typeTitle, t),
    source:
      item.source.number ??
      typeWord(item.source.type, item.source.typeTitle, t),
  };
  return t('assignment.make', parts);
}

/**
 * Every row, newest first. A message about a task or work item still waiting folds into that row (it only carries
 * the unread state); a message about one that is gone stays a notification. Identical notifications of one day merge.
 */
export function buildRows(sources: RowSources): InboxRow[] {
  const { items, t } = sources;
  const taskIds = new Set(
    [...sources.tasks, ...sources.handled].map((task) => task.taskId),
  );
  const workIds = new Set(
    [...sources.work, ...sources.doneWork].map((item) => item.id),
  );
  const linked = new Map<string, InboxItem[]>();
  const notices: InboxItem[] = [];
  for (const item of items) {
    const about = classifyItem(item);
    const key =
      about?.kind === 'task' && taskIds.has(about.id)
        ? `task:${about.id}`
        : about?.kind === 'work' && workIds.has(about.id)
          ? `work:${about.id}`
          : null;
    if (key) linked.set(key, [...(linked.get(key) ?? []), item]);
    else notices.push(item);
  }
  const rows: InboxRow[] = [];
  const messagesOf = (key: string): readonly InboxItem[] =>
    linked.get(key) ?? [];
  const taskRow = (task: TaskItem, handled: boolean): InboxRow => {
    const key = `task:${task.taskId}`;
    const messages = messagesOf(key);
    return {
      key,
      kind: 'approval',
      selection: { kind: 'task', id: task.taskId },
      at: handled ? (task.decidedAt ?? task.createdAt) : task.createdAt,
      // "… waits for you" needs the party under it to say which one; without one the number stays the name.
      title:
        !handled && task.status === 'pending' && task.party
          ? t('inboxPage.drawer.waitsForYou', {
              // The paper's number in the line itself, so two of the same kind read apart.
              type: [
                t(task.typeTitle, { defaultValue: task.typeTitle }),
                task.number,
              ]
                .filter(Boolean)
                .join(' '),
            })
          : documentTitle(task.type, task.typeTitle, task.number, t),
      sentence:
        !handled && task.status === 'pending' && task.party
          ? task.party
          : task.submitter?.name
            ? t('inboxPage.row.sentBy', { name: task.submitter.name })
            : (task.level?.title ?? null),
      needsAction: !handled && task.status === 'pending',
      unread: messages.some((message) => !message.readAt),
      itemIds: messages.map((message) => message.id),
      count: 1,
      amount: task.amount ?? null,
      dueAt: task.dueAt,
      overdue: !handled && task.overdue,
      sender: task.submitter,
      link: null,
      href: null,
      doc: { type: task.type, id: task.recordId },
      // Refusing sends the document back unless its step ends it: the row says the word the button said, and that
      // it is what this person did, not where the document stands.
      statusKey: !handled
        ? null
        : task.status === 'rejected' && task.level?.returnTo !== 'end'
          ? 'approval.taskStatus.youReturned'
          : task.status === 'approved'
            ? 'approval.taskStatus.youApproved'
            : taskStatusKey(task.status),
      task,
    };
  };
  for (const task of sources.tasks) rows.push(taskRow(task, false));
  for (const task of sources.handled) rows.push(taskRow(task, true));
  const workRow = (item: WorkItem, done: boolean): InboxRow => {
    const key = `work:${item.id}`;
    const messages = messagesOf(key);
    return {
      key,
      kind: 'work',
      selection: { kind: 'work', id: item.id },
      at: done
        ? (item.doneAt ?? item.cancelledAt ?? item.updatedAt)
        : (item.assignedAt ?? item.arrivedAt),
      title: workTitle(item, t),
      sentence: item.unit?.title
        ? t('inboxPage.row.assignedTo', { unit: item.unit.title })
        : null,
      needsAction:
        !done && (item.status === 'assigned' || item.status === 'queued'),
      unread: messages.some((message) => !message.readAt),
      itemIds: messages.map((message) => message.id),
      count: 1,
      amount: null,
      dueAt: item.dueAt,
      overdue: !done && item.overdue,
      sender: null,
      link: null,
      href: null,
      doc: { type: item.source.type, id: item.source.id },
      statusKey: done ? `assignment.status.${item.status}` : null,
      work: item,
    };
  };
  for (const item of sources.work) rows.push(workRow(item, false));
  for (const item of sources.doneWork) rows.push(workRow(item, true));
  for (const run of sources.sent)
    rows.push({
      key: `run:${run.runId}`,
      kind: 'sent',
      selection: {
        kind: 'run',
        type: run.type,
        recordId: run.recordId,
        runId: run.runId,
      },
      at: run.submittedAt,
      title: documentTitle(run.type, run.typeTitle, run.number, t),
      // A Song song has several steps waiting: "A và B", or "3 bước song song" past two (design 7).
      sentence:
        run.status !== 'running'
          ? null
          : run.active && run.active.length > 1
            ? t('luotChay.waitingOn', {
                steps: waitingTitles(run.active, t),
              })
            : (run.level?.title ?? null),
      needsAction: false,
      unread: false,
      itemIds: [],
      count: 1,
      amount: null,
      dueAt: null,
      overdue: false,
      sender: null,
      link: null,
      href: null,
      doc: { type: run.type, id: run.recordId },
      statusKey: runStatusKey(run.status),
      run,
    });
  // Identical notices of one day, one row (inbox.md rule 21): the same kind, the same title and the same source, even
  // when each carries its own file. Messages about a task or work item that is gone keep their own.
  const grouped = new Map<string, InboxItem[]>();
  for (const item of notices) {
    const group = mergeKey(item);
    grouped.set(group, [...(grouped.get(group) ?? []), item]);
  }
  const merged = new Map<string, InboxRow>();
  for (const [group, members] of grouped) {
    const sorted = [...members].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    const item = sorted[0];
    const about = classifyItem(item);
    const link = itemLink(item);
    const result = resultOf(item);
    merged.set(group, {
      key: `item:${item.id}`,
      kind: noticeKind(item),
      selection: about
        ? { kind: about.kind, id: about.id }
        : { kind: 'item', id: item.id },
      at: item.createdAt,
      title: item.title,
      sentence: item.body && item.body !== item.title ? item.body : null,
      needsAction: false,
      unread: sorted.some((member) => !member.readAt),
      itemIds: sorted.map((member) => member.id),
      count: sorted.length,
      amount: null,
      dueAt: null,
      overdue: false,
      sender: null,
      link,
      href: about || result ? null : itemHref(item),
      doc: result ? { type: result.type, id: result.recordId } : null,
      statusKey: null,
      item,
      ...(sorted.length > 1 ? { members: sorted } : {}),
      ...(result ? { result } : {}),
    });
  }
  rows.push(...merged.values());
  return rows.sort(
    (a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key),
  );
}

/**
 * What makes two notices one row: the same local day, the same kind and title, and the same source. A file of an export
 * is its own address, so exports merge by title alone; any other notice merges only when it leads to the same place
 * (or, with none, says the same words), so two different comments of one person stay two rows.
 */
export function mergeKey(item: InboxItem): string {
  const day = dayStart(item.createdAt);
  if (excelTaskOf(item)) return `${day}|excel|${item.title}`;
  const link = itemLink(item) ?? '';
  return `${day}|${item.title}|${link}|${link ? '' : item.body}`;
}

/** The local day of a time, as a number that sorts. */
export function dayStart(at: string): number {
  const date = new Date(at);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
}

export interface InboxFilters {
  readonly tab: InboxTab;
  readonly kind: InboxKind | null;
  readonly overdue: boolean;
  readonly q: string;
}

/** Whether `row` is shown by the tab and chips (the search is applied apart, `matchesRow`). */
export function rowInFilters(row: InboxRow, filters: InboxFilters): boolean {
  const handledRow = row.statusKey !== null;
  switch (filters.tab) {
    case 'todo':
      if (!row.needsAction) return false;
      break;
    case 'unread':
      if (!row.unread) return false;
      break;
    case 'done':
      if (!handledRow) return false;
      break;
    case 'all':
      break;
  }
  // "Sent" rounds belong to Done only; no other tab lists them.
  if (row.kind === 'sent' && filters.tab !== 'done') return false;
  // Handled rows are Done's; All lists what is open and the notifications.
  if (filters.tab !== 'done' && handledRow) return false;
  if (filters.kind && row.kind !== filters.kind) return false;
  if (filters.overdue && !row.overdue) return false;
  return true;
}

/** Every word of the query is somewhere in the row's visible words, ignoring case and accents. */
export function matchesRow(row: InboxRow, q: string): boolean {
  const words = searchWords(q);
  if (words.length === 0) return true;
  const text = foldSearchText(
    [
      row.title,
      row.sentence ?? '',
      row.sender?.name ?? '',
      row.task?.number ?? '',
      row.work?.source.number ?? '',
    ].join(' '),
  );
  return words.every((word) => text.includes(word));
}

/**
 * How many rows each chip would show under the tab (and search) of `filters`, ignoring the chip and overdue choice:
 * the number on each chip, so a chip says what it holds before it is pressed.
 */
export function chipCounts(
  rows: readonly InboxRow[],
  filters: InboxFilters,
): {
  readonly byKind: Readonly<Record<InboxKind, number>>;
  readonly overdue: number;
} {
  const byKind: Record<InboxKind, number> = {
    approval: 0,
    work: 0,
    mention: 0,
    reply: 0,
    excel: 0,
    accounting: 0,
    system: 0,
    sent: 0,
  };
  let overdue = 0;
  const base: InboxFilters = { ...filters, kind: null, overdue: false };
  for (const row of rows) {
    if (!rowInFilters(row, base) || !matchesRow(row, filters.q)) continue;
    byKind[row.kind] += 1;
    if (row.overdue) overdue += 1;
  }
  return { byKind, overdue };
}

export function filterRows(
  rows: readonly InboxRow[],
  filters: InboxFilters,
): InboxRow[] {
  return rows.filter(
    (row) => rowInFilters(row, filters) && matchesRow(row, filters.q),
  );
}

export type DayGroupId = 'today' | 'yesterday' | 'earlier';

export interface DayGroup {
  readonly id: string;
  readonly kind: DayGroupId;
  /** The day itself, as a local midnight. */
  readonly day: number;
  readonly rows: readonly InboxRow[];
}

/** Rows (newest first) grouped by day: today, yesterday, then one group per older day. */
export function groupByDay(
  rows: readonly InboxRow[],
  now: number = Date.now(),
): DayGroup[] {
  const today = dayStart(new Date(now).toISOString());
  const yesterday = dayStart(new Date(today - 12 * 3_600_000).toISOString());
  const groups: DayGroup[] = [];
  for (const row of rows) {
    const day = dayStart(row.at);
    const last = groups.at(-1);
    if (last && last.day === day) {
      groups[groups.length - 1] = { ...last, rows: [...last.rows, row] };
      continue;
    }
    groups.push({
      id: String(day),
      kind:
        day === today ? 'today' : day === yesterday ? 'yesterday' : 'earlier',
      day,
      rows: [row],
    });
  }
  return groups;
}

/** The total of the amounts of the selected rows, and how many of them have none. */
export function selectionTotal(rows: readonly InboxRow[]): {
  readonly total: number;
  readonly withAmount: number;
  readonly without: number;
} {
  let total = 0;
  let withAmount = 0;
  for (const row of rows)
    if (row.amount !== null) {
      total += row.amount;
      withAmount += 1;
    }
  return { total, withAmount, without: rows.length - withAmount };
}

/** Whether every row is an approval I can decide at once (the batch Duyệt only offers itself then). */
export function allApprovable(rows: readonly InboxRow[]): boolean {
  return (
    rows.length > 0 &&
    rows.every(
      (row) =>
        row.kind === 'approval' &&
        row.needsAction &&
        row.task?.kind !== 'consult' &&
        row.task?.status === 'pending',
    )
  );
}

/** The row after `key` in `rows` by `step`, clamped; the first row when `key` is not among them. */
export function neighbour(
  rows: readonly InboxRow[],
  key: string | null,
  step: number,
): InboxRow | null {
  if (rows.length === 0) return null;
  const index = key ? rows.findIndex((row) => row.key === key) : -1;
  if (index === -1) return rows[0] ?? null;
  return rows[Math.min(rows.length - 1, Math.max(0, index + step))] ?? null;
}

/** The selection a URL asks for: `?item=`, `?approvalTask=`, `?workItem=` and the older `approvalItem` / `workEntry`. */
export function readSelection(params: URLSearchParams): InboxSelection | null {
  const task = params.get('approvalTask');
  if (task) return { kind: 'task', id: task };
  // `workPick` is a row chosen inside the Inbox; `workItem` and `workEntry` are links in, which the page sends on to
  // "Công việc".
  const work = params.get('workPick') ?? params.get('workItem');
  if (work) return { kind: 'work', id: work };
  const item = params.get('item');
  if (item) return { kind: 'item', id: item };
  const approval = params.get('approvalItem');
  if (approval) {
    const parts = approval.split(':');
    if (parts[0] === 'task' && parts[1]) return { kind: 'task', id: parts[1] };
    if (parts[0] === 'run' && parts[1] && parts[2] && parts[3])
      return {
        kind: 'run',
        type: parts[1],
        recordId: parts[2],
        runId: parts[3],
      };
  }
  const entry = params.get('workEntry');
  if (entry) return { kind: 'work', id: entry };
  return null;
}

/** The search parameters that select `selection`, and none of the other selections. */
export function selectionParams(
  params: URLSearchParams,
  selection: InboxSelection | null,
): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const name of [
    'item',
    'approvalTask',
    'workItem',
    'workPick',
    'approvalItem',
    'workEntry',
  ])
    next.delete(name);
  if (!selection) return next;
  if (selection.kind === 'task') next.set('approvalTask', selection.id);
  else if (selection.kind === 'work') next.set('workPick', selection.id);
  else if (selection.kind === 'item') next.set('item', selection.id);
  else
    next.set(
      'approvalItem',
      `run:${selection.type}:${selection.recordId}:${selection.runId}`,
    );
  return next;
}

export function selectionKey(selection: InboxSelection): string {
  return selection.kind === 'run'
    ? `run:${selection.runId}`
    : `${selection.kind}:${selection.id}`;
}

/** The tab and chip the URL asks for; the older `?view=todo` is the To do tab, `?kind=` takes the chips' names. */
export function readFilters(
  params: URLSearchParams,
  fallback: { tab: InboxTab; kind: InboxKind | null },
): InboxFilters {
  const requestedTab =
    params.get('tab') ?? (params.get('view') === 'todo' ? 'todo' : null);
  const tab = (INBOX_TABS as readonly string[]).includes(requestedTab ?? '')
    ? (requestedTab as InboxTab)
    : params.has('tab') || params.has('view')
      ? 'all'
      : fallback.tab;
  const asked = params.get('kind');
  // The older chip "Thông báo" (`info`) held every notice; the nearest chip now is "Hệ thống".
  const requestedKind = asked === 'info' ? 'system' : asked;
  const kind = (INBOX_KINDS as readonly string[]).includes(requestedKind ?? '')
    ? (requestedKind as InboxKind)
    : requestedKind
      ? null
      : params.has('tab') || params.has('view')
        ? null
        : fallback.kind;
  return {
    tab,
    kind,
    overdue: params.get('overdue') === 'true',
    q: params.get('q') ?? '',
  };
}

/** The search of these filters over `params`: defaults left out, the selection dropped. */
export function filterParams(
  params: URLSearchParams,
  filters: Partial<InboxFilters>,
): URLSearchParams {
  const next = selectionParams(params, null);
  next.delete('view');
  const set = (name: string, value: string | null) => {
    if (value) next.set(name, value);
    else next.delete(name);
  };
  if ('tab' in filters) set('tab', filters.tab ?? null);
  if ('kind' in filters) set('kind', filters.kind ?? null);
  if ('overdue' in filters) set('overdue', filters.overdue ? 'true' : null);
  if ('q' in filters) set('q', filters.q ? filters.q : null);
  return next;
}
