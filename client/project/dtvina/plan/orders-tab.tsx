import { useToaster } from '@nocobase/app-client';
import { cn } from 'cn';
import { ChevronDown, ChevronRight, Factory } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { ChoiceCombobox } from '#components/choice-combobox';
import { DatePicker } from '#components/date-picker';
import { EmptyState } from '#components/empty-state';
import { PendingButton } from '#components/pending-button';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { dayText } from '#lib/day-text';

import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { MaterialPlanDialog, ReleaseDialog } from './dialogs.js';
import { isShort, type Filter, type PlanOrder } from './model.js';
import { OrderDetail } from './order-detail.js';
import { OrdersCell, PaperLink } from './refs.js';
import { usePlanWrite } from './use-plan-write.js';
import { useWide } from './use-wide.js';
import { usePlanWords } from './words.js';

const PRIORITIES = ['urgent', 'high', 'normal'] as const;
type Column =
  | 'number'
  | 'item'
  | 'orders'
  | 'start'
  | 'end'
  | 'load'
  | 'priority'
  | 'material'
  | 'action';
/**
 * The table, several figures to a column, so that it is never wider than a window of 1280 beside the menu: its width is fixed, and
 * the two columns without one share what is left.
 */
const TABLE: readonly {
  readonly key: 'work' | 'orders' | 'days' | 'load' | 'priority';
  readonly parts: readonly Column[];
  readonly width?: string;
}[] = [
  { key: 'work', parts: ['number', 'item'] },
  { key: 'orders', parts: ['orders'] },
  { key: 'days', parts: ['start', 'end'], width: 'w-54' },
  { key: 'load', parts: ['load', 'material'], width: 'w-40' },
  { key: 'priority', parts: ['priority', 'action'], width: 'w-34' },
];
/** The core writes the days of these alone: one on hold or waiting for approval refuses them. */
const DATED: ReadonlySet<string> = new Set(['draft', 'returned', 'approved']);
/** What a card on a phone says under its head, in two columns. */
const CARD: readonly Column[] = ['start', 'end', 'load', 'priority'];

const MATERIAL_TONE = {
  none: 'text-muted-foreground',
  enough: 'text-tone-green-foreground',
  shared: 'text-tone-green-foreground',
  waits: 'text-tone-amber-foreground',
  missing: 'font-semibold text-destructive',
} as const;

/**
 * "Lệnh chờ phát hành": the work orders still drafts, changed in the row itself, each opening on its operations and its material.
 * Under "Thiếu nguyên liệu" and "Trễ hạn" those at work stand here too, and say so.
 */
