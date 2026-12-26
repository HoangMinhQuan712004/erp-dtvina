import { resolveListState } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  BookOpen,
  Clock,
  FileSearch,
  FileText,
  SearchIcon,
} from 'lucide-react';
import { useMemo, type ReactElement, useEffect } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router';

import {
  documentTypeTone,
  type SearchGroup,
  type SearchResult,
} from '#components/command-palette-model';
import { useCommandPalette } from '#components/command-palette';
import { DataTableSearch } from '#components/data-table';
import {
  DOCUMENT_STATUSES,
  type DocumentStatus,
} from '#components/document-status';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { ListFeedback, ListFeedbackActions } from '#components/list-feedback';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { SearchHighlight } from '#components/search-highlight';
import { StatusBadge } from '#components/status-badge';
import { TONE_CLASSES, type Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { Kbd } from '#components/ui/kbd';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#components/ui/tabs';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';
import { useOriginState } from '#lib/return-origin';
import {
  canOpen,
  openableResult,
  resolveDocumentLinks,
  searchPagePath,
} from '#lib/document-links';
import { SHELL_PAGE_TONES } from '#lib/module-tone';
import { cn } from 'cn';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';
import { SearchTypeResults, useDateFormat } from './type-results.js';

/**
 * The search results page (docs/design/sidebar.md, "Trang kết quả tìm kiếm"; build-plan.md, 6l): `/search?q=…&type=…`,
 * so a reload or a shared link keeps the results and the tab. "Tất cả" groups `GET /api/search` by type, five rows
 * each; a type's tab reads that type's own list (`GET /api/documents/:type/records?q=`), which pages.
 */

/** The tab of every type together. */
const ALL = 'all';

function isDocumentStatus(value: unknown): value is DocumentStatus {
  return DOCUMENT_STATUSES.includes(value as DocumentStatus);
}

export default function SearchPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const { q, setSearch } = useTableFilterUrlState();
  const type = params.get('type') ?? '';
  const palette = useCommandPalette();
  const ready = q.length >= 2;

  const path = buildListPath('search', { q, limit: 5 });
  const result = useListData<{ data: SearchResult }>(path, { active: ready });
  const current = result.path === path && !result.loading;
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey),
    [routes, denied],
  );
  const data = useMemo(
    () =>
      current && result.data
        ? openableResult(links, result.data.data)
        : undefined,
    [current, result.data, links],
  );
  // One paper has exactly the number asked for: it is opened, not listed alone (#305).
  const only = data?.exact.length === 1 ? data.exact[0] : undefined;
  const onlyPath =
    only && !type ? links.recordPath(only.type, only.id) : undefined;
  const navigate = useNavigate();
  useEffect(() => {
    if (onlyPath) void navigate(onlyPath, { replace: true });
  }, [onlyPath, navigate]);
  const groups = useMemo(
    () =>
      (data?.groups ?? []).filter(
        (group) => group.state !== 'ok' || group.total > 0,
      ),
    [data],
  );

  // The type of the URL keeps its tab while the results load, or after they stopped including it.
  const described = useListData<{ data: { title: string } }>(
    `documents/${encodeURIComponent(type)}`,
    { active: Boolean(type) && ready },
  );
  const typeTitle = (key: string) => {
    const group = groups.find((item) => item.type === key);
    if (group) return t(group.title);
    const title = key === type ? described.data?.data.title : undefined;
    return title ? t(title) : key;
  };
  const tabs = [
    ...groups.map((group) => group.type),
    ...(type &&
    canOpen(links, type) &&
    !groups.some((group) => group.type === type)
      ? [type]
      : []),
  ];
  const tab = type && ready && canOpen(links, type) ? type : ALL;

  const selectTab = (next: string) =>
    setParams((old) => {
      const result = new URLSearchParams(old);
      if (next === ALL) result.delete('type');
      else result.set('type', next);
      for (const key of ['page', 'pageSize', 'sort', 'order'])
        result.delete(key);
      return result;
    });

  const { i18n } = useTranslation();
  const numbers = useMemo(
    () => new Intl.NumberFormat(i18n.language),
    [i18n.language],
  );
  // Counts stop at 1 000 (sidebar.md); a capped one reads "1.000+".
  const count = (group: SearchGroup) =>
    group.state === 'ok'
      ? group.totalCapped
        ? t('search.page.countCapped', { total: numbers.format(group.total) })
        : numbers.format(group.total)
      : undefined;

  const listState = resolveListState(
    {
      data: current ? result.data : undefined,
      error: result.error,
      isPending: ready && !current,
    },
    groups.length + (data?.exact.length ?? 0),
    true,
  );

  return (
    <PageContainer>
      <PageHeader
        icon={SearchIcon}
        tone={SHELL_PAGE_TONES.search}
        title={t('search.page.title')}
      />
      <div className='max-w-2xl'>
        <DataTableSearch
          value={q}
          onSearch={setSearch}
          label={t('search.page.inputLabel')}
          placeholder={t('search.page.placeholder')}
        />
      </div>
      {!ready ? (
        <EmptyState
          icon={SearchIcon}
          tone={SHELL_PAGE_TONES.search}
          title={t(q ? 'search.page.tooShort' : 'search.page.start')}
          description={
            palette ? (
              <span className='hidden items-center gap-1.5 md:inline-flex'>
                {t('search.page.shortcutHint')}
                <Kbd>{palette.shortcut}</Kbd>
              </span>
            ) : null
          }
        />
      ) : (
        <Tabs className='gap-6' value={tab} onValueChange={selectTab}>
          <div className='-mx-1 max-w-full overflow-x-auto px-1'>
            <TabsList variant='line' aria-label={t('search.page.tabs')}>
              <TabsTrigger value={ALL}>{t('search.page.all')}</TabsTrigger>
              {tabs.map((key) => {
                const group = groups.find((item) => item.type === key);
                const number = group ? count(group) : undefined;
                return (
                  <TabsTrigger key={key} value={key}>
                    {typeTitle(key)}
                    {number ? (
                      <span className='ml-1.5 rounded-sm bg-muted px-1.5 text-xs font-medium text-muted-foreground tabular-nums'>
                        {number}
                      </span>
                    ) : null}
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </div>
          <TabsContent value={ALL} className='space-y-8'>
            {!current && !result.error ? (
              <Loading label={t('search.page.loading')} className='min-h-24' />
            ) : result.error ? (
              <div className='flex flex-col items-start gap-2'>
                <ListFeedback state={listState} />
                <ListFeedbackActions
                  state={listState}
                  onRetry={result.reload}
                  busy={result.loading}
                />
              </div>
            ) : !groups.length && !data?.exact.length ? (
              <NoResults q={q} />
            ) : (
              <>
                {data?.exact.length ? (
                  <ResultSection
                    title={t('search.palette.openDocument')}
                    count={undefined}
                    kind='exact'
                    tone={documentTypeTone(
                      data.exact[0].type,
                      data.exact[0].tone,
                    )}
                  >
                    <ResultRows
                      q={q}
                      rows={data.exact.map((item) => ({
                        ...item,
                        href:
                          links.recordPath(item.type, item.id) ??
                          links.listPath(item.type, item.number ?? q)!,
                      }))}
                    />
                  </ResultSection>
                ) : null}
                {groups.map((group) => (
                  <ResultSection
                    key={group.type}
                    title={t(group.title)}
                    count={count(group)}
                    kind={group.state !== 'ok' ? 'pending' : group.kind}
                    tone={documentTypeTone(group.type, group.tone)}
                    action={
                      group.state === 'ok' &&
                      group.total > group.items.length ? (
                        <Button
                          variant='outline'
                          size='sm'
                          onClick={() => selectTab(group.type)}
                        >
                          {t('search.page.more')}
                        </Button>
                      ) : undefined
                    }
                  >
                    {group.state === 'ok' ? (
                      <ResultRows
                        q={q}
                        rows={group.items.map((item) => ({
                          ...item,
                          href:
                            links.recordPath(group.type, item.id) ??
                            links.listPath(group.type, item.number ?? q)!,
                        }))}
                      />
                    ) : (
                      <p className='flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground'>
                        {t(
                          group.state === 'timeout'
                            ? 'search.page.notLoaded'
                            : 'search.page.groupFailed',
                        )}
                        <Button
                          variant='link'
                          className='h-auto p-0'
                          nativeButton={false}
                          render={
                            <Link
                              to={
                                links.listPath(group.type, q) ??
                                searchPagePath(q, group.type)
                              }
                              onClick={(event) => {
                                if (links.listPath(group.type, q)) return;
                                event.preventDefault();
                                selectTab(group.type);
                              }}
                            />
                          }
                        >
                          {t('search.page.openList')}
                        </Button>
                      </p>
                    )}
                  </ResultSection>
                ))}
              </>
            )}
          </TabsContent>
          {tabs.map((key) => (
            <TabsContent key={key} value={key}>
              {tab === key ? (
                <SearchTypeResults
                  type={key}
                  q={q}
                  listPath={links.listPath(key, q)}
                  recordPath={(id) => links.recordPath(key, id)}
                />
              ) : null}
            </TabsContent>
          ))}
        </Tabs>
      )}
    </PageContainer>
  );
}

function NoResults({ q }: { readonly q: string }): ReactElement {
  const { t } = useTranslation();
  // A document number is not a misspelling: say the reader has no such paper to open.
  const number = /^\p{Lu}{1,8}-\d{4}-\d+$/u.test(
    q.trim().toLocaleUpperCase('vi'),
  );
  return (
    <EmptyState
      icon={SearchIcon}
      tone={SHELL_PAGE_TONES.search}
      title={
        number
          ? t('search.page.noNumber', { q })
          : t('search.page.noResults', { q })
      }
      description={number ? undefined : t('search.page.noResultsHint')}
    />
  );
}

/**
 * A section's heading tile, as the palette's rows are (visual-language.md, bước 3): a type's identity tone for its
 * documents or catalog entries, the `strong` tile for the exact document (the one strongest thing on the page), and the
 * warning status pair for a type that did not answer, which is a state rather than an identity.
 */
type SectionKind = 'exact' | 'document' | 'catalog' | 'pending';
const WARNING_TILE = 'bg-(--status-warning-background) text-(--status-warning)';

function ResultSection({
  title,
  count,
  kind,
  tone,
  action,
  children,
}: {
  readonly title: string;
  readonly count: string | undefined;
  readonly kind: SectionKind;
  /** The identity tone of the section's type. */
  readonly tone: Tone;
  readonly action?: ReactElement;
  readonly children: ReactElement;
}): ReactElement {
  const Icon =
    kind === 'exact'
      ? FileSearch
      : kind === 'catalog'
        ? BookOpen
        : kind === 'pending'
          ? Clock
          : FileText;
  return (
    <section className='space-y-2'>
      <header className='flex items-center justify-between gap-3'>
        <h2 className='flex items-center gap-2.5 text-base font-semibold'>
          {kind === 'pending' ? (
            <span
              aria-hidden
              className={cn(
                'grid size-6 shrink-0 place-items-center rounded-sm [&_svg]:size-3.5',
                WARNING_TILE,
              )}
            >
              <Icon />
            </span>
          ) : (
            <IconTile
              icon={Icon}
              tone={tone}
              size={24}
              variant={kind === 'exact' ? 'strong' : 'soft'}
            />
          )}
          {title}
          {count ? (
            <span
              className={cn(
                'rounded-sm px-1.5 text-xs font-medium tabular-nums',
                TONE_CLASSES[tone].soft,
              )}
            >
              {count}
            </span>
          ) : null}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Five rows of one type: number, name, status and date, the matched text in bold. */
function ResultRows({
  q,
  rows,
}: {
  readonly q: string;
  readonly rows: readonly {
    readonly id: string;
    readonly number: string | null;
    readonly label: string | null;
    readonly status: string | null;
    readonly createdAt: unknown;
    readonly href: string;
  }[];
}): ReactElement {
  const { t } = useTranslation();
  const date = useDateFormat();
  const origin = useOriginState(t('search.page.title'));
  return (
    <ul className='divide-y divide-border border-y border-border'>
      {rows.map((row) => (
        <li
          key={row.id}
          className='relative grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-2.5 text-sm sm:grid-cols-[10rem_minmax(0,1fr)_8rem_7rem]'
        >
          {/* The whole row opens the record: the link's ::after covers it, a 44px target under a finger. */}
          <RecordLink
            to={row.href}
            state={origin}
            className='truncate font-normal tabular-nums after:absolute after:inset-x-0 after:-inset-y-px'
          >
            <SearchHighlight text={row.number ?? row.label ?? ''} query={q} />
          </RecordLink>
          <span className='col-start-1 row-start-2 truncate text-muted-foreground sm:col-start-auto sm:row-start-auto sm:text-foreground'>
            {row.label && row.label !== row.number ? (
              <SearchHighlight text={row.label} query={q} />
            ) : null}
          </span>
          <span className='col-start-2 row-start-1 justify-self-end sm:col-start-auto sm:row-start-auto sm:justify-self-start'>
            {isDocumentStatus(row.status) ? (
              <StatusBadge status={row.status} size='sm'>
                {t(`docs.statuses.${row.status}`)}
              </StatusBadge>
            ) : null}
          </span>
          <span className='col-start-2 row-start-2 justify-self-end text-xs text-muted-foreground tabular-nums sm:col-start-auto sm:row-start-auto sm:text-sm'>
            {typeof row.createdAt === 'string'
              ? date.format(new Date(row.createdAt))
              : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
