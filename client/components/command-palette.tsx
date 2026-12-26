import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { useApiClient } from '@nocobase/app-client';
import type { AppClientRouteIcon } from '@nocobase/app-client/plugins';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Command as CommandPrimitive } from 'cmdk';
import {
  BellRing,
  Clock,
  FileSearch,
  FileSpreadsheet,
  FileText,
  Inbox,
  ListChecks,
  ListFilter,
  Plus,
  RotateCw,
  SearchIcon,
  type LucideIcon,
} from 'lucide-react';
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import { useLocation, useNavigate } from 'react-router';
import { cn } from 'cn';

import {
  DOCUMENT_STATUSES,
  type DocumentStatus,
} from '#components/document-status';
import { SearchHighlight } from '#components/search-highlight';
import { searchSettings, openableSettings } from '#components/settings-form';
import { StatusBadge } from '#components/status-badge';
import { TONE_CLASSES, type Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList,
} from '#components/ui/command';
import {
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '#components/ui/dialog';
import { Kbd } from '#components/ui/kbd';
import {
  useRecentItems,
  type RecentDocument,
  type RecentItems,
} from '#hooks/use-recent-items';
import {
  resolveDocumentLinks,
  canOpen,
  openableResult,
  searchPagePath,
  type DocumentLinks,
} from '#lib/document-links';
import { SHELL_PAGE_TONES } from '#lib/module-tone';
import { originState } from '#lib/return-origin';
import { openState } from '#lib/subsystem';
import { matchesSearch } from '#lib/search-text';
import { useFeatures } from '#lib/features';

import { useRouteAccess, useRouteTree } from '../routing/route-context.js';
import { matchRouteTree, routeKey } from '../routing/route-navigation.js';
import {
  bestDocuments,
  currentPage,
  documentTypeTone,
  matchPages,
  palettePages,
  SEARCH_PER_TYPE,
  type PalettePage,
  type SearchGroup,
  type SearchItem,
  type SearchResult,
} from './command-palette-model.js';

/** Where a return to a supplier opens (`pages/purchasing/return/model.ts` `RETURNS_PATH`; not imported, a page stays out of this component). */
const SUPPLIER_RETURNS_PATH = '/purchasing/returns';

/** Every path of a route tree. */
function routePaths(
  routes: ReturnType<typeof useRouteTree>,
  into = new Set<string>(),
): Set<string> {
  for (const route of routes) {
    if (route.path) into.add(route.path);
    routePaths(route.children ?? [], into);
  }
  return into;
}

/**
 * The command palette of global search (docs/design/sidebar.md, "Tìm kiếm chung"; build-plan.md, 6l). Ctrl+K (Cmd+K on
 * a Mac) anywhere in the signed-in shell, the rail's search button, or the header's on a phone, opens it; closing
 * returns focus to where it was.
 *
 * Before typing it lists recent documents and pages. While typing, its groups come in a fixed order and an empty group
 * is left out: "Mở chứng từ" (a document numbered exactly as typed), "Trang" (menu pages matched on the device),
 * "Tạo mới", "Chứng từ và danh mục" (`GET /api/search`, from 2 characters and 150 ms after typing stops), "Tìm '…'
 * trong <danh sách>" (when a list page registered itself with `useRegisterListSearch`), "Xem tất cả kết quả".
 */

/** A list page's search box, as the palette's "Tìm '…' trong <danh sách>" fills it. */
export interface ListSearchTarget {
  /** The list's name, translated. */
  readonly title: string;
  /** Applies a search to the list, as its own search box would (writes `q`). */
  readonly search: (q: string) => void;
}

interface PaletteContextValue {
  readonly open: () => void;
  readonly shortcut: string;
  readonly register: (target: ListSearchTarget) => () => void;
  /** The pages the viewer may open, with their module tones; the home page's "Recent" block reads them. */
  readonly pages: readonly PalettePage[];
  /** The signed-in person's recent pages and documents, the same lists the palette offers before typing. */
  readonly recent: RecentItems;
}

const PaletteContext = createContext<PaletteContextValue | null>(null);

/** The person's own pages, by route name; `path` where the page moved and the route only forwards. */
const OWN_PAGES = [
  {
    name: 'inbox',
    title: 'navigation.inbox',
    icon: Inbox,
    tone: SHELL_PAGE_TONES.inbox,
    path: undefined,
  },
  {
    name: 'todos',
    title: 'todo.page.menu',
    icon: ListChecks,
    tone: SHELL_PAGE_TONES.todo,
    path: undefined,
  },
  {
    name: 'excel',
    title: 'excel.page.menu',
    icon: FileSpreadsheet,
    tone: SHELL_PAGE_TONES.excel,
    path: undefined,
  },
  {
    name: 'pushDevices',
    title: 'pushDevices.menu',
    icon: BellRing,
    tone: SHELL_PAGE_TONES.pushDevices,
    path: '/me/notifications',
  },
] as const;

/** Starts searching after this many characters (sidebar.md, "Thời điểm tìm"). */
export const SEARCH_MIN_LENGTH = 2;
/** And this long after typing stops. */
export const SEARCH_DEBOUNCE_MS = 150;
/** Each "recent" group shows this many. */
const RECENT_SHOWN = 5;

function isMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform ?? navigator.platform;
  return /mac|iphone|ipad|ipod/iu.test(platform);
}

