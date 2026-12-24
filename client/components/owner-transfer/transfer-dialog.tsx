import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '#components/ui/dialog';
import { Sheet, SheetContent, SheetTitle } from '#components/ui/sheet';
import { useIsMobile } from '#hooks/use-mobile';

import { DocumentsCheck } from './docs-check.js';
import type { OwnerCandidate, TransferRecord } from './model.js';
import { PeopleList, PersonSearch } from './people-list.js';
import { useOwnerImpact } from './use-impact.js';
import { documentsText, useOwnerTransfer } from './use-transfer.js';
import { useTransferWords } from './use-words.js';

interface SurfaceProps {
  readonly type: string;
  readonly rows: readonly TransferRecord[];
  /** The names of the people who hold the records now. */
  readonly ownerNames: Readonly<Record<string, string>>;
  readonly onClose: () => void;
  readonly onDone?: () => void;
}

/** What the box holds: the records, the person picked, the search, and the doing. Shared by the dialog and the phone sheet. */
function useTransferState({ type, rows, onClose, onDone }: SurfaceProps) {
  const { t } = useTranslation();
  const api = useApiClient();
  const words = useTransferWords(type);
  const [chosen, setChosen] = useState<readonly TransferRecord[]>(rows);
  const [owner, setOwner] = useState<OwnerCandidate | null>(null);
  const [search, setSearch] = useState('');
  const [moveDocs, setMoveDocs] = useState(true);
  const [note, setNote] = useState<string>();
  const [counts, setCounts] = useState<Readonly<Record<string, number>>>({});
  const transfer = useOwnerTransfer(type);
  const ids = useMemo(() => chosen.map((row) => row.id), [chosen]);
  const impact = useOwnerImpact(type, ids);
  // What will really move: a record the chosen person already holds stays where it is, and so do its documents.
  const moving = chosen.filter((row) => !owner || row.ownerId !== owner.id);
  const totals: Record<string, number> = {};
  for (const row of moving)
    for (const [key, count] of Object.entries(impact?.perRecord[row.id] ?? {}))
      totals[key] = (totals[key] ?? 0) + count;

  // How many each person holds: "Lấy cả 7 khách" names the number before it is asked for.
  useEffect(() => {
    const controller = new AbortController();
    api
      .request<{ data: Record<string, number> }>({
        path: `documents/${type}/ownerCounts`,
        signal: controller.signal,
      })
      .then(({ data }) => setCounts(data))
      .catch(() => undefined);
    return () => controller.abort();
  }, [api, type]);

  const remove = (id: string): void => {
    setChosen((list) => list.filter((row) => row.id !== id));
    setNote(undefined);
  };

  async function grab(holder: string): Promise<void> {
    setNote(undefined);
    try {
      const { data } = await api.request<{
        data: {
          items: { id: string; code: string; name: string }[];
          total: number;
          max: number;
        };
      }>({ path: `documents/${type}/ownerRecords`, query: { ownerId: holder } });
      const have = new Set(chosen.map((row) => row.id));
      const fresh = data.items.filter((item) => !have.has(item.id));
      // Over the limit: say so, take nothing. A list cut quietly would move fewer than the person asked for.
      if (data.total > data.max || chosen.length + fresh.length > data.max) {
        setNote(
          t('ownerTransfer.limit', {
            max: data.max,
            noun: words.noun,
            count: chosen.length,
            more: fresh.length,
          }),
        );
        return;
      }
      setChosen((list) => [
        ...list,
        ...fresh.map((item) => ({
          id: item.id,
          code: item.code,
          name: item.name,
          ownerId: holder,
        })),
      ]);
    } catch {
      setNote(t('ownerTransfer.failed'));
    }
  }

  const label =
    moving.length === 1
      ? (moving[0]?.name ?? '')
      : t('ownerTransfer.count', { count: moving.length, noun: words.noun });
  const adding = (person: OwnerCandidate): number =>
    chosen.filter((row) => row.ownerId !== person.id).length;

  async function submit(): Promise<void> {
    if (!owner || !moving.length) return;
    const done = await transfer.run({
      ids: moving.map((row) => row.id),
      label,
      owner: { id: owner.id, name: owner.name },
      withDocuments: moveDocs && Object.keys(totals).length > 0,
      noun: words.noun,
    });
    if (done) {
      onDone?.();
      onClose();
    }
  }

  return {
    t,
    words,
    chosen,
    owner,
    setOwner,
    search,
    setSearch,
    moveDocs,
    setMoveDocs,
    note,
    counts,
    remove,
    grab,
    adding,
    moving,
    totals,
    impact,
    transfer,
    submit,
  };
}

type State = ReturnType<typeof useTransferState>;

