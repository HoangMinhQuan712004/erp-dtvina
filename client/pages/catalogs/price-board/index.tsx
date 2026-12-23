/**
 * "Bảng giá" of a project of short forms (mau-bang-gia, chủ dự án 2026-12-22): every item with its buying and selling
 * price in one table, typed in place and saved together. It stands where the list of price lists stands in the full
 * edition. What is typed stays through paging and filtering until "Lưu" or "Bỏ thay đổi".
 */
import {
  ApiClientError,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Search, Tag } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { Outlet } from 'react-router';

import { DiscardScope } from '#components/discard-guard';
import { HeadTile } from '#components/head-tile';
import { PHONE_QUERY, useMediaQuery } from '#components/list-detail/layout';
import { RecordLogTab } from '#components/record-page/record-activity';
import { recordPath } from '#components/record-page/model';
import { useFeedFirstPage } from '#components/record-page/use-paged-feed';
import type { Tone } from '#components/tone';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Input } from '#components/ui/input';
import { Kbd } from '#components/ui/kbd';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Spinner } from '#components/ui/spinner';
import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';
import { announceDataChange } from '#hooks/use-data-changes';
import { buildListPath, useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';
import { useFeatureOff } from '#lib/features';
import { cn } from '#lib/utils';
import type { RecordActivity } from '#components/record-page/model';
import { useCatalogRows } from '../../stock/catalog-rows';

import { PriceCards } from './cards';
import type { RowActions } from './cells';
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

const PAGE_SIZE = 50;
const ALL = 'all';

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
  const phone = useMediaQuery(PHONE_QUERY);
  const noGroups = useFeatureOff('itemGroup');
  const [view, setView] = useState<'board' | 'log'>('board');
  const [typedSearch, setTypedSearch] = useState('');
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState(ALL);
  const [missing, setMissing] = useState<Missing>('all');
  const [page, setPage] = useState(1);
  const [drafts, setDrafts] = useState<Drafts>(() => new Map());
  const [added, setAdded] = useState<ReadonlyMap<string, BoardRow>>(
    () => new Map(),
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  // The columns the table shows; a phone draws cards, so there it is every column the person may see.
  const [shownColumns, setShownColumns] = useState<readonly string[]>();

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typedSearch.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [typedSearch]);

  const read = useListData<{ data: BoardPage }>(
    buildListPath('priceBoard', {
      q: search,
      itemGroup: group === ALL ? undefined : group,
      missing: missing === 'all' ? undefined : missing,
      page,
      pageSize: PAGE_SIZE,
    }),
    { keepPreviousData: true, scopes: ['documents/priceList'] },
  );
  const data = read.data?.data;
  const levels: Levels = data?.sides ?? { buying: 'hidden', selling: 'hidden' };
  const groups = useCatalogRows('itemGroup', !noGroups);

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
      if (view !== 'board' || event.defaultPrevented) return;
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
  const groupOptions = [
    { value: ALL, label: t('priceBoard.allGroups') },
    ...groups.rows.map((row) => ({
      value: row.id,
      label: groups.name(row.id),
    })),
  ];
  const total = data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const showFoot = view === 'board' && (dirty || Boolean(problem));
  const searching = Boolean(search) || group !== ALL || missing !== 'all';

  const viewSwitch = (
    <Segments
      label={t('priceBoard.viewLabel')}
      value={view}
      onChange={setView}
      options={[
        { value: 'board', label: t('priceBoard.views.board') },
        { value: 'log', label: t('priceBoard.views.log') },
      ]}
      className='ml-auto shrink-0'
    />
  );
  const searchBox = (
    <div
      className={cn(
        'relative min-w-0',
        phone ? 'flex-1' : 'w-[222px] lg:w-[310px] xl:w-[330px]',
      )}
    >
      {phone ? null : (
        <Search className='pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-muted-foreground' />
      )}
      <Input
        type='search'
        value={typedSearch}
        onChange={(event) => setTypedSearch(event.target.value)}
        placeholder={t('priceBoard.search')}
        aria-label={t('priceBoard.search')}
        className={cn(
          'rounded-[9px]',
          phone
            ? 'h-[44px] px-3'
            : 'h-[38px] pl-[38px] max-lg:pr-0 max-lg:pl-[34px] max-lg:text-[13px]',
        )}
      />
    </div>
  );
  const chooseGroup = (next: string): void => {
    setGroup(next);
    setPage(1);
  };
  const missingSwitch = (
    <Segments
      label={t('priceBoard.missingLabel')}
      value={missing}
      onChange={(next) => {
        setMissing(next);
        setPage(1);
      }}
      options={[
        { value: 'all', label: t('priceBoard.missing.all') },
        ...(['selling', 'buying'] as const)
          .filter((side) => levels[side] === 'view' || levels[side] === 'edit')
          .map((side) => ({
            value: side,
            label: t(`priceBoard.missing.${side}`),
          })),
      ]}
      className={
        phone ? 'w-full [&>*]:flex-[1.5] [&>*:first-child]:flex-1' : ''
      }
      itemClassName={
        phone
          ? 'h-[44px] group-data-[spacing=0]/toggle-group:px-1'
          : 'group-data-[spacing=0]/toggle-group:px-[14px] max-lg:text-[13px] max-lg:group-data-[spacing=0]/toggle-group:px-[8px]'
      }
    />
  );

  // On a phone it stands beside "Lọc", on the row of the search box.
  const exportButton = (
    <PriceExportButton
      levels={levels}
      columns={phone ? undefined : shownColumns}
      groups={!noGroups}
      search={search}
      group={group === ALL ? undefined : group}
      missing={missing}
      phone={phone}
    />
  );

  return (
    <DiscardScope containerRef={none} dirty={dirty}>
      <div data-price-board className='flex h-full min-h-0 flex-col'>
        <div className='flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 md:p-5 lg:p-[29px]'>
          <div className='flex min-h-[36px] items-center gap-[14px]'>
            {phone ? null : (
              <HeadTile
                icon={Tag}
                tone={tone}
                size={40}
                className='size-[36px] rounded-[10px] [&_svg]:size-[19px]'
              />
            )}
            <h1 className='min-w-0 font-heading text-xl font-bold'>
              {t('catalogs.priceList.title')}
            </h1>
            {data && SIDES.some((side) => data.lists[side]) ? viewSwitch : null}
          </div>
          {denied ? (
            <Alert>
              <AlertDescription>{t('priceBoard.denied')}</AlertDescription>
            </Alert>
          ) : read.error ? (
            <Alert variant='destructive'>
              <AlertDescription className='flex flex-wrap items-center gap-3'>
                {t('priceBoard.loadFailed')}
                <Button variant='outline' size='sm' onClick={read.reload}>
                  {t('priceBoard.retry')}
                </Button>
              </AlertDescription>
            </Alert>
          ) : !data ? (
            <div className='flex justify-center py-12'>
              <Spinner />
            </div>
          ) : view === 'log' ? (
            <PriceLog lists={data.lists} />
          ) : (
            <div className='flex flex-col gap-[18px] max-md:gap-3'>
              <div className='flex flex-wrap items-center gap-2 lg:gap-3'>
                {phone ? (
                  <div className='flex w-full gap-2'>
                    {searchBox}
                    {noGroups ? null : (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant='outline'
                              className={cn(
                                'h-[44px] rounded-[9px] px-3',
                                group !== ALL && 'border-primary text-primary',
                              )}
                            />
                          }
                        >
                          {t('priceBoard.filter')}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align='end'
                          className='max-h-80 min-w-52'
                        >
                          <DropdownMenuRadioGroup
                            value={group}
                            onValueChange={(next) => chooseGroup(String(next))}
                          >
                            {groupOptions.map((option) => (
                              <DropdownMenuRadioItem
                                key={option.value}
                                value={option.value}
                              >
                                {option.label}
                              </DropdownMenuRadioItem>
                            ))}
                          </DropdownMenuRadioGroup>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                    {exportButton}
                  </div>
                ) : (
                  <>
                    {searchBox}
                    {noGroups ? null : (
                      <Select
                        items={groupOptions}
                        value={group}
                        onValueChange={(next) => chooseGroup(String(next))}
                      >
                        <SelectTrigger
                          aria-label={t('priceBoard.columns.group')}
                          className='w-[138px] rounded-[9px] bg-card data-[size=default]:h-[38px] max-lg:text-[13px] lg:w-[210px] xl:w-[220px]'
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {groupOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </>
                )}
                {missingSwitch}
                {phone ? null : exportButton}
              </div>
              {SIDES.filter((side) => levels[side] === 'unset').map((side) => (
                <Alert key={side}>
                  <AlertDescription>
                    {t(`priceBoard.unset.${side}`)}
                  </AlertDescription>
                </Alert>
              ))}
              {!rows.length ? (
                <p className='rounded-[13px] border border-border px-4 py-10 text-center text-sm text-muted-foreground'>
                  {t(searching ? 'priceBoard.noMatch' : 'priceBoard.empty')}
                </p>
              ) : phone ? (
                <PriceCards
                  rows={rows}
                  levels={levels}
                  drafts={drafts}
                  noGroups={noGroups}
                  actions={actions}
                />
              ) : (
                <PriceTable
                  onColumns={setShownColumns}
                  rows={rows}
                  first={(data.page - 1) * data.pageSize + 1}
                  levels={levels}
                  drafts={drafts}
                  noGroups={noGroups}
                  actions={actions}
                />
              )}
              {lastPage > 1 ? (
                <div className='flex items-center justify-end gap-2 text-sm text-muted-foreground'>
                  <span className='mr-1 tabular-nums'>
                    {t('priceBoard.pager', {
                      from: (data.page - 1) * data.pageSize + 1,
                      to: Math.min(total, data.page * data.pageSize),
                      total,
                    })}
                  </span>
                  <Button
                    variant='outline'
                    size='sm'
                    className='pointer-coarse:h-11'
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    {t('priceBoard.previous')}
                  </Button>
                  <Button
                    variant='outline'
                    size='sm'
                    className='pointer-coarse:h-11'
                    disabled={page >= lastPage}
                    onClick={() => setPage(page + 1)}
                  >
                    {t('priceBoard.next')}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </div>
        {showFoot ? (
          <footer className='flex-none border-t border-border bg-card px-4 pt-2.5 pb-[max(1.375rem,env(safe-area-inset-bottom))] md:flex md:h-[58px] md:items-center md:px-5 md:py-0 lg:px-[29px]'>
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

function Segments<V extends string>({
  label,
  value,
  options,
  onChange,
  className,
  itemClassName,
}: {
  readonly label: string;
  readonly value: V;
  readonly options: readonly { readonly value: V; readonly label: string }[];
  readonly onChange: (value: V) => void;
  readonly className?: string;
  readonly itemClassName?: string;
}): ReactElement {
  return (
    <ToggleGroup
      aria-label={label}
      spacing={0}
      variant='outline'
      value={[value]}
      onValueChange={(next) => {
        const picked = next[0] as V | undefined;
        if (picked !== undefined) onChange(picked);
      }}
      className={cn('max-w-full rounded-[9px]', className)}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className={cn(
            'h-[38px] px-4 font-medium data-pressed:bg-primary/10 data-pressed:font-semibold data-pressed:text-primary',
            itemClassName,
          )}
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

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
    <div className='flex min-h-0 flex-1 flex-col gap-3'>
      {two ? (
        <Segments
          label={t('priceBoard.logLabel')}
          value={picked}
          onChange={setPicked}
          options={sides.map((side) => ({
            value: side,
            label: t(`priceBoard.columns.${side}`),
          }))}
          className='self-start'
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
  return <RecordLogTab type='priceList' recordId={id} first={first} open />;
}
