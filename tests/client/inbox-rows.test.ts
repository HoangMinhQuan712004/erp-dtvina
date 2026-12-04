import { describe, expect, it } from 'vitest';

import {
  allApprovable,
  buildRows,
  chipCounts,
  classifyItem,
  documentTitle,
  filterParams,
  filterRows,
  groupByDay,
  isMention,
  noticeKind,
  neighbour,
  readFilters,
  readSelection,
  resultOf,
  selectionParams,
  typeLabel,
  selectionTotal,
  type InboxFilters,
  type InboxRow,
} from '../../client/extensions/nocobase-inbox/rows.ts';
import {
  dueWords,
  rowTime,
} from '../../client/extensions/nocobase-inbox/row-format.ts';

const t = (key: string, options?: Record<string, unknown>): string =>
  key === 'assignment.make'
    ? `Make ${String(options?.target)} from ${String(options?.source)}`
    : String(options?.defaultValue ?? key);

const message = (
  id: string,
  title: string,
  createdAt: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  deliveryId: `d${id}`,
  notificationId: `n${id}`,
  title,
  body: `${title} body`,
  createdAt,
  ...extra,
});

const task = (id: string, extra: Record<string, unknown> = {}) =>
  ({
    taskId: id,
    kind: 'original',
    status: 'pending',
    type: 'purchaseOrder',
    typeTitle: 'Purchase order',
    recordId: `rec-${id}`,
    number: `PO-${id}`,
    round: 1,
    level: { index: 0, title: 'Head' },
    submitter: { id: 'u1', name: 'Mai' },
    delegatedFrom: null,
    addedBy: null,
    dueAt: null,
    overdue: false,
    amount: 100,
    createdAt: '2026-12-03T08:00:00.000Z',
    decidedAt: null,
    ...extra,
  }) as never;

const empty = {
  items: [],
  tasks: [],
  work: [],
  handled: [],
  doneWork: [],
  sent: [],
  t,
};

const filters = (extra: Partial<InboxFilters> = {}): InboxFilters => ({
  tab: 'all',
  kind: null,
  overdue: false,
  q: '',
  ...extra,
});

describe('documentTitle', () => {
  it('never writes the type code twice', () => {
    // The type is still its key ("A") and the number starts with it: "A A-2026-00002" before.
    expect(documentTitle('A', 'A', 'A-2026-00002', t)).toBe('A-2026-00002');
    // An untranslated key never shows raw: the number alone.
    expect(documentTitle('A', 'docs.types.a', 'A-2026-00002', t)).toBe(
      'A-2026-00002',
    );
    expect(documentTitle('purchaseOrder', 'Purchase order', 'PO-1', t)).toBe(
      'Purchase order PO-1',
    );
    expect(documentTitle('A', 'A', null, t)).toBe('A');
  });
});

describe('buildRows', () => {
  it('merges identical notifications of one day into one row with a count', () => {
    const items = Array.from({ length: 7 }, (_, index) =>
      message(`m${index}`, 'Export finished', '2026-12-03T08:00:00.000Z'),
    );
    const rows = buildRows({ ...empty, items });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.count).toBe(7);
    expect(rows[0]?.itemIds).toHaveLength(7);
  });

  it('keeps identical notifications of different days apart', () => {
    const rows = buildRows({
      ...empty,
      items: [
        message('a', 'Export finished', '2026-12-03T08:00:00.000Z'),
        message('b', 'Export finished', '2026-12-01T08:00:00.000Z'),
      ],
    });
    expect(rows).toHaveLength(2);
  });

  it('folds the message about a waiting task into the task row and carries its unread state', () => {
    const rows = buildRows({
      ...empty,
      tasks: [task('1')],
      items: [
        message('m1', 'You have an approval', '2026-12-03T08:01:00.000Z', {
          target: { type: 'route', path: '/inbox?approvalTask=1' },
        }),
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'approval',
      unread: true,
      itemIds: ['m1'],
      amount: 100,
      needsAction: true,
    });
  });

  it('keeps the message about a task that is gone as a notification that opens the task', () => {
    const rows = buildRows({
      ...empty,
      items: [
        message('m1', 'You have an approval', '2026-12-03T08:01:00.000Z', {
          target: { type: 'route', path: '/inbox?approvalTask=gone' },
        }),
      ],
    });
    // Under the Duyệt chip (inbox.md rule 24), but a notice: no task, nothing to approve.
    expect(rows[0]).toMatchObject({
      kind: 'approval',
      needsAction: false,
      selection: { kind: 'task', id: 'gone' },
    });
  });

  it('sorts newest first', () => {
    const rows = buildRows({
      ...empty,
      tasks: [task('old', { createdAt: '2026-12-01T08:00:00.000Z' })],
      items: [message('new', 'Hello', '2026-12-03T09:00:00.000Z')],
    });
    expect(rows.map((row) => row.key)).toEqual(['item:new', 'task:old']);
  });
});

