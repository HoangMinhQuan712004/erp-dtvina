/**
 * The notices already in people's inbox about something switched off: they leave the list, the unread number and the
 * search while it is off, and come back with it. The store is the notification plugin's, which knows nothing of this
 * application's parts, so its one instance is wrapped (as `guardAuthorization` wraps the Authorization instance).
 * Nothing is read or changed differently while everything is on.
 */
import type {
  InAppCategoryCount,
  InAppItem,
  InAppStore,
} from '@nocobase/app-plugin-notification-in-app/server';
import type { DatabaseConnection } from '@nocobase/db';

import {
  ASSET_REPORT_EXPORT,
  REPORT_EXPORT,
  STOCK_REPORT_EXPORT,
} from '../excel/service.js';
import type { Closed } from './closed.js';

/** What is read of a notice to tell what it is about. */
export interface NoticeRef {
  readonly kind?: string | null | undefined;
  readonly target?: unknown;
}

/** What a notice leads to: a type known from the address, or the row that knows the type. */
type About =
  | { readonly of: 'type'; readonly type: string }
  | { readonly of: 'books' }
  | { readonly of: 'purchasing' }
  | {
      readonly of: 'approvalTask' | 'workItem' | 'excelTask';
      readonly id: string;
    };

/** How many ids one lookup names: below every database's limit of bound values. */
const CHUNK = 400;

function pathOf(target: unknown): string | undefined {
  let value = target;
  if (typeof value === 'string')
    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  const path = (value as { path?: unknown } | null | undefined)?.path;
  return typeof path === 'string' ? path : undefined;
}

export function aboutOf(notice: NoticeRef): About | undefined {
  if (notice.kind?.startsWith('erp2.accounting.')) return { of: 'books' };
  if (notice.kind?.startsWith('erp2.purchasing.')) return { of: 'purchasing' };
  const path = pathOf(notice.target);
  if (!path) return undefined;
  const url = new URL(path, 'http://app.invalid');
  const [first, second, third, fourth] = url.pathname
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent);
  if (first === 'records' && second) return { of: 'type', type: second };
  if (first === 'accounting') return { of: 'books' };
  if (first === 'purchasing') return { of: 'purchasing' };
  if (first === 'excel' && second === 'tasks' && third)
    return { of: 'excelTask', id: third };
  if (
    first === 'settings' &&
    second === 'notifications' &&
    third === 'types' &&
    fourth?.startsWith('erp2.accounting.')
  )
    return { of: 'books' };
  if (first !== 'inbox') return undefined;
  const task = url.searchParams.get('approvalTask');
  if (task) return { of: 'approvalTask', id: task };
  const work = url.searchParams.get('workItem');
  if (work) return { of: 'workItem', id: work };
  // `run:<type>:<record>:<run>`
  const run = url.searchParams.get('approvalItem')?.split(':');
  return run?.[0] === 'run' && run[1]
    ? { of: 'type', type: run[1] }
    : undefined;
}

const LOOKUPS = {
  approvalTask: { table: 'approvalTasks', columns: ['type'] },
  workItem: { table: 'workItems', columns: ['sourceType', 'targetType'] },
  excelTask: { table: 'excelTasks', columns: ['typeKey'] },
} as const;

/** The notices that stay, in the order given. */
export async function openNotices<T extends NoticeRef>(
  connection: DatabaseConnection,
  closed: Closed,
  notices: readonly T[],
): Promise<T[]> {
  if (!closed.keys.length) return [...notices];
  const types = new Set([
    ...closed.types,
    ...(closed.has('accounting') ? [REPORT_EXPORT] : []),
    ...(closed.has('stock') ? [STOCK_REPORT_EXPORT] : []),
    ...(closed.has('fixedAssets') ? [ASSET_REPORT_EXPORT] : []),
  ]);
  const abouts = notices.map((notice) => aboutOf(notice));
  const gone = new Set<string>();
  for (const [of, { table, columns }] of Object.entries(LOOKUPS)) {
    const ids = [
      ...new Set(
        abouts.flatMap((about) =>
          about && about.of === of && 'id' in about ? [about.id] : [],
        ),
      ),
    ];
    for (let at = 0; at < ids.length; at += CHUNK) {
      const rows = await connection.query
        .selectFrom(table)
        .select(['id', ...columns])
        .where('id', 'in', ids.slice(at, at + CHUNK))
        .execute<Record<string, string | null>>();
      for (const row of rows)
        if (columns.some((name) => types.has(row[name] ?? '')))
          gone.add(`${of}:${row.id}`);
    }
  }
  return notices.filter((_, index) => {
    const about = abouts[index];
    if (!about) return true;
    if (about.of === 'books') return !closed.has('accounting');
    if (about.of === 'purchasing') return !closed.has('purchasing');
    if (about.of === 'type') return !types.has(about.type);
    return !gone.has(`${about.of}:${about.id}`);
  });
}

type UnreadRow = NoticeRef & {
  readonly id: string;
  readonly category: string | null;
};

/** What a finished approval task's message says now, by task id (`ApprovalService.finishedNotices`). */
export type Finished = (
  userId: string,
  taskIds: readonly string[],
) => Promise<Map<string, { title: string; body: string }>>;