/** Opens the palette; `undefined` outside the signed-in shell. */
// eslint-disable-next-line react-refresh/only-export-components -- the provider and its hooks belong together
export function useCommandPalette(): PaletteContextValue | null {
  return useContext(PaletteContext);
}

/**
 * Offers "Tìm '…' trong <title>" in the palette while the calling list is on screen. Pass `undefined` until the list
 * knows its title. Outside the shell (a component test) it does nothing.
 */
// eslint-disable-next-line react-refresh/only-export-components -- the provider and its hooks belong together
export function useRegisterListSearch(
  target: ListSearchTarget | undefined,
): void {
  const context = useContext(PaletteContext);
  const searchRef = useRef(target?.search);
  useEffect(() => {
    searchRef.current = target?.search;
  });
  const title = target?.title;
  const register = context?.register;
  useEffect(() => {
    if (!register || title === undefined) return;
    return register({ title, search: (q) => searchRef.current?.(q) });
  }, [register, title]);
}

/** Mounted once by the App layout, inside its route tree, around everything the palette can be opened from. */
export function CommandPaletteProvider({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);
  // Set when the palette closes by opening another page: focus then stays with the new page.
  const navigatedRef = useRef(false);
  // The search field takes focus as the palette opens, so the first key typed after Ctrl+K is not lost.
  const inputRef = useRef<HTMLInputElement>(null);
  const [lists, setLists] = useState<readonly ListSearchTarget[]>([]);
  const shortcut = isMac() ? '⌘K' : 'Ctrl K';
  const { session } = useAuthentication();
  const recent = useRecentItems(session?.user.id);

  const show = useCallback(() => {
    openerRef.current =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
    navigatedRef.current = false;
    setOpen(true);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== 'k' ||
        !(event.ctrlKey || event.metaKey) ||
        event.altKey ||
        event.shiftKey ||
        event.isComposing
      )
        return;
      event.preventDefault();
      if (open) setOpen(false);
      else show();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, show]);

  const register = useCallback((target: ListSearchTarget) => {
    setLists((current) => [...current, target]);
    return () =>
      setLists((current) => current.filter((item) => item !== target));
  }, []);

  // Pages the viewer may open, from the shell's single permission check.
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const { t } = useTranslation();
  const routeTitle = useCallback(
    (title: string, packageName: string) =>
      t(title, { ns: packageName, defaultValue: title }),
    [t],
  );
  const pages = useMemo(() => {
    if (loading) return [];
    // The person's own pages declare no navigation (routes.ts), so no menu lists them: the rail gives the inbox an
    // icon, and the palette gives each of them a page (docs/design/cai-dat-gon.md, "Menu góc phải").
    return palettePages(
      routes,
      denied,
      routeTitle,
      OWN_PAGES.flatMap((own) => {
        const route = routes.find(
          (candidate) =>
            candidate.name === own.name && candidate.componentLoader,
        );
        return route && !denied.has(routeKey(route))
          ? [
              {
                key: routeKey(route),
                matchKeys: [routeKey(route)],
                path: own.path ?? route.path,
                title: t(own.title),
                context: [],
                icon: own.icon,
                tone: own.tone,
              },
            ]
          : [];
      }),
    );
  }, [routes, denied, loading, routeTitle, t]);
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey),
    [routes, denied],
  );

  // Remember the page on screen, so it is offered first next time.
  const { pathname } = useLocation();
  const { rememberPage } = recent;
  const onScreen = useMemo(
    () =>
      currentPage(
        pages,
        (matchRouteTree(routes, pathname) ?? []).map((match) =>
          routeKey(match.route),
        ),
      ),
    [routes, pathname, pages],
  );
  useEffect(() => {
    if (onScreen) rememberPage({ key: onScreen.key });
  }, [onScreen, rememberPage]);

  const value = useMemo(
    () => ({
      open: show,
      shortcut,
      register,
      pages,
      recent: { pages: recent.pages, documents: recent.documents },
    }),
    [show, shortcut, register, pages, recent.pages, recent.documents],
  );
  return (
    <PaletteContext.Provider value={value}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        {/* Application change (.agents/rules/performance.md, browser item 16): `DialogContent`'s parts put together
            here without its fade and zoom (Esc took 100 ms longer to clear the screen) and without the backdrop's
            blur, which the graphics card redoes on every frame drawn over it. */}
        <DialogPortal>
          <DialogOverlay
            forceRender
            className='duration-0 supports-backdrop-filter:backdrop-blur-none data-closed:animate-none data-open:animate-none'
          />
          <DialogPrimitive.Popup
            data-slot='dialog-content'
            initialFocus={inputRef}
            // Dismissed (Esc, outside, "Đóng", or a list search), focus goes back to what had it before the palette
            // opened: the rail button, the header button, or the field the person was in when they pressed Ctrl+K. After
            // opening another page it stays with that page, so the old button's tooltip does not sit over it.
            finalFocus={() =>
              navigatedRef.current
                ? false
                : openerRef.current?.isConnected
                  ? openerRef.current
                  : true
            }
            className='fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl bg-popover text-sm text-popover-foreground ring-1 ring-foreground/10 outline-none sm:top-[12vh] sm:max-w-2xl sm:translate-y-0 max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:ring-0'
          >
            <DialogTitle className='sr-only'>
              {t('search.palette.title')}
            </DialogTitle>
            <DialogDescription className='sr-only'>
              {t('search.palette.description')}
            </DialogDescription>
            <PaletteBody
              pages={pages}
              links={links}
              list={lists.at(-1)}
              listTone={onScreen?.tone ?? 'slate'}
              recent={recent}
              inputRef={inputRef}
              close={(navigated = false) => {
                navigatedRef.current = navigated;
                setOpen(false);
              }}
            />
          </DialogPrimitive.Popup>
        </DialogPortal>
      </Dialog>
    </PaletteContext.Provider>
  );
}