describe('filters', () => {
  const rows = buildRows({
    ...empty,
    tasks: [task('1'), task('2', { overdue: true })],
    handled: [
      task('3', { status: 'approved', decidedAt: '2026-12-02T08:00:00.000Z' }),
    ],
    items: [
      message('r', 'Read one', '2026-12-03T07:00:00.000Z', {
        readAt: '2026-12-03T07:30:00.000Z',
      }),
      message('u', 'Unread one', '2026-12-03T06:00:00.000Z'),
    ],
  });
  const keys = (list: readonly InboxRow[]) => list.map((row) => row.key).sort();

  it('To do holds what waits, Unread the unread, All everything open, Done what was handled', () => {
    expect(keys(filterRows(rows, filters({ tab: 'todo' })))).toEqual([
      'task:1',
      'task:2',
    ]);
    expect(keys(filterRows(rows, filters({ tab: 'unread' })))).toEqual([
      'item:u',
    ]);
    expect(keys(filterRows(rows, filters({ tab: 'all' })))).toEqual([
      'item:r',
      'item:u',
      'task:1',
      'task:2',
    ]);
    expect(keys(filterRows(rows, filters({ tab: 'done' })))).toEqual([
      'task:3',
    ]);
  });

  it('narrows by chip and by overdue', () => {
    expect(
      keys(filterRows(rows, filters({ tab: 'all', kind: 'system' }))),
    ).toEqual(['item:r', 'item:u']);
    expect(
      keys(filterRows(rows, filters({ tab: 'all', overdue: true }))),
    ).toEqual(['task:2']);
  });

  it('searches without case or accents, every word in any order', () => {
    const list = buildRows({
      ...empty,
      items: [
        message(
          '1',
          'Đã xuất xong: Sổ cái chi tiết',
          '2026-12-03T08:00:00.000Z',
        ),
        message('2', 'Backup finished', '2026-12-03T07:00:00.000Z'),
      ],
    });
    expect(
      filterRows(list, filters({ q: 'so cai xuat' })).map((row) => row.key),
    ).toEqual(['item:1']);
    expect(filterRows(list, filters({ q: 'nothing' }))).toHaveLength(0);
  });

  it('shows an approval in its undo window as approved, not waiting', () => {
    const waitingRow = {
      ...rows.find((row) => row.key === 'task:1')!,
      needsAction: false,
      decision: 'approved' as const,
    };
    expect(filterRows([waitingRow], filters({ tab: 'todo' }))).toHaveLength(0);
    expect(filterRows([waitingRow], filters({ tab: 'all' }))).toHaveLength(1);
  });
});

describe('batch', () => {
  const rows = buildRows({
    ...empty,
    tasks: [
      task('1', { amount: 100_000_000 }),
      task('2', { amount: 129_300_000 }),
      task('3', { amount: null }),
      task('4', { kind: 'consult' }),
    ],
  });
  const pick = (...ids: string[]) =>
    rows.filter((row) => ids.some((id) => row.key === `task:${id}`));

  it('totals the amounts of the picked rows and counts those without one', () => {
    expect(selectionTotal(pick('1', '2'))).toEqual({
      total: 229_300_000,
      withAmount: 2,
      without: 0,
    });
    expect(selectionTotal(pick('1', '3'))).toMatchObject({
      total: 100_000_000,
      without: 1,
    });
  });

  it('offers a batch approval only when every row is an approval to decide', () => {
    expect(allApprovable(pick('1', '2'))).toBe(true);
    expect(allApprovable(pick('1', '4'))).toBe(false);
    expect(allApprovable([])).toBe(false);
    const withNotice = [
      ...pick('1'),
      ...buildRows({
        ...empty,
        items: [message('n', 'Hi', '2026-12-03T08:00:00.000Z')],
      }),
    ];
    expect(allApprovable(withNotice)).toBe(false);
  });
});

