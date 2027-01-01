/**
 * "Tạo lệnh sản xuất" (storage/ui-workflow/qt-bo-o/giao-tao-lenh.md, part A): the lines of a confirmed sales order with a BOM.
 * The person ticks what to make, types how much, and says whether it is one work order or one for each item. Nothing is ticked,
 * grouped or taken off stock for them. Every path from a sales order to a work order opens this box.
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { CircleCheck, Plus, Send, X } from 'lucide-react';
import {
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';

import { DocLines, type DocLineColumn } from '#components/document-form';
import { ItemThumb } from '#components/item-photo';
import { FormDialog, OverlayBody } from '#components/overlay';
import { PendingButton } from '#components/pending-button';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { DialogTitle } from '#components/ui/dialog';
import { Input } from '#components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { useSettled } from '../../purchasing/shared-hooks.js';
import { WORK_ORDER_PATH } from '../work-order/model.js';
import { groupTone } from './group-tone.js';
import { useFirstLines } from '../../../project/dtvina/order/first-lines.js';

export interface MakeLine {
  readonly lineId: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly customerName: string | null;
  readonly deliveryDate: string | null;
  readonly itemId: string;
  readonly itemName: string;
  readonly imageFileId: string | null;
  readonly group: { readonly id: string; readonly name: string } | null;
  readonly ordered: number;
  readonly usable: number;
  readonly uom: string | null;
  readonly made: number;
  readonly workOrders: readonly {
    readonly id: string;
    readonly number: string;
  }[];
  readonly steps: string;
}

interface Box {
  readonly order: {
    readonly id: string;
    readonly number: string | null;
    readonly deliveryDate: string | null;
  };
  readonly lines: readonly MakeLine[];
  readonly submitLabel: 'submit' | 'confirm';
  readonly canCreateBom: boolean;
  readonly hasOthers: boolean;
}

interface Made {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly lineIds: readonly string[];
}

const round = (value: number): number => Math.round(value * 1e6) / 1e6;
const leftOf = (line: MakeLine): number => round(line.ordered - line.made);

const NARROW = '(max-width: 899px)';

function useNarrow(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const list = window.matchMedia?.(NARROW);
      list?.addEventListener('change', changed);
      return () => list?.removeEventListener('change', changed);
    },
    () => window.matchMedia?.(NARROW).matches ?? false,
  );
}

export function WorkOrderMakeBox({
  orderId,
  first,
  onPlanned,
  onClose,
}: {
  readonly orderId: string;
  /** Project edition: dtvina, the lines the plan chose, of this order and of others, and how much of each. */
  readonly first?: Readonly<Record<string, number>>;
  /** Project edition: dtvina, opened from the plan: the main button keeps drafts for it, and it goes on from there. */
  readonly onPlanned?: (numbers: readonly string[]) => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  // Under this width the table's last columns fall outside the box: the rows of a phone are drawn instead.
  const phone = useNarrow();
  const words = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.make.${key}`, options);
  const amount = (value: number): string =>
    formatAmount(String(value), i18n.language);

  const read = useListData<{ data: Box }>(
    `manufacturing/salesOrders/${encodeURIComponent(orderId)}/makeLines`,
  );
  const box = read.data?.data;
  const [extras, setExtras] = useState<readonly MakeLine[]>([]);
  const lines = useMemo(
    () => [...(box?.lines ?? []), ...extras],
    [box, extras],
  );
  // A line is ticked when it has an entry; the text is what was typed into "Làm lần này".
  const [picked, setPicked] = useState<Readonly<Record<string, string>>>({});
  const [mode, setMode] = useState<'together' | 'each'>();
  const [busy, setBusy] = useState<'send' | 'draft'>();
  const [checked, setChecked] = useState(false);
  const [refused, setRefused] = useState<Readonly<Record<string, string>>>({});
  const [done, setDone] = useState<string>();
  const [picking, setPicking] = useState(false);
  const [flash, setFlash] = useState(false);
  const toggleRef = useRef<HTMLDivElement>(null);
  const focusing = useRef<string>(undefined);

  const chosen = lines.filter((line) => line.lineId in picked);
  const items = [
    ...new Map(chosen.map((line) => [line.itemId, line])).values(),
  ];
  const count = items.length;
  const differs = items.find((line) => line.steps !== items[0]?.steps);
  const together =
    count < 2 ? 'together' : mode === 'together' && differs ? undefined : mode;
  const orders = together === 'each' ? count : 1;
  const tickable = lines.filter((line) => leftOf(line) > 0);
  const finished = Boolean(box) && !tickable.length && !chosen.length;
  const ready = count > 0 && together !== undefined;
  /** Whether the main button sends the orders on, or keeps them as drafts. */
  const sends = !onPlanned;

  const set = (next: Readonly<Record<string, string>>): void => {
    setPicked(next);
    setRefused({});
    setDone(undefined);
    if (!Object.keys(next).length) {
      setMode(undefined);
      setChecked(false);
    }
  };
  // Project edition: dtvina, what is missing is ticked and filled in.
  useFirstLines(orderId, box && tickable, leftOf, set, first, setExtras);
  const tick = (line: MakeLine, on: boolean): void => {
    const next = { ...picked };
    if (on) {
      next[line.lineId] = String(Math.max(leftOf(line), 0));
      // The quantity is ready to be changed; a phone's keyboard is left closed.
      if (window.matchMedia?.('(pointer: fine)').matches)
        focusing.current = line.lineId;
    } else delete next[line.lineId];
    set(next);
  };

  const problemOf = (line: MakeLine): string | undefined =>
    refused[line.lineId] ??
    (checked && line.lineId in picked && !(numberOf(picked[line.lineId]) > 0)
      ? words('qtyNeeded')
      : undefined);

  const show = (): void => {
    setFlash(true);
    window.setTimeout(() => setFlash(false), 1200);
    toggleRef.current?.scrollIntoView({ block: 'nearest' });
  };

  const make = async (send: boolean): Promise<void> => {
    if (busy || !count) return;
    if (!together) {
      show();
      return;
    }
    if (chosen.some((line) => !(numberOf(picked[line.lineId]) > 0))) {
      setChecked(true);
      return;
    }
    setBusy(send ? 'send' : 'draft');
    const path = 'manufacturing/workOrders/make';
    const body = {
      lines: chosen.map((line) => ({
        lineId: line.lineId,
        qty: numberOf(picked[line.lineId]),
        seen: line.made,
      })),
      mode: together,
      send,
    };
    try {
      const made = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: readonly Made[] }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then((reply) => reply.data),
      );
      if (made === undefined) return;
      const numbers = made.map((row) => row.number ?? '');
      if (onPlanned && !send) {
        announceDataChange({
          scopes: ['documents/workOrder', 'documents/salesOrder'],
        });
        onPlanned(numbers);
        return;
      }
      const state =
        made[0]?.status === 'draft'
          ? 'Draft'
          : made[0]?.status === 'review'
            ? 'Sent'
            : 'Confirmed';
      setDone(
        made.length > 1
          ? words(`done${state}Many`, { count: made.length })
          : words(`done${state}`, { number: numbers[0] }),
      );
      // The lines of other orders are not read again with the box: their figures are brought up to date here.
      setExtras(
        extras.map((line) => {
          const own = made.find((row) => row.lineIds.includes(line.lineId));
          return own
            ? {
                ...line,
                made: round(line.made + numberOf(picked[line.lineId])),
                workOrders: [
                  ...line.workOrders,
                  { id: own.id, number: own.number ?? '' },
                ],
              }
            : line;
        }),
      );
      setPicked({});
      setMode(undefined);
      setChecked(false);
      announceDataChange({
        scopes: ['documents/workOrder', 'documents/salesOrder'],
      });
      read.reload();
    } catch (error) {
      settleSubmission(submission, error);
      const { reason, field, metadata } = error as {
        reason?: string;
        field?: string;
        metadata?: Record<string, unknown>;
      };
      const message = t(
        [`accounting.errors.${reason ?? ''}`, `docs.errors.${reason ?? ''}`],
        { ...metadata, defaultValue: words('failed') },
      );
      const at = /^lines\.(\d+)\./.exec(field ?? '');
      const line = at ? chosen[Number(at[1])] : undefined;
      if (line) setRefused({ [line.lineId]: message });
      else toaster.show({ type: 'error', title: message });
      if (reason === 'ACCOUNTING_MFG_WO_PICK_TAKEN') read.reload();
    } finally {
      setBusy(undefined);
    }
  };

  /** `inline`: the figure stands inside a sentence, so its hit area grows around it and the line stays one line high. */
  const numbersOf = (line: MakeLine, inline?: boolean): ReactNode => {
    const link = (row: { id: string; number: string }): ReactElement => (
      <Link
        key={row.id}
        to={`${WORK_ORDER_PATH}/${row.id}`}
        className='rounded-sm font-medium whitespace-nowrap text-primary underline-offset-4 hover:underline'
      >
        {row.number}
      </Link>
    );
    const [first, ...more] = line.workOrders;
    const list = (label: ReactNode, name: string): ReactElement => (
      <Popover>
        <PopoverTrigger
          aria-label={name}
          className={cn(
            'rounded-sm font-medium text-primary underline-offset-4 hover:underline',
            inline
              ? 'relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-4 pointer-coarse:after:-inset-y-3'
              : 'pointer-coarse:min-h-11 pointer-coarse:min-w-11',
          )}
        >
          {label}
        </PopoverTrigger>
        <PopoverContent align='end' className='w-auto gap-2 p-3 text-sm'>
          {line.workOrders.map(link)}
        </PopoverContent>
      </Popover>
    );
    if (!first)
      return <span className='text-muted-foreground'>{amount(0)}</span>;
    if (leftOf(line) > 0) return list(amount(line.made), words('orders'));
    return (
      <span className='inline-flex items-center gap-1.5'>
        {link(first)}
        {more.length ? list(`+${more.length}`, words('orders')) : null}
      </span>
    );
  };

  const qtyCell = (line: MakeLine): ReactNode => {
    const on = line.lineId in picked;
    if (!on && leftOf(line) <= 0) return null;
    return (
      <div
        className='w-full'
        ref={(node) => {
          if (node && focusing.current === line.lineId) {
            focusing.current = undefined;
            node.querySelector('input')?.select();
            node.querySelector('input')?.focus();
          }
        }}
      >
        <NumberCell
          id={`make-qty-${line.lineId}`}
          value={picked[line.lineId] ?? ''}
          onChange={(next) => set({ ...picked, [line.lineId]: next })}
          unit='number'
          label={`${words('qty')} ${line.itemName}`}
          invalid={Boolean(problemOf(line))}
          className={cn(
            'w-full text-right font-semibold pointer-coarse:h-11',
            !on && 'border-dashed',
          )}
        />
      </div>
    );
  };

  // A line added from another order can be taken out again.
  const removeButton = (line: MakeLine): ReactNode => (
    <Button
      type='button'
      variant='ghost'
      size='icon-sm'
      className='shrink-0 pointer-coarse:size-11'
      aria-label={`${words('remove')} ${line.itemName}`}
      onClick={() => {
        const next = { ...picked };
        delete next[line.lineId];
        set(next);
        setExtras(extras.filter((row) => row !== line));
      }}
    >
      <X />
    </Button>
  );

  const nameCell = (line: MakeLine): ReactNode => {
    const extra = extras.includes(line);
    return (
      <div className='flex min-w-0 items-center gap-3'>
        <ItemThumb itemId={line.itemId} fileId={line.imageFileId} />
        <span className='min-w-0 flex-1'>
          <span
            className={cn(
              'block font-medium break-words',
              leftOf(line) <= 0 && 'font-normal text-muted-foreground',
            )}
          >
            {line.itemName}
          </span>
          {extra ? (
            <span className='block text-13 text-muted-foreground'>
              {line.orderNumber}
            </span>
          ) : null}
        </span>
        {extra ? removeButton(line) : null}
      </div>
    );
  };

  const groupCell = (line: MakeLine): ReactNode =>
    line.group ? (
      <ToneChip tone={groupTone(line.group)}>{line.group.name}</ToneChip>
    ) : null;

  const columns: readonly DocLineColumn[] = [
    {
      key: 'item',
      header: words('item'),
      role: 'name',
      width: 'minmax(14rem,1fr)',
      required: true,
    },
    { key: 'group', header: words('group'), role: 'text', width: '6rem' },
    {
      key: 'ordered',
      header: words('ordered'),
      role: 'quantity',
      width: '4.75rem',
    },
    {
      key: 'usable',
      header: words('usable'),
      role: 'quantity',
      width: '5.5rem',
    },
    { key: 'made', header: words('made'), role: 'quantity', width: '9rem' },
    {
      key: 'qty',
      header: words('qty'),
      role: 'quantity',
      width: '8rem',
      required: true,
    },
    { key: 'uom', header: words('uom'), role: 'text', width: '4rem' },
  ];
  const cell = (line: MakeLine, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'item':
        return nameCell(line);
      case 'group':
        return groupCell(line);
      case 'ordered':
        return amount(line.ordered);
      case 'usable':
        return (
          <span className='text-muted-foreground'>{amount(line.usable)}</span>
        );
      case 'made':
        return numbersOf(line);
      case 'qty':
        return qtyCell(line);
      default:
        return line.uom ?? '';
    }
  };
  const mark = (line: MakeLine): ReactNode =>
    leftOf(line) <= 0 && !(line.lineId in picked) ? (
      <CircleCheck
        role='img'
        aria-label={words('covered')}
        className='size-4.5 text-(--status-success)'
      />
    ) : (
      <Checkbox
        aria-label={line.itemName}
        className='pointer-coarse:size-6'
        checked={line.lineId in picked}
        onCheckedChange={(on) => tick(line, Boolean(on))}
      />
    );
  const all =
    tickable.length > 0 && tickable.every((line) => line.lineId in picked);
  const tickAll = (on: boolean): void =>
    set(
      on
        ? Object.fromEntries(
            lines
              .filter((line) => leftOf(line) > 0 || line.lineId in picked)
              .map((line) => [
                line.lineId,
                picked[line.lineId] ?? String(leftOf(line)),
              ]),
          )
        : {},
    );

  const send = box?.submitLabel !== 'confirm';
  const primaryLabel =
    count > 1 && together
      ? words(send ? 'sendMany' : 'makeMany', { count: orders })
      : words(send ? 'send' : 'make');
  const note = done
    ? done
    : count === 0
      ? finished
        ? ''
        : words('choose')
      : words('chosen', { count });
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    if (!finished) void make(sends);
  };
  const addButton = box?.hasOthers ? (
    <Button
      type='button'
      variant='outline'
      className='pointer-coarse:h-11'
      onClick={() => setPicking(true)}
    >
      <Plus data-icon='inline-start' />
      {words('addOther')}
    </Button>
  ) : null;

  const rowErrors = Object.fromEntries(
    lines.flatMap((line) => {
      const problem = problemOf(line);
      return problem ? [[line.lineId, problem]] : [];
    }),
  );

  return (
    <FormDialog
      open
      onClose={onClose}
      size='xl'
      className='sm:max-w-[min(70rem,calc(100%-2rem))]'
      dirty={chosen.length > 0}
      busy={Boolean(busy)}
      header={null}
      footer={null}
    >
      <div
        className='contents'
        onKeyDown={onKeyDown}
        data-slot='work-order-make'
      >
        <header className='-mx-4 -mt-5 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b py-3 pr-14 pl-4 sm:-mx-(--overlay-pad) sm:pl-(--overlay-pad)'>
          <DialogTitle className='text-16! font-semibold'>
            {words('title')}
          </DialogTitle>
          {box ? (
            <span className='text-13 text-muted-foreground'>
              {box.order.deliveryDate
                ? words('subtitle', {
                    number: box.order.number,
                    date: dayText(box.order.deliveryDate),
                  })
                : box.order.number}
            </span>
          ) : null}
          <span className='ml-auto max-sm:hidden'>{addButton}</span>
        </header>
        {read.error && !box ? (
          <p className='py-6 text-sm text-destructive'>{words('readFailed')}</p>
        ) : box && !lines.length ? (
          <p className='py-6 text-sm text-muted-foreground'>
            {words(box.canCreateBom ? 'emptyMake' : 'empty')}
          </p>
        ) : (
          <div className='min-h-24 shrink-0' aria-busy={!box}>
            {box && phone ? (
              // A phone row (mock `tc-3`): the tick, the goods and their figures in words, how many to make.
              <ul className='overflow-hidden rounded-xl border'>
                {lines.map((line) => (
                  <li
                    key={line.lineId}
                    data-picked={line.lineId in picked || undefined}
                    className='grid grid-cols-[1.75rem_auto_minmax(0,1fr)_auto] items-center gap-x-2.5 border-b px-3 py-2.5 last:border-b-0 data-picked:bg-primary/5'
                  >
                    <span className='grid min-h-11 place-items-center'>
                      {mark(line)}
                    </span>
                    <ItemThumb
                      itemId={line.itemId}
                      fileId={line.imageFileId}
                      size={40}
                    />
                    <span className='grid min-w-0 gap-0.5'>
                      <span
                        className={cn(
                          'text-sm font-semibold break-words',
                          leftOf(line) <= 0 &&
                            'font-normal text-muted-foreground',
                        )}
                      >
                        {line.itemName}
                      </span>
                      {extras.includes(line) ? (
                        <span className='text-13 text-muted-foreground'>
                          {line.orderNumber}
                        </span>
                      ) : null}
                      {leftOf(line) > 0 || line.lineId in picked ? (
                        <span className='text-13 text-muted-foreground'>
                          {words('phoneSub', {
                            ordered: amount(line.ordered),
                            usable: amount(line.usable),
                          })}
                          {leftOf(line) > 0 && line.workOrders.length ? (
                            <>
                              {words('phoneMade')} {numbersOf(line, true)}
                            </>
                          ) : null}
                        </span>
                      ) : null}
                      {leftOf(line) <= 0 && line.workOrders.length ? (
                        <span className='text-13 text-muted-foreground'>
                          {numbersOf(line)}
                        </span>
                      ) : null}
                      {problemOf(line) ? (
                        <span className='text-13 text-destructive'>
                          {problemOf(line)}
                        </span>
                      ) : null}
                    </span>
                    <span className='flex items-center gap-1.5'>
                      {leftOf(line) > 0 || line.lineId in picked ? (
                        <span className='w-20'>{qtyCell(line)}</span>
                      ) : (
                        <span className='text-sm tabular-nums'>
                          {amount(line.ordered)}
                        </span>
                      )}
                      <span className='w-8 text-13 text-muted-foreground'>
                        {line.uom ?? ''}
                      </span>
                      {extras.includes(line) ? removeButton(line) : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : box ? (
              <DocLines<MakeLine & { readonly id: string }>
                mode='edit'
                detailsAsColumns
                tableId='workOrderMake'
                // A row is one line of figures beside its picture: the cells stand in the middle of it.
                className='[&_[role=cell]]:items-center [&_[role=cell]]:py-1.5'
                rows={lines.map((line) => ({ ...line, id: line.lineId }))}
                columns={columns}
                hiddenStayHidden
                rowErrors={rowErrors}
                lead={{
                  header: (
                    <Checkbox
                      aria-label={words('all')}
                      className='pointer-coarse:size-6'
                      checked={all}
                      disabled={!tickable.length}
                      onCheckedChange={(on) => tickAll(Boolean(on))}
                    />
                  ),
                  cell: (row) =>
                    mark(lines.find((line) => line.lineId === row.id)!),
                }}
                renderCell={(row, column) =>
                  cell(
                    lines.find((line) => line.lineId === row.id)!,
                    column,
                  )
                }
                rowLabel={(row) => row.itemName}
              />
            ) : null}
          </div>
        )}
        <span className='grid sm:hidden'>{addButton}</span>
        {differs && count > 1 ? (
          <p className='text-13 text-muted-foreground'>
            {words('differs', {
              first: items[0].itemName,
              other: differs.itemName,
            })}
          </p>
        ) : null}
        <footer className='sticky -bottom-5 z-30 -mx-4 -mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t bg-popover px-4 py-3 sm:-mx-(--overlay-pad) sm:px-(--overlay-pad)'>
          <span aria-live='polite' className='text-sm font-medium'>
            {note}
          </span>
          {count > 1 ? (
            <div
              ref={toggleRef}
              role='radiogroup'
              aria-label={words('how')}
              className={cn(
                'inline-flex gap-1 rounded-lg border border-transparent bg-muted p-1 max-sm:w-full',
                flash && 'border-destructive',
              )}
            >
              {(['together', 'each'] as const).map((value) => (
                <button
                  key={value}
                  type='button'
                  role='radio'
                  aria-checked={together === value}
                  disabled={value === 'together' && Boolean(differs)}
                  className='h-8 flex-1 rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground aria-checked:bg-popover aria-checked:text-primary aria-checked:shadow-sm disabled:opacity-40 pointer-coarse:h-11'
                  onClick={() => setMode(value)}
                >
                  {words(value)}
                </button>
              ))}
            </div>
          ) : null}
          <div className='ml-auto flex items-center gap-2 max-sm:ml-0 max-sm:w-full max-sm:flex-col-reverse max-sm:items-stretch'>
            {finished ? (
              <Button
                type='button'
                variant='outline'
                className='pointer-coarse:h-11'
                onClick={onClose}
              >
                {words('close')}
              </Button>
            ) : (
              <>
                <Button
                  type='button'
                  variant='outline'
                  className='max-sm:border-transparent pointer-coarse:h-11'
                  disabled={!count || Boolean(busy)}
                  onClick={() => void make(!sends)}
                >
                  {sends ? words('draft') : t('dtvPlan.box.release')}
                </Button>
                <PendingButton
                  type='button'
                  busy={busy === (sends ? 'send' : 'draft')}
                  pendingLabel={t('settings.saving')}
                  disabled={!count || Boolean(busy)}
                  aria-disabled={!ready}
                  className='transition-none aria-disabled:opacity-50 pointer-coarse:h-11'
                  onClick={() => void make(sends)}
                >
                  {send && sends ? <Send data-icon='inline-start' /> : null}
                  {sends ? primaryLabel : t('dtvPlan.box.plan')}
                </PendingButton>
              </>
            )}
          </div>
        </footer>
      </div>
      {picking ? (
        <OtherLines
          orderId={orderId}
          held={new Set(lines.map((line) => line.lineId))}
          onClose={() => setPicking(false)}
          onAdd={(added) => {
            setExtras([...extras, ...added]);
            setPicking(false);
            setDone(undefined);
          }}
        />
      ) : null}
    </FormDialog>
  );
}

/** "Thêm mã từ đơn khác": what is still to make of other confirmed orders, by order. */
function OtherLines({
  orderId,
  held,
  onClose,
  onAdd,
}: {
  readonly orderId: string;
  readonly held: ReadonlySet<string>;
  readonly onClose: () => void;
  readonly onAdd: (lines: readonly MakeLine[]) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const words = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.make.${key}`, options);
  const [typed, setTyped] = useState('');
  const search = useSettled(typed);
  const read = useListData<{ data: readonly MakeLine[] }>(
    `manufacturing/makeLines?exclude=${encodeURIComponent(orderId)}${search ? `&search=${encodeURIComponent(search)}` : ''}`,
  );
  const [chosen, setChosen] = useState<ReadonlyMap<string, MakeLine>>(
    new Map(),
  );
  const found = (read.data?.data ?? []).filter(
    (line) => !held.has(line.lineId),
  );
  const orders = [...new Set(found.map((line) => line.orderId))];
  return (
    <FormDialog
      open
      onClose={onClose}
      size='md'
      header={
        <div className='border-b py-4 pr-14 pl-4 sm:pl-(--overlay-pad)'>
          <DialogTitle className='text-16! font-semibold'>
            {words('addTitle')}
          </DialogTitle>
        </div>
      }
      footer={
        <div className='flex justify-end gap-2 border-t px-4 py-3 sm:px-(--overlay-pad)'>
          <Button
            type='button'
            variant='ghost'
            className='pointer-coarse:h-11'
            onClick={onClose}
          >
            {t('settings.cancel')}
          </Button>
          <Button
            type='button'
            className='pointer-coarse:h-11'
            disabled={!chosen.size}
            onClick={() => onAdd([...chosen.values()])}
          >
            {words('add')}
          </Button>
        </div>
      }
    >
      <OverlayBody className='gap-3 p-0! overflow-visible'>
        <Input
          autoFocus
          aria-label={words('search')}
          placeholder={words('search')}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        {read.data && !found.length ? (
          <p className='text-sm text-muted-foreground'>{words('noneOther')}</p>
        ) : null}
        {orders.map((id) => {
          const own = found.filter((line) => line.orderId === id);
          const head = own[0];
          return (
            <section key={id}>
              <h3 className='flex flex-wrap items-baseline gap-x-3 text-13'>
                <b className='tabular-nums'>{head.orderNumber}</b>
                <span className='min-w-0 flex-1 break-words'>
                  {head.customerName}
                </span>
                {head.deliveryDate ? (
                  <span className='text-muted-foreground'>
                    {words('delivery', { date: dayText(head.deliveryDate) })}
                  </span>
                ) : null}
              </h3>
              <ul>
                {own.map((line) => (
                  <li key={line.lineId}>
                    <label className='flex min-h-11 items-center gap-3 py-1 text-sm'>
                      <Checkbox
                        className='pointer-coarse:size-6'
                        checked={chosen.has(line.lineId)}
                        onCheckedChange={(on) => {
                          const next = new Map(chosen);
                          if (on) next.set(line.lineId, line);
                          else next.delete(line.lineId);
                          setChosen(next);
                        }}
                      />
                      <ItemThumb
                        itemId={line.itemId}
                        fileId={line.imageFileId}
                      />
                      <span className='min-w-0 flex-1 break-words'>
                        {line.itemName}
                      </span>
                      <span className='shrink-0 tabular-nums text-muted-foreground'>
                        {words('left', {
                          qty: formatAmount(
                            String(leftOf(line)),
                            i18n.language,
                          ),
                          uom: line.uom ?? '',
                        })}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </OverlayBody>
    </FormDialog>
  );
}