type RemoteState =
  | { readonly q: string; readonly status: 'loading' }
  | { readonly q: string; readonly status: 'done'; readonly data: SearchResult }
  | { readonly q: string; readonly status: 'error' };

/** `GET /api/search` for `q`, 150 ms after it last changed; nothing under two characters. */
function useGlobalSearch(q: string): {
  readonly state: RemoteState | undefined;
  /** The last answer received, for other text: what the documents group keeps showing while the next is on its way. */
  readonly previous: SearchResult | undefined;
  readonly retry: () => void;
} {
  const api = useApiClient();
  const [state, setState] = useState<RemoteState>();
  const [previous, setPrevious] = useState<SearchResult>();
  const [attempt, setAttempt] = useState(0);
  const active = q.length >= SEARCH_MIN_LENGTH;
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setState({ q, status: 'loading' });
      const params = new URLSearchParams({ q, limit: String(SEARCH_PER_TYPE) });
      api
        .request<{ data: SearchResult }>({
          path: `search?${params}`,
          signal: controller.signal,
        })
        .then(
          ({ data }) => {
            if (controller.signal.aborted) return;
            setState({ q, status: 'done', data });
            setPrevious(data);
          },
          () => {
            if (!controller.signal.aborted) setState({ q, status: 'error' });
          },
        );
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, q, active, attempt]);
  // A result belongs to the text it was asked for.
  const current: RemoteState | undefined = !active
    ? undefined
    : state?.q === q
      ? state
      : { q, status: 'loading' };
  return {
    state: current,
    previous: current?.status === 'loading' ? previous : undefined,
    retry: () => setAttempt((value) => value + 1),
  };
}

function isDocumentStatus(value: unknown): value is DocumentStatus {
  return DOCUMENT_STATUSES.includes(value as DocumentStatus);
}

interface PaletteProps {
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly pages: readonly PalettePage[];
  readonly links: DocumentLinks;
  readonly list: ListSearchTarget | undefined;
  /** The tone of the page on screen, whose list "Tìm '…' trong <danh sách>" searches. */
  readonly listTone: Tone;
  readonly recent: ReturnType<typeof useRecentItems>;
  /** `navigated`: the palette closes because it opened another page. */
  readonly close: (navigated?: boolean) => void;
}