describe('days and neighbours', () => {
  it('groups newest first into today, yesterday and older days', () => {
    const now = new Date(2026, 11, 3, 15, 0).getTime();
    const at = (day: number, hour: number) =>
      new Date(2026, 11, day, hour, 0).toISOString();
    const rows = buildRows({
      ...empty,
      items: [
        message('a', 'A', at(3, 10)),
        message('b', 'B', at(2, 10)),
        message('c', 'C', at(1, 10)),
        message('d', 'D', at(1, 9)),
      ],
    });
    const groups = groupByDay(rows, now);
    expect(groups.map((group) => group.kind)).toEqual([
      'today',
      'yesterday',
      'earlier',
    ]);
    expect(groups[2]?.rows).toHaveLength(2);
  });

  it('steps to the next and previous row, clamped at the ends', () => {
    const rows = buildRows({
      ...empty,
      items: [
        message('a', 'A', '2026-12-03T10:00:00.000Z'),
        message('b', 'B', '2026-12-03T09:00:00.000Z'),
      ],
    });
    expect(neighbour(rows, 'item:a', 1)?.key).toBe('item:b');
    expect(neighbour(rows, 'item:b', 1)?.key).toBe('item:b');
    expect(neighbour(rows, 'item:a', -1)?.key).toBe('item:a');
    expect(neighbour(rows, null, 1)?.key).toBe('item:a');
  });
});

describe('the address', () => {
  it('reads every selection link an older notice may hold', () => {
    const read = (query: string) => readSelection(new URLSearchParams(query));
    expect(read('item=m1')).toEqual({ kind: 'item', id: 'm1' });
    expect(read('approvalTask=t1')).toEqual({ kind: 'task', id: 't1' });
    expect(read('workItem=w1')).toEqual({ kind: 'work', id: 'w1' });
    expect(read('approvalItem=task:t2')).toEqual({ kind: 'task', id: 't2' });
    expect(read('workEntry=w2')).toEqual({ kind: 'work', id: 'w2' });
    expect(read('approvalItem=run:A:rec:run1')).toEqual({
      kind: 'run',
      type: 'A',
      recordId: 'rec',
      runId: 'run1',
    });
    expect(read('tab=all')).toBeNull();
  });

  it('writes one selection and drops the others', () => {
    const next = selectionParams(
      new URLSearchParams('tab=todo&item=m1&workEntry=w'),
      { kind: 'task', id: 't9' },
    );
    expect(next.toString()).toBe('tab=todo&approvalTask=t9');
  });

  it('keeps the old ?view=todo and ?kind= links working', () => {
    const fallback = { tab: 'all' as const, kind: null };
    expect(
      readFilters(new URLSearchParams('view=todo'), fallback),
    ).toMatchObject({
      tab: 'todo',
      kind: null,
    });
    // The older "Thông báo" chip held every notice; the nearest chip now is "Hệ thống".
    expect(
      readFilters(new URLSearchParams('kind=info'), fallback),
    ).toMatchObject({
      tab: 'all',
      kind: 'system',
    });
    expect(readFilters(new URLSearchParams('kind=excel'), fallback).kind).toBe(
      'excel',
    );
    // A kind the page no longer has reads as every kind rather than as an empty page.
    expect(
      readFilters(new URLSearchParams('kind=decision'), fallback).kind,
    ).toBeNull();
    // Nothing in the address: what the person used last.
    expect(
      readFilters(new URLSearchParams(''), { tab: 'done', kind: 'work' }),
    ).toMatchObject({ tab: 'done', kind: 'work' });
  });

  it('writes the filters and drops the selection and the old view', () => {
    const next = filterParams(new URLSearchParams('view=todo&item=m1'), {
      tab: 'unread',
      q: 'abc',
    });
    expect(next.get('tab')).toBe('unread');
    expect(next.get('q')).toBe('abc');
    expect(next.has('item')).toBe(false);
    expect(next.has('view')).toBe(false);
  });
});

describe('classifyItem', () => {
  it('reads the task or work item a route is about', () => {
    expect(
      classifyItem(
        message('1', 'x', '2026-12-03T08:00:00.000Z', {
          target: { type: 'route', path: '/inbox?workItem=w1' },
        }) as never,
      ),
    ).toEqual({ kind: 'work', id: 'w1' });
    expect(
      classifyItem(message('1', 'x', '2026-12-03T08:00:00.000Z') as never),
    ).toBeNull();
  });
});

