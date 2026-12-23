/**
 * The machine of a station in a project of short forms (`noi-8`, `noi-9`): the work waiting on it on the asset card, stopping
 * it with the unfinished work moved, and naming it from either side. `server/manufacturing/machines.ts` keeps the figures.
 */
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CirclePause, Play } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { DatePicker } from '#components/date-picker';
import { DocLines, type DocLineColumn } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import { ShortItem, ShortTable } from '#components/short-form';
import { ViewFact } from '#components/short-form/view';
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
export function useMachinesOn(): boolean {
  const short = useFeatureOff('fullEntry');
  const off = useFeatureOff('fixedAssets');
  return short && !off;
}

function useMachine(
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
        headers: { 'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}` },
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
  const figure = (value: number): string =>
    formatAmount(String(Math.round(value * 10) / 10), i18n.language);
  return {
    text: (key, options) => t(`manufacturingShort.machine.${key}`, options),
    figure,
    hours: (minutes) =>
      t('manufacturingShort.machine.hours', { hours: figure(minutes / 60) }),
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
  const columns: DocLineColumn[] = [
    {
      key: 'order',
      header: text('order'),
      role: 'name',
      width: 'minmax(16rem,1fr)',
      keepFloor: true,
    },
    { key: 'operation', header: text('operation'), role: 'text', width: '9rem', card: 'pair' },
    { key: 'left', header: text('left'), role: 'quantity', width: '6.5rem', card: 'pair' },
    { key: 'uom', header: text('uom'), role: 'text', width: '4.5rem', card: 'pair' },
    { key: 'time', header: text('time'), role: 'text', width: '9rem', card: 'pair' },
    { key: 'due', header: text('due'), role: 'text', width: '6rem', card: 'pair' },
    { key: 'state', header: text('state'), role: 'text', width: '7.5rem' },
  ];
  const figures = (
    label: string,
    value: ReactNode,
    aside: ReactNode,
    main: ReactNode,
  ): ReactElement => (
    <div className='grid min-w-0 content-start gap-1 px-4 py-3'>
      <span className='flex justify-between gap-3 text-13 text-muted-foreground'>
        <span>{label}</span>
        <span>{aside}</span>
      </span>
      <b className='truncate'>{value}</b>
      {main}
    </div>
  );
  return (
    <div className='mfg-short mfg-wo grid min-w-0 gap-4'>
      {down ? (
        <p className='rounded-lg border border-destructive/40 px-4 py-3 text-13 text-destructive'>
          {text('downNow', { reason: down.reason })}
          {down.until ? ` ${text('until', { day: dayText(down.until) })}` : ''}
        </p>
      ) : null}
      <div className='grid min-w-0 divide-y overflow-hidden rounded-[10px] border bg-card md:grid-cols-3 md:divide-x md:divide-y-0'>
        {figures(
          running ? text('running') : text('idle'),
          running ? running.itemName : text('nothing'),
          running ? orderLink(running) : null,
          running ? (
            <span className='grid gap-1'>
              <span className='text-13 text-muted-foreground tabular-nums'>
                {text('of', {
                  done: figure(running.done),
                  total: figure(running.qty),
                })}
              </span>
              <span className='block h-2 overflow-hidden rounded-full bg-muted'>
                <span
                  className='block h-full bg-(--status-warning)'
                  style={{
                    width: `${running.qty > 0 ? Math.min((running.done / running.qty) * 100, 100) : 0}%`,
                  }}
                />
              </span>
            </span>
          ) : null,
        )}
        {figures(
          text('waiting'),
          hours(waitMins),
          text('cards', { count: waiting.length }),
          null,
        )}
        {figures(
          text('month'),
          hours(machine.monthMins),
          text('lastMonth', { hours: figure(machine.lastMonthMins / 60) }),
          null,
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
                      <span className='flex min-w-0 flex-col'>
                        <b className='truncate'>{row.itemName}</b>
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
                  return <span>{row.due ? dayText(row.due).slice(0, 5) : ''}</span>;
                case 'state':
                  return (
                    <span
                      className={
                        row.running
                          ? 'font-semibold text-(--status-warning)'
                          : 'text-muted-foreground'
                      }
                    >
                      {text(row.running ? 'stateRunning' : 'stateWaiting')}
                    </span>
                  );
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

function StopDialog({
  machine,
  onClose,
}: {
  readonly machine: Machine;
  readonly onClose: () => void;
}): ReactElement {
  const { text, figure } = useWords();
  const send = useCommand();
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const [to, setTo] = useState<Readonly<Record<string, string>>>({});
  const station = machine.station!;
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
            />
          </label>
        </div>
        {machine.work.length ? (
          <ul className='divide-y rounded-lg border'>
            {machine.work.map((row) => (
              <li
                key={row.jobCardId}
                className='grid items-center gap-2 px-3 py-2 sm:grid-cols-[1fr_8rem_16rem]'
              >
                <span className='flex min-w-0 flex-col text-13'>
                  <b className='truncate'>{row.itemName}</b>
                  {orderLink(row)}
                </span>
                <span className='text-13'>
                  {row.due ? dayText(row.due).slice(0, 5) : ''}
                  <span className='block text-muted-foreground'>
                    {row.done > 0
                      ? text('stillLeft', { qty: figure(row.left) })
                      : text('notStarted')}
                  </span>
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
        ) : null}
        <DialogFooter className='max-sm:mt-auto'>
          <Button variant='outline' className='pointer-coarse:h-11' onClick={onClose}>
            {text('cancel')}
          </Button>
          <Button
            className='pointer-coarse:h-11'
            disabled={busy || !reason.trim()}
            onClick={() => void submit()}
          >
            {text('stopAndMove')}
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
          {text('stop')}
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
      <MachineWork by='station' id={recordId} />
    </div>
  );
}
