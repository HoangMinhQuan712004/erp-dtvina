import { useApiClient } from '@nocobase/app-client';
/**
 * The Inbox page (docs/design/inbox-redo.md, direction A with the batch bar of B and the file card of C): one list of
 * what needs the viewer (approvals, assigned work) and what was sent to them (notifications), grouped by day, with
 * tabs (Cần xử lý, Chưa đọc, Tất cả, Đã xử lý), chips by type, search over every message, a bar for many rows and a
 * drawer for the detail. The messages are `@nocobase/app-plugin-notification-in-app`'s; the approvals and the work are
 * the application's own APIs. Each count the shell shows comes from `use-inbox-data.ts`.
 */
import {
  useInboxActions,
  useInboxRefresh,
} from '@nocobase/app-plugin-notification-in-app/client/inbox';
import { useTranslation } from '@nocobase/i18n/client';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircleIcon,
  ArrowUpIcon,
  CalendarIcon,
  CheckCheckIcon,
  CheckIcon,
  ClockIcon,
  InboxIcon,
  KeyboardIcon,
  MailOpenIcon,
  MoreHorizontalIcon,
  ListFilterIcon,
  SearchIcon,
  MailIcon,
  Trash2Icon,
  UserRoundCheckIcon,
  XIcon,
} from 'lucide-react';
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { originState } from '#lib/return-origin';

import { formatMoney } from '#components/approval/money';
import { WORK_QUERY } from '#components/assignment/model';
import { EmptyState } from '#components/empty-state';
import { ConfirmDialog } from '#components/overlay';
import type { Tone } from '#components/tone';
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  DropdownMenuCheckboxItem,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';
import { Kbd } from '#components/ui/kbd';
import { Skeleton } from '#components/ui/skeleton';
import { Spinner } from '#components/ui/spinner';
import { Tabs, TabsList, TabsTrigger } from '#components/ui/tabs';
import { TONE_CLASSES } from '#components/tone';
import { useFeatureOff } from '#lib/features';
import { cn } from 'cn';

import { DelegationsSheet } from '../../pages/approval/inbox.js';
import { DelegationDialog } from '../../pages/approval/delegations.js';
import { APPROVAL_QUERY } from '../../pages/approval/inbox-model.js';
import type { DocumentRoad } from '#components/approval/road-model';
import { afterWords, lastLevel } from './after-words.js';
import { useDeferredApprovals } from './deferred-context.js';
import { DeferredApprovalsProvider } from './deferred-decisions.js';
import { InboxDrawer } from './inbox-drawer.js';
import { InboxPane } from './inbox-pane.js';
import { InboxRowView } from './inbox-row.js';
import { PaneRowView } from './pane-row.js';
import { kindIdentity } from './kind-identity.js';
import {
  INBOX_KINDS,
  INBOX_TABS,
  allApprovable,
  buildRows,
  chipCounts,
  filterParams,
  filterRows,
  groupByDay,
  neighbour,
  readFilters,
  readSelection,
  rowInFilters,
  selectionKey,
  selectionParams,
  selectionTotal,
  type InboxKind,
  type InboxRow,
  type InboxTab,
} from './rows.js';
import { capCount, useInboxCounts, useInboxData } from './use-inbox-data.js';
import { useDocumentHref } from './use-document-href.js';
import { useEdgeFade } from './use-edge-fade.js';
import { BLOCK_ROWS, WINDOW_FROM, WindowedBlock } from './windowed-block.js';

export interface InboxPageProps {
  /** The page's tile in the header; without one the header has none. */
  readonly icon?: ComponentType<{ readonly className?: string }>;
  readonly tone?: Tone;
}

const STORAGE_KEY = 'erp2.inbox.filters';

/** Where the list was scrolled when a row's link was followed, by history entry, so Back returns to the same place. */
const SCROLL_KEY = 'erp2.inbox.scroll:';

interface Remembered {
  readonly tab?: InboxTab;
  readonly kind?: InboxKind | null;
}

/** How many rows are drawn at first, and added each time the end of the list nears. */
const ROW_CHUNK = 60;

/** A row's height before it was drawn once (the row is 76 px; the window measures the real one). */
const ROW_ESTIMATE = 76;

/** The two-column row's (56 px, `PaneRow`). */
const PANE_ROW_ESTIMATE = 56;

/** How many older pages are loaded one after another to find the message an address opens. */
const MAX_FIND_PAGES = 20;

/** The tab and chip the person last used, kept in the browser (a convenience: the page works without it). */
function readRemembered(): Remembered {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? '{}',
    ) as Remembered;
    return {
      tab: (INBOX_TABS as readonly string[]).includes(parsed.tab ?? '')
        ? parsed.tab
        : undefined,
      kind: (INBOX_KINDS as readonly string[]).includes(parsed.kind ?? '')
        ? parsed.kind
        : null,
    };
  } catch {
    return {};
  }
}

function remember(value: Remembered): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Private windows and blocked storage keep the page working without the memory.
  }
}

/** Enter on the page itself or on a row's own main control (not on a button of the pane or the header). */
function onRowOrPage(target: EventTarget | null): boolean {
  return (
    !(target instanceof HTMLElement) ||
    target === document.body ||
    target.closest('[data-slot="row-link"], [data-slot="row-select"]') !== null
  );
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

export function InboxPage(props: InboxPageProps): ReactElement {
  const [failed, setFailed] = useState<readonly string[]>([]);
  return (
    <DeferredApprovalsProvider onFailed={setFailed}>
      <InboxContent {...props} failed={failed} />
    </DeferredApprovalsProvider>
  );
}

/**
 * A laptop and wider (inbox.md rule 19): the list and the reading pane stand side by side. 1024 px is where the app's
 * own `lg` breakpoint puts the shell's sidebar beside the content; below it a tablet (portrait, 768 to 1023) is too
 * narrow for a list and a reading pane of a useful width, so it keeps the drawer.
 */
const WIDE_QUERY = '(min-width: 1024px)';
function subscribeWide(notify: () => void): () => void {
  const list = window.matchMedia?.(WIDE_QUERY);
  list?.addEventListener('change', notify);
  return () => list?.removeEventListener('change', notify);
}
function useWide(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia?.(WIDE_QUERY).matches ?? false,
    () => false,
  );
}

/** A function with a fixed identity that always runs the latest one: the memoised rows are handed these. */
function useStable<A extends unknown[], R>(
  fn: (...args: A) => R,
): (...args: A) => R {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}

const PHONE_QUERY = '(max-width: 767px)';
function subscribePhone(notify: () => void): () => void {
  const list = window.matchMedia?.(PHONE_QUERY);
  list?.addEventListener('change', notify);
  return () => list?.removeEventListener('change', notify);
}
/** Below `md`: right on the first frame (no flash of the desktop layout), unlike `useIsMobile`. */
function usePhone(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia?.(PHONE_QUERY).matches ?? false,
    () => false,
  );
}