describe('Excel notices and chip counts', () => {
  const rows = buildRows({
    ...empty,
    tasks: [task('1'), task('2', { overdue: true })],
    items: [
      message('x', 'Nhập Excel xong', '2026-12-03T07:00:00.000Z', {
        target: { type: 'route', path: '/excel/tasks/abc' },
      }),
      message('s', 'Bạn vừa được thêm vai', '2026-12-03T06:00:00.000Z'),
    ],
  });

  it('puts a notice about an Excel task under Excel and the others under Hệ thống', () => {
    expect(rows.find((row) => row.key === 'item:x')?.kind).toBe('excel');
    expect(rows.find((row) => row.key === 'item:s')?.kind).toBe('system');
  });

  it('counts each chip under the open tab, ignoring the chip pressed', () => {
    const counted = chipCounts(rows, filters({ tab: 'all', kind: 'approval' }));
    expect(counted.byKind).toMatchObject({
      approval: 2,
      excel: 1,
      system: 1,
      work: 0,
    });
    expect(counted.overdue).toBe(1);
    // Under To do only what waits counts.
    expect(chipCounts(rows, filters({ tab: 'todo' })).byKind).toMatchObject({
      approval: 2,
      excel: 0,
      system: 0,
    });
  });
});

describe('type names', () => {
  it('never returns a key or a code nobody translated', () => {
    expect(typeLabel('receipt', 'receipt', t)).toBe('');
    expect(typeLabel('x', 'accounting.x.title', t)).toBe('');
    expect(typeLabel('purchaseOrder', 'Đơn mua hàng', t)).toBe('Đơn mua hàng');
  });

  it('words a work item with the plain word for a type it cannot name', () => {
    const word = (key: string, options?: Record<string, unknown>): string =>
      key === 'inboxPage.row.document'
        ? 'chứng từ'
        : key === 'assignment.make'
          ? `Lập ${String(options?.target)} từ ${String(options?.source)}`
          : String(options?.defaultValue ?? key);
    const rows = buildRows({
      ...empty,
      t: word,
      work: [
        {
          id: 'w1',
          stepId: 's',
          status: 'queued',
          queueKind: 'pool',
          source: {
            id: 'a',
            type: 'A',
            typeTitle: 'A',
            number: null,
            tone: 'blue',
          },
          target: { type: 'receipt', typeTitle: 'receipt', tone: 'blue' },
          arrivedAt: '2026-12-03T08:00:00.000Z',
          assignedAt: null,
          dueAt: null,
          overdue: false,
          unit: { id: 'u', title: 'Phòng Kho' },
          updatedAt: '2026-12-03T08:00:00.000Z',
        },
      ] as never,
    });
    expect(rows[0]?.title).toBe('Lập chứng từ từ chứng từ');
  });
});