/**
 * The field and the frame around the results. What is typed is drawn first and the list right after it
 * (`useDeferredValue` with a memoised list), so a key never waits for the rows; opening draws the field before the
 * list for the same reason.
 */
function PaletteBody(props: PaletteProps): ReactElement {
  const { inputRef, close } = props;
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [composing, setComposing] = useState(false);
  // An IME's unfinished syllable is not searched: the query waits for the composed text.
  const [settled, setSettled] = useState('');
  if (!composing && settled !== text) setSettled(text);
  const typed = settled.trim();
  const q = useDeferredValue(typed);
  const listed = useDeferredValue(true, false);

  return (
    <Command
      shouldFilter={false}
      loop
      // cmdk names its input with this label (its own `aria-labelledby`).
      label={t('search.palette.inputLabel')}
      className='min-h-0 flex-1 rounded-none! bg-popover p-0'
    >
      <div className='flex h-14 shrink-0 items-center gap-3 border-b border-border px-4'>
        <SearchIcon aria-hidden className='size-5 shrink-0 text-primary' />
        <CommandPrimitive.Input
          ref={inputRef}
          // Focused as it mounts, not a frame later when the dialog moves focus, so keys typed straight after Ctrl+K
          // land in the field (measured: the first key was lost about one time in three without it).
          autoFocus
          value={text}
          onValueChange={setText}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={(event) => {
            setComposing(false);
            setText(event.currentTarget.value);
          }}
          // Enter before the list has caught up with the text would open a row of the text before: it does nothing.
          onKeyDown={(event) => {
            if (event.key === 'Enter' && typed !== q) event.preventDefault();
          }}
          placeholder={t('search.palette.placeholder')}
          className='h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground'
        />
        <Kbd className='hidden sm:inline-flex'>Esc</Kbd>
        <Button
          variant='ghost'
          size='sm'
          className='-mr-2 sm:hidden'
          onClick={() => close()}
        >
          {t('search.palette.close')}
        </Button>
      </div>
      <CommandList
        label={t('listToolbar.add.suggestions')}
        className='max-h-none min-h-0 flex-1 p-2 sm:max-h-[min(30rem,60dvh)]'
      >
        {listed ? <PaletteResults {...props} q={q} /> : null}
      </CommandList>
      <div
        aria-hidden
        className='hidden h-10 shrink-0 items-center gap-5 border-t border-border px-4 text-xs text-muted-foreground sm:flex'
      >
        <span className='flex items-center gap-1.5'>
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          {t('search.palette.keyMove')}
        </span>
        <span className='flex items-center gap-1.5'>
          <Kbd>Enter</Kbd>
          {t('search.palette.keyOpen')}
        </span>
        <span className='flex items-center gap-1.5'>
          <Kbd>Esc</Kbd>
          {t('search.palette.keyClose')}
        </span>
      </div>
    </Command>
  );
}

