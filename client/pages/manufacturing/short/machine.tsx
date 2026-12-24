/**
 * The machine of a station in a project of short forms (`noi-8`, `noi-9`): the work waiting on it on the asset card, stopping
 * it with the unfinished work moved, and naming it from either side. `server/manufacturing/machines.ts` keeps the figures.
 */
import { cn } from 'cn';
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CirclePause, Factory, Play } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { operationKey } from '#lib/server-clock';
import { useIsMobile } from '#hooks/use-mobile';
import { DatePicker } from '#components/date-picker';
import { DocLines, type DocLineColumn } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import { ShortItem, ShortTable } from '#components/short-form';
import { ViewFact } from '#components/short-form/view';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { WORK_ORDER_PATH } from '../work-order/model.js';
import { useDurationWords } from '../flow/words.js';
import { HOURS_A_DAY, LONG_HOURS } from '../flow/model.js';

interface Work {
  readonly jobCardId: string;
  readonly jobCardNumber: string;
  readonly workOrderId: string;
  readonly workOrderNumber: string;
  readonly itemId: string | null;
  readonly itemName: string;
  readonly operationName: string;
  readonly uomName: string;
  readonly qty: number;
  readonly left: number;
  readonly done: number;
  readonly workedMins: number;
  readonly plannedMins: number;
  readonly due: string | null;
  readonly running: boolean;
}
interface Machine {
  readonly station: {
    readonly id: string;
    readonly name: string;
    readonly assetId: string | null;
    readonly assetName: string | null;
    readonly down: {
      readonly reason: string;
      readonly until: string | null;
    } | null;
  } | null;
  readonly work: readonly Work[];
  readonly monthMins: number;
  readonly lastMonthMins: number;
  readonly stations: readonly {
    readonly id: string;
    readonly name: string;
    readonly free: boolean;
    readonly down: boolean;
  }[];
}

const SCOPE = ['documents/workstation', 'documents/jobCard'];
const WAIT = 'wait';

/** Machines show in a project of short forms that keeps its assets. */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export function useMachinesOn(): boolean {
  const short = useFeatureOff('fullEntry');
  const off = useFeatureOff('fixedAssets');
  return short && !off;
}

// eslint-disable-next-line react-refresh/only-export-components -- the card's screen orders its tabs by it
export function useMachine(
  by: 'asset' | 'station',
  id: string,
  active = true,
): Machine | undefined {
  return useListData<{ data: Machine }>(
    `manufacturing/machines/${by}/${encodeURIComponent(id)}`,
    { active: active && id !== '', scopes: SCOPE },
  ).data?.data;
}