const taskIdOf = (notice: NoticeRef): string | undefined => {
  const about = aboutOf(notice);
  return about?.of === 'approvalTask' ? about.id : undefined;
};

/** The notices with a finished approval's words in place of "Cần duyệt"; the others untouched. */
export async function withOutcomes<T extends NoticeRef>(
  finished: Finished | undefined,
  userId: string,
  notices: readonly T[],
): Promise<T[]> {
  const ids = notices.flatMap((notice) => taskIdOf(notice) ?? []);
  if (!finished || !ids.length) return [...notices];
  const done = await finished(userId, ids);
  return notices.map((notice) => {
    const words = done.get(taskIdOf(notice) ?? '');
    return words ? { ...notice, ...words } : notice;
  });
}

/**
 * Marks read the unread messages of approvals that no longer wait for this person, so the bell, the unread tab and
 * the list agree. Done when they are read: the decision may be another person's, on another process. Idempotent.
 */
export async function readFinished(
  connection: DatabaseConnection,
  finished: Finished | undefined,
  userId: string,
): Promise<void> {
  if (!finished) return;
  const rows = await connection.query
    .selectFrom('notificationInAppItems')
    .select(['id', 'kind', 'target'])
    .where('userId', '=', userId)
    .where('readAt', 'is', null)
    .execute<NoticeRef & { id: string }>();
  const ids = rows.flatMap((row) => taskIdOf(row) ?? []);
  if (!ids.length) return;
  const done = await finished(userId, ids);
  const read = rows
    .filter((row) => done.has(taskIdOf(row) ?? ''))
    .map((row) => row.id);
  const now = new Date().toISOString();
  for (let at = 0; at < read.length; at += CHUNK)
    await connection.query
      .updateTable('notificationInAppItems')
      .set({ readAt: now, updatedAt: now })
      .where('userId', '=', userId)
      .where('readAt', 'is', null)
      .where('id', 'in', read.slice(at, at + CHUNK))
      .execute();
}

/** Wraps the store's reads; returns the way back. */
export function guardInbox(
  store: InAppStore,
  closed: () => Promise<Closed>,
  connection: () => DatabaseConnection,
  finished?: Finished,
): () => void {
  const original = {
    list: store.list.bind(store),
    countUnread: store.countUnread.bind(store),
    countUnreadByCategory: store.countUnreadByCategory.bind(store),
    markAllRead: store.markAllRead.bind(store),
  };
  const unread = (userId: string) =>
    connection()
      .query.selectFrom('notificationInAppItems')
      .select(['id', 'kind', 'category', 'target'])
      .where('userId', '=', userId)
      .where('readAt', 'is', null)
      .execute<UnreadRow>();
  const openUnread = async (off: Closed, userId: string) =>
    openNotices(connection(), off, await unread(userId));

  Object.assign(store, {
    // The page is filled from as many reads as it takes, so a run of closed notices does not end the list early.
    async list(input) {
      await readFinished(connection(), finished, input.userId);
      const off = await closed();
      const worded = (rows: readonly InAppItem[]) =>
        withOutcomes(finished, input.userId, rows);
      if (!off.keys.length) return worded(await original.list(input));
      const limit = input.limit ?? 25;
      const size = Math.max(limit, 100);
      const found: InAppItem[] = [];
      let before = input.before;
      for (;;) {
        const rows = await original.list({
          ...input,
          limit: size,
          ...(before ? { before } : {}),
        });
        found.push(...(await openNotices(connection(), off, rows)));
        const last = rows.at(-1);
        if (found.length >= limit || rows.length < size || !last)
          return worded(found.slice(0, limit));
        before = { createdAt: last.createdAt, id: last.id };
      }
    },
    async countUnread(userId) {
      await readFinished(connection(), finished, userId);
      const off = await closed();
      if (!off.keys.length) return original.countUnread(userId);
      return (await openUnread(off, userId)).length;
    },
    async countUnreadByCategory(userId) {
      await readFinished(connection(), finished, userId);
      const off = await closed();
      if (!off.keys.length) return original.countUnreadByCategory(userId);
      const counts = new Map<string | null, number>();
      for (const { category } of await openUnread(off, userId))
        counts.set(category, (counts.get(category) ?? 0) + 1);
      return [...counts].map(([category, count]): InAppCategoryCount =>
        category === null ? { count } : { category, count },
      );
    },
    // "Đọc hết" reads what the person saw: a closed part's notices are still unread when it comes back.
    async markAllRead(userId) {
      const off = await closed();
      if (!off.keys.length) return original.markAllRead(userId);
      const before = await unread(userId);
      const open = new Set(
        (await openNotices(connection(), off, before)).map((row) => row.id),
      );
      const updated = await original.markAllRead(userId);
      const hidden = before.map((row) => row.id).filter((id) => !open.has(id));
      for (let at = 0; at < hidden.length; at += CHUNK)
        await connection()
          .query.updateTable('notificationInAppItems')
          .set({ readAt: null })
          .where('userId', '=', userId)
          .where('id', 'in', hidden.slice(at, at + CHUNK))
          .execute();
      return Math.max(0, updated - hidden.length);
    },
  } satisfies Partial<InAppStore>);
  return () => {
    Object.assign(store, original);
  };
}
