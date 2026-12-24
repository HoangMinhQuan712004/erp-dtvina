/**
 * "Bảng giá" of a project of short forms (mau-bang-gia, chủ dự án 2026-12-22): every item with its buying and selling
 * price in one table, typed in place and saved together. It stands where the list of price lists stands in the full
 * edition. What is typed stays through paging and filtering until "Lưu" or "Bỏ thay đổi".
 */
import {
  ApiClientError,
  resolveListState,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type {
  PaginationState,
  Table as TableInstance,
} from '@tanstack/react-table';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { Outlet } from 'react-router';

import {
  DataTableSearch,
  rememberChoices,
  type DataTableFilterField,
  type FilterCondition,
  type FilterOptionSource,
} from '#components/data-table';
import { matchesText } from '#components/data-table/condition-hooks';
import {
  parseConditions,
  serializeConditions,
} from '#components/data-table/filter-model';
import { DiscardScope } from '#components/discard-guard';
import { EmptyState } from '#components/empty-state';
import { PHONE_QUERY, useMediaQuery } from '#components/list-detail/layout';
import { SegmentedFilter } from '#components/list-detail/tab-parts';
import { QuickTabs, type DataTableQuickTabs } from '#components/list-toolbar';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import {
  RecordPageContext,
  type RecordPageContextValue,
} from '#components/record-page/context';
import { RecordLogTab } from '#components/record-page/record-activity';
import { recordPath } from '#components/record-page/model';
import { useFeedFirstPage } from '#components/record-page/use-paged-feed';
import type { Tone } from '#components/tone';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Kbd } from '#components/ui/kbd';
import { Spinner } from '#components/ui/spinner';
import { announceDataChange } from '#hooks/use-data-changes';
import { hidesCode } from '#hooks/use-erp-settings';
import { buildListPath, useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';
import { useFeatureOff } from '#lib/features';
import type { RecordActivity } from '#components/record-page/model';
import { useCatalogRows } from '../../stock/catalog-rows';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useCatalogConfig } from '../visible-config.js';

import { BoardContext, type RowActions } from './board';
import {
  draftKey,
  isChanged,
  mayPrice,
  priceOfDraft,
  rowKey,
  SIDES,
  storedPrice,
  unitRow,
  withAdded,
  type BoardPage,
  type BoardRow,
  type Draft,
  type Drafts,
  type Levels,
  type Missing,
  type Side,
} from './model';
import { PriceExportButton } from './export-button';
import { PriceTable } from './table';

/** As the item list: 20 rows, or 50 or 100 by the person's choice. */
const PAGE_SIZES = [20, 50, 100] as const;
const GROUP_FIELD = 'itemGroup';
type Tab = 'all' | Side | 'log';

interface Conflict {
  readonly item: string;
  readonly uom: string;
  readonly side: Side;
  readonly current: number | null;
}

function conflictsOf(error: ApiClientError): readonly Conflict[] {
  const text = (
    error.payload as
      { error?: { metadata?: { conflicts?: string } } } | undefined
  )?.error?.metadata?.conflicts;
  try {
    return text ? (JSON.parse(text) as Conflict[]) : [];
  } catch {
    return [];
  }
}