/** The records being handed over, grouped by who holds them: remove one with ×, or take all of a person's. */
function RecordsPanel({
  state,
  ownerNames,
  open = true,
}: {
  readonly state: State;
  readonly ownerNames: Readonly<Record<string, string>>;
  readonly open?: boolean;
}): ReactElement | null {
  const { t, chosen, impact, counts, words } = state;
  if (!open) return null;
  const groups = new Map<string, TransferRecord[]>();
  for (const row of chosen) {
    const key = row.ownerId ?? '';
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return (
    <div className='grid gap-1'>
      {state.note ? (
        <p role='alert' className='mb-1 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive'>
          {state.note}
        </p>
      ) : null}
      {[...groups].map(([holder, list]) => {
        const name = holder ? (ownerNames[holder] ?? t('recordPage.someone')) : t('ownerTransfer.noOwner');
        const total = holder ? (counts[holder] ?? 0) : 0;
        return (
          <section key={holder} className='grid gap-1.5'>
            <div className='mt-3 flex items-center gap-2 text-sm first:mt-0'>
              {holder ? <PersonAvatar id={holder} name={name} size={24} decorative /> : null}
              <b className='min-w-0 flex-1 truncate font-semibold'>{name}</b>
              {holder && total > list.length ? (
                <button
                  type='button'
                  onClick={() => void state.grab(holder)}
                  className='rounded-md px-1.5 py-1 text-sm font-semibold text-primary hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none pointer-coarse:min-h-11'
                >
                  {t('ownerTransfer.grabAll', { count: total, held: words.held })}
                </button>
              ) : null}
            </div>
            <ul className='grid gap-1.5'>
              {list.map((row) => {
                const docs = impact?.perRecord[row.id]
                  ? documentsText(t, impact.perRecord[row.id] ?? {})
                  : '';
                return (
                  <li
                    key={row.id}
                    className='relative rounded-[10px] border bg-background py-2 pr-9 pl-3'
                  >
                    <span className='block text-sm font-medium break-words'>{row.name || row.code}</span>
                    <small className='text-[0.8125rem] text-muted-foreground'>
                      {docs ? t('ownerTransfer.openDocs', { docs }) : row.code}
                    </small>
                    {chosen.length > 1 ? (
                      <button
                        type='button'
                        aria-label={t('ownerTransfer.remove', { name: row.name || row.code })}
                        onClick={() => state.remove(row.id)}
                        className='absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none pointer-coarse:size-9'
                      >
                        <X aria-hidden className='size-3.5' />
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function confirmLabel(state: State): string {
  const { t, moving, owner, words } = state;
  return owner
    ? t('ownerTransfer.confirm', { count: moving.length, noun: words.held, name: owner.name })
    : t('ownerTransfer.confirmNone', { count: moving.length, noun: words.held });
}

function Footer({ state, phone, onClose }: { readonly state: State; readonly phone?: boolean; readonly onClose: () => void }): ReactElement {
  const { t } = state;
  const check = (
    <DocumentsCheck
      totals={state.totals}
      checked={state.moveDocs}
      onChange={state.setMoveDocs}
    />
  );
  const send = (
    <Button
      disabled={!state.owner || !state.moving.length || state.transfer.busy}
      onClick={() => void state.submit()}
      className={cn(phone ? 'h-12.5 w-full text-base' : 'h-9.5 px-4')}
    >
      {confirmLabel(state)}
    </Button>
  );
  return phone ? (
    <div className='grid gap-3 border-t px-4 pt-3 pb-5'>
      {state.transfer.problem ? <p role='alert' className='text-sm text-destructive'>{state.transfer.problem}</p> : null}
      {check}
      {send}
    </div>
  ) : (
    <div className='flex items-center gap-2 border-t px-5.5 py-3'>
      {check}
      <span className='flex-1' />
      {state.transfer.problem ? <p role='alert' className='mr-2 text-sm text-destructive'>{state.transfer.problem}</p> : null}
      <Button variant='ghost' onClick={onClose} disabled={state.transfer.busy} className='h-9.5 text-muted-foreground'>
        {t('ownerTransfer.cancel')}
      </Button>
      {send}
    </div>
  );
}

function DialogSurface(props: SurfaceProps): ReactElement {
  const state = useTransferState(props);
  const { t } = state;
  return (
    <Dialog open onOpenChange={(open) => !open && !state.transfer.busy && props.onClose()}>
      <DialogContent
        showCloseButton={false}
        data-slot='owner-transfer'
        className='h-[min(584px,calc(100dvh-2rem))] w-[900px] max-w-[calc(100%-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[min(900px,calc(100%-2rem))]'
      >
        <div className='flex h-14 items-center border-b pr-3 pl-5.5'>
          <DialogTitle className='flex-1 text-[17px] font-semibold tracking-tight'>{t('ownerTransfer.title')}</DialogTitle>
          <DialogClose render={<Button variant='ghost' size='icon' aria-label={t('actions.close')} />}>
            <X aria-hidden className='size-4.5' />
          </DialogClose>
        </div>
        <div className='grid min-h-0 grid-cols-[390px_minmax(0,1fr)]'>
          <section className='min-h-0 overflow-y-auto border-r bg-muted/50 py-4 pr-4 pl-5.5'>
            <h3 className='mb-2.5 text-sm font-semibold'>
              {t('ownerTransfer.count', { count: state.chosen.length, noun: state.words.noun })}
            </h3>
            <RecordsPanel state={state} ownerNames={props.ownerNames} />
          </section>
          <section className='flex min-h-0 flex-col pt-4 pr-3.5 pl-4.5'>
            <h3 className='mb-2.5 text-sm font-semibold'>{t('ownerTransfer.to')}</h3>
            <PersonSearch value={state.search} onChange={state.setSearch} />
            <div className='mt-1.5 min-h-0 flex-1 overflow-y-auto pb-2'>
              <PeopleList
                type={props.type}
                search={state.search}
                held={state.words.held}
                selectedId={state.owner?.id}
                adding={state.adding}
                onPick={state.setOwner}
              />
            </div>
          </section>
        </div>
        <Footer state={state} onClose={props.onClose} />
      </DialogContent>
    </Dialog>
  );
}

/** The phone's sheet from the bottom: the same box, the records folded into one row that opens to take some off. */
function SheetSurface(props: SurfaceProps): ReactElement {
  const state = useTransferState(props);
  const { t } = state;
  const [open, setOpen] = useState(false);
  const byOwner = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of state.chosen) {
      const name = row.ownerId ? (props.ownerNames[row.ownerId] ?? '') : '';
      if (name) map.set(name, (map.get(name) ?? 0) + 1);
    }
    return [...map].map(([name, n]) => `${name} ${n}`).join(', ');
  }, [state.chosen, props.ownerNames]);
  const list = useRef<HTMLDivElement>(null);
  return (
    <Sheet open onOpenChange={(next) => !next && !state.transfer.busy && props.onClose()}>
      <SheetContent
        side='bottom'
        showCloseButton={false}
        data-slot='owner-transfer'
        className='max-h-[92dvh] gap-0 rounded-t-[18px] p-0'
      >
        <i aria-hidden className='mx-auto mt-2 block h-1 w-10 rounded-full bg-border' />
        <div className='flex items-center pr-2 pl-4'>
          <SheetTitle className='flex-1 py-3 text-[19px] font-semibold tracking-tight'>{t('ownerTransfer.title')}</SheetTitle>
          <Button variant='ghost' size='icon' aria-label={t('actions.close')} onClick={props.onClose} className='size-11'>
            <X aria-hidden className='size-5' />
          </Button>
        </div>
        <div className='min-h-0 flex-1 overflow-y-auto'>
          <button
            type='button'
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            className='mx-4 mb-3 flex w-[calc(100%-2rem)] items-center gap-2 rounded-[11px] border bg-muted/50 px-3 py-2.5 text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'
          >
            <span className='flex min-w-0 flex-1 flex-col'>
              <b className='text-[15.5px] font-semibold'>
                {state.chosen.length === 1
                  ? (state.chosen[0]?.name ?? '')
                  : t('ownerTransfer.count', { count: state.chosen.length, noun: state.words.noun })}
              </b>
              {byOwner ? <small className='truncate text-sm text-muted-foreground'>{byOwner}</small> : null}
            </span>
            <ChevronDown aria-hidden className={cn('size-4.5 shrink-0 transition-transform', open && 'rotate-180')} />
          </button>
          {open ? (
            <div className='mx-4 mb-3'>
              <RecordsPanel state={state} ownerNames={props.ownerNames} />
            </div>
          ) : null}
          <div className='mx-4'>
            <PersonSearch value={state.search} onChange={state.setSearch} />
          </div>
          <div ref={list} className='px-2 pt-1 pb-2'>
            <PeopleList
              type={props.type}
              search={state.search}
              held={state.words.held}
              selectedId={state.owner?.id}
              adding={state.adding}
              onPick={state.setOwner}
            />
          </div>
        </div>
        <Footer state={state} phone onClose={props.onClose} />
      </SheetContent>
    </Sheet>
  );
}

/**
 * "Chuyển người phụ trách" of one or more records (mock `mau-chuyen-nguoi/cn-2…cn-5`): the records on the left grouped by
 * who holds them, the people on the right, one button that says what it will do. A dialog of 900x584 on a computer, a sheet
 * from the bottom on a phone. Closed while `rows` is undefined.
 */
export function OwnerTransferDialog({
  type,
  rows,
  ownerNames,
  onClose,
  onDone,
}: {
  readonly type: string;
  readonly rows: readonly TransferRecord[] | undefined;
  readonly ownerNames: Readonly<Record<string, string>>;
  readonly onClose: () => void;
  readonly onDone?: () => void;
}): ReactElement | null {
  const phone = useIsMobile();
  if (!rows?.length) return null;
  const props = { type, rows, ownerNames, onClose, onDone };
  // Keyed by the records it opened with: a second opening starts clean.
  const key = rows.map((row) => row.id).join(',');
  return phone ? <SheetSurface key={key} {...props} /> : <DialogSurface key={key} {...props} />;
}
