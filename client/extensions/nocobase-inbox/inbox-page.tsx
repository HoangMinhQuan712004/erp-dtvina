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
  CheckCheckIcon,
  CheckIcon,
  InboxIcon,
  MailOpenIcon,
  MoreHorizontalIcon,
  SearchIcon,
  Trash2Icon,
  UserRoundCheckIcon,
  XIcon,
} from 'lucide-react';
import {
  Fragment,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { formatMoney } from '#components/approval/money';
import { WORK_QUERY } from '#components/assignment/model';
import { EmptyState } from '#components/empty-state';
import { ConfirmDialog } from '#components/overlay';
import type { Tone } from '#components/tone';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Input } from '#components/ui/input';
import { Kbd } from '#components/ui/kbd';
import { Skeleton } from '#components/ui/skeleton';
import { Spinner } from '#components/ui/spinner';
import { Tabs, TabsList, TabsTrigger } from '#components/ui/tabs';
import { IconTile } from '#components/icon-tile';
import { cn } from 'cn';

import { DelegationsSheet } from '../../pages/approval/inbox.js';
import { DelegationDialog } from '../../pages/approval/delegations.js';
import { APPROVAL_QUERY } from '../../pages/approval/inbox-model.js';
import { useDeferredApprovals } from './deferred-context.js';
import { DeferredApprovalsProvider } from './deferred-decisions.js';
import { InboxDrawer } from './inbox-drawer.js';
import { InboxRowView } from './inbox-row.js';
import {
  INBOX_KINDS,
  INBOX_TABS,
  allApprovable,
  buildRows,
  filterParams,
  filterRows,
  groupByDay,
  neighbour,
  readFilters,
  readSelection,
  selectionKey,
  selectionParams,
  selectionTotal,
  type InboxKind,
  type InboxRow,
  type InboxTab,
} from './rows.js';
import { useInboxCounts, useInboxData } from './use-inbox-data.js';

export interface InboxPageProps {
  /** The page's tile in the header; without one the header has none. */
  readonly icon?: ComponentType<{ readonly className?: string }>;
  readonly tone?: Tone;
}

const STORAGE_KEY = 'erp2.inbox.filters';

interface Remembered {
  readonly tab?: InboxTab;
  readonly kind?: InboxKind | null;
}

/** How many rows are drawn at first, and added each time the end of the list nears. */
const ROW_CHUNK = 60;