export function OrdersTab({
  orders,
  filter,
  searching,
  opened,
  onOpen,
}: {
  readonly orders: readonly PlanOrder[];
  readonly filter: Filter | undefined;
  readonly searching: boolean;
  readonly opened: string;
  readonly onOpen: (id: string) => void;
}): ReactElement {
  const { words, figure, time, moment, material } = usePlanWords();
  const toaster = useToaster();
  const write = usePlanWrite();
  const maySubmit = useDocumentCan('workOrder', 'submit').can;
  const wide = useWide('80rem');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState<PlanOrder>();
  const [buying, setBuying] = useState(false);
  if (!orders.length)
    return (
      <EmptyState
        icon={Factory}
        tone='green'
        title={words(
          searching
            ? 'orders.noMatch'
            : filter
              ? `orders.none.${filter}`
              : 'orders.empty',
        )}
      />
    );
  const picked = orders.filter(({ id }) => chosen.has(id));
  const tick = (id: string, on: boolean): void => {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    setChosen(next);
  };
  const release = async (order: PlanOrder): Promise<void> => {
    const status = await write.release(order.id);
    if (!status) return;
    setAsking(undefined);
    toaster.show({
      type: 'success',
      title: words(
        `release.${status === 'review' ? 'sent' : order.material?.state === 'none' ? 'doneMake' : 'done'}`,
        { number: order.number ?? '' },
      ),
    });
  };
  const dayBox = (order: PlanOrder, name: 'start' | 'end'): ReactElement =>
    order.canEdit && DATED.has(order.status) ? (
      <DatePicker
        className='w-36 pointer-coarse:h-11'
        label={`${words(`orders.${name}`)} ${order.number ?? ''}`}
        value={order[name] ?? ''}
        placeholder={words('orders.noDay')}
        disabled={write.busy !== ''}
        onChange={(day) => {
          if (day !== (order[name] ?? ''))
            void write.change(order.id, { [name]: day || null });
        }}
      />
    ) : (
      <span className='tabular-nums'>
        {order[name] ? dayText(order[name]) : words('orders.noDay')}
      </span>
    );
  const late = (order: PlanOrder): ReactElement | null =>
    order.late ? (
      <small className='block text-13 text-pretty text-destructive'>
        {order.late === 'planned'
          ? words('late.planned', { moment: moment(order.plannedEnd) })
          : order.late === 'cannot'
            ? words('late.cannot', { count: order.lateBy?.days ?? 0 })
            : words('late.over')}
      </small>
    ) : null;
  const cell = (order: PlanOrder, column: Column): ReactElement | null => {
    switch (column) {
      case 'number':
        return (
          <span className='grid justify-items-start gap-1'>
            <PaperLink
              to={`${WORK_ORDER_PATH}/${encodeURIComponent(order.id)}`}
            >
              {order.number ?? ''}
            </PaperLink>
            {order.released || order.status !== 'draft' ? (
              <ToneChip tone={order.released ? 'blue' : 'amber'}>
                {words(`orders.status.${order.status}`)}
              </ToneChip>
            ) : null}
          </span>
        );
      case 'item':
        return (
          <span>
            <b className='block font-medium break-words'>{order.itemName}</b>
            <span className='text-13 text-muted-foreground tabular-nums'>
              {figure(order.qty)} {order.uom.toLocaleLowerCase()}
            </span>
          </span>
        );
      case 'orders':
        return <OrdersCell orders={order.orders} />;
      case 'start':
        return dayBox(order, 'start');
      case 'end':
        return (
          <span>
            {dayBox(order, 'end')}
            {late(order)}
          </span>
        );
      case 'load':
        return (
          <span className='tabular-nums'>
            {order.minutes > 0 ? time(order.minutes) : words('orders.noTime')}
            {order.machines.total ? (
              <small
                className={cn(
                  'block text-13',
                  order.machines.named < order.machines.total
                    ? 'text-tone-amber-foreground'
                    : 'text-muted-foreground',
                )}
              >
                {words('orders.machines', order.machines)}
              </small>
            ) : null}
            {order.plannedEnd && order.late !== 'planned' ? (
              <small className='block text-13 text-muted-foreground'>
                {words('orders.until', { moment: moment(order.plannedEnd) })}
              </small>
            ) : null}
          </span>
        );
      case 'priority':
        return order.canEdit ? (
          <ChoiceCombobox
            label={`${words('orders.priority')} ${order.number ?? ''}`}
            value={order.priority}
            clearable={false}
            options={PRIORITIES.map((value) => ({
              value,
              label: words(`priorities.${value}`),
            }))}
            disabled={write.busy !== ''}
            className={cn(
              'w-28 pointer-coarse:h-11',
              order.priority === 'urgent' && 'font-semibold text-destructive',
            )}
            onChange={(priority) => {
              if (priority && priority !== order.priority)
                void write.change(order.id, { priority });
            }}
          />
        ) : (
          <span
            className={
              order.priority === 'urgent'
                ? 'font-semibold text-destructive'
                : undefined
            }
          >
            {words(`priorities.${order.priority}`)}
          </span>
        );
      case 'material':
        return order.material ? (
          <span className={MATERIAL_TONE[order.material.state]}>
            {material(order.material, order.released)}
          </span>
        ) : (
          <span className='text-muted-foreground'>
            {words('orders.status.paused')}
          </span>
        );
      default:
        return order.released ||
          order.status === 'review' ? null : order.canEdit && maySubmit ? (
          <PendingButton
            type='button'
            size='sm'
            className='pointer-coarse:min-h-11'
            busy={write.busy === `${order.id}:release`}
            onClick={() =>
              isShort(order) ? setAsking(order) : void release(order)
            }
          >
            {words('release.title')}
          </PendingButton>
        ) : (
          <span className='text-13 text-muted-foreground'>
            {words('orders.releasedBy')}
          </span>
        );
    }
  };
  const tickBox = (order: PlanOrder): ReactElement => (
    <Checkbox
      aria-label={words('orders.pick', { number: order.number ?? '' })}
      className='pointer-coarse:size-6'
      checked={chosen.has(order.id)}
      onCheckedChange={(on) => tick(order.id, Boolean(on))}
    />
  );
  const opener = (order: PlanOrder): ReactElement => {
    const open = opened === order.id;
    return (
      <Button
        type='button'
        variant='ghost'
        size='icon-sm'
        className='pointer-coarse:size-11'
        aria-expanded={open}
        aria-label={words(open ? 'orders.close' : 'orders.open', {
          number: order.number ?? '',
        })}
        onClick={() => onOpen(open ? '' : order.id)}
      >
        {open ? <ChevronDown /> : <ChevronRight />}
      </Button>
    );
  };
  return (
    <div className='grid gap-3'>
      <div className='flex min-h-9 flex-wrap items-center gap-3'>
        <p className='min-w-0 flex-1 basis-72 text-13 text-pretty text-muted-foreground'>
          {words(filter ? `orders.hint.${filter}` : 'orders.hint.release')}
        </p>
        {picked.length ? (
          <Button
            type='button'
            variant='outline'
            className='pointer-coarse:min-h-11'
            onClick={() => setBuying(true)}
          >
            {words('plan.open', { count: picked.length })}
          </Button>
        ) : null}
      </div>
      {wide ? null : (
        <ul className='grid gap-2'>
          {orders.map((order) => (
            <li
              key={order.id}
              className='grid gap-3 rounded-lg border bg-card p-3 text-sm'
            >
              <span className='flex items-start gap-3'>
                <span className='grid min-h-8 place-items-center'>
                  {tickBox(order)}
                </span>
                <span className='grid min-w-0 flex-1 gap-1'>
                  {cell(order, 'number')}
                  {cell(order, 'item')}
                  {cell(order, 'orders')}
                </span>
                {opener(order)}
              </span>
              <dl className='grid gap-3 sm:grid-cols-2'>
                {CARD.map((column) => (
                  <div key={column} className='grid content-start gap-1'>
                    <dt className='text-13 text-muted-foreground'>
                      {words(`orders.${column}`)}
                    </dt>
                    <dd>{cell(order, column)}</dd>
                  </div>
                ))}
              </dl>
              <span className='flex flex-wrap items-center justify-between gap-2'>
                {cell(order, 'material')}
                {cell(order, 'action')}
              </span>
              {opened === order.id ? (
                <div className='border-t pt-3'>
                  <OrderDetail order={order} write={write} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {wide ? (
        <div className='rounded-lg border bg-card'>
          <Table className='table-fixed'>
            <TableHeader>
              <TableRow>
                <TableHead className='w-19'>
                  <Checkbox
                    aria-label={words('orders.all')}
                    checked={picked.length === orders.length}
                    onCheckedChange={(on) =>
                      setChosen(new Set(on ? orders.map(({ id }) => id) : []))
                    }
                  />
                </TableHead>
                {TABLE.map(({ key, width }) => (
                  <TableHead key={key} className={width}>
                    {words(`orders.columns.${key}`)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            {orders.map((order) => (
              <TableBody key={order.id} className='border-b last:border-0'>
                <TableRow
                  className={cn(
                    'align-top',
                    opened === order.id && 'border-0 bg-muted/40',
                  )}
                >
                  <TableCell>
                    <span className='flex items-center gap-1'>
                      {tickBox(order)}
                      {opener(order)}
                    </span>
                  </TableCell>
                  {TABLE.map(({ key, parts }) => (
                    <TableCell
                      key={key}
                      className='break-words whitespace-normal'
                    >
                      <span className='grid min-w-0 justify-items-start gap-1.5'>
                        {parts.map((part) =>
                          key === 'days' ? (
                            <span
                              key={part}
                              className='grid w-full grid-cols-[3.25rem_minmax(0,1fr)] items-baseline gap-x-1'
                            >
                              <span className='text-13 text-muted-foreground'>
                                {words(`orders.${part}`)}
                              </span>
                              {cell(order, part)}
                            </span>
                          ) : (
                            <span
                              key={part}
                              className='max-w-full empty:hidden'
                            >
                              {cell(order, part)}
                            </span>
                          ),
                        )}
                      </span>
                    </TableCell>
                  ))}
                </TableRow>
                {opened === order.id ? (
                  <TableRow className='hover:bg-transparent'>
                    <TableCell
                      colSpan={TABLE.length + 1}
                      className='bg-muted/40 px-6 pb-5 whitespace-normal'
                    >
                      <OrderDetail order={order} write={write} />
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            ))}
          </Table>
        </div>
      ) : null}
      {asking ? (
        <ReleaseDialog
          order={asking}
          busy={write.busy === `${asking.id}:release`}
          onRelease={() => void release(asking)}
          onClose={() => setAsking(undefined)}
        />
      ) : null}
      {buying && picked.length ? (
        <MaterialPlanDialog
          orders={picked}
          write={write}
          onClose={() => setBuying(false)}
        />
      ) : null}
    </div>
  );
}