const PaletteResults = memo(function PaletteResults({
  q,
  pages,
  links,
  list,
  listTone,
  recent,
  inputRef,
  close,
}: PaletteProps & { readonly q: string }): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const here = useLocation();
  const remote = useGlobalSearch(q);
  // New text puts the selection on the first row. cmdk does that as the text changes, which is now before these rows
  // are drawn, so it is asked again once they are (Home is its key for the first row).
  const shownFor = useRef(q);
  useEffect(() => {
    if (shownFor.current === q) return;
    shownFor.current = q;
    inputRef.current?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Home',
        bubbles: true,
        cancelable: true,
      }),
    );
  }, [q, inputRef]);
  // "Cài đặt": the settings of the modules that registered a catalogue, for the pages the viewer may open. Built from the
  // language at hand once, when a search first needs it (not again on every key), and searched in the browser like the
  // pages.
  const searching = q.length >= 2;
  // Application change (.agents/rules/features.md, "Phần client"): a tab of a part switched off is gone from the route
  // tree although a sibling page keeps its folder open.
  const { disabled } = useFeatures().answer;
  const tree = useRouteTree();
  const settingsEntries = useMemo(() => {
    if (!searching) return [];
    const found = openableSettings(
      t,
      pages.map((page) => page.path),
    );
    if (!disabled.length) return found;
    const open = routePaths(tree);
    return found.filter((item) => open.has(item.path));
  }, [searching, pages, t, disabled, tree]);
  const settingsHits = useMemo(() => {
    if (!settingsEntries.length) return [];
    const found = new Set(
      searchSettings(
        settingsEntries.map((item) => item.entry),
        {},
        q,
      ),
    );
    return settingsEntries.filter((item) => found.has(item.entry)).slice(0, 6);
  }, [q, settingsEntries]);
  // "Tạo …", named once for all the keys typed.
  const createEntries = useMemo(
    () =>
      links.creates.map((entry) => ({
        ...entry,
        label: t('search.palette.createType', { title: t(entry.title) }),
      })),
    [links, t],
  );

  const go = (path: string, fromHere = false) => {
    close(true);
    // A record opened from the palette returns to the page the palette was opened on, with its tab, filters and
    // scroll place (inbox.md rule 16; `client/lib/return-origin.ts`).
    // The palette shows a page in its owner subsystem (quy-hoach-erp.md, L4).
    void navigate(path, {
      state: {
        ...openState(null),
        ...(fromHere ? originState(here, t('returnOrigin.previous')) : {}),
      },
    });
  };
  /** A hit: a return to a supplier opens its own return page, any other document its record. */
  const openHit = (document: RecentDocument, item: SearchItem) => {
    if (item.supplierReturn) {
      recent.rememberDocument(document);
      go(`${SUPPLIER_RETURNS_PATH}/${document.type}/${document.id}`, true);
      return;
    }
    openDocument(document);
  };
  const openDocument = (document: RecentDocument) => {
    recent.rememberDocument(document);
    const record = links.recordPath(document.type, document.id);
    const target =
      record ??
      links.listPath(document.type, document.number ?? document.label ?? q);
    if (target) go(target, record !== undefined);
  };
  const asRecent = (
    type: string,
    typeTitle: string,
    item: SearchItem,
    tone: Tone,
  ): RecentDocument => ({
    type,
    typeTitle,
    id: item.id,
    number: item.number,
    label: item.label,
    status: item.status,
    tone,
  });
  // The tone each type was answered with, for rows that carry none of their own (create entries).
  const toneByType = new Map<string, string | undefined>([
    ...recent.documents.map(
      (document) => [document.type, document.tone] as const,
    ),
    ...(remote.state?.status === 'done' ? remote.state.data.groups : []).map(
      (group) => [group.type, group.tone] as const,
    ),
  ]);

  const groups: ReactNode[] = [];
  if (!q) {
    const recentDocuments = recent.documents
      .filter((document) => canOpen(links, document.type))
      .slice(0, RECENT_SHOWN);
    const byKey = new Map(pages.map((page) => [page.key, page]));
    const recentPages = recent.pages
      .flatMap((entry) => {
        const page = byKey.get(entry.key);
        return page ? [page] : [];
      })
      .slice(0, RECENT_SHOWN);
    if (recentDocuments.length)
      groups.push(
        <CommandGroup
          key='recent-documents'
          heading={t('search.palette.recentDocuments')}
        >
          {recentDocuments.map((document) => (
            <DocumentRow
              key={`recent:${document.type}:${document.id}`}
              value={`recent-document:${document.type}:${document.id}`}
              number={document.number}
              label={document.label}
              status={document.status}
              typeTitle={t(document.typeTitle)}
              tone={documentTypeTone(document.type, document.tone)}
              query=''
              icon={FileText}
              onSelect={() => openDocument(document)}
            />
          ))}
        </CommandGroup>,
      );
    if (recentPages.length)
      groups.push(
        <CommandGroup
          key='recent-pages'
          heading={t('search.palette.recentPages')}
        >
          {recentPages.map((page) => (
            <PageRow
              key={`recent:${page.key}`}
              value={`recent-page:${page.key}`}
              page={page}
              query=''
              onSelect={() => go(page.path)}
            />
          ))}
        </CommandGroup>,
      );
  } else {
    const data =
      remote.state?.status === 'done'
        ? openableResult(links, remote.state.data)
        : undefined;
    const titleOf = (type: string) =>
      data?.groups.find((group) => group.type === type)?.title;
    // 1. Mở chứng từ
    if (data?.exact.length)
      groups.push(
        <CommandGroup key='exact' heading={t('search.palette.openDocument')}>
          {data.exact.map((item) => {
            const typeTitle = item.supplierReturn
              ? 'purchasingReturns.kind'
              : (titleOf(item.type) ?? item.type);
            return (
              <DocumentRow
                key={`exact:${item.type}:${item.id}`}
                value={`exact:${item.type}:${item.id}`}
                number={item.number}
                label={item.label}
                status={item.status}
                typeTitle={t(typeTitle)}
                tone={documentTypeTone(item.type, item.tone)}
                query={q}
                icon={FileSearch}
                solid
                onSelect={() =>
                  openHit(
                    asRecent(
                      item.type,
                      typeTitle,
                      item,
                      documentTypeTone(item.type, item.tone),
                    ),
                    item,
                  )
                }
              />
            );
          })}
        </CommandGroup>,
      );
    // 2. Trang
    const matchedPages = matchPages(pages, q);
    if (matchedPages.length)
      groups.push(
        <CommandGroup key='pages' heading={t('search.palette.pages')}>
          {matchedPages.map((page) => (
            <PageRow
              key={page.key}
              value={`page:${page.key}`}
              page={page}
              query={q}
              onSelect={() => go(page.path)}
            />
          ))}
        </CommandGroup>,
      );
    // 2b. Cài đặt
    if (settingsHits.length)
      groups.push(
        <CommandGroup key='settings' heading={t('settingsForm.paletteGroup')}>
          {settingsHits.map(({ entry, path }) => (
            <PaletteItem
              key={`${path}#${entry.id}`}
              value={`setting:${path}#${entry.id}`}
              icon={entry.icon}
              tone={entry.tone}
              onSelect={() => {
                close(true);
                void navigate(`${path}#${entry.id}`, {
                  state: { ...openState(null), settingQuery: q },
                });
              }}
            >
              <span className='min-w-0 flex-1 truncate'>
                <SearchHighlight text={entry.label} query={q} />
              </span>
              <span className='ml-auto max-w-[45%] shrink-0 truncate text-xs text-muted-foreground'>
                {entry.tabLabel}, {entry.groupTitle}
              </span>
            </PaletteItem>
          ))}
        </CommandGroup>,
      );
    // 3. Tạo mới
    const creates = createEntries.filter((entry) =>
      matchesSearch(entry.label, q),
    );
    if (creates.length)
      groups.push(
        <CommandGroup key='create' heading={t('search.palette.create')}>
          {creates.map((entry) => (
            <PaletteItem
              key={entry.type}
              value={`create:${entry.type}`}
              icon={Plus}
              tone={documentTypeTone(entry.type, toneByType.get(entry.type))}
              onSelect={() => go(entry.path)}
            >
              <SearchHighlight text={entry.label} query={q} />
            </PaletteItem>
          ))}
        </CommandGroup>,
      );
    // 4. Chứng từ và danh mục
    if (q.length >= 2) {
      const state = remote.state;
      // The exact document already heads the palette; it is not listed twice.
      const exact = new Set(
        (data?.exact ?? []).map((item) => `${item.type}:${item.id}`),
      );
      // While the next answer is on its way, the rows of the last one that still match stay on screen, so the list
      // neither blanks nor jumps between keys.
      const shown =
        data ?? (remote.previous && openableResult(links, remote.previous));
      const rows = shown
        ? bestDocuments(
            shown.groups.map((group) => ({
              ...group,
              items: group.items.filter((item) =>
                data
                  ? !exact.has(`${group.type}:${item.id}`)
                  : matchesSearch(
                      `${item.number ?? ''} ${item.label ?? ''}`,
                      q,
                    ),
              ),
            })),
          )
        : [];
      const pending = (data?.groups ?? []).filter(
        (group) => group.state !== 'ok',
      );
      if (
        state?.status === 'loading' ||
        state?.status === 'error' ||
        rows.length ||
        pending.length
      )
        groups.push(
          <CommandGroup key='documents' heading={t('search.palette.documents')}>
            {state?.status === 'loading' && rows.length ? (
              <span role='status' className='sr-only'>
                {t('search.palette.searching')}
              </span>
            ) : null}
            {state?.status === 'loading' && !rows.length ? (
              <div
                role='status'
                className='flex items-center gap-3 px-2 py-2 text-sm text-muted-foreground'
              >
                <span
                  aria-hidden
                  className={cn(
                    'grid size-7 place-items-center rounded-md',
                    TONE_CLASSES[SHELL_PAGE_TONES.search].soft,
                  )}
                >
                  <SearchIcon className='size-4 animate-pulse motion-reduce:animate-none' />
                </span>
                {t('search.palette.searching')}
              </div>
            ) : null}
            {state?.status === 'error' ? (
              <PaletteItem
                value='documents:retry'
                icon={RotateCw}
                warning
                onSelect={remote.retry}
              >
                <span className='text-muted-foreground'>
                  {t('search.palette.failed')}
                </span>
                <span className='ml-auto text-xs font-medium text-foreground'>
                  {t('search.palette.retry')}
                </span>
              </PaletteItem>
            ) : null}
            {rows.map(({ group, item }) => (
              <DocumentRow
                key={`doc:${group.type}:${item.id}`}
                value={`document:${group.type}:${item.id}`}
                number={item.number}
                label={item.label}
                status={item.status}
                typeTitle={t(
                  item.supplierReturn ? 'purchasingReturns.kind' : group.title,
                )}
                tone={documentTypeTone(group.type, group.tone)}
                query={q}
                icon={FileText}
                onSelect={() =>
                  openHit(
                    asRecent(
                      group.type,
                      item.supplierReturn
                        ? 'purchasingReturns.kind'
                        : group.title,
                      item,
                      documentTypeTone(group.type, group.tone),
                    ),
                    item,
                  )
                }
              />
            ))}
            {pending.map((group) => (
              <PendingGroupRow
                key={`pending:${group.type}`}
                group={group}
                onSelect={() =>
                  go(
                    links.listPath(group.type, q) ??
                      searchPagePath(q, group.type),
                  )
                }
              />
            ))}
          </CommandGroup>,
        );
    }
    // 5. Tìm trong danh sách đang mở
    if (list)
      groups.push(
        <CommandGroup key='list' heading={t('search.palette.inList')}>
          <PaletteItem
            value='list:search'
            icon={ListFilter}
            tone={listTone}
            onSelect={() => {
              close();
              list.search(q);
            }}
          >
            <span className='min-w-0 truncate'>
              {t('search.palette.searchInList', { q, title: list.title })}
            </span>
          </PaletteItem>
        </CommandGroup>,
      );
    // 6. Xem tất cả kết quả
    if (q.length >= 2)
      groups.push(
        <CommandGroup key='all' heading={t('search.palette.all')}>
          <PaletteItem
            value='all'
            icon={SearchIcon}
            tone={SHELL_PAGE_TONES.search}
            onSelect={() => go(searchPagePath(q))}
          >
            <span className='min-w-0 truncate'>
              {t('search.palette.seeAll', { q })}
            </span>
          </PaletteItem>
        </CommandGroup>,
      );
  }

  const nothingYet =
    !q && groups.length === 0 ? t('search.palette.startHint') : undefined;
  const tooShort =
    q && q.length < 2 && groups.length === 0
      ? t('search.palette.tooShort')
      : undefined;
  const searchedNothing =
    q.length >= 2 &&
    remote.state?.status === 'done' &&
    !openableResult(links, remote.state.data).exact.length &&
    !openableResult(links, remote.state.data).groups.length &&
    groups.length <= (list ? 2 : 1)
      ? t('search.palette.noResults', { q })
      : undefined;

  const message = nothingYet ?? tooShort ?? searchedNothing;

  return (
    <>
      {groups}
      {message ? (
        <p className='px-3 py-8 text-center text-sm text-muted-foreground'>
          {message}
        </p>
      ) : null}
    </>
  );
});