function InboxContent({
  tone = 'slate',
  failed,
}: InboxPageProps & { readonly failed: readonly string[] }): ReactElement {
  const { t, i18n } = useTranslation();
  const noAccounting = useFeatureOff('accounting');
  const language = i18n.language;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const actions = useInboxActions();
  const deferred = useDeferredApprovals();
  const counts = useInboxCounts();
  const phone = usePhone();
  const wide = useWide();
  // Rule 35: the strips that scroll sideways fade the edge that still hides content.
  const [tabsFadeRef, tabsFade] = useEdgeFade<HTMLDivElement>();
  const [wideTabsFadeRef, wideTabsFade] = useEdgeFade<HTMLDivElement>();
  const [chipsFadeRef, chipsFade] = useEdgeFade<HTMLDivElement>();
  useInboxRefresh();

  // The tab and chip: the address, else what the person used last, else To do when something waits.
  const [remembered] = useState(readRemembered);
  const [defaultTab, setDefaultTab] = useState<InboxTab | null>(null);
  if (defaultTab === null && counts.todo !== undefined)
    setDefaultTab(counts.todo > 0 ? 'todo' : 'all');
  const filters = readFilters(params, {
    tab: remembered.tab ?? defaultTab ?? 'all',
    kind: remembered.kind ?? null,
  });
  const { tab, kind, overdue } = filters;

  // The box keeps its own letters (`SearchBox`) so typing redraws only the box; the list, the address and the server's
  // search follow once the person pauses.
  const [settled, setSettled] = useState(filters.q);
  const [searchReset, setSearchReset] = useState(0);
  const [finding, setFinding] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const paramsRef = useRef(params);
  useEffect(() => {
    paramsRef.current = params;
  });
  useEffect(() => {
    if ((paramsRef.current.get('q') ?? '') === settled) return;
    setParams(filterParams(paramsRef.current, { q: settled }), {
      replace: true,
    });
  }, [settled, setParams]);

  const data = useInboxData({ done: tab === 'done', q: settled });

  // A new message may announce a new task or work item: read those lists again when the unread count moves.
  const seenUnread = useRef(counts.unread);
  const scrollerRef = useRef<HTMLDivElement>(null);
  // When the person did something to a message themselves (read, unread, delete), a change of the count is theirs.
  const lastOwnActionRef = useRef(0);
  // New messages that arrived while the person was reading further down: a banner says how many, so the list never
  // jumps under them (docs/design/inbox-redo.md, section 5).
  const [arrived, setArrived] = useState(0);
  useEffect(() => {
    const before = seenUnread.current;
    const now = counts.unread;
    if (before === now) return;
    seenUnread.current = now;
    if (
      now !== undefined &&
      before !== undefined &&
      now > before &&
      Date.now() - lastOwnActionRef.current > 3000 &&
      (scrollerRef.current?.scrollTop ?? 0) > 80
    )
      setArrived((value) => value + (now - before));
    void queryClient.invalidateQueries({ queryKey: APPROVAL_QUERY });
    void queryClient.invalidateQueries({ queryKey: WORK_QUERY });
  }, [counts.unread, queryClient]);

  const rows = useMemo(() => {
    const byId = new Map(data.items.map((item) => [item.id, item]));
    for (const item of data.found)
      if (!byId.has(item.id)) byId.set(item.id, item);
    const built = buildRows({
      items: [...byId.values()].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
      tasks: data.tasks,
      work: data.work,
      handled: data.handled,
      doneWork: data.doneWork,
      sent: data.sent,
      t,
    });
    // An approval in its undo window already reads approved and no longer waits.
    return built.map((row) =>
      row.task && deferred.waiting.has(row.task.taskId)
        ? {
            ...row,
            needsAction: false,
            overdue: false,
            decision: 'approved' as const,
          }
        : row,
    );
  }, [
    data.items,
    data.found,
    data.tasks,
    data.work,
    data.handled,
    data.doneWork,
    data.sent,
    deferred.waiting,
    t,
  ]);

  const visible = useMemo(
    () => filterRows(rows, { ...filters, q: settled }),
    [rows, filters.tab, filters.kind, filters.overdue, settled],
  );
  const counted = useMemo(
    () => chipCounts(rows, { ...filters, q: settled }),
    [rows, filters.tab, settled],
  );
  // Only the first rows are drawn at once and more as the person scrolls: a tab or chip change mounts about 60 rows
  // instead of every loaded one (inbox.md, rule 7).
  const filterKey = `${filters.tab}|${filters.kind ?? ''}|${filters.overdue}|${settled}`;
  const [shown, setShown] = useState({ key: filterKey, count: ROW_CHUNK });
  if (shown.key !== filterKey) setShown({ key: filterKey, count: ROW_CHUNK });
  const shownCount = shown.key === filterKey ? shown.count : ROW_CHUNK;
  // From WINDOW_FROM rows the list is windowed (`WindowedBlock`), so every loaded row is a block; shorter lists draw
  // 60 rows at a time as the end nears.
  const windowed = visible.length >= WINDOW_FROM;
  const drawn = useMemo(
    () =>
      !windowed && visible.length > shownCount
        ? visible.slice(0, shownCount)
        : visible,
    [visible, shownCount, windowed],
  );
  const groups = useMemo(() => groupByDay(drawn), [drawn]);
  const moreToDraw = drawn.length < visible.length;

  const todoCount =
    counts.todo === undefined
      ? undefined
      : Math.max(0, counts.todo - deferred.waiting.size);

  function setFilter(next: Parameters<typeof filterParams>[1]): void {
    const merged = { tab, kind, ...next };
    remember({ tab: merged.tab, kind: merged.kind });
    setParams(filterParams(params, next), { replace: true });
  }

  // Selection: the drawer's row, the keyboard's cursor and the checked rows.
  const selection = readSelection(params);
  const selectedKey = selection ? selectionKey(selection) : null;
  const [openedAt] = useState(clockText);
  const selectedRow = useMemo(() => {
    if (!selection) return null;
    const found = rows.find(
      (row) =>
        selectionKey(row.selection) === selectedKey ||
        (selection.kind === 'item' && row.itemIds.includes(selection.id)),
    );
    if (found) return found;
    // A link to something that is not in the lists (handled long ago, an older message): the drawer still opens it.
    return {
      key: selectedKey!,
      kind:
        selection.kind === 'task'
          ? 'approval'
          : selection.kind === 'work'
            ? 'work'
            : selection.kind === 'run'
              ? 'sent'
              : 'system',
      selection,
      at: openedAt,
      title: t('inboxPage.drawer.untitled'),
      sentence: null,
      needsAction: false,
      unread: false,
      itemIds: selection.kind === 'item' ? [selection.id] : [],
      count: 1,
      amount: null,
      dueAt: null,
      overdue: false,
      sender: null,
      link: null,
      href: null,
      doc: null,
      statusKey: null,
    } satisfies InboxRow;
  }, [selection, selectedKey, rows, t, openedAt]);
  const [cursor, setCursor] = useState<string | null>(null);
  // The row the reading pane and the drawer show is always the one drawn as open, even when it is a merged row whose
  // key is another message's (`?item=` names one of its messages): inbox.md rule 23.
  const activeKey = selectedRow?.key ?? cursor;
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const checkedRows = visible.filter((row) => checked.has(row.key));
  // Rows that vanish from the list (filtered out, handled) leave the checked set.
  if (checked.size > 0) {
    const keys = new Set(visible.map((row) => row.key));
    const kept = [...checked].filter((key) => keys.has(key));
    if (kept.length !== checked.size) setChecked(new Set(kept));
  }
  // A request that failed leaves its rows checked, to try again; once per failure, so a later refresh of the rows does
  // not check them again after the person cleared the selection.
  const [seenFailure, setSeenFailure] = useState(failed);
  if (failed !== seenFailure) {
    setSeenFailure(failed);
    const again = rows.filter(
      (row) => row.task && failed.includes(row.task.taskId),
    );
    if (again.length > 0) setChecked(new Set(again.map((row) => row.key)));
  }

  const act = useCallback(
    (row: InboxRow, action: 'read' | 'unread' | 'delete') => {
      lastOwnActionRef.current = Date.now();
      for (const id of row.itemIds)
        void actions.mark(id, action).catch(() => undefined);
    },
    [actions],
  );

  // The two-column layout never pushes history for a selection (inbox.md rule 19): J and K and a click would otherwise
  // fill the history and Back would need as many presses. The drawer's layouts push one entry, so Back closes it.
  const open = useStable((row: InboxRow, replace: boolean = false) => {
    setCursor(row.key);
    if (row.unread) act(row, 'read');
    setParams(selectionParams(paramsRef.current, row.selection), {
      replace: replace || wide,
    });
  });

  /** A row's link opened in a new tab: it counts as read and the scroll place is kept. */
  const follow = useStable((row: InboxRow) => {
    setCursor(row.key);
    if (row.unread) act(row, 'read');
    try {
      sessionStorage.setItem(
        `${SCROLL_KEY}${location.key}`,
        String(scrollerRef.current?.scrollTop ?? 0),
      );
    } catch {
      // The place is a convenience: Back still returns to the same tab and filters.
    }
  });

  /**
   * Goes to a row's record. The row is first made the selected one (replacing the entry, no new history), so the
   * record's ×, Esc and Back return to the Inbox with this row open in the pane; the origin is read from the address
   * as it then stands.
   */
  const go = useStable((row: InboxRow, to: string) => {
    follow(row);
    const next = selectionParams(paramsRef.current, row.selection).toString();
    const here = {
      pathname: location.pathname,
      search: wide && next ? `?${next}` : location.search,
      hash: location.hash,
    };
    if (wide) void navigate(here.pathname + here.search, { replace: true });
    void navigate(to, { state: originState(here, t('inboxPage.title')) });
  });

  // Back from a followed link: the same history entry comes back with its tab and filters in the address; the list
  // scrolls to where it was once its rows are drawn.
  const scrollRestored = useRef(false);
  useEffect(() => {
    if (scrollRestored.current || visible.length === 0) return;
    scrollRestored.current = true;
    try {
      const top = Number(
        sessionStorage.getItem(`${SCROLL_KEY}${location.key}`),
      );
      if (top > 0)
        requestAnimationFrame(() =>
          requestAnimationFrame(() => scrollerRef.current?.scrollTo({ top })),
        );
    } catch {
      // Without the saved place the list opens at the top.
    }
  }, [visible.length, location.key]);

  const docHref = useDocumentHref();
  // The two-column list draws the 56 px rows of the v3 mockup; the drawer layouts keep their taller ones.
  const RowView = wide ? PaneRowView : InboxRowView;
  const rowEstimate = wide ? PANE_ROW_ESTIMATE : ROW_ESTIMATE;

  /**
   * Enter: the row's record opens (a notice's page, a document's page); a row with none opens the drawer, or in the
   * two-column layout shows in the pane. Shift+Enter reads the message in the drawer (the narrow layouts only).
   */
  const activate = useStable((row: InboxRow, peek: boolean) => {
    const target =
      row.href ?? (row.doc ? docHref(row.doc.type, row.doc.id) : undefined);
    if (target && !peek) go(row, target);
    else open(row);
  });

  function closeDrawerTo(): string {
    const next = selectionParams(params, null).toString();
    return `${location.pathname}${next ? `?${next}` : ''}`;
  }

  /** Goes to the row after the open one in the list the person sees. */
  function step(by: -1 | 1, only?: (row: InboxRow) => boolean): boolean {
    const list = only ? visible.filter(only) : visible;
    const target = neighbour(list, activeKey, by);
    if (!target || target.key === activeKey) return false;
    open(target, true);
    return true;
  }

  const approvable = (row: InboxRow): boolean =>
    row.kind === 'approval' &&
    row.needsAction &&
    row.decision !== 'approved' &&
    row.task?.kind !== 'consult';

  const defer = deferred.defer;
  /** What the undo toast calls a document: "đơn mua DMH-…", not the row's "Đơn mua chờ bạn duyệt". */
  const spoken = (row: InboxRow): string =>
    row.task
      ? [
          t(row.task.typeTitle, {
            defaultValue: row.task.typeTitle,
          }).toLocaleLowerCase(language),
          row.task.number,
        ]
          .filter(Boolean)
          .join(' ')
      : row.title;
  const api = useApiClient();
  const roadAfter = (task: NonNullable<InboxRow['task']>) =>
    api
      .request<{ data: DocumentRoad }>({
        path: `work/route/${encodeURIComponent(task.type)}/${encodeURIComponent(task.recordId)}`,
      })
      .then(
        (response) =>
          lastLevel(response.data, task.level?.index ?? 0)
            ? afterWords(response.data, t, language)
            : undefined,
        () => undefined,
      );
  const approveRows = useStable((list: readonly InboxRow[]): void => {
    defer(
      list.map((row) => ({
        taskId: row.task!.taskId,
        title: spoken(row),
        comment: '',
        // The ✓ on a row says where the work goes, as the button in the document does.
        after: roadAfter(row.task!),
      })),
    );
    setChecked((current) => {
      const next = new Set(current);
      for (const row of list) next.delete(row.key);
      return next;
    });
  });
  // Stable for the rows (`InboxRowView` is memoised): a new function per render would redraw every row on each click.
  const onCheck = useCallback((target: InboxRow, value: boolean): void => {
    setChecked((current) => {
      const next = new Set(current);
      if (value) next.add(target.key);
      else next.delete(target.key);
      return next;
    });
  }, []);
  const onApproveRow = useCallback(
    (target: InboxRow): void => approveRows([target]),
    [approveRows],
  );
  const onWorkChanged = useCallback((): void => {
    void queryClient.invalidateQueries({ queryKey: WORK_QUERY });
  }, [queryClient]);

  // By the selection, not the listed task: the row drops its task once the decision has gone, the drawer stays on it.
  const decidedHere = (row: InboxRow): boolean => {
    if (row.selection.kind !== 'task') return false;
    const id = row.selection.id;
    return deferred.waiting.has(id) || deferred.sent.has(id);
  };

  const approveFromDrawer = (
    comment: string,
    andNext: boolean,
    after?: string | Promise<string | undefined>,
  ): void => {
    if (!selectedRow?.task) return;
    const current = selectedRow;
    // The next task to decide below this one (the one above when this is the last), found before it drops out of the list.
    const at = visible.findIndex((row) => row.key === current.key);
    const others = visible.filter(
      (row) => row.key !== current.key && approvable(row),
    );
    const next = andNext
      ? (visible.slice(at + 1).find((row) => approvable(row)) ??
        others[others.length - 1] ??
        null)
      : null;
    deferred.defer([
      {
        taskId: current.task!.taskId,
        title: spoken(current),
        number: current.task!.number ?? undefined,
        comment,
        ...(after ? { after } : {}),
      },
    ]);
    if (andNext) {
      if (next) open(next, true);
      else void navigate(closeDrawerTo(), { replace: true });
    }
  };

  /** The next task still to decide, for a drawer whose own task is decided. */
  const openNextTask = (): void => {
    if (!selectedRow) return;
    const at = visible.findIndex((row) => row.key === selectedRow.key);
    const next =
      visible.slice(at + 1).find((row) => approvable(row)) ??
      visible
        .filter((row) => row.key !== selectedRow.key && approvable(row))
        .at(-1);
    if (next) open(next, true);
  };

  const position = selectedRow
    ? visible.findIndex((row) => row.key === selectedRow.key)
    : -1;
  const [confirming, setConfirming] = useState(false);
  const [delegations, setDelegations] = useState(false);
  // `/inbox?delegations=1` (Hồ sơ › Vắng mặt › "Đặt ở Hộp thư") opens the delegations sheet; closing it clears the address.
  const delegationsFromAddress = params.get('delegations') === '1';
  const [delegating, setDelegating] = useState(false);
  const [delegationRevision, setDelegationRevision] = useState(0);
  const [shortcuts, setShortcuts] = useState(false);

  // Reading everything marks every message; with a filter it marks what the list shows.
  const unreadShown = visible.filter((row) => row.unread);
  const everything =
    (tab === 'all' || tab === 'unread') && !kind && !overdue && !settled;
  const readAll = async (): Promise<void> => {
    if (everything) await actions.readAll().catch(() => undefined);
    else for (const row of unreadShown) act(row, 'read');
  };

  // The loaded list grows as the person scrolls: a sentinel near the bottom loads the next page.
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasMore, loadingMore, fetchMore } = data;
  useEffect(() => {
    const node = sentinel.current;
    if (
      !node ||
      (!hasMore && !moreToDraw) ||
      typeof IntersectionObserver === 'undefined'
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        if (moreToDraw)
          setShown((current) => ({
            ...current,
            count: current.count + ROW_CHUNK,
          }));
        else if (!loadingMore) fetchMore();
      },
      { root: scrollerRef.current, rootMargin: '400px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, moreToDraw, loadingMore, fetchMore, drawn.length]);

  // Keys: j / k move, Enter opens, x picks, u toggles read, e approves, / searches, Backspace deletes.
  const keys = useRef({ visible, activeKey, selectedKey, checked, wide });
  useEffect(() => {
    keys.current = { visible, activeKey, selectedKey, checked, wide };
  });
  const handlers = useRef({
    open,
    activate,
    act,
    approveRows,
    setChecked,
    approvable,
  });
  useEffect(() => {
    handlers.current = {
      open,
      activate,
      act,
      approveRows,
      setChecked,
      approvable,
    };
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target)) return;
      if (
        document.querySelector(
          '[role="alertdialog"], [role="dialog"]:not([data-slot="route-overlay-content"])',
        )
      )
        return;
      const state = keys.current;
      const key = event.key.toLowerCase();
      const current = state.visible.find((row) => row.key === state.activeKey);
      if (key === 'j' || key === 'k') {
        const target = neighbour(
          state.visible,
          current?.key ?? null,
          key === 'j' ? 1 : -1,
        );
        if (!target) return;
        event.preventDefault();
        setCursor(target.key);
        if (state.selectedKey || state.wide)
          handlers.current.open(target, true);
        // The row's block may not be drawn yet in a long list: wait a frame for it.
        requestAnimationFrame(() =>
          document
            .querySelector(`[data-inbox-row="${CSS.escape(target.key)}"]`)
            ?.scrollIntoView?.({ block: 'nearest' }),
        );
      } else if (
        key === 'enter' &&
        current &&
        (state.wide ? onRowOrPage(event.target) : !state.selectedKey)
      ) {
        event.preventDefault();
        handlers.current.activate(current, event.shiftKey);
      } else if (key === 'x' && current) {
        handlers.current.setChecked((value) => {
          const next = new Set(value);
          if (next.has(current.key)) next.delete(current.key);
          else next.add(current.key);
          return next;
        });
      } else if (key === 'u' && current && current.itemIds.length > 0) {
        handlers.current.act(current, current.unread ? 'read' : 'unread');
      } else if (
        key === 'e' &&
        current &&
        handlers.current.approvable(current)
      ) {
        handlers.current.approveRows([current]);
      } else if (event.key === '?') {
        event.preventDefault();
        setShortcuts(true);
      } else if (key === '/') {
        event.preventDefault();
        setFinding(true);
        requestAnimationFrame(() => searchRef.current?.focus());
      } else if (
        (event.key === 'Backspace' || event.key === 'Delete') &&
        current &&
        current.itemIds.length > 0 &&
        !current.needsAction
      ) {
        event.preventDefault();
        handlers.current.act(current, 'delete');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const searching = settled.trim().length > 0;

  // Nothing of the loaded pages passes the tab or chip while older pages remain: load them until something does.
  const emptyButMore = visible.length === 0 && hasMore && !searching;
  useEffect(() => {
    if (emptyButMore && data.loaded && !loadingMore) fetchMore();
  }, [emptyButMore, data.loaded, loadingMore, fetchMore]);
  // The open message is always on the list and in view (owner 2026-12-04, inbox.md rule 23): the pane and the list must
  // never disagree. Opened by an address (an old notice, Back from a record) the message may be on a page not loaded
  // yet, so older pages load until it shows (at most MAX_FIND_PAGES), or hidden by the tab, chip or search, so the
  // filters step aside, once per message, to the nearest ones that show it.
  const findPages = useRef(0);
  const findAt = useRef(-1);
  const reconciled = useRef<string | null>(null);
  useEffect(() => {
    if (!selection || !selectedRow || !data.loaded) return;
    const real = rows.find((row) => row.key === selectedRow.key);
    if (!real) {
      if (
        selection.kind === 'item' &&
        hasMore &&
        !loadingMore &&
        findAt.current !== data.items.length &&
        findPages.current < MAX_FIND_PAGES
      ) {
        // Once per page that arrived: this effect also runs on every render, and a second call would cancel the first.
        findAt.current = data.items.length;
        findPages.current += 1;
        fetchMore();
      }
      return;
    }
    if (reconciled.current === selectedKey) return;
    reconciled.current = selectedKey;
    if (visible.some((row) => row.key === real.key)) return;
    const show = (['all', tab, 'done'] as const).find((candidate) =>
      rowInFilters(real, {
        tab: candidate,
        kind: null,
        overdue: false,
        q: '',
      }),
    );
    if (!show) return;
    remember({ tab: show, kind: null });
    // eslint-disable-next-line react-hooks/set-state-in-effect, @eslint-react/set-state-in-effect -- the address names a message the filters hide: step them aside once
    setSettled('');
    setSearchReset((value) => value + 1);
    setParams(
      selectionParams(
        filterParams(paramsRef.current, {
          tab: show,
          kind: null,
          overdue: false,
          q: '',
        }),
        selection,
      ),
      { replace: true },
    );
  }, [
    selection,
    selectedKey,
    selectedRow,
    rows,
    visible,
    tab,
    data.loaded,
    data.items.length,
    hasMore,
    loadingMore,
    fetchMore,
    setParams,
  ]);

  // Two columns arrive with the first message already open (mockup `mo-hop-thu`): once, without marking it read, and
  // never over a message the address names.
  const greeted = useRef(false);
  const firstRow = visible[0];
  useEffect(() => {
    if (greeted.current || !wide || !firstRow) return;
    greeted.current = true;
    if (readSelection(paramsRef.current)) return;
    // The row draws as open from the address alone.
    setParams(selectionParams(paramsRef.current, firstRow.selection), {
      replace: true,
    });
  }, [wide, firstRow, setParams]);

  // The row the pane shows scrolls into view when it is chosen by the address, J and K, a click at the edge or Back from
  // a record; a list that draws 60 rows at a time first draws as far as that row.
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    if (!activeKey) {
      scrolledTo.current = null;
      return;
    }
    const index = visible.findIndex((row) => row.key === activeKey);
    if (index === -1 || scrolledTo.current === activeKey) return;
    if (!windowed && index >= shownCount) {
      // eslint-disable-next-line react-hooks/set-state-in-effect, @eslint-react/set-state-in-effect -- the open message is not drawn yet: grow the window to it before scrolling
      setShown((current) => ({
        ...current,
        count: Math.max(current.count, index + 1 + ROW_CHUNK),
      }));
      return;
    }
    let frames = 0;
    let handle = 0;
    const place = (): void => {
      const node = document.querySelector(
        `[data-inbox-row="${CSS.escape(activeKey)}"]`,
      );
      if (node) {
        scrolledTo.current = activeKey;
        node.scrollIntoView?.({ block: 'nearest' });
      } else if (frames < 12) {
        frames += 1;
        handle = requestAnimationFrame(place);
      }
    };
    handle = requestAnimationFrame(place);
    return () => cancelAnimationFrame(handle);
  }, [activeKey, visible, windowed, shownCount, drawn.length]);

  // The batch Duyệt is for the picked rows that can be decided; plain messages picked beside them stay picked (#306).
  const toApprove = checkedRows.filter((row) => allApprovable([row]));
  const pickedTotal = selectionTotal(toApprove);
  const batchApproval = toApprove.length > 0;

  const tabLabel = (value: InboxTab): string => t(`inboxPage.tabs.${value}`);
  const tabCount = (value: InboxTab): number | undefined =>
    value === 'todo'
      ? todoCount
      : value === 'unread'
        ? counts.unread
        : undefined;

  // "…": the delegations and the keyboard shortcuts (the bottom strip of keys is gone).
  const moreMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant='ghost'
            size='icon'
            className='size-8 shrink-0 text-muted-foreground pointer-coarse:size-11 md:pointer-coarse:size-10'
            aria-label={t('inboxPage.more')}
            title={t('inboxPage.more')}
          />
        }
      >
        <MoreHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-auto min-w-48'>
        {phone ? (
          <>
            <DropdownMenuItem
              className='min-h-11'
              disabled={actions.pending || unreadShown.length === 0}
              onClick={() => void readAll()}
            >
              <CheckCheckIcon />
              {t('inboxPage.readAll')}
            </DropdownMenuItem>
            {INBOX_KINDS.filter(
              (value) =>
                (value !== 'sent' || tab === 'done') &&
                (value !== 'accounting' || !noAccounting),
            ).map((value) => (
              <DropdownMenuCheckboxItem
                key={value}
                className='min-h-11'
                checked={kind === value}
                onCheckedChange={() =>
                  setFilter({ kind: kind === value ? null : value })
                }
              >
                {t(`inboxPage.kinds.${value}`)}
                {counted.byKind[value] > 0
                  ? ` (${capCount(counted.byKind[value])})`
                  : ''}
              </DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuCheckboxItem
              className='min-h-11'
              checked={overdue}
              onCheckedChange={() => setFilter({ overdue: !overdue })}
            >
              {t('inboxPage.chips.overdue')}
            </DropdownMenuCheckboxItem>
          </>
        ) : null}
        {selectedRow && selectedRow.itemIds.length > 0 ? (
          <>
            <DropdownMenuItem
              className='pointer-coarse:min-h-11'
              onClick={() => act(selectedRow, 'unread')}
            >
              <MailIcon />
              {t('inboxPage.actions.markUnread')}
            </DropdownMenuItem>
            <DropdownMenuItem
              className='pointer-coarse:min-h-11'
              onClick={() => {
                act(selectedRow, 'delete');
                if (!step(1)) void navigate(closeDrawerTo(), { replace: true });
              }}
            >
              <Trash2Icon />
              {t('inboxPage.actions.delete')}
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuItem
          className='pointer-coarse:min-h-11'
          onClick={() => setDelegations(true)}
        >
          <UserRoundCheckIcon />
          {t('approval.delegation.mine')}
        </DropdownMenuItem>
        <DropdownMenuItem
          className='pointer-coarse:min-h-11'
          onClick={() => setShortcuts(true)}
        >
          <KeyboardIcon />
          {t('inboxPage.shortcuts.menu')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const selectionBar = (
    <div
      role='toolbar'
      aria-label={t('inboxPage.selection.label')}
      data-testid='inbox-selection-bar'
      className='flex shrink-0 flex-wrap items-center gap-2 border-b bg-hover px-4 py-2 md:px-6'
    >
      <span className='text-sm font-medium'>
        {t('inboxPage.selection.picked', { count: checkedRows.length })}
      </span>
      {batchApproval && pickedTotal.withAmount > 0 ? (
        <span
          data-testid='inbox-selection-total'
          className='text-sm text-muted-foreground tabular-nums'
        >
          {formatMoney(pickedTotal.total, language)}
        </span>
      ) : null}
      <span className='ml-auto flex flex-wrap items-center gap-2'>
        {batchApproval ? (
          <Button
            data-action='approve-many'
            className='pointer-coarse:min-h-11'
            onClick={() => setConfirming(true)}
          >
            <CheckIcon data-icon='inline-start' />
            {t('inboxPage.selection.approve', {
              count: toApprove.length,
            })}
          </Button>
        ) : null}
        {checkedRows.some((row) => row.itemIds.length > 0) ? (
          <>
            <Button
              variant='outline'
              className='pointer-coarse:min-h-11'
              onClick={() => {
                for (const row of checkedRows) act(row, 'read');
                setChecked(new Set());
              }}
            >
              <MailOpenIcon data-icon='inline-start' />
              {t('inboxPage.actions.markRead')}
            </Button>
            {checkedRows.every((row) => !row.needsAction) ? (
              <Button
                variant='outline'
                className='pointer-coarse:min-h-11'
                onClick={() => {
                  for (const row of checkedRows) act(row, 'delete');
                  setChecked(new Set());
                }}
              >
                <Trash2Icon data-icon='inline-start' />
                {t('inboxPage.actions.delete')}
              </Button>
            ) : null}
          </>
        ) : null}
        <Button
          variant='ghost'
          className='pointer-coarse:min-h-11'
          onClick={() => setChecked(new Set())}
        >
          {t('inboxPage.selection.clear')}
        </Button>
      </span>
    </div>
  );

  // The laptop's list head, as the v3 mockup draws it (inbox.md rule 21): no title (the app bar says "Hộp thư") and no
  // to-do sentence (the count sits on the "Cần xử lý" tab); tabs with "Đọc hết" and "…" on one line, the search, then
  // small chips that wrap instead of being cut.
  const wideTop = (
    <div
      data-testid='inbox-list-head'
      className='flex shrink-0 flex-col gap-2 px-3 pt-2.5 pb-2'
    >
      <h1 className='sr-only'>{t('inboxPage.title')}</h1>
      {checkedRows.length > 0 ? (
        selectionBar
      ) : (
        <>
          {/* The four tabs are read whole: where the list column is too narrow for them and the tools, the tools take
              the next line (#187). */}
          <div className='flex flex-wrap items-center gap-1'>
            <Tabs
              value={tab}
              className='min-w-fit flex-1'
              onValueChange={(value) => setFilter({ tab: value as InboxTab })}
            >
              <TabsList
                ref={wideTabsFadeRef}
                onScroll={wideTabsFade.onScroll}
                style={wideTabsFade.style}
                className='h-auto max-w-full justify-start gap-0.5 overflow-x-auto bg-transparent p-0'
              >
                {INBOX_TABS.map((value) => {
                  const count = tabCount(value);
                  return (
                    <TabsTrigger
                      key={value}
                      value={value}
                      className='group/tab h-8 flex-none shrink-0 gap-1.5 rounded-[7px] px-1.5 text-[0.8125rem] xl:px-2.5 xl:text-14 data-active:bg-muted data-active:font-semibold data-active:shadow-none dark:data-active:bg-muted pointer-coarse:h-10'
                    >
                      {tabLabel(value)}
                      {count !== undefined && count > 0 ? (
                        <span
                          data-testid={`inbox-tab-count-${value}`}
                          className='text-12 font-normal text-muted-foreground tabular-nums group-data-[active]/tab:text-primary'
                        >
                          {capCount(count)}
                        </span>
                      ) : null}
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </Tabs>
            <div className='ml-auto flex items-center gap-1'>
              {data.refreshing && data.loaded ? (
                <Spinner
                  className='size-4 text-muted-foreground'
                  aria-label={t('inboxPage.loading')}
                />
              ) : null}
              {/* Mockup dv-q8: the search and the type filter are two buttons; the box opens when asked for. */}
              <Button
                variant='ghost'
                size='icon'
                className='size-8 shrink-0 text-muted-foreground pointer-coarse:size-10'
                aria-label={t('inboxPage.search.open')}
                title={t('inboxPage.search.open')}
                aria-expanded={finding || Boolean(settled)}
                onClick={() => {
                  setFinding((value) => !value);
                  if (settled) {
                    setSettled('');
                    setSearchReset((value) => value + 1);
                  }
                  requestAnimationFrame(() => searchRef.current?.focus());
                }}
              >
                <SearchIcon />
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant='ghost'
                      size='icon'
                      data-testid='inbox-chips'
                      className={cn(
                        'size-8 shrink-0 text-muted-foreground pointer-coarse:size-10',
                        (kind !== null || overdue) && 'bg-accent text-primary',
                      )}
                      aria-label={t('inboxPage.chips.label')}
                      title={t('inboxPage.chips.label')}
                    />
                  }
                >
                  <ListFilterIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end' className='w-auto min-w-52'>
                  {INBOX_KINDS.filter(
                    (value) =>
                      (value !== 'sent' || tab === 'done') &&
                      (value !== 'accounting' || !noAccounting),
                  ).map((value) => (
                    <DropdownMenuCheckboxItem
                      key={value}
                      data-chip={value}
                      className='pointer-coarse:min-h-11'
                      checked={kind === value}
                      onCheckedChange={(on) =>
                        setFilter({ kind: on ? value : null })
                      }
                    >
                      <span className='flex-1'>
                        {t(`inboxPage.kinds.${value}`)}
                      </span>
                      <span className='tabular-nums text-muted-foreground'>
                        {counted.byKind[value] || ''}
                      </span>
                    </DropdownMenuCheckboxItem>
                  ))}
                  <DropdownMenuCheckboxItem
                    data-chip='overdue'
                    className='pointer-coarse:min-h-11'
                    checked={overdue}
                    onCheckedChange={(on) => setFilter({ overdue: on })}
                  >
                    <span className='flex-1'>
                      {t('inboxPage.chips.overdue')}
                    </span>
                    <span className='tabular-nums text-muted-foreground'>
                      {counted.overdue || ''}
                    </span>
                  </DropdownMenuCheckboxItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                variant='ghost'
                size='icon'
                className='size-8 shrink-0 text-muted-foreground pointer-coarse:size-10'
                disabled={actions.pending || unreadShown.length === 0}
                aria-label={t('inboxPage.readAll')}
                title={t('inboxPage.readAll')}
                onClick={() => void readAll()}
              >
                <CheckCheckIcon />
              </Button>
              {moreMenu}
            </div>
          </div>
          {finding || settled ? (
            <div className='flex'>
              <SearchBox
                key={searchReset}
                initial={settled}
                narrow
                settled={settled}
                inputRef={searchRef}
                onSettled={setSettled}
              />
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  const searchBox = (
    <SearchBox
      key={searchReset}
      initial={settled}
      narrow={wide || phone}
      settled={settled}
      inputRef={searchRef}
      onSettled={setSettled}
    />
  );

  const topBlock = (
    <>
      {phone ? null : (
        <header className='flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-2 pb-1 md:px-6 md:pt-3 md:pb-3'>
          <h1 className='font-heading text-20 font-semibold tracking-tight max-md:sr-only'>
            {t('inboxPage.title')}
          </h1>
          {todoCount !== undefined && todoCount > 0 ? (
            <span
              data-testid='inbox-todo-label'
              className='inline-flex h-[1.375rem] items-center gap-1.5 rounded-full bg-tone-amber-surface max-md:mr-auto px-2.5 text-xs font-semibold whitespace-nowrap text-tone-amber-foreground tabular-nums'
            >
              <span className='max-md:hidden'>
                {t('inboxPage.todoLabel', { count: todoCount })}
              </span>
              <span className='md:hidden'>
                {t('inboxPage.todoShort', { count: todoCount })}
              </span>
            </span>
          ) : todoCount === 0 ? (
            <span
              data-testid='inbox-todo-label'
              className='text-sm text-muted-foreground max-md:min-w-0 max-md:flex-1 max-md:basis-0 max-md:truncate'
            >
              {t('inboxPage.todoNone')}
            </span>
          ) : null}
          {data.refreshing && data.loaded ? (
            <Spinner
              className='size-4 text-muted-foreground'
              aria-label={t('inboxPage.loading')}
            />
          ) : null}
          <div
            className={cn(
              'ml-auto flex min-w-0 items-center gap-2 max-md:contents',
              wide && 'w-full',
            )}
          >
            {searchBox}
            <Button
              variant='outline'
              className='pointer-coarse:min-h-11 max-md:size-11 max-md:px-0'
              disabled={actions.pending || unreadShown.length === 0}
              aria-label={t('inboxPage.readAll')}
              onClick={() => void readAll()}
            >
              <CheckCheckIcon data-icon='inline-start' />
              <span className='max-md:sr-only'>{t('inboxPage.readAll')}</span>
            </Button>
            {moreMenu}
          </div>
        </header>
      )}

      {checkedRows.length > 0 ? (
        selectionBar
      ) : (
        <div className='shrink-0 max-md:contents'>
          <div className='flex items-center gap-4 bg-background px-4 py-0 max-md:sticky max-md:top-0 max-md:z-[2] max-md:flex-wrap max-md:gap-x-1 max-md:py-1 md:px-6 md:pt-0 md:pb-3'>
            <Tabs
              value={tab}
              className='min-w-0 max-w-full max-md:flex-1 max-md:basis-0'
              onValueChange={(value) => setFilter({ tab: value as InboxTab })}
            >
              <TabsList
                ref={tabsFadeRef}
                onScroll={tabsFade.onScroll}
                style={tabsFade.style}
                className='h-9 max-w-full justify-start overflow-x-auto bg-muted pointer-coarse:h-11 max-md:pointer-coarse:h-10 max-md:p-0.5'
              >
                {INBOX_TABS.map((value) => {
                  const count = tabCount(value);
                  return (
                    <TabsTrigger
                      key={value}
                      value={value}
                      className='h-[1.875rem] flex-none shrink-0 gap-1.5 px-3 pointer-coarse:h-9 max-md:pointer-coarse:h-[2.125rem]'
                    >
                      {tabLabel(value)}
                      {count !== undefined && count > 0 ? (
                        <span
                          data-testid={`inbox-tab-count-${value}`}
                          className={cn(
                            'inline-flex h-[1.125rem] min-w-5 items-center justify-center rounded-full px-1.5 text-12 font-semibold tabular-nums',
                            value === 'todo'
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted-foreground/20 text-foreground/80',
                          )}
                        >
                          {capCount(count)}
                        </span>
                      ) : null}
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </Tabs>
            <span
              className={cn(
                'ml-auto hidden text-[0.8125rem] whitespace-nowrap text-muted-foreground md:inline',
                wide && 'md:hidden',
              )}
            >
              {t('inboxPage.sort')}
            </span>
            {phone ? (
              <>
                {searchBox}
                {moreMenu}
              </>
            ) : null}
          </div>
          {/* A phone filters by kind from "⋯": one row of tabs above the list. */}
          <div className='relative max-md:hidden'>
            <div
              role='group'
              aria-label={t('inboxPage.chips.label')}
              data-testid='inbox-chips'
              ref={chipsFadeRef}
              onScroll={chipsFade.onScroll}
              style={chipsFade.style}
              className='flex gap-2 overflow-x-auto px-4 pt-1.5 pb-2 [scrollbar-width:none] md:pt-0 md:pb-3 md:px-6 [&::-webkit-scrollbar]:hidden'
            >
              {INBOX_KINDS.filter(
                (value) =>
                  (value !== 'sent' || tab === 'done') &&
                  (value !== 'accounting' || !noAccounting),
              ).map((value) => (
                <Chip
                  key={value}
                  kind={value}
                  count={counted.byKind[value]}
                  pressed={kind === value}
                  onClick={() =>
                    setFilter({ kind: kind === value ? null : value })
                  }
                >
                  {t(`inboxPage.kinds.${value}`)}
                </Chip>
              ))}
              <Chip
                kind='overdue'
                count={counted.overdue}
                pressed={overdue}
                onClick={() => setFilter({ overdue: !overdue })}
              >
                {t('inboxPage.chips.overdue')}
              </Chip>
            </div>
            <span
              aria-hidden='true'
              className='pointer-events-none absolute top-0 right-0 bottom-2 w-10 md:bottom-3 bg-gradient-to-l from-background to-transparent md:hidden'
            />
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className='laptop-zoom flex h-full min-h-0 flex-col'>
      <div className='flex min-h-0 flex-1'>
        <div
          data-testid='inbox-list-column'
          className={cn(
            'flex min-h-0 min-w-0 flex-col',
            wide ? 'w-[clamp(22rem,40%,34rem)] shrink-0 border-r' : 'flex-1',
          )}
        >
          {phone ? null : wide ? wideTop : topBlock}

          <div className='relative flex min-h-0 flex-1 flex-col border-t'>
            {arrived > 0 ? (
              <Button
                data-testid='inbox-new-banner'
                className='absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-full shadow-md pointer-coarse:min-h-11'
                onClick={() => {
                  scrollerRef.current?.scrollTo({ top: 0 });
                  setArrived(0);
                }}
              >
                <ArrowUpIcon data-icon='inline-start' />
                {t('inboxPage.newMessages', { count: arrived })}
              </Button>
            ) : null}
            <div
              ref={scrollerRef}
              className='min-h-0 flex-1 overflow-y-auto scroll-pt-2 max-md:scroll-pt-14'
              onScroll={(event) => {
                if (arrived > 0 && event.currentTarget.scrollTop <= 80)
                  setArrived(0);
              }}
            >
              {phone ? topBlock : null}
              {data.failed ? (
                <div className='p-4 md:px-6'>
                  <Alert variant='destructive' data-with-action=''>
                    <AlertCircleIcon />
                    <AlertTitle>{t('inboxPage.error.title')}</AlertTitle>
                    <AlertDescription>
                      {t('inboxPage.error.description')}
                    </AlertDescription>
                    <AlertAction>
                      <Button variant='outline' size='sm' onClick={data.retry}>
                        {t('inboxPage.error.retry')}
                      </Button>
                    </AlertAction>
                  </Alert>
                </div>
              ) : !data.loaded ? (
                <div
                  role='status'
                  aria-label={t('inboxPage.loading')}
                  className='divide-y'
                >
                  {Array.from({ length: 6 }, (_, index) => (
                    <div
                      key={index}
                      className='flex items-center gap-3 px-4 py-3 md:px-6'
                    >
                      <Skeleton className='size-11 rounded-lg' />
                      <div className='grid flex-1 gap-2'>
                        <Skeleton className='h-4 w-2/3' />
                        <Skeleton className='h-3 w-1/2' />
                      </div>
                      <Skeleton className='hidden h-8 w-20 md:block' />
                    </div>
                  ))}
                </div>
              ) : visible.length === 0 && hasMore && !searching ? (
                // A chip or tab shows nothing of what is loaded yet while older messages are still unloaded: keep loading
                // them (effect above) instead of claiming the filter is empty (owner 2026-12-04: "Nhắc đến" showed none).
                <div
                  role='status'
                  aria-label={t('inboxPage.loading')}
                  className='divide-y'
                >
                  {Array.from({ length: 3 }, (_, index) => (
                    <div
                      key={index}
                      className='flex items-center gap-3 px-4 py-3 md:px-6'
                    >
                      <Skeleton className='size-11 rounded-lg' />
                      <div className='grid flex-1 gap-2'>
                        <Skeleton className='h-4 w-2/3' />
                        <Skeleton className='h-3 w-1/2' />
                      </div>
                    </div>
                  ))}
                </div>
              ) : visible.length === 0 ? (
                <div className='grid place-items-center px-4 py-10'>
                  {searching && data.searching ? (
                    <p role='status' className='text-sm text-muted-foreground'>
                      {t('inboxPage.search.searching')}
                    </p>
                  ) : searching || kind || overdue ? (
                    <EmptyState
                      variant='filtered'
                      icon={InboxIcon}
                      tone={tone}
                      title={
                        searching
                          ? t('inboxPage.empty.noMatch', {
                              query: settled.trim(),
                            })
                          : t('inboxPage.empty.noMatchFilter')
                      }
                      description={t('inboxPage.empty.noMatchDescription')}
                      onClearFilters={() => {
                        setSettled('');
                        setSearchReset((value) => value + 1);
                        setFilter({ kind: null, overdue: false, q: '' });
                      }}
                    />
                  ) : (
                    <EmptyState
                      icon={InboxIcon}
                      tone={tone}
                      title={t(`inboxPage.empty.${tab}.title`)}
                      description={t(`inboxPage.empty.${tab}.description`)}
                      action={
                        tab === 'todo' || tab === 'unread' ? (
                          <Button
                            variant='outline'
                            onClick={() => setFilter({ tab: 'all' })}
                          >
                            {t('inboxPage.empty.seeAll')}
                          </Button>
                        ) : undefined
                      }
                    />
                  )}
                </div>
              ) : (
                <div data-picking={checked.size > 0} className='group/list'>
                  {groups.map((group, groupIndex) => {
                    const slices: InboxRow[][] = [];
                    for (let at = 0; at < group.rows.length; at += BLOCK_ROWS)
                      slices.push(group.rows.slice(at, at + BLOCK_ROWS));
                    // A day's header scrolls with its rows and never sticks (owner 2026-12-04, iPhone shot: a pinned header
                    // hid the only row of its day, and two headers stacked).
                    return (
                      <section key={group.id} data-day-group={group.id}>
                        {slices.map((slice, sliceIndex) => {
                          const content = (
                            <>
                              {sliceIndex === 0 && wide ? (
                                // The laptop's day label is plain words (dv-q8): no icon, no rule, no count.
                                <h2 className='px-4 pt-3 pb-1 text-12 font-semibold text-muted-foreground'>
                                  {group.kind === 'earlier'
                                    ? new Date(group.day).toLocaleDateString(
                                        language,
                                        {
                                          weekday: 'long',
                                          day: 'numeric',
                                          month: 'numeric',
                                        },
                                      )
                                    : t(`inboxPage.days.${group.kind}`)}
                                </h2>
                              ) : null}
                              {sliceIndex === 0 && !wide ? (
                                <div className='flex items-center gap-2 px-4 pt-3.5 pb-1.5 text-xs md:px-6'>
                                  <h2 className='flex items-center gap-2 font-semibold text-muted-foreground'>
                                    <CalendarIcon
                                      className='size-3.5'
                                      aria-hidden='true'
                                    />
                                    {group.kind === 'earlier'
                                      ? new Date(group.day).toLocaleDateString(
                                          language,
                                          {
                                            weekday: 'long',
                                            day: 'numeric',
                                            month: 'numeric',
                                            year: 'numeric',
                                          },
                                        )
                                      : t(`inboxPage.days.${group.kind}`)}
                                    <span className='font-normal tracking-normal normal-case'>
                                      {t('inboxPage.days.count', {
                                        count: group.rows.length,
                                      })}
                                    </span>
                                  </h2>
                                  <span
                                    aria-hidden='true'
                                    className='h-px flex-1 bg-border'
                                  />
                                  {group.rows.some((row) => row.unread) ? (
                                    <Button
                                      variant='ghost'
                                      size='sm'
                                      className='bg-muted font-medium pointer-coarse:min-h-11'
                                      data-action='read-group'
                                      onClick={() => {
                                        for (const row of group.rows)
                                          if (row.unread) act(row, 'read');
                                      }}
                                    >
                                      {t('inboxPage.readGroup')}
                                    </Button>
                                  ) : null}
                                </div>
                              ) : null}
                              <ul className={wide ? undefined : 'divide-y'}>
                                {slice.map((row) => (
                                  <RowView
                                    key={row.key}
                                    row={row}
                                    selected={row.key === activeKey}
                                    checked={checked.has(row.key)}
                                    onOpen={open}
                                    onFollow={follow}
                                    onGo={go}
                                    pane={wide}
                                    docHref={docHref}
                                    onCheck={onCheck}
                                    onApprove={onApproveRow}
                                    onChanged={onWorkChanged}
                                  />
                                ))}
                              </ul>
                            </>
                          );
                          if (!windowed)
                            return (
                              <Fragment key={sliceIndex}>{content}</Fragment>
                            );
                          const heldKey = activeKey;
                          return (
                            <WindowedBlock
                              key={sliceIndex}
                              root={scrollerRef}
                              estimate={
                                slice.length * rowEstimate +
                                (sliceIndex === 0 ? 44 : 0)
                              }
                              eager={groupIndex === 0 && sliceIndex < 3}
                              force={
                                heldKey !== null &&
                                slice.some((row) => row.key === heldKey)
                              }
                            >
                              {content}
                            </WindowedBlock>
                          );
                        })}
                      </section>
                    );
                  })}
                  <div ref={sentinel} aria-hidden='true' className='h-px' />
                  {data.hasMore ? (
                    <div className='flex justify-center p-3'>
                      <Button
                        variant='ghost'
                        size='sm'
                        disabled={data.loadingMore}
                        onClick={data.fetchMore}
                      >
                        {data.loadingMore ? (
                          <Spinner data-icon='inline-start' />
                        ) : null}
                        {t('inboxPage.loadMore')}
                      </Button>
                    </div>
                  ) : (
                    <p className='px-4 py-3 text-center text-xs text-muted-foreground'>
                      {t('inboxPage.end')}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        {wide ? (
          <section
            data-testid='inbox-pane'
            aria-label={t('inboxPage.pane.label')}
            className='flex min-h-0 min-w-0 flex-1 flex-col bg-background'
          >
            <InboxPane
              row={selectedRow}
              hasPrevious={position > 0}
              hasNext={position !== -1 && position < visible.length - 1}
              position={position + 1}
              total={visible.length}
              onStep={(by) => step(by)}
              approved={selectedRow ? decidedHere(selectedRow) : false}
              onApprove={approveFromDrawer}
              onNext={openNextTask}
              onClose={() => void navigate(closeDrawerTo(), { replace: true })}
              canGoNext={
                selectedRow
                  ? visible.some(
                      (row) => row.key !== selectedRow.key && approvable(row),
                    )
                  : false
              }
              onRead={(row, read) => act(row, read ? 'read' : 'unread')}
              onDelete={(row) => {
                act(row, 'delete');
                if (!step(1)) void navigate(closeDrawerTo(), { replace: true });
              }}
              onGo={go}
              todo={todoCount}
              unread={counts.unread}
            />
          </section>
        ) : null}
      </div>
      <Dialog open={shortcuts} onOpenChange={setShortcuts}>
        <DialogContent className='sm:max-w-sm'>
          <DialogHeader>
            <DialogTitle>{t('inboxPage.shortcuts.title')}</DialogTitle>
          </DialogHeader>
          <ul data-testid='inbox-shortcuts' className='grid gap-2.5 text-sm'>
            {(
              [
                [['J', 'K'], 'move'],
                [['Enter'], 'open'],
                [['X'], 'pick'],
                [['E'], 'approve'],
                [['U'], 'toggleRead'],
                [['/'], 'search'],
                [['Backspace'], 'delete'],
              ] as const
            ).map(([combo, label]) => (
              <li key={label} className='flex items-center gap-3'>
                <span className='flex w-24 shrink-0 gap-1'>
                  {combo.map((key) => (
                    <Kbd key={key}>{key}</Kbd>
                  ))}
                </span>
                <span className='text-muted-foreground'>
                  {t(`inboxPage.keys.${label}`)}
                </span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>

      {selectedRow && !wide ? (
        <InboxDrawer
          key={
            selectedRow.selection.kind === 'run' ? selectedRow.key : 'drawer'
          }
          row={selectedRow}
          closeTo={closeDrawerTo()}
          hasPrevious={position > 0}
          hasNext={position !== -1 && position < visible.length - 1}
          position={position + 1}
          total={visible.length}
          onStep={(by) => step(by)}
          approved={decidedHere(selectedRow)}
          onApprove={approveFromDrawer}
          onNext={openNextTask}
          onClose={() => void navigate(closeDrawerTo(), { replace: true })}
          canGoNext={visible.some(
            (row) => row.key !== selectedRow.key && approvable(row),
          )}
          onRead={(row, read) => act(row, read ? 'read' : 'unread')}
          onDelete={(row) => {
            act(row, 'delete');
            if (!step(1)) void navigate(closeDrawerTo(), { replace: true });
          }}
        />
      ) : null}

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        tone='neutral'
        title={t('inboxPage.confirm.title', { count: toApprove.length })}
        description={t('inboxPage.confirm.description')}
        confirmLabel={t('inboxPage.confirm.confirm', {
          count: toApprove.length,
        })}
        onConfirm={() => {
          setConfirming(false);
          approveRows(toApprove);
        }}
      >
        <ul
          data-testid='inbox-confirm-list'
          className='grid max-h-64 gap-1 overflow-y-auto text-sm'
        >
          {toApprove.map((row) => (
            <li
              key={row.key}
              className='flex items-baseline justify-between gap-3'
            >
              <span className='min-w-0 break-words'>{row.title}</span>
              <span className='shrink-0 text-muted-foreground tabular-nums'>
                {row.amount !== null ? formatMoney(row.amount, language) : ''}
              </span>
            </li>
          ))}
        </ul>
        {pickedTotal.withAmount > 0 ? (
          <p className='mt-3 flex justify-between border-t pt-3 text-sm font-medium'>
            <span>{t('inboxPage.confirm.total')}</span>
            <span className='tabular-nums'>
              {formatMoney(pickedTotal.total, language)}
            </span>
          </p>
        ) : null}
      </ConfirmDialog>
      <DelegationsSheet
        open={delegations || delegationsFromAddress}
        onOpenChange={(open) => {
          setDelegations(open);
          if (!open && delegationsFromAddress) {
            const next = new URLSearchParams(params);
            next.delete('delegations');
            setParams(next, { replace: true });
          }
        }}
        revision={delegationRevision}
        onNew={() => setDelegating(true)}
      />
      <DelegationDialog
        open={delegating}
        onOpenChange={setDelegating}
        path='approvals/delegations'
        onSaved={() => setDelegationRevision((value) => value + 1)}
      />
    </div>
  );
}

/** When the page opened, for the placeholder of a selection not yet in the list. */
const clockText = () => new Date().toISOString();

/**
 * A chip of the type filter (the mockup's): a square icon in the type's colour, its name and how many rows it holds
 * under the open tab. Pressed while its type shows; pressing it again shows every type.
 */
function Chip({
  kind,
  count,
  pressed,
  onClick,
  compact = false,
  children,
}: {
  /** The laptop's small chip (28 px, a word and a plain count) that wraps onto the next line. */
  readonly compact?: boolean;
  readonly kind: InboxKind | 'overdue';
  readonly count: number;
  readonly pressed: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}): ReactElement {
  const { tone, icon } =
    kind === 'overdue'
      ? { tone: 'rose' as const, icon: <ClockIcon /> }
      : kindIdentity(kind);
  if (compact)
    return (
      <button
        type='button'
        aria-pressed={pressed}
        data-chip={kind}
        onClick={onClick}
        className={cn(
          'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-[7px] border px-2.5 text-12 whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11',
          pressed
            ? 'border-primary bg-accent text-primary'
            : 'border-border bg-background hover:bg-hover',
        )}
      >
        {children}
        {count > 0 ? (
          <span className='text-muted-foreground tabular-nums'>
            {capCount(count)}
          </span>
        ) : null}
      </button>
    );
  return (
    <button
      type='button'
      aria-pressed={pressed}
      data-chip={kind}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-lg border py-0 pr-2.5 pl-1.5 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11',
        pressed
          ? 'border-primary bg-accent'
          : 'border-border bg-background hover:bg-hover',
      )}
    >
      <span
        aria-hidden='true'
        className={cn(
          'inline-flex size-6 items-center justify-center rounded-md [&_svg]:size-3.5',
          TONE_CLASSES[tone].soft,
        )}
      >
        {icon}
      </span>
      {children}
      {count > 0 ? (
        <span className='inline-flex h-[1.125rem] min-w-5 items-center justify-center rounded-full bg-muted-foreground/20 px-1.5 text-12 font-semibold text-foreground/80 tabular-nums'>
          {capCount(count)}
        </span>
      ) : null}
    </button>
  );
}

/**
 * The search box. It keeps its own letters, so each keystroke redraws only this component; the page hears the word
 * once the person pauses (250 ms) or clears it. On a phone the box hides behind a button (the mockup's), opened to a
 * full row.
 */
function SearchBox({
  initial,
  narrow,
  settled,
  inputRef,
  onSettled,
}: {
  readonly initial: string;
  /** The two-column layout's list column: the box takes the column's width instead of 21 rem. */
  readonly narrow: boolean;
  /** What the page already searches for: the box says its word once it differs from this. */
  readonly settled: string;
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly onSettled: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [typed, setTyped] = useState(initial);
  const [open, setOpen] = useState(initial.length > 0);
  useEffect(() => {
    if (typed === settled) return;
    const handle = setTimeout(() => onSettled(typed), 250);
    return () => clearTimeout(handle);
  }, [typed, settled, onSettled]);
  const clear = (): void => {
    setTyped('');
    onSettled('');
  };
  return (
    <>
      <Button
        variant='outline'
        className='size-11 px-0 md:hidden'
        aria-label={t('inboxPage.search.open')}
        aria-expanded={open}
        onClick={() => {
          setOpen((value) => !value);
          requestAnimationFrame(() => inputRef.current?.focus());
        }}
      >
        <SearchIcon />
      </Button>
      <div
        className={cn(
          'relative min-w-0 md:block',
          narrow ? 'md:flex-1' : 'md:w-[21rem] md:flex-none',
          open ? 'block max-md:order-last max-md:w-full' : 'hidden',
        )}
      >
        <SearchIcon
          aria-hidden='true'
          className='pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground'
        />
        <Input
          ref={inputRef}
          type='search'
          value={typed}
          placeholder={t('inboxPage.search.placeholder')}
          aria-label={t('inboxPage.search.label')}
          className='pr-9 pl-8 pointer-coarse:h-11 [&::-webkit-search-cancel-button]:hidden'
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              clear();
              event.currentTarget.blur();
            }
          }}
        />
        {typed.trim().length > 0 ? (
          <button
            type='button'
            aria-label={t('inboxPage.search.clear')}
            className='absolute top-1/2 right-1 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-hover pointer-coarse:size-9'
            onClick={() => {
              clear();
              inputRef.current?.focus();
            }}
          >
            <XIcon className='size-4' aria-hidden='true' />
          </button>
        ) : (
          <Kbd className='pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 lg:inline-flex'>
            /
          </Kbd>
        )}
      </div>
    </>
  );
}