export function PriceBoard({ tone }: { readonly tone: Tone }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const noGroups = useFeatureOff('itemGroup');
  const config = useCatalogConfig('priceList');
  // The code column follows the item list.
  const hideCode = hidesCode(useCatalogConfig('item'));
  const canExport = useDocumentCan('priceList', 'export').can;
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<readonly FilterCondition[]>([]);
  const [paginationState, setPaginationState] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZES[0],
  });
  const [drafts, setDrafts] = useState<Drafts>(() => new Map());
  const [added, setAdded] = useState<ReadonlyMap<string, BoardRow>>(
    () => new Map(),
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const phone = useMediaQuery(PHONE_QUERY);

  const chosen = filter.find((item) => item.field === GROUP_FIELD)?.value;
  const group =
    !noGroups && Array.isArray(chosen) ? String(chosen[0] ?? '') : '';
  const missing: Missing = tab === 'buying' || tab === 'selling' ? tab : 'all';
  const firstPage = useCallback(
    () => setPaginationState((held) => ({ ...held, pageIndex: 0 })),
    [],
  );

  const path = buildListPath('priceBoard', {
    q: search,
    itemGroup: group || undefined,
    missing: missing === 'all' ? undefined : missing,
    page: paginationState.pageIndex + 1,
    pageSize: paginationState.pageSize,
  });
  const read = useListData<{ data: BoardPage }>(path, {
    keepPreviousData: true,
    scopes: ['documents/priceList'],
  });
  const current = read.path === path;
  const data = read.data?.data;
  const levels: Levels = data?.sides ?? { buying: 'hidden', selling: 'hidden' };

  const groups = useCatalogRows(GROUP_FIELD, !noGroups);
  const groupChoices = useMemo(
    () =>
      groups.rows.map((row) => ({ value: row.id, label: groups.name(row.id) })),
    [groups],
  );
  const groupSource = useMemo<FilterOptionSource>(
    () => ({
      search: (text) =>
        Promise.resolve(
          groupChoices.filter((choice) => matchesText(choice.label, text)),
        ),
    }),
    [groupChoices],
  );
  useEffect(() => {
    rememberChoices(groupSource, groupChoices);
  }, [groupSource, groupChoices]);
  const filterFields = useMemo<DataTableFilterField[]>(
    () => [
      {
        name: GROUP_FIELD,
        label: t('priceBoard.columns.group'),
        kind: 'string',
        source: groupSource,
        operators: ['in'],
        maxChoices: 1,
      },
    ],
    [t, groupSource],
  );

  const changes = useMemo(
    () => [...drafts.values()].filter(isChanged),
    [drafts],
  );
  const invalid = changes.some(
    (draft) => priceOfDraft(draft.value) === undefined,
  );
  const dirty = changes.length > 0;

  const rows = useMemo(() => {
    const shown = withAdded(data?.rows ?? [], added);
    if (!added.size) return shown;
    return shown.map((row) => {
      const moreUnits = row.moreUnits.filter(
        (unit) => !added.has(rowKey({ item: row.item, uom: unit.uom })),
      );
      return moreUnits.length === row.moreUnits.length
        ? row
        : { ...row, moreUnits };
    });
  }, [data?.rows, added]);

  const onType = useCallback<RowActions['onType']>((row, side, value) => {
    setProblem(undefined);
    setDrafts((held) => {
      const key = draftKey(row, side);
      const next = new Map(held);
      next.set(key, {
        item: row.item,
        uom: row.uom,
        side,
        name: row.name,
        value,
        base: held.has(key) ? held.get(key)!.base : storedPrice(row, side),
      });
      return next;
    });
  }, []);

  const onAddUnit = useCallback<RowActions['onAddUnit']>((row, unit) => {
    const extra = unitRow(row, unit);
    setAdded((held) => new Map(held).set(rowKey(extra), extra));
  }, []);

  const onClear = useCallback<RowActions['onClear']>(
    (row) => {
      setDrafts((held) => {
        const next = new Map(held);
        for (const side of SIDES) {
          if (levels[side] !== 'edit' || !mayPrice(row, side)) continue;
          const key = draftKey(row, side);
          const base = held.has(key)
            ? held.get(key)!.base
            : storedPrice(row, side);
          if (base === null) next.delete(key);
          else
            next.set(key, {
              item: row.item,
              uom: row.uom,
              side,
              name: row.name,
              value: '',
              base,
            });
        }
        return next;
      });
      // A unit row added by hand and not saved yet leaves again.
      setAdded((held) => {
        if (!held.has(rowKey(row))) return held;
        const next = new Map(held);
        next.delete(rowKey(row));
        return next;
      });
    },
    [levels.buying, levels.selling], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const actions = useMemo(
    () => ({ onType, onAddUnit, onClear }),
    [onType, onAddUnit, onClear],
  );

  function discard(): void {
    setDrafts(new Map());
    setAdded(new Map());
    setProblem(undefined);
  }

  async function save(): Promise<void> {
    if (busy || !dirty) return;
    if (invalid) {
      setProblem(t('priceBoard.invalid'));
      return;
    }
    const body = {
      changes: changes.map((draft) => ({
        item: draft.item,
        uom: draft.uom,
        side: draft.side,
        price: priceOfDraft(draft.value)!,
        expected: draft.base,
      })),
    };
    setBusy(true);
    setProblem(undefined);
    try {
      const done = await submission.run(
        { path: 'priceBoard', body },
        (key, signal) =>
          api
            .request<{ data: { saved: number } }>({
              path: 'priceBoard',
              method: 'PATCH',
              json: body,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then((response) => response.data),
      );
      if (!done) return;
      discard();
      announceDataChange({ scopes: ['documents/priceList'] });
      toaster.show({
        type: 'success',
        title: t('priceBoard.saved', { count: body.changes.length }),
      });
    } catch (error) {
      settleSubmission(submission, error);
      if (error instanceof ApiClientError && error.reason === 'PRICE_CHANGED') {
        keepMineOver(conflictsOf(error));
        read.reload();
      } else
        setProblem(
          t(
            isPendingSubmission(error)
              ? PENDING_SUBMISSION_MESSAGE
              : 'priceBoard.saveFailed',
          ),
        );
    } finally {
      setBusy(false);
    }
  }

  /** Someone saved first: what was typed stays, now measured against their price, and the person decides again. */
  function keepMineOver(conflicts: readonly Conflict[]): void {
    const names = new Set<string>();
    const next = new Map<string, Draft>(drafts);
    for (const conflict of conflicts) {
      const key = draftKey(conflict, conflict.side);
      const draft = next.get(key);
      if (!draft) continue;
      names.add(draft.name);
      next.set(key, { ...draft, base: conflict.current });
    }
    setDrafts(next);
    setProblem(
      names.size
        ? t('priceBoard.conflict', { names: [...names].join(', ') })
        : t('priceBoard.conflictSome'),
    );
  }

  // Ctrl S saves and Esc discards, wherever the caret is; an open menu or dialog keeps its own Esc.
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keys.current = (event) => {
      if (tab === 'log' || event.defaultPrevented) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
        return;
      }
      if (event.key !== 'Escape' || !dirty || busy) return;
      const target = event.target as Element | null;
      if (
        target?.closest?.(
          '[role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"]',
        )
      )
        return;
      event.preventDefault();
      discard();
    };
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  const none = useRef<HTMLElement>(null);
  const denied =
    read.error instanceof ApiClientError && read.error.status === 403;
  const total = data?.total ?? 0;
  const logged = data ? SIDES.some((side) => data.lists[side]) : false;
  const editable = SIDES.some((side) => levels[side] === 'edit');
  const showFoot = tab !== 'log' && (dirty || Boolean(problem));
  const filtered = Boolean(search) || Boolean(group) || missing !== 'all';

  const chooseTab = (next: string): void => {
    setTab(next as Tab);
    firstPage();
  };
  const quickTabs: DataTableQuickTabs = {
    label: t('priceBoard.missingLabel'),
    value: tab,
    onChange: chooseTab,
    tabs: [
      { value: 'all', label: t('priceBoard.missing.all') },
      ...(['selling', 'buying'] as const)
        .filter((side) => levels[side] === 'view' || levels[side] === 'edit')
        .map((side) => ({
          value: side,
          label: t(`priceBoard.missing.${side}`),
        })),
      ...(logged ? [{ value: 'log', label: t('priceBoard.log') }] : []),
    ],
  };
  // The tab and the group, as a saved filter keeps them.
  const viewQuery = new URLSearchParams();
  if (tab !== 'all' && tab !== 'log') viewQuery.set('tab', tab);
  const conditions = serializeConditions(filter);
  if (conditions) viewQuery.set('filter', conditions);
  const applyView = (query: string): void => {
    const saved = new URLSearchParams(query);
    setTab((saved.get('tab') as Tab | null) ?? 'all');
    setFilter(
      noGroups ? [] : parseConditions(saved.get('filter'), filterFields),
    );
    firstPage();
  };
  const searchFor = (text: string): void => {
    setSearch(text);
    firstPage();
  };
  const clearAll = (): void => {
    applyView('');
    searchFor('');
  };

  const exported = (
    instance: TableInstance<BoardRow>,
    asItem: boolean,
  ): ReactElement => (
    <PriceExportButton
      levels={levels}
      columns={instance.getVisibleLeafColumns().map((column) => column.id)}
      groups={!noGroups}
      search={search}
      group={group || undefined}
      missing={missing}
      asItem={asItem}
    />
  );

  return (
    <DiscardScope containerRef={none} dirty={dirty}>
      <div data-price-board className='flex min-h-full flex-col'>
        <PageContainer className='flex-1'>
          <PageHeader
            title={t('catalogs.priceList.title')}
            description={t(
              data && !editable
                ? 'priceBoard.descriptionView'
                : 'priceBoard.description',
            )}
            icon={config.icon}
            tone={tone}
          />
          {denied ? (
            <Alert>
              <AlertDescription>{t('priceBoard.denied')}</AlertDescription>
            </Alert>
          ) : !data && read.error ? (
            <Alert variant='destructive'>
              <AlertDescription className='flex flex-wrap items-center gap-3'>
                {t('priceBoard.loadFailed')}
                <Button variant='outline' size='sm' onClick={read.reload}>
                  {t('priceBoard.retry')}
                </Button>
              </AlertDescription>
            </Alert>
          ) : !data ? (
            <Loading label={t('listFeedback.loading')} className='min-h-24' />
          ) : tab === 'log' ? (
            <div className='flex flex-col gap-3'>
              <QuickTabs tabs={quickTabs} />
              <PriceLog lists={data.lists} />
            </div>
          ) : (
            <>
              {SIDES.filter((side) => levels[side] === 'unset').map((side) => (
                <Alert key={side}>
                  <AlertDescription>
                    {t(`priceBoard.unset.${side}`)}
                  </AlertDescription>
                </Alert>
              ))}
              <BoardContext.Provider
                value={{ rows, levels, drafts, ...actions }}
              >
                <PriceTable
                  levels={levels}
                  noGroups={noGroups}
                  hideCode={hideCode}
                  data={current || rows.length ? rows : []}
                  manualPagination
                  numberedPages
                  rowCount={current ? total : undefined}
                  paginationState={paginationState}
                  onPaginationChange={setPaginationState}
                  pageSizeOptions={PAGE_SIZES}
                  loading={read.loading}
                  loadingIdentity={path}
                  listState={resolveListState(
                    {
                      data: current ? read.data : undefined,
                      error: read.error,
                      isPending: read.loading && !current,
                    },
                    current ? rows.length : 0,
                    filtered,
                  )}
                  onRetry={read.reload}
                  search={
                    <DataTableSearch
                      value={search}
                      onSearch={searchFor}
                      label={t('catalogs.common.searchPlaceholder')}
                    />
                  }
                  conditions={
                    noGroups
                      ? undefined
                      : {
                          fields: filterFields,
                          value: filter,
                          onChange: (next) => {
                            setFilter(next);
                            firstPage();
                          },
                        }
                  }
                  quickTabs={quickTabs}
                  savedViews={{
                    query: viewQuery.toString(),
                    apply: applyView,
                    reset: () => applyView(''),
                  }}
                  toolbar={
                    canExport
                      ? (instance) => exported(instance, false)
                      : undefined
                  }
                  moreMenu={
                    canExport && phone
                      ? (instance) => exported(instance, true)
                      : undefined
                  }
                  emptyState={
                    <EmptyState
                      icon={config.icon}
                      tone={tone}
                      title={t('priceBoard.empty')}
                    />
                  }
                  noResultsState={
                    <EmptyState
                      variant='filtered'
                      icon={config.icon}
                      tone={tone}
                      description={t('priceBoard.noMatch')}
                      onClearFilters={clearAll}
                    />
                  }
                />
              </BoardContext.Provider>
            </>
          )}
        </PageContainer>
        {showFoot ? (
          <footer className='sticky bottom-0 z-20 border-t border-border bg-card px-4 pt-2.5 pb-[max(1.375rem,env(safe-area-inset-bottom))] md:flex md:h-[58px] md:items-center md:px-5 md:py-0 md:px-8'>
            {problem ? (
              <p
                role='alert'
                className='mb-2 text-sm text-destructive md:hidden'
              >
                {problem}
              </p>
            ) : null}
            <div className='flex w-full items-center gap-3'>
              <span
                className='mr-auto min-w-0 truncate text-sm text-muted-foreground'
                title={problem}
              >
                {problem && !phone ? (
                  <span role='alert' className='text-destructive'>
                    {problem}
                  </span>
                ) : (
                  t(phone ? 'priceBoard.changedShort' : 'priceBoard.changed', {
                    count: changes.length,
                  })
                )}
              </span>
              <Button
                variant={phone ? 'outline' : 'ghost'}
                className='h-[40px] gap-[9px] rounded-[10px] px-[17px] font-semibold max-md:h-[44px]'
                disabled={busy}
                onClick={discard}
              >
                {t(phone ? 'priceBoard.discardShort' : 'priceBoard.discard')}
                <Kbd className='max-md:hidden'>Esc</Kbd>
              </Button>
              <Button
                className='h-[40px] gap-[9px] rounded-[10px] px-[17px] font-semibold max-md:h-[44px] max-md:px-[30px]'
                disabled={busy || !dirty}
                onClick={() => void save()}
              >
                {busy ? <Spinner /> : null}
                {t('priceBoard.save')}
                <Kbd className='bg-primary-foreground/20 text-primary-foreground max-md:hidden'>
                  Ctrl S
                </Kbd>
              </Button>
            </div>
          </footer>
        ) : null}
      </div>
      <Outlet />
    </DiscardScope>
  );
}

/**
 * A line of the log that names the changed fields reads them off the record page around it, and there is none here
 * (without this the tab broke as soon as a price had been saved). The log names the fields from its own titles.
 */
const LOG_PAGE = {
  bundle: { type: { key: 'priceList', title: 'documents.types.priceList' } },
  fieldLabel: (field: string) => field,
  linkTo: () => '',
} as unknown as RecordPageContextValue;

/** The change log of the list behind each price; one choice when both sides are the same list. */
function PriceLog({
  lists,
}: {
  readonly lists: BoardPage['lists'];
}): ReactElement {
  const { t } = useTranslation();
  const sides = SIDES.filter((side) => lists[side]);
  const [picked, setPicked] = useState<Side>(sides[0] ?? 'buying');
  const id = lists[picked] ?? '';
  const two = sides.length > 1 && lists.buying !== lists.selling;
  return (
    <div className='flex flex-col items-start gap-3 [&>:last-child]:self-stretch'>
      {two ? (
        <SegmentedFilter
          label={t('priceBoard.logLabel')}
          value={picked}
          onChange={setPicked}
          options={sides.map((side) => ({
            value: side,
            label: t(`priceBoard.columns.${side}`),
          }))}
        />
      ) : null}
      <ListLog key={id} id={id} />
    </div>
  );
}

function ListLog({ id }: { readonly id: string }): ReactElement {
  const first = useFeedFirstPage<RecordActivity>(
    `${recordPath('priceList', id)}/activity`,
  );
  return (
    <RecordPageContext.Provider value={LOG_PAGE}>
      <RecordLogTab type='priceList' recordId={id} first={first} open />
    </RecordPageContext.Provider>
  );
}