/**
 * A row's icon tile takes the identity tone of what the row leads to (visual-language.md, bước 3: "trang theo tông
 * module, danh mục theo tông loại; chứng từ vẫn theo màu trạng thái"): a page its module's tone, a catalog entry or
 * "New …" its type's tone, the list search the tone of the page on screen, "See all results" the search page's tone.
 * The exact document is the one `strong` tile of the palette, in its type's tone. A document's tile takes its status
 * colour (`status`), the same bright palette as its badge; a type that did not answer and a failed search take the
 * warning status pair (`warning`), since they are states, not identities.
 */
const WARNING_TILE = 'bg-(--status-warning-background) text-(--status-warning)';

function PaletteItem({
  value,
  icon: Icon,
  tone = 'slate',
  strong = false,
  status,
  warning = false,
  onSelect,
  children,
}: {
  readonly value: string;
  readonly icon: AppClientRouteIcon;
  readonly tone?: Tone;
  /** The exact document: the strongest tile on the palette. */
  readonly strong?: boolean;
  readonly status?: DocumentStatus;
  /** A state to look at rather than a thing: the warning status pair. */
  readonly warning?: boolean;
  readonly onSelect: () => void;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <CommandItem
      value={value}
      onSelect={onSelect}
      // The primitive's trailing check mark is for checkable items; hidden here, its room goes to the label.
      className='min-h-11 cursor-pointer gap-3 px-2 py-1.5 data-selected:bg-accent data-selected:text-foreground sm:min-h-10 [&>svg:last-child]:hidden'
    >
      <span
        aria-hidden
        className={cn(
          'grid size-7 shrink-0 place-items-center rounded-md',
          status
            ? undefined
            : warning
              ? WARNING_TILE
              : TONE_CLASSES[tone][strong ? 'strong' : 'soft'],
        )}
        style={
          status
            ? {
                background: `color-mix(in srgb, var(--status-${status}) var(--status-mix), var(--card))`,
                color: `var(--status-${status}-foreground)`,
              }
            : undefined
        }
      >
        <Icon className='size-4' />
      </span>
      <span className='flex min-w-0 flex-1 items-center gap-2'>{children}</span>
      {/* Which row Enter opens, for pointer users with a keyboard. */}
      <Kbd
        aria-hidden
        className='hidden shrink-0 bg-background sm:group-data-selected/command-item:inline-flex'
      >
        ↵
      </Kbd>
    </CommandItem>
  );
}