/** The tab and chip the person last used, kept in the browser (a convenience: the page works without it). */
function readRemembered(): Remembered {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Remembered;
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

function InboxContent({
  icon,
  tone = 'slate',
  failed,
}: InboxPageProps & { readonly failed: readonly string[] }): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const actions = useInboxActions();
  const deferred = useDeferredApprovals();
  const counts = useInboxCounts();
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

  // The search box is local and instant; the address and the server's search follow it after a pause.
  const [typed, setTyped] = useState(filters.q);
  const [settled, setSettled] = useState(filters.q);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const handle = setTimeout(() => setSettled(typed), 250);
    return () => clearTimeout(handle);
  }, [typed]);
  const paramsRef = useRef(params);
  useEffect(() => {
    paramsRef.current = params;
  });
  useEffect(() => {
    if ((paramsRef.current.get('q') ?? '') === settled) return;
    setParams(filterParams(paramsRef.current, { q: settled }), { replace: true });
  }, [settled, setParams]);

  const data = useInboxData({ done: tab === 'done', q: settled });

  // A new message may announce a new task or work item: read those lists again when the unread count moves.
  const seenUnread = useRef(counts.unread);
  useEffect(() => {
    if (seenUnread.current === counts.unread) return;
    seenUnread.current = counts.unread;
    void queryClient.invalidateQueries({ queryKey: APPROVAL_QUERY });
    void queryClient.invalidateQueries({ queryKey: WORK_QUERY });
  }, [counts.unread, queryClient]);

  const rows = useMemo(() => {
    const byId = new Map(data.items.map((item) => [item.id, item]));
    for (const item of data.found) if (!byId.has(item.id)) byId.set(item.id, item);
    const built = buildRows({
      items: [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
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
        ? { ...row, needsAction: false, overdue: false, decision: 'approved' as const }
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

  // The box stays instant; the list follows at lower priority so typing is never held up by redrawing rows.
  const typedLate = useDeferredValue(typed);
  const visible = useMemo(
    () => filterRows(rows, { ...filters, q: typedLate }),
    [rows, filters.tab, filters.kind, filters.overdue, typedLate],
  );
  // Only the first rows are drawn at once and more as the person scrolls: a tab or chip change mounts about 60 rows
  // instead of every loaded one (inbox.md, rule 7).
  const filterKey = `${filters.tab}|${filters.kind ?? ''}|${filters.overdue}|${typedLate}`;
  const [shown, setShown] = useState({ key: filterKey, count: ROW_CHUNK });
  if (shown.key !== filterKey) setShown({ key: filterKey, count: ROW_CHUNK });
  const shownCount = shown.key === filterKey ? shown.count : ROW_CHUNK;
  const drawn = useMemo(
    () => (visible.length > shownCount ? visible.slice(0, shownCount) : visible),
    [visible, shownCount],
  );
  const groups = useMemo(() => groupByDay(drawn), [drawn]);
  const moreToDraw = drawn.length < visible.length;
  const anyOverdue = rows.some((row) => row.overdue);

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
              : 'info',
      selection,
      at: new Date().toISOString(),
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
      statusKey: null,
    } satisfies InboxRow;
  }, [selection, selectedKey, rows, t]);
  const [cursor, setCursor] = useState<string | null>(null);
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
      for (const id of row.itemIds)
        void actions.mark(id, action).catch(() => undefined);
    },
    [actions],
  );

  const open = useCallback(
    (row: InboxRow, replace = false) => {
      setCursor(row.key);
      if (row.unread) act(row, 'read');
      setParams(selectionParams(paramsRef.current, row.selection), { replace });
    },
    [act, setParams],
  );

  function closeDrawerTo(): string {
    const next = selectionParams(params, null).toString();
    return `${location.pathname}${next ? `?${next}` : ''}`;
  }

  /** Goes to the row after the open one in the list the person sees. */
  function step(by: -1 | 1, only?: (row: InboxRow) => boolean): boolean {
    const list = only ? visible.filter(only) : visible;
    const target = neighbour(list, selectedKey, by);
    if (!target || target.key === selectedKey) return false;
    open(target, true);
    return true;
  }

  const approvable = (row: InboxRow): boolean =>
    row.kind === 'approval' &&
    row.needsAction &&
    row.decision !== 'approved' &&
    row.task?.kind !== 'consult';

  const defer = deferred.defer;
  const approveRows = useCallback(
    (list: readonly InboxRow[]): void => {
      defer(
        list.map((row) => ({
          taskId: row.task!.taskId,
          title: row.title,
          comment: '',
        })),
      );
      setChecked(new Set());
    },
    [defer],
  );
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

  const approveFromDrawer = (comment: string, andNext: boolean): void => {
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
      { taskId: current.task!.taskId, title: current.title, comment },
    ]);
    if (andNext) {
      if (next) open(next, true);
      else void navigate(closeDrawerTo(), { replace: true });
    }
  };

  const position = selectedRow
    ? visible.findIndex((row) => row.key === selectedRow.key)
    : -1;
  const [confirming, setConfirming] = useState(false);
  const [delegations, setDelegations] = useState(false);
  const [delegating, setDelegating] = useState(false);
  const [delegationRevision, setDelegationRevision] = useState(0);

  // Reading everything marks every message; with a filter it marks what the list shows.
  const unreadShown = visible.filter((row) => row.unread);
  const everything = (tab === 'all' || tab === 'unread') && !kind && !overdue && !typed;
  const readAll = async (): Promise<void> => {
    if (everything) await actions.readAll().catch(() => undefined);
    else for (const row of unreadShown) act(row, 'read');
  };

  // The loaded list grows as the person scrolls: a sentinel near the bottom loads the next page.
  const sentinel = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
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
      { root: scroller.current, rootMargin: '400px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, moreToDraw, loadingMore, fetchMore, drawn.length]);

  // Keys: j / k move, Enter opens, x picks, u toggles read, e approves, / searches, Backspace deletes.
  const keys = useRef({ visible, cursor, selectedKey, checked });
  useEffect(() => {
    keys.current = { visible, cursor, selectedKey, checked };
  });
  const handlers = useRef({ open, act, approveRows, setChecked, approvable });
  useEffect(() => {
    handlers.current = { open, act, approveRows, setChecked, approvable };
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
      const current = state.visible.find(
        (row) => row.key === (state.selectedKey ?? state.cursor),
      );
      if (key === 'j' || key === 'k') {
        const target = neighbour(
          state.visible,
          current?.key ?? null,
          key === 'j' ? 1 : -1,
        );
        if (!target) return;
        event.preventDefault();
        setCursor(target.key);
        if (state.selectedKey) handlers.current.open(target, true);
        document
          .querySelector(`[data-inbox-row="${CSS.escape(target.key)}"]`)
          ?.scrollIntoView?.({ block: 'nearest' });
      } else if (key === 'enter' && current && !state.selectedKey) {
        event.preventDefault();
        handlers.current.open(current);
      } else if (key === 'x' && current) {
        handlers.current.setChecked((value) => {
          const next = new Set(value);
          if (next.has(current.key)) next.delete(current.key);
          else next.add(current.key);
          return next;
        });
      } else if (key === 'u' && current && current.itemIds.length > 0) {
        handlers.current.act(current, current.unread ? 'read' : 'unread');
      } else if (key === 'e' && current && handlers.current.approvable(current)) {
        handlers.current.approveRows([current]);
      } else if (key === '/') {
        event.preventDefault();
        searchRef.current?.focus();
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

  const searching = typed.trim().length > 0;
  const pickedTotal = selectionTotal(checkedRows);
  const batchApproval = allApprovable(checkedRows);

  const tabLabel = (value: InboxTab): string => t(`inboxPage.tabs.${value}`);
  const tabCount = (value: InboxTab): number | undefined =>
    value === 'todo' ? todoCount : value === 'unread' ? counts.unread : undefined;

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <header className='flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3 md:px-6'>
        <div className='flex min-w-0 items-center gap-3'>
          {icon ? <IconTile icon={icon} tone={tone} size={32} /> : null}
          <h1 className='font-heading text-lg font-semibold tracking-tight'>
            {t('inboxPage.title')}
          </h1>
          {todoCount !== undefined ? (
            <span
              data-testid='inbox-todo-label'
              className='text-sm text-muted-foreground tabular-nums'
            >
              {todoCount > 0
                ? t('inboxPage.todoLabel', { count: todoCount })
                : t('inboxPage.todoNone')}
            </span>
          ) : null}
          {data.refreshing && data.loaded ? (
            <Spinner
              className='size-4 text-muted-foreground'
              aria-label={t('inboxPage.loading')}
            />
          ) : null}
        </div>
        <div className='flex w-full min-w-0 items-center justify-end gap-2 sm:ml-auto sm:w-auto'>
          <div className='relative min-w-0 flex-1 sm:w-64 sm:flex-none'>
            <SearchIcon
              aria-hidden='true'
              className='pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground'
            />
            <Input
              ref={searchRef}
              type='search'
              value={typed}
              placeholder={t('inboxPage.search.placeholder')}
              aria-label={t('inboxPage.search.label')}
              className='pr-9 pl-8 pointer-coarse:h-11'
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setTyped('');
                  setSettled('');
                  event.currentTarget.blur();
                }
              }}
            />
            {searching ? (
              <button
                type='button'
                aria-label={t('inboxPage.search.clear')}
                className='absolute top-1/2 right-1 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-hover pointer-coarse:size-9'
                onClick={() => {
                  setTyped('');
                  setSettled('');
                  searchRef.current?.focus();
                }}
              >
                <XIcon className='size-4' aria-hidden='true' />
              </button>
            ) : null}
          </div>
          <Button
            variant='outline'
            className='pointer-coarse:min-h-11'
            disabled={actions.pending || unreadShown.length === 0}
            onClick={() => void readAll()}
          >
            <CheckCheckIcon data-icon='inline-start' />
            <span className='max-sm:sr-only'>{t('inboxPage.readAll')}</span>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant='ghost'
                  size='icon'
                  className='pointer-coarse:size-11'
                  aria-label={t('inboxPage.more')}
                />
              }
            >
              <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-auto min-w-48'>
              <DropdownMenuItem
                className='pointer-coarse:min-h-11'
                onClick={() => setDelegations(true)}
              >
                <UserRoundCheckIcon />
                {t('approval.delegation.mine')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {checkedRows.length > 0 ? (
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
                {t('inboxPage.selection.approve', { count: checkedRows.length })}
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
      ) : (
        <div className='shrink-0 border-b'>
          <Tabs
            value={tab}
            onValueChange={(value) => setFilter({ tab: value as InboxTab })}
          >
            <TabsList
              variant='line'
              className='shrink-0 overflow-x-auto [--tabs-inset:--spacing(4)] md:[--tabs-inset:--spacing(6)]'
            >
              {INBOX_TABS.map((value) => {
                const count = tabCount(value);
                return (
                  <TabsTrigger key={value} value={value}>
                    {tabLabel(value)}
                    {count !== undefined && count > 0 ? (
                      <span
                        data-testid={`inbox-tab-count-${value}`}
                        className='text-xs text-muted-foreground tabular-nums'
                      >
                        {count}
                      </span>
                    ) : null}
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </Tabs>
          <div
            role='group'
            aria-label={t('inboxPage.chips.label')}
            className='flex gap-2 overflow-x-auto px-4 pt-3 pb-3 md:px-6'
          >
            <Chip
              pressed={kind === null}
              onClick={() => setFilter({ kind: null })}
            >
              {t('inboxPage.chips.all')}
            </Chip>
            {INBOX_KINDS.filter((value) => value !== 'sent' || tab === 'done').map(
              (value) => (
                <Chip
                  key={value}
                  pressed={kind === value}
                  onClick={() => setFilter({ kind: kind === value ? null : value })}
                >
                  {t(`inboxPage.kinds.${value}`)}
                </Chip>
              ),
            )}
            {anyOverdue || overdue ? (
              <Chip
                pressed={overdue}
                onClick={() => setFilter({ overdue: !overdue })}
              >
                {t('inboxPage.chips.overdue')}
              </Chip>
            ) : null}
          </div>
        </div>
      )}

      <div ref={scroller} className='min-h-0 flex-1 overflow-y-auto'>
        {data.failed ? (
          <div className='p-4 md:px-6'>
            <Alert variant='destructive' data-with-action=''>
              <AlertCircleIcon />
              <AlertTitle>{t('inboxPage.error.title')}</AlertTitle>
              <AlertDescription>{t('inboxPage.error.description')}</AlertDescription>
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
              <div key={index} className='flex items-center gap-3 px-4 py-3 md:px-6'>
                <Skeleton className='size-11 rounded-lg' />
                <div className='grid flex-1 gap-2'>
                  <Skeleton className='h-4 w-2/3' />
                  <Skeleton className='h-3 w-1/2' />
                </div>
                <Skeleton className='hidden h-8 w-20 md:block' />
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
                    ? t('inboxPage.empty.noMatch', { query: typed.trim() })
                    : t('inboxPage.empty.noMatchFilter')
                }
                description={t('inboxPage.empty.noMatchDescription')}
                onClearFilters={() => {
                  setTyped('');
                  setSettled('');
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
            {groups.map((group) => (
              <Fragment key={group.id}>
                <h2
                  className='sticky top-0 z-[1] bg-background/95 px-4 py-1.5 text-xs font-medium tracking-wider text-muted-foreground uppercase backdrop-blur-sm md:px-6'
                >
                  {group.kind === 'earlier'
                    ? new Date(group.day).toLocaleDateString(language, {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'numeric',
                        year: 'numeric',
                      })
                    : t(`inboxPage.days.${group.kind}`)}
                </h2>
                <ul className='divide-y'>
                  {group.rows.map((row) => (
                    <InboxRowView
                      key={row.key}
                      row={row}
                      selected={row.key === (selectedKey ?? cursor)}
                      checked={checked.has(row.key)}
                      onOpen={open}
                      onCheck={onCheck}
                      onApprove={onApproveRow}
                      onChanged={onWorkChanged}
                    />
                  ))}
                </ul>
              </Fragment>
            ))}
            <div ref={sentinel} aria-hidden='true' className='h-px' />
            {data.hasMore ? (
              <div className='flex justify-center p-3'>
                <Button
                  variant='ghost'
                  size='sm'
                  disabled={data.loadingMore}
                  onClick={data.fetchMore}
                >
                  {data.loadingMore ? <Spinner data-icon='inline-start' /> : null}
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
      <p className='hidden shrink-0 items-center gap-4 border-t px-6 py-2 text-xs text-muted-foreground lg:flex'>
        <span className='inline-flex items-center gap-1'>
          <Kbd>J</Kbd>
          <Kbd>K</Kbd>
          {t('inboxPage.keys.move')}
        </span>
        <span className='inline-flex items-center gap-1'>
          <Kbd>Enter</Kbd>
          {t('inboxPage.keys.open')}
        </span>
        <span className='inline-flex items-center gap-1'>
          <Kbd>X</Kbd>
          {t('inboxPage.keys.pick')}
        </span>
        <span className='inline-flex items-center gap-1'>
          <Kbd>E</Kbd>
          {t('inboxPage.keys.approve')}
        </span>
        <span className='inline-flex items-center gap-1'>
          <Kbd>/</Kbd>
          {t('inboxPage.keys.search')}
        </span>
      </p>

      {selectedRow ? (
        <InboxDrawer
          key={selectedRow.selection.kind === 'run' ? selectedRow.key : 'drawer'}
          row={selectedRow}
          closeTo={closeDrawerTo()}
          hasPrevious={position > 0}
          hasNext={position !== -1 && position < visible.length - 1}
          onStep={(by) => step(by)}
          approved={
            selectedRow.task ? deferred.waiting.has(selectedRow.task.taskId) : false
          }
          onApprove={approveFromDrawer}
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
        title={t('inboxPage.confirm.title', { count: checkedRows.length })}
        description={t('inboxPage.confirm.description')}
        confirmLabel={t('inboxPage.confirm.confirm', { count: checkedRows.length })}
        onConfirm={() => {
          setConfirming(false);
          approveRows(checkedRows);
        }}
      >
        <ul
          data-testid='inbox-confirm-list'
          className='grid max-h-64 gap-1 overflow-y-auto text-sm'
        >
          {checkedRows.map((row) => (
            <li key={row.key} className='flex items-baseline justify-between gap-3'>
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
        open={delegations}
        onOpenChange={setDelegations}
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

/** A chip of the type filter: an outlined button that is pressed while its type shows. */
function Chip({
  pressed,
  onClick,
  children,
}: {
  readonly pressed: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <button
      type='button'
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 shrink-0 cursor-pointer items-center rounded-md border px-3 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11',
        pressed
          ? 'border-primary bg-primary/8 text-primary'
          : 'border-border text-muted-foreground hover:bg-hover hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}