describe('time and deadline words', () => {
  const words = (key: string, options?: Record<string, unknown>): string =>
    `${key}${options ? JSON.stringify(options) : ''}`;
  const now = new Date(2026, 11, 3, 12, 0).getTime();

  it('reads a clock time today, yesterday with the word, and the date before', () => {
    expect(
      rowTime(new Date(2026, 11, 3, 9, 12).toISOString(), now, 'en-GB', words),
    ).toBe('09:12');
    expect(
      rowTime(new Date(2026, 11, 2, 16, 20).toISOString(), now, 'en-GB', words),
    ).toBe('inboxPage.row.yesterdayAt{"time":"16:20"}');
    expect(
      rowTime(new Date(2026, 10, 28, 8, 5).toISOString(), now, 'en-GB', words),
    ).toBe('28/11 08:05');
  });

  it('words a deadline: today with the hour, later by date, late by days', () => {
    const at = (day: number, hour: number) =>
      new Date(2026, 11, day, hour, 0).toISOString();
    expect(dueWords(at(3, 17), false, now, 'en-GB', words)).toEqual({
      text: 'inboxPage.row.dueToday{"time":"17:00"}',
      overdue: false,
    });
    expect(dueWords(at(5, 9), false, now, 'en-GB', words)).toEqual({
      text: 'inboxPage.row.due{"when":"05/12"}',
      overdue: false,
    });
    expect(dueWords(at(2, 9), true, now, 'en-GB', words)).toEqual({
      text: 'inboxPage.row.overdueDays{"count":1}',
      overdue: true,
    });
    expect(dueWords(null, false, now, 'en-GB', words)).toBeNull();
  });

  it('puts a mention in a comment under its own chip and gives it the record as its page', () => {
    const mention = message(
      'm1',
      'An nhắc đến bạn: khách hàng KH1',
      '2026-12-03T08:00:00.000Z',
      {
        target: { type: 'route', path: '/records/customer/c1?comment=k1' },
      },
    );
    expect(isMention(mention as never)).toBe(true);
    const [row] = buildRows({ ...empty, items: [mention] as never });
    expect(row).toMatchObject({
      kind: 'mention',
      href: '/records/customer/c1?comment=k1',
      selection: { kind: 'item', id: 'm1' },
    });
    const rows = buildRows({
      ...empty,
      items: [
        mention,
        message('m2', 'Backup finished', '2026-12-03T07:00:00.000Z'),
      ] as never,
    });
    expect(chipCounts(rows, filters({ tab: 'all' })).byKind).toMatchObject({
      mention: 1,
      system: 1,
    });
    expect(
      filterRows(rows, filters({ tab: 'all', kind: 'mention' })).map(
        (row) => row.key,
      ),
    ).toEqual(['item:m1']);
  });

  it('leads a notice to its page only when it has one: not a file, not the inbox, not a task', () => {
    const rows = buildRows({
      ...empty,
      items: [
        message('a', 'A', '2026-12-03T08:05:00.000Z', {
          target: { type: 'route', path: '/settings/notifications/types/x' },
        }),
        message('b', 'B', '2026-12-03T08:04:00.000Z', {
          target: { type: 'route', path: '/excel/tasks/t1' },
        }),
        message('c', 'C', '2026-12-03T08:03:00.000Z', {
          target: { type: 'route', path: '/inbox?approvalView=pending' },
        }),
        message('d', 'D', '2026-12-03T08:02:00.000Z', {
          target: { type: 'route', path: '/inbox?approvalTask=gone' },
        }),
        message('e', 'E', '2026-12-03T08:01:00.000Z'),
      ] as never,
    });
    expect(Object.fromEntries(rows.map((row) => [row.key, row.href]))).toEqual({
      'item:a': '/settings/notifications/types/x',
      'item:b': null,
      'item:c': null,
      'item:d': null,
      'item:e': null,
    });
  });

  it('knows which document a task, a work item and a round are about, so its title can lead there', () => {
    const rows = buildRows({
      ...empty,
      tasks: [task('1', { type: 'customer', recordId: 'r1' })] as never,
    });
    expect(rows[0]?.doc).toEqual({ type: 'customer', id: 'r1' });
  });
});

describe('merging notices across files (inbox.md rule 21)', () => {
  const exportOf = (id: string, at: string, task: string, title = 'Export finished: Ledger') =>
    message(id, title, at, {
      body: `File ${task}`,
      target: { type: 'route', path: `/excel/tasks/${task}` },
    });

  it('merges exports of one day with the same title though each has its own file, newest first', () => {
    const rows = buildRows({
      ...empty,
      items: [
        exportOf('a', '2026-12-03T04:00:00.000Z', 't1'),
        exportOf('c', '2026-12-03T06:00:00.000Z', 't3'),
        exportOf('b', '2026-12-03T05:00:00.000Z', 't2'),
      ] as never,
    });
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row?.count).toBe(3);
    expect(row?.kind).toBe('excel');
    expect(row?.at).toBe('2026-12-03T06:00:00.000Z');
    expect(row?.item?.id).toBe('c');
    expect(row?.members?.map((member) => member.id)).toEqual(['c', 'b', 'a']);
    expect(row?.itemIds).toEqual(['c', 'b', 'a']);
  });

  it('keeps exports with different titles, other days, or two different comments of one person apart', () => {
    const mention = (id: string, comment: string) =>
      message(id, 'Mai mentioned you', '2026-12-03T05:00:00.000Z', {
        target: { type: 'route', path: `/records/customer/c1?comment=${comment}` },
      });
    expect(
      buildRows({
        ...empty,
        items: [
          exportOf('a', '2026-12-03T04:00:00.000Z', 't1'),
          exportOf('b', '2026-12-03T05:00:00.000Z', 't2', 'Export finished: Trial balance'),
          exportOf('c', '2026-12-02T05:00:00.000Z', 't3'),
          mention('m1', 'k1'),
          mention('m2', 'k2'),
        ] as never,
      }),
    ).toHaveLength(5);
  });

  it('reads the end of an approval round from a notice: the document, the round and how it ended', () => {
    const item = message('r1', 'Returned: Request PDN-1', '2026-12-03T05:00:00.000Z', {
      target: {
        type: 'route',
        path: '/inbox?kind=approval&approvalItem=run%3AprRequest%3Arec1%3Arun1&result=returned',
      },
    });
    expect(resultOf(item as never)).toEqual({
      type: 'prRequest',
      recordId: 'rec1',
      runId: 'run1',
      outcome: 'returned',
    });
    const [row] = buildRows({ ...empty, items: [item] as never });
    expect(row?.doc).toEqual({ type: 'prRequest', id: 'rec1' });
    expect(row?.kind).toBe('approval');
    // An older notice without `result` still reads its outcome from the first words of the title.
    const older = message('r2', 'Bị trả lại: Phiếu PDN-1', '2026-12-03T05:00:00.000Z', {
      target: {
        type: 'route',
        path: '/inbox?kind=approval&approvalItem=run%3AprRequest%3Arec1%3Arun1',
      },
    });
    expect(resultOf(older as never)?.outcome).toBe('returned');
  });
});