function PageRow({
  value,
  page,
  query,
  onSelect,
}: {
  readonly value: string;
  readonly page: PalettePage;
  readonly query: string;
  readonly onSelect: () => void;
}): ReactElement {
  return (
    <PaletteItem
      value={value}
      icon={page.icon ?? FileText}
      tone={page.tone}
      onSelect={onSelect}
    >
      <span className='min-w-0 flex-1 truncate'>
        <SearchHighlight text={page.title} query={query} />
      </span>
      {page.context.length ? (
        <span className='ml-auto max-w-[45%] shrink-0 truncate text-xs text-muted-foreground'>
          {page.context.join(' › ')}
        </span>
      ) : null}
    </PaletteItem>
  );
}

function DocumentRow({
  value,
  number,
  label,
  status,
  typeTitle,
  tone,
  query,
  icon,
  solid = false,
  onSelect,
}: {
  readonly value: string;
  readonly number: string | null;
  readonly label: string | null;
  readonly status: string | null;
  readonly typeTitle: string;
  /** The type's identity tone, for a catalog entry (no status) and the exact document. */
  readonly tone: Tone;
  readonly query: string;
  readonly icon: LucideIcon;
  /** The exact document: the strongest row, a `strong` tile in its type's tone. */
  readonly solid?: boolean;
  readonly onSelect: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <PaletteItem
      value={value}
      icon={icon}
      tone={tone}
      strong={solid}
      status={!solid && isDocumentStatus(status) ? status : undefined}
      onSelect={onSelect}
    >
      {/* The number (a catalog entry's code), then the name, as two words of their own, never one glued string: two
          orders of one party are told apart only by the number (#176). On a phone the number is the line above. */}
      <span className='flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-2'>
        {label && number && number !== label ? (
          <span className='shrink-0 text-xs text-muted-foreground tabular-nums'>
            <SearchHighlight text={number} query={query} />
          </span>
        ) : null}
        <span className='min-w-0 truncate'>
          <SearchHighlight text={label || number || ''} query={query} />
        </span>
      </span>
      <span className='ml-auto flex shrink-0 items-center gap-2'>
        <span className='hidden max-w-40 truncate text-xs text-muted-foreground sm:inline'>
          {typeTitle}
        </span>
        {isDocumentStatus(status) ? (
          <StatusBadge status={status} size='sm'>
            {t(`docs.statuses.${status}`)}
          </StatusBadge>
        ) : null}
      </span>
    </PaletteItem>
  );
}

function PendingGroupRow({
  group,
  onSelect,
}: {
  readonly group: SearchGroup;
  readonly onSelect: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <PaletteItem
      value={`pending:${group.type}`}
      icon={Clock}
      warning
      onSelect={onSelect}
    >
      <span className='min-w-0 flex-1 truncate'>{t(group.title)}</span>
      <span className='ml-auto shrink-0 text-xs font-medium text-(--status-warning)'>
        {t(
          group.state === 'timeout'
            ? 'search.palette.notLoaded'
            : 'search.palette.groupFailed',
        )}
      </span>
    </PaletteItem>
  );
}

/**
 * The header's search button, for phones, which have no rail (sidebar.md: "nút Tìm kiếm ở header mở bảng lệnh toàn màn
 * hình"). Hidden from `md` up, where the rail's button and Ctrl+K open the palette.
 */
export function CommandPaletteButton(): ReactElement | null {
  const { t } = useTranslation();
  const palette = useCommandPalette();
  if (!palette) return null;
  return (
    <Button
      variant='ghost'
      size='icon-lg'
      aria-label={t('search.open')}
      aria-haspopup='dialog'
      className='size-11 md:hidden'
      onClick={palette.open}
    >
      <SearchIcon className='size-5' />
    </Button>
  );
}