function useCommand(): (
  method: 'POST' | 'PUT',
  path: string,
  json?: unknown,
) => Promise<boolean> {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  return async (method, path, json) => {
    try {
      await api.request({
        path,
        method,
        json: json ?? {},
        headers: { 'Idempotency-Key': operationKey() },
      });
      announceDataChange({ scopes: SCOPE });
      return true;
    } catch (error) {
      const found = error as { reason?: string } | null;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${found?.reason ?? ''}`, {
          defaultValue: t('manufacturingShort.machine.failed'),
        }),
      });
      return false;
    }
  };
}

function useWords(): {
  readonly text: (key: string, options?: Record<string, unknown>) => string;
  readonly figure: (value: number) => string;
  readonly hours: (minutes: number) => string;
} {
  const { t, i18n } = useTranslation();
  const words = useDurationWords();
  const figure = (value: number): string =>
    formatAmount(String(Math.round(value * 10) / 10), i18n.language);
  return {
    text: (key, options) => t(`manufacturingShort.machine.${key}`, options),
    figure,
    hours: (minutes) => {
      const text = t('manufacturingShort.machine.hours', {
        hours: figure(minutes / 60),
      });
      return minutes >= LONG_HOURS * 60
        ? `${text} (${words.days(Math.ceil(minutes / 60 / HOURS_A_DAY))})`
        : text;
    },
  };
}

const orderLink = (row: Work): ReactElement => (
  <Link
    className='font-medium whitespace-nowrap text-primary'
    to={`${WORK_ORDER_PATH}/${encodeURIComponent(row.workOrderId)}`}
  >
    {row.workOrderNumber}
  </Link>
);

/** The tab "Việc trên máy": what runs, what waits, the hours of the month, and the cards. */
export function MachineWork({
  by,
  id,
}: {
  readonly by: 'asset' | 'station';
  readonly id: string;
}): ReactElement | null {
  const machine = useMachine(by, id);
  const { text, figure, hours } = useWords();
  const phone = useIsMobile();
  if (!machine) return null;
  if (!machine.station)
    return (
      <p className='py-6 text-center text-13 text-muted-foreground'>
        {text('noStation')}
      </p>
    );
  const running = machine.work.find((row) => row.running);
  const waiting = machine.work.filter((row) => !row.running);
  const waitMins = waiting.reduce(
    (sum, row) => sum + Math.max(row.plannedMins - row.workedMins, 0),
    0,
  );
  const down = machine.station.down;
  const orders = (rows: readonly Work[]): number =>
    new Set(rows.map((row) => row.workOrderId)).size;
  const stateOf = (row: Work): ReactElement => (
    <StatusBadge
      size='sm'
      dot={false}
      // As wide as its words, with the corner of the badges of the record's head.
      className={cn(
        'w-fit shrink-0 justify-self-start rounded-[6px]!',
        row.running
          ? 'border-tone-amber-border bg-tone-amber-surface text-tone-amber-foreground'
          : 'border-tone-slate-border bg-tone-slate-surface text-tone-slate-foreground',
      )}
    >
      {text(row.running ? 'stateRunning' : 'stateWaiting')}
    </StatusBadge>
  );
  const columns: DocLineColumn[] = [
    {
      key: 'order',
      header: text('order'),
      role: 'name',
      width: 'minmax(16.5rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'operation',
      header: text('operation'),
      role: 'text',
      width: '7rem',
      card: 'pair',
    },
    {
      key: 'left',
      header: text('left'),
      role: 'quantity',
      width: '5.5rem',
      card: 'pair',
    },
    {
      key: 'uom',
      header: text('uom'),
      role: 'text',
      width: '3.5rem',
      card: 'pair',
    },
    {
      key: 'time',
      header: text('time'),
      role: 'text',
      width: '8rem',
      card: 'pair',
    },
    {
      key: 'due',
      header: text('due'),
      role: 'text',
      width: '5rem',
      card: 'pair',
    },
    // A phone's card says the state at the right of the name.
    ...(phone
      ? []
      : [
          {
            key: 'state',
            header: text('state'),
            role: 'text' as const,
            width: '7rem',
          },
        ]),
  ];
  const figures = (
    label: ReactNode,
    aside: ReactNode,
    value: ReactNode,
    note: ReactNode,
    below?: ReactNode,
    tinted = false,
    // Hours are one figure; a product's name may wrap.
    nowrap = !tinted,
  ): ReactElement => (
    <div
      className={`grid min-w-0 content-start gap-1 px-4 py-3 ${tinted ? 'bg-primary/[0.03]' : ''}`}
    >
      <span className='flex justify-between gap-3 text-13 text-muted-foreground'>
        <span className='flex items-center gap-2'>{label}</span>
        <span>{aside}</span>
      </span>
      {/* The figure stays on one line; its note moves under it when the two do not fit. */}
      <span className='flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1'>
        <b className={cn('min-w-0', nowrap ? 'whitespace-nowrap' : 'break-words')}>
          {value}
        </b>
        <span className='text-13 whitespace-nowrap text-muted-foreground tabular-nums'>
          {note}
        </span>
      </span>
      {below}
    </div>
  );
  return (
    <div className='mfg-short mfg-wo mfg-machine grid min-w-0 gap-4'>
      {down ? (
        <p className='rounded-lg border border-destructive/40 px-4 py-3 text-13 text-destructive'>
          {text('downNow', { reason: down.reason })}
          {down.until ? ` ${text('until', { day: dayText(down.until) })}` : ''}
        </p>
      ) : null}
      <div className='grid min-w-0 divide-y overflow-hidden rounded-[10px] border bg-card md:grid-cols-3 md:divide-x md:divide-y-0'>
        {figures(
          <>
            <Factory className='size-4' />
            {running ? text('running') : text('idle')}
          </>,
          running ? orderLink(running) : null,
          running ? running.itemName : text('nothing'),
          running
            ? text('of', {
                done: figure(running.done),
                total: figure(running.qty),
              })
            : null,
          <span className='mt-1 block h-2 overflow-hidden rounded-full bg-muted'>
            <span
              className='block h-full bg-(--status-warning)'
              style={{
                width: `${running && running.qty > 0 ? Math.min((running.done / running.qty) * 100, 100) : 0}%`,
              }}
            />
          </span>,
          true,
        )}
        {figures(
          text('waiting'),
          text('orders', { count: orders(waiting) }),
          hours(waitMins),
          waiting.length
            ? text(waiting.length > 1 ? 'runAll' : 'runOne')
            : null,
        )}
        {figures(
          text('month'),
          null,
          hours(machine.monthMins),
          text('lastMonth', { hours: figure(machine.lastMonthMins / 60) }),
        )}
      </div>
      {machine.work.length ? (
        <ShortTable>
          <DocLines<Work & { readonly id: string }>
            mode='view'
            tableId='manufacturing.machine.work'
            rows={machine.work.map((row) => ({ ...row, id: row.jobCardId }))}
            columns={columns}
            renderCell={(row, column) => {
              switch (column.key) {
                case 'order':
                  return (
                    <ShortItem itemCode={row.itemId ?? ''} title={row.itemName}>
                      <span className='flex min-w-0 flex-1 flex-col'>
                        <span className='flex items-start justify-between gap-2'>
                          <b className='min-w-0 break-words'>{row.itemName}</b>
                          {phone ? stateOf(row) : null}
                        </span>
                        {orderLink(row)}
                      </span>
                    </ShortItem>
                  );
                case 'operation':
                  return <span>{row.operationName}</span>;
                case 'left':
                  return (
                    <span className='font-semibold tabular-nums'>
                      {figure(row.left)}
                    </span>
                  );
                case 'uom':
                  return <span>{row.uomName}</span>;
                case 'time':
                  return (
                    <span className='tabular-nums'>
                      {row.workedMins > 0
                        ? text('timeOf', {
                            done: figure(row.workedMins / 60),
                            total: figure(row.plannedMins / 60),
                          })
                        : text('planned', {
                            hours: figure(row.plannedMins / 60),
                          })}
                    </span>
                  );
                case 'due':
                  return (
                    <span>{row.due ? dayText(row.due).slice(0, 5) : ''}</span>
                  );
                case 'state':
                  return stateOf(row);
                default:
                  return null;
              }
            }}
            rowLabel={(_row, index) => text('row', { number: index + 1 })}
            rowTitle={(row) => row.itemName}
          />
        </ShortTable>
      ) : (
        <p className='py-4 text-center text-13 text-muted-foreground'>
          {text('empty')}
        </p>
      )}
    </div>
  );
}

const STOP_ROW = 'grid items-center gap-2 px-3 sm:grid-cols-[1fr_7rem_16rem]';

function StopDialog({
  machine,
  onClose,
}: {
  readonly machine: Machine;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { text, figure } = useWords();
  const send = useCommand();
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const [to, setTo] = useState<Readonly<Record<string, string>>>({});
  const station = machine.station!;
  const orderCount = new Set(machine.work.map((row) => row.workOrderId)).size;
  const moving = machine.work.some(
    (row) => (to[row.jobCardId] ?? WAIT) !== WAIT,
  );
  const others = machine.stations.filter((row) => !row.down);
  const choices = [
    { value: WAIT, label: text('wait') },
    ...others.map((row) => ({
      value: row.id,
      label: row.free ? `${row.name} (${text('free')})` : row.name,
    })),
  ];
  const submit = async (): Promise<void> => {
    setBusy(true);
    const done = await send(
      'POST',
      `manufacturing/machines/${encodeURIComponent(station.id)}/down`,
      {
        reason: reason.trim(),
        ...(until ? { until } : {}),
        moves: machine.work.map((row) => ({
          jobCardId: row.jobCardId,
          ...(to[row.jobCardId] && to[row.jobCardId] !== WAIT
            ? { stationId: to[row.jobCardId] }
            : {}),
        })),
      },
    );
    setBusy(false);
    if (done) onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='max-h-[100dvh] overflow-y-auto max-sm:h-[100dvh] max-sm:max-w-full max-sm:content-start sm:max-w-3xl'>
        <DialogHeader>
          <DialogTitle>
            {text('stopTitle', { name: station.assetName ?? station.name })}
          </DialogTitle>
        </DialogHeader>
        <div className='grid gap-3 sm:grid-cols-[1fr_14rem]'>
          <label className='grid gap-1 text-13 font-medium'>
            {text('why')}
            <Input
              value={reason}
              autoFocus
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <label className='grid gap-1 text-13 font-medium'>
            {text('back')}
            <DatePicker
              id='machine-back'
              label={text('back')}
              value={until}
              onChange={setUntil}
              placeholder={text('pickDay')}
            />
          </label>
        </div>
        {machine.work.length ? (
          <div className='overflow-hidden rounded-lg border'>
            <div
              className={`${STOP_ROW} border-b bg-muted/40 py-2 text-13 font-medium text-muted-foreground max-sm:hidden`}
            >
              <span>{text('need', { count: orderCount })}</span>
              <span>{text('due')}</span>
              <span>{text('runsAt')}</span>
            </div>
            <ul className='divide-y'>
              {machine.work.map((row) => (
                <li key={row.jobCardId} className={`${STOP_ROW} py-2`}>
                  <ShortItem itemCode={row.itemId ?? ''} title={row.itemName}>
                    <span className='flex min-w-0 flex-col text-13'>
                      <b className='truncate'>{row.itemName}</b>
                      {orderLink(row)}
                      <span className='text-muted-foreground'>
                        {row.done > 0
                          ? text('stillLeft', { qty: figure(row.left) })
                          : text('notStarted')}
                      </span>
                    </span>
                  </ShortItem>
                  <span className='text-13'>
                    {/* A phone has no column heading: the day says what it is. */}
                    <span className='text-muted-foreground sm:hidden'>
                      {`${text('due')}: `}
                    </span>
                    {row.due ? (
                      dayText(row.due).slice(0, 5)
                    ) : (
                      <span className='text-muted-foreground'>
                        {t('manufacturingShort.view.noDay')}
                      </span>
                    )}
                  </span>
                  <Select
                    items={choices}
                    value={to[row.jobCardId] ?? WAIT}
                    onValueChange={(next) =>
                      next && setTo({ ...to, [row.jobCardId]: String(next) })
                    }
                  >
                    <SelectTrigger
                      aria-label={text('where', { order: row.workOrderNumber })}
                      className='w-full min-w-0 pointer-coarse:h-11'
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {choices.map((choice) => (
                        <SelectItem key={choice.value} value={choice.value}>
                          {choice.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <DialogFooter className='items-center max-sm:mt-auto max-sm:flex-row max-sm:flex-wrap'>
          {orderCount > 0 ? (
            <p className='text-13 text-muted-foreground max-sm:w-full sm:mr-auto'>
              {text('told', { count: orderCount })}
            </p>
          ) : null}
          <Button
            variant='outline'
            className='pointer-coarse:h-11 max-sm:flex-1'
            onClick={onClose}
          >
            {text('cancel')}
          </Button>
          <Button
            className='pointer-coarse:h-11 max-sm:flex-1'
            disabled={busy || !reason.trim()}
            onClick={() => void submit()}
          >
            {text(moving ? 'stopAndMove' : 'stopOnly')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "Báo máy ngừng" or "Máy chạy lại", in the head of the asset card. */
export function MachineActions({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const on = useMachinesOn();
  const may = useDocumentCan('workstation', 'update').can;
  const machine = useMachine(
    'asset',
    String(page.bundle.record.id ?? ''),
    on && may,
  );
  const { text } = useWords();
  const send = useCommand();
  const [open, setOpen] = useState(false);
  if (!on || !may || !machine?.station) return null;
  const station = machine.station;
  return (
    <>
      {station.down ? (
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='pointer-coarse:h-11'
          onClick={() =>
            void send(
              'POST',
              `manufacturing/machines/${encodeURIComponent(station.id)}/up`,
            )
          }
        >
          <Play data-icon='inline-start' />
          {text('runAgain')}
        </Button>
      ) : (
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='border-destructive/40 text-destructive pointer-coarse:h-11'
          onClick={() => setOpen(true)}
        >
          <CirclePause data-icon='inline-start' />
          {/* A tablet's drawer keeps the three buttons of the head on one row: the short word there. */}
          <span className='@min-[36rem]/record:@max-[73.75rem]/record:hidden'>
            {text('stop')}
          </span>
          <span className='hidden @min-[36rem]/record:@max-[73.75rem]/record:inline'>
            {text('stopShort')}
          </span>
        </Button>
      )}
      {open ? (
        <StopDialog machine={machine} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

function Picker({
  label,
  value,
  items,
  onPick,
}: {
  readonly label: string;
  readonly value: string;
  readonly items: readonly { readonly value: string; readonly label: string }[];
  readonly onPick: (value: string) => void;
}): ReactElement {
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => next !== null && onPick(String(next))}
    >
      <SelectTrigger
        aria-label={label}
        className='w-full min-w-0 border-0 bg-transparent px-0 font-semibold shadow-none pointer-coarse:h-11'
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const NONE = 'none';

/** "Trạm ở xưởng" of an asset card: the station this machine runs. */
export function AssetStationFact({
  assetId,
}: {
  readonly assetId: string;
}): ReactElement | null {
  const on = useMachinesOn();
  const may = useDocumentCan('workstation', 'update').can;
  const machine = useMachine('asset', assetId, on);
  const { text } = useWords();
  const send = useCommand();
  if (!on || !machine) return null;
  const station = machine.station;
  const items = [
    { value: NONE, label: text('none') },
    ...[...(station ? [station] : []), ...machine.stations].map((row) => ({
      value: row.id,
      label: row.name,
    })),
  ];
  return (
    <ViewFact label={text('atStation')} empty={text('none')}>
      {may ? (
        <Picker
          label={text('atStation')}
          value={station?.id ?? NONE}
          items={items}
          onPick={(next) => {
            const path = (id: string): string =>
              `manufacturing/machines/${encodeURIComponent(id)}/asset`;
            if (next === NONE) {
              if (station)
                void send('PUT', path(station.id), { assetId: null });
            } else void send('PUT', path(next), { assetId });
          }}
        />
      ) : (
        station?.name
      )}
    </ViewFact>
  );
}

/** Under the fields of a station: its machine, and the work waiting on it. */
export function StationMachine({
  recordId,
  editable,
}: {
  readonly recordId: string;
  readonly editable: boolean;
}): ReactElement | null {
  const on = useMachinesOn();
  const may = useDocumentCan('workstation', 'update').can && editable;
  const seeAssets = useDocumentCan('asset', 'view').can;
  const machine = useMachine('station', recordId, on);
  const { text } = useWords();
  const send = useCommand();
  const assets = useListData<{
    data: { items: readonly { id: string; assetName?: string }[] };
  }>('documents/asset/records?limit=100', {
    active: on && may && seeAssets,
  }).data?.data.items;
  if (!on || !machine?.station) return null;
  const station = machine.station;
  const items = [
    { value: NONE, label: text('none') },
    ...(station.assetId
      ? [{ value: station.assetId, label: station.assetName ?? '' }]
      : []),
    ...(assets ?? [])
      .filter((row) => row.id !== station.assetId)
      .map((row) => ({ value: row.id, label: row.assetName ?? row.id })),
  ];
  return (
    <div className='grid min-w-0 gap-4'>
      <div className='flex min-h-11 flex-wrap items-center gap-3 text-sm'>
        <span className='w-32 text-muted-foreground'>{text('asset')}</span>
        {may && seeAssets ? (
          <div className='w-full max-w-md rounded-lg border px-3'>
            <Picker
              label={text('asset')}
              value={station.assetId ?? NONE}
              items={items}
              onPick={(next) =>
                void send(
                  'PUT',
                  `manufacturing/machines/${encodeURIComponent(recordId)}/asset`,
                  { assetId: next === NONE ? null : next },
                )
              }
            />
          </div>
        ) : (
          <b>{station.assetName ?? text('none')}</b>
        )}
      </div>
    </div>
  );
}