describe('which chip a notice belongs to (inbox.md rule 24)', () => {
  const notice = (id: string, path: string | null, title = `n${id}`) =>
    message(id, title, '2026-12-03T08:00:00.000Z', {
      target: path ? { type: 'route', path } : undefined,
    }) as never;
  const at = (path: string | null) => noticeKind(notice('x', path));

  it('puts approval results, forwards and reminders under Duyệt', () => {
    expect(at('/inbox?approvalTask=t1')).toBe('approval');
    expect(
      at('/inbox?kind=approval&approvalItem=run%3AA%3Ar1%3Arun1&result=returned'),
    ).toBe('approval');
    expect(at('/inbox?kind=approval&approvalView=pending')).toBe('approval');
  });

  it('puts work notices and Assign To (a plain record route) under Việc được giao', () => {
    expect(at('/inbox?workItem=w1')).toBe('work');
    expect(at('/records/customer/c1')).toBe('work');
    // A comment on the record is a mention, not a hand-over.
    expect(at('/records/customer/c1?comment=k1')).toBe('mention');
  });

  it('puts accounting mail and the posting queue under Kế toán, and only what is nobody\'s under Hệ thống', () => {
    expect(at('/accounting/auto-repeats/a1')).toBe('accounting');
    expect(at('/accounting/process-deferred/r1')).toBe('accounting');
    expect(at('/settings/accounting/submission-queue/q1')).toBe('accounting');
    expect(at('/excel/tasks/e1')).toBe('excel');
    expect(at('/settings/notifications/channels')).toBe('system');
    expect(at(null)).toBe('system');
  });

  it('counts each notice under its chip and a result row under Duyệt without an approve button', () => {
    const rows = buildRows({
      ...empty,
      items: [
        notice(
          'r',
          '/inbox?kind=approval&approvalItem=run%3AA%3Ar1%3Arun1&result=returned',
          'Bị trả lại: A-1',
        ),
        notice('t', '/records/customer/c1', 'Việc mới'),
        notice('m', '/accounting/auto-repeats/a1', 'Lặp lại'),
        notice('s', '/settings/notifications/channels', 'Thử'),
      ],
    });
    const counts = chipCounts(rows, filters());
    expect(counts.byKind).toMatchObject({
      approval: 1,
      work: 1,
      accounting: 1,
      system: 1,
    });
    const result = rows.find((row) => row.result)!;
    expect(result.kind).toBe('approval');
    expect(result.needsAction).toBe(false);
    expect(result.task).toBeUndefined();
    expect(allApprovable([result])).toBe(false);
    // The "Cần xử lý" tab never lists a result.
    expect(
      filterRows(rows, filters({ tab: 'todo' })).map((row) => row.key),
    ).toEqual([]);
  });
});

describe('a row under its day header says only the clock (owner 2026-12-04)', () => {
  const words = (key: string, options?: Record<string, unknown>): string =>
    `${key}${options ? JSON.stringify(options) : ''}`;
  const now = new Date(2026, 11, 3, 12, 0).getTime();
  it('drops "Hôm qua" and the date when the group already names the day', () => {
    const yesterday = new Date(2026, 11, 2, 7, 33).toISOString();
    const older = new Date(2026, 10, 28, 8, 5).toISOString();
    expect(rowTime(yesterday, now, 'en-GB', words, true)).toBe('07:33');
    expect(rowTime(older, now, 'en-GB', words, true)).toBe('08:05');
    // Outside a group (the pane's file list, the drawer) the day stays.
    expect(rowTime(yesterday, now, 'en-GB', words)).toBe(
      'inboxPage.row.yesterdayAt{"time":"07:33"}',
    );
  });
});
