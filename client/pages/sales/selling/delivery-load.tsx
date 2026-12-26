import { createUuid, useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowLeft,
  Check,
  CircleCheck,
  Keyboard,
  MapPin,
  Phone,
  ScanBarcode,
  Send,
  Truck,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import { armScanSound, scanBeep } from '#components/scan-beep';
import { ScanCamera } from '#components/scan-camera';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { useAuthorizationClient } from '@nocobase/app-plugin-authorization/client';
import { useFeatureOff } from '#lib/features';
import { useListData } from '#hooks/use-list-data';
import { canAccess } from '../../../routing/document-view-access.js';
import { announceDataChange } from '#hooks/use-data-changes';

import { useRecordReader } from '../../purchasing/shared-hooks.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { DELIVERY_KEY } from './config.js';
import {
  loadLines,
  phoneOf,
  type LoadLine,
  type LoadNote,
} from './delivery-load-model.js';
import { dayText } from '#lib/day-text';

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/**
 * A note as the van's screen reads it: the record, then what the server says of each line (does its item keep serials, when does its lot
 * expire) in one call. A failed second call leaves the lines as the record holds them.
 */
function useNoteReader(): (id: string) => Promise<LoadNote | undefined> {
  const read = useRecordReader();
  const api = useApiClient();
  // With "Số sê-ri" off no line keeps serial numbers, whatever the item was flagged with.
  const serialsOff = useFeatureOff('serialNumbers');
  return useCallback(
    async (id: string) => {
      const record = await read(DELIVERY_KEY, id);
      if (!record) return undefined;
      const rows = loadLines(record);
      const items =
        (
          record.lines as
            { items?: readonly Record<string, unknown>[] } | undefined
        )?.items ?? [];
      try {
        const answer = await api.request<{
          data: {
            lines: readonly {
              hasSerialNo?: boolean;
              batchExpiry?: string | null;
            }[];
          };
        }>({
          path: 'sales/deliveryContext',
          method: 'POST',
          json: {
            lines: items.map((row) => ({
              itemCode: text(row.itemCode),
              warehouse: text(row.warehouse) || null,
              qty: Number(row.stockQty ?? 0),
              soDetail: text(row.soDetail) || null,
              batchNo: text(row.batchNo) || null,
            })),
          },
        });
        const context = serialsOff
          ? answer.data.lines.map((line) => ({ ...line, hasSerialNo: false }))
          : answer.data.lines;
        return { record, lines: loadLines(record, context) };
      } catch {
        return { record, lines: rows };
      }
    },
    [api, read, serialsOff],
  );
}

/** Whether the roles give "update" on delivery notes: without it the van's screen only shows the note (the server refuses the writes too). */
function useCanUpdate(): boolean {
  const api = useApiClient();
  const client = useAuthorizationClient();
  const [can, setCan] = useState(false);
  useEffect(() => {
    let live = true;
    void canAccess(api, client, {
      resource: { type: 'composite', id: `doc.${DELIVERY_KEY}` },
      action: 'update',
    })
      .catch(() => false)
      .then((answer) => {
        if (live) setCan(answer);
      });
    return () => {
      live = false;
    };
  }, [api, client]);
  return can;
}

function useNote(id: string): {
  readonly note: LoadNote | undefined;
  readonly reload: () => void;
} {
  const readNote = useNoteReader();
  const [note, setNote] = useState<LoadNote | undefined>();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    void readNote(id).then((found) => {
      if (live && found) setNote(found);
    });
    return () => {
      live = false;
    };
  }, [readNote, id, tick]);
  return { note, reload: () => setTick((value) => value + 1) };
}

const TODO_TONE =
  'border-tone-cyan-border bg-tone-cyan-surface text-tone-cyan-foreground';
const DONE_TONE =
  'border-tone-green-border bg-tone-green-surface text-tone-green-foreground';

/**
 * "Giao hôm nay" on a phone (mock phieu-giao-hom-nay-390): the day's notes as cards for the person who drives the van: customer, where to,
 * the hour, what is still missing, "Gọi" and "Mở phiếu". The summary under the title counts the notes not yet delivered, the ones
 * delivered and the ones from before today that wait for their invoice.
 */
export function DeliveryToday({
  day,
  onOpen,
  onAll,
}: {
  readonly day: string;
  readonly onOpen: (id: string) => void;
  readonly onAll: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const filter = encodeURIComponent(
    JSON.stringify([
      { field: 'postingDate', op: 'eq', value: day },
      {
        field: 'status',
        op: 'in',
        value: ['draft', 'approved', 'active', 'completed'],
      },
      { field: 'isReturn', op: 'eq', value: false },
    ]),
  );
  const list = useListData<{
    data: { items: readonly Record<string, unknown>[] };
  }>(
    `documents/${DELIVERY_KEY}/records?filter=${filter}&sort=postingTime&limit=50`,
    { scopes: [`documents/${DELIVERY_KEY}`] },
  );
  const waiting = useListData<{ data: { total?: number } }>(
    `documents/${DELIVERY_KEY}/records?filter=${encodeURIComponent(
      JSON.stringify([
        { field: 'postingDate', op: 'lt', value: day },
        { field: 'status', op: 'in', value: ['approved', 'active'] },
        { field: 'progressInvoiced', op: 'lt', value: '100' },
        { field: 'isReturn', op: 'eq', value: false },
      ]),
    )}&limit=1`,
    { scopes: [`documents/${DELIVERY_KEY}`] },
  ).data?.data.total;
  const notes = list.data?.data.items ?? [];
  const readNote = useNoteReader();
  const [full, setFull] = useState<ReadonlyMap<string, LoadNote>>(new Map());
  useEffect(() => {
    let live = true;
    void Promise.all(
      notes.map(async (one) => {
        const found = await readNote(text(one.id));
        return found ? ([text(one.id), found] as const) : null;
      }),
    ).then((pairs) => {
      if (live) setFull(new Map(pairs.filter((pair) => pair !== null)));
    });
    return () => {
      live = false;
    };
  }, [readNote, list.data]);
  const warehouses = useCatalogRows('warehouse');
  const todo = notes.filter((one) => text(one.status) === 'draft');
  const done = notes.length - todo.length;
  const driver = notes.find(
    (one) => text(one.vehicleNo) || text(one.driverName),
  );
  const dayLabel = new Date(`${day}T00:00:00`).toLocaleDateString(
    i18n.language,
    {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    },
  );
  const first = todo[0] ? text(todo[0].id) : '';
  return (
    <div data-slot='delivery-today' className='grid gap-4 p-3'>
      <div className='flex items-start gap-3'>
        <span className='grid size-10 shrink-0 place-items-center rounded-xl bg-tone-green-surface text-tone-green-foreground'>
          <Truck aria-hidden className='size-5' />
        </span>
        <div className='min-w-0'>
          <h1 className='text-xl font-semibold'>
            {t('sales.screens.delivery.load.title')}
          </h1>
          <p className='text-13 text-muted-foreground'>
            {dayLabel}
            {driver
              ? `, ${[
                  text(driver.vehicleNo) &&
                    t('sales.screens.delivery.load.vehicle', {
                      vehicle: text(driver.vehicleNo),
                    }),
                  text(driver.driverName),
                ]
                  .filter(Boolean)
                  .join(', ')}`
              : ''}
          </p>
        </div>
      </div>
      <p className='flex flex-wrap gap-x-5 gap-y-1 text-15'>
        <span>
          <strong className='text-xl'>{todo.length}</strong>{' '}
          {t('sales.screens.delivery.load.todo')}
        </span>
        <span>
          <strong className='text-xl'>{done}</strong>{' '}
          {t('sales.screens.delivery.load.done')}
        </span>
      </p>
      {waiting ? (
        <p className='text-15'>
          <strong className='text-xl'>{waiting}</strong>{' '}
          {t('sales.screens.delivery.load.waiting')}
        </p>
      ) : null}
      {notes.length === 0 && list.data ? (
        <p className='rounded-lg border border-dashed p-4 text-center text-13 text-muted-foreground'>
          {t('sales.screens.delivery.load.empty')}
        </p>
      ) : null}
      {notes.map((one) => {
        const id = text(one.id);
        const delivered = text(one.status) !== 'draft';
        const detail = full.get(id);
        const phone = phoneOf(text(one.contactPerson));
        const lacking = detail
          ? detail.lines.filter((line) => line.missing > 0)
          : [];
        const lacks = lacking.reduce((sum, line) => sum + line.missing, 0);
        const prepared = detail
          ? detail.lines.filter((line) => line.loaded).length
          : 0;
        return (
          <section
            key={id}
            data-slot='delivery-today-card'
            className={cn(
              'grid gap-2.5 rounded-xl border bg-card p-3.5',
              id === first && 'border-primary bg-accent/40',
            )}
          >
            <div className='flex items-start justify-between gap-2'>
              <h2 className='min-w-0 text-base font-semibold break-words'>
                {text(one.customerName)}
              </h2>
              <StatusBadge
                size='sm'
                className={delivered ? DONE_TONE : TODO_TONE}
              >
                {t(
                  `sales.screens.delivery.load.${delivered ? 'statusDone' : 'statusTodo'}`,
                )}
              </StatusBadge>
            </div>
            {text(one.shippingAddress) ? (
              <p className='flex items-start gap-2 text-13'>
                <MapPin
                  aria-hidden
                  className='mt-0.5 size-4 shrink-0 text-muted-foreground'
                />
                <span className='min-w-0 break-words'>
                  {text(one.shippingAddress)}
                </span>
              </p>
            ) : null}
            <p className='flex flex-wrap gap-x-4 text-13 text-muted-foreground'>
              <span>
                {t('sales.screens.delivery.load.dueLabel')}{' '}
                <strong className='font-semibold text-foreground'>
                  {text(one.postingTime).slice(0, 5) || '--:--'}
                </strong>
              </span>
              {detail ? (
                <span>
                  <strong className='font-semibold text-foreground'>
                    {detail.lines.length}
                  </strong>{' '}
                  {t('sales.screens.delivery.load.lineWord')}
                </span>
              ) : null}
              <span className='tabular-nums'>{text(one.number)}</span>
            </p>
            {delivered ? (
              <p className='text-13 font-medium text-tone-green-foreground'>
                {t('sales.screens.delivery.load.deliveredAt', {
                  time:
                    text(one.statusChangedAt).slice(11, 16) ||
                    text(one.postingTime).slice(0, 5),
                })}
              </p>
            ) : lacks > 0 ? (
              <p className='text-13 text-tone-amber-foreground'>
                {t('sales.screens.delivery.load.missingSerials', {
                  count: lacks,
                  name: lacking[0].name,
                })}
              </p>
            ) : detail ? (
              <p className='text-13 text-muted-foreground'>
                {t('sales.screens.delivery.load.prepared', {
                  warehouse: warehouses.name(one.setWarehouse),
                  count: prepared,
                })}
              </p>
            ) : null}
            <div className='grid grid-cols-2 gap-2'>
              {phone ? (
                <Button
                  variant='outline'
                  className='h-11'
                  nativeButton={false}
                  render={<a href={`tel:${phone}`} />}
                >
                  <Phone aria-hidden />
                  {t('sales.screens.delivery.load.call')}
                </Button>
              ) : (
                <span />
              )}
              <Button className='h-11' onClick={() => onOpen(id)}>
                <Truck aria-hidden />
                {t('sales.screens.delivery.load.open')}
              </Button>
            </div>
          </section>
        );
      })}
      <button
        type='button'
        className='min-h-11 text-center text-13 text-primary'
        onClick={onAll}
      >
        {t('sales.screens.delivery.load.all')}
      </button>
    </div>
  );
}

/**
 * "Hàng lên xe" (mocks phieu-giao-giao-mo, giao-quet, giao-du): one note on the phone. The facts of the stop, then the lines to tick as they go
 * on the van; a tick is kept on the server at once. A line that keeps serial numbers is ticked by its scans: the scan screen opens from it and
 * the line is loaded when it holds as many as it takes out. The last button confirms the note once every line is loaded.
 */
export function DeliveryLoad({
  id,
  onBack,
}: {
  readonly id: string;
  readonly onBack: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const { note, reload } = useNote(id);
  const uoms = useCatalogRows('uom');
  const mayEdit = useCanUpdate();
  const warehouses = useCatalogRows('warehouse');
  const [scanning, setScanning] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  if (!note) return <div className='p-4 text-13 text-muted-foreground'>…</div>;
  const record = note.record;
  const isDraft = text(record.status) === 'draft';
  const draft = isDraft && mayEdit;
  const lines = note.lines;
  const loaded = lines.filter((line) => line.loaded).length;
  const lacking = lines.filter((line) => line.missing > 0);
  const lacks = lacking.reduce((sum, line) => sum + line.missing, 0);
  const phone = phoneOf(text(record.contactPerson));
  const scanLine = scanning
    ? lines.find((line) => line.id === scanning)
    : undefined;

  const tick = async (line: LoadLine): Promise<void> => {
    setProblem('');
    try {
      await api.request({
        path: 'sales/deliveryLoad',
        method: 'POST',
        json: { id, lineId: line.id, loaded: !line.loaded },
      });
      reload();
    } catch {
      setProblem(t('sales.screens.delivery.load.failed'));
    }
  };
  const confirm = async (): Promise<void> => {
    setBusy(true);
    setProblem('');
    try {
      await api.request({
        path: `documents/${DELIVERY_KEY}/records/${encodeURIComponent(id)}/transitions/submit`,
        method: 'POST',
        json: {},
        headers: { 'Idempotency-Key': createUuid() },
      });
      announceDataChange({ scopes: [`documents/${DELIVERY_KEY}`] });
      onBack();
    } catch (error) {
      const message = (error as { message?: string }).message;
      setProblem(message || t('sales.screens.delivery.load.failed'));
    } finally {
      setBusy(false);
    }
  };

  if (scanLine)
    return (
      <SerialScan
        id={id}
        number={text(record.number)}
        line={scanLine}
        onClose={() => {
          setScanning(null);
          reload();
        }}
      />
    );

  return (
    <div data-slot='delivery-load' className='grid gap-4 p-3 pb-28'>
      <div className='flex items-center gap-3'>
        <Button
          variant='outline'
          size='icon'
          className='size-11'
          aria-label={t('navigation.back')}
          onClick={onBack}
        >
          <ArrowLeft aria-hidden />
        </Button>
        <div className='min-w-0'>
          <p className='text-13 text-muted-foreground'>
            {t('sales.screens.delivery.new')}
          </p>
          <p className='flex flex-wrap items-center gap-2'>
            <span className='text-xl font-semibold tabular-nums'>
              {text(record.number)}
            </span>
            {isDraft ? (
              <StatusBadge size='sm' className={TODO_TONE}>
                {t('docs.statuses.draft')}
              </StatusBadge>
            ) : null}
          </p>
        </div>
      </div>
      <section className='grid gap-2 rounded-xl border bg-card p-3.5'>
        <h2 className='text-base font-semibold'>{text(record.customerName)}</h2>
        {text(record.shippingAddress) ? (
          <p className='flex items-start gap-2 text-13'>
            <MapPin
              aria-hidden
              className='mt-0.5 size-4 shrink-0 text-muted-foreground'
            />
            <span className='min-w-0 break-words'>
              {text(record.shippingAddress)}
            </span>
          </p>
        ) : null}
        <p className='flex flex-wrap gap-x-4 text-13 text-muted-foreground'>
          <span>
            {t('sales.screens.delivery.load.dueLabel')}{' '}
            <strong className='font-semibold text-foreground'>
              {text(record.postingTime).slice(0, 5) || '--:--'}
            </strong>
          </span>
          <span>{warehouses.name(record.setWarehouse)}</span>
          {text(record.salesOrderNumber) ? (
            <span>
              {t('sales.screens.delivery.load.order', {
                number: text(record.salesOrderNumber),
              })}
            </span>
          ) : null}
        </p>
        {phone ? (
          <a
            href={`tel:${phone}`}
            className='flex min-h-11 items-center gap-2 text-13 text-primary'
          >
            <Phone aria-hidden className='size-4' />
            {text(record.contactPerson)}
          </a>
        ) : null}
      </section>
      <p className='flex items-baseline gap-2'>
        <span className='text-base font-semibold'>
          {t('sales.screens.delivery.load.loadHead')}
        </span>
        <span className='text-13 text-muted-foreground tabular-nums'>
          {t('sales.screens.delivery.load.progress', {
            done: loaded,
            total: lines.length,
          })}
        </span>
      </p>
      <ul className='grid gap-2.5'>
        {lines.map((line) => (
          <li
            key={line.id}
            className={cn(
              'grid gap-2 rounded-xl border p-3',
              line.loaded
                ? 'border-tone-green-border bg-tone-green-surface/50'
                : 'bg-card',
            )}
          >
            <div className='flex items-start gap-3'>
              <button
                type='button'
                role='checkbox'
                aria-checked={line.loaded}
                aria-label={line.name}
                disabled={!draft || line.missing > 0}
                onClick={() => void tick(line)}
                className={cn(
                  'grid size-11 shrink-0 place-items-center rounded-lg border',
                  line.loaded
                    ? 'border-transparent bg-tone-green-foreground text-background'
                    : 'bg-background',
                )}
              >
                {line.loaded ? <Check aria-hidden className='size-5' /> : null}
              </button>
              <p className='min-w-0 flex-1 text-base font-medium break-words'>
                {line.name}
              </p>
              <p className='shrink-0 text-right tabular-nums'>
                <span className='text-xl font-semibold'>{line.qty}</span>{' '}
                <span className='text-13 text-muted-foreground'>
                  {uoms.name(line.uomId)}
                </span>
              </p>
            </div>
            {line.batch ? (
              <span className='w-fit rounded bg-muted px-1.5 py-0.5 text-12 text-muted-foreground tabular-nums'>
                {line.expiry
                  ? t('sales.screens.delivery.draft.lotExpiry', {
                      batch: line.batch,
                      date: dayText(line.expiry),
                    })
                  : t('sales.screens.delivery.draft.lot', {
                      batch: line.batch,
                    })}
              </span>
            ) : null}
            {line.serials.length > 0 ? (
              <span className='flex flex-wrap gap-1.5'>
                {line.serials.map((serial) => (
                  <span
                    key={serial}
                    className='rounded bg-muted px-1.5 py-0.5 font-mono text-12 text-muted-foreground'
                  >
                    {serial}
                  </span>
                ))}
                {line.missing > 0 ? (
                  <span className='rounded border border-dashed px-1.5 py-0.5 font-mono text-12 text-muted-foreground'>
                    {t('sales.screens.delivery.load.serialLeft', {
                      count: line.missing,
                    })}
                  </span>
                ) : null}
              </span>
            ) : null}
            {draft && line.missing > 0 ? (
              <Button
                variant='outline'
                className='h-11'
                onClick={() => setScanning(line.id)}
              >
                <ScanBarcode aria-hidden />
                {t('sales.screens.delivery.load.scanMissing')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {problem ? <p className='text-13 text-destructive'>{problem}</p> : null}
      {draft ? (
        <div className='fixed inset-x-0 bottom-0 z-20 flex gap-3 border-t bg-background p-3'>
          <Button variant='secondary' className='h-11' onClick={onBack}>
            {t('sales.screens.delivery.load.saveDraft')}
          </Button>
          {lacks > 0 ? (
            <Button
              className='h-11 flex-1'
              onClick={() => setScanning(lacking[0].id)}
            >
              <ScanBarcode aria-hidden />
              {t('sales.screens.delivery.load.scanLeft', { count: lacks })}
            </Button>
          ) : (
            <Button
              className='h-11 flex-1'
              disabled={busy || loaded < lines.length}
              onClick={() => void confirm()}
            >
              <Send aria-hidden />
              {t('sales.screens.delivery.load.confirm')}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** The scan screen of one line (mock phieu-giao-giao-quet): the camera, what was just read, the serials so far, a box for what will not scan. */
function SerialScan({
  id,
  number,
  line,
  onClose,
}: {
  readonly id: string;
  readonly number: string;
  readonly line: LoadLine;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [serials, setSerials] = useState<readonly string[]>(line.serials);
  const [typed, setTyped] = useState('');
  const [last, setLast] = useState('');
  const [problem, setProblem] = useState('');
  const latest = useRef(serials);
  useEffect(() => armScanSound(), []);
  useEffect(() => {
    latest.current = serials;
  }, [serials]);
  const left = Math.max(line.needed - serials.length, 0);
  const saving = useRef(Promise.resolve());
  const add = useCallback(
    async (code: string): Promise<void> => {
      const raw = code.trim();
      if (!raw) return;
      setProblem('');
      let serial = raw;
      try {
        const found = await api.request<{
          data: {
            matches?: readonly {
              kind: string;
              serialNo: string | null;
              itemCode: string | null;
            }[];
          };
        }>({
          path: `stock/scan?code=${encodeURIComponent(raw)}`,
        });
        const hit = found.data.matches?.find(
          (match) => match.kind === 'serial' && match.serialNo,
        );
        if (hit?.serialNo) {
          if (hit.itemCode && hit.itemCode !== line.itemCode) {
            scanBeep('error');
            setProblem(
              t('sales.screens.delivery.load.otherItem', {
                serial: hit.serialNo,
              }),
            );
            return;
          }
          serial = hit.serialNo;
        }
      } catch {
        // A code the lookup cannot read is kept as typed; the server checks the serials when the note is confirmed.
      }
      if (
        latest.current.some((one) => one.toLowerCase() === serial.toLowerCase())
      ) {
        scanBeep('error');
        return;
      }
      scanBeep('ok');
      const next = [...latest.current, serial];
      latest.current = next;
      setSerials(next);
      setLast(serial);
      // One save at a time, in the order read: a slower earlier one must not overwrite the longer list.
      const saved = saving.current.then(() =>
        api.request({
          path: 'sales/deliverySerials',
          method: 'POST',
          json: { id, lineId: line.id, serials: next },
        }),
      );
      saving.current = saved.then(
        () => undefined,
        () => undefined,
      );
      try {
        await saved;
      } catch {
        scanBeep('error');
        setProblem(t('sales.screens.delivery.load.failed'));
      }
    },
    [api, id, line.id, line.itemCode, t],
  );
  return (
    <div data-slot='delivery-scan' className='grid gap-4 p-3 pb-28'>
      <div className='flex items-center gap-3'>
        <Button
          variant='outline'
          size='icon'
          className='size-11'
          aria-label={t('actions.close')}
          onClick={onClose}
        >
          <X aria-hidden />
        </Button>
        <div className='min-w-0'>
          <p className='text-13 text-muted-foreground'>
            {t('sales.screens.delivery.load.scanTitle', { number })}
          </p>
          <p className='text-xl font-semibold break-words'>{line.name}</p>
        </div>
      </div>
      <div
        data-slot='scan-frame'
        className='relative grid min-h-56 place-items-center overflow-hidden rounded-2xl bg-slate-900 p-3 text-white'
      >
        <ScanCamera inline continuous onCode={(code) => void add(code)} />
        <p className='pointer-events-none absolute inset-x-0 bottom-3 text-center text-sm text-white drop-shadow'>
          {t('sales.screens.delivery.load.frame')}
        </p>
      </div>
      {last ? (
        <p
          data-slot='scan-last'
          className='flex items-start gap-2 rounded-lg border bg-card p-3 text-13'
        >
          <CircleCheck
            aria-hidden
            className='mt-0.5 size-5 shrink-0 text-primary'
          />
          <span>
            <strong>
              {t('sales.screens.delivery.load.justScanned', { serial: last })}
            </strong>{' '}
            {left > 0
              ? t('sales.screens.delivery.load.serialLeft', { count: left })
              : t('sales.screens.delivery.load.serialDone')}
          </span>
        </p>
      ) : null}
      <p className='flex items-baseline gap-2'>
        <span className='text-base font-semibold'>
          {t('sales.screens.delivery.load.scanned')}
        </span>
        <span className='text-13 text-muted-foreground tabular-nums'>
          {t('sales.screens.delivery.load.progress', {
            done: serials.length,
            total: line.needed,
          })}
        </span>
      </p>
      <div className='flex flex-wrap gap-1.5 rounded-xl border p-3'>
        {serials.map((serial) => (
          <span
            key={serial}
            className='rounded bg-muted px-1.5 py-0.5 font-mono text-12 text-muted-foreground'
          >
            {serial}
          </span>
        ))}
        {left > 0 ? (
          <span className='rounded border border-dashed px-1.5 py-0.5 font-mono text-12 text-muted-foreground'>
            {t('sales.screens.delivery.load.serialLeft', { count: left })}
          </span>
        ) : null}
      </div>
      <InputGroup className='h-11 rounded-lg bg-card'>
        <InputGroupAddon>
          <Keyboard aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          value={typed}
          autoComplete='off'
          placeholder={t('sales.screens.delivery.load.typeSerial')}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              // Emptied at once: a hand scanner's next code must not be typed onto this one.
              setTyped('');
              void add(typed);
            }
          }}
        />
      </InputGroup>
      {problem ? <p className='text-13 text-destructive'>{problem}</p> : null}
      <div className='fixed inset-x-0 bottom-0 z-20 border-t bg-background p-3'>
        <Button variant='secondary' className='h-11' onClick={onClose}>
          {t('sales.screens.delivery.load.finish')}
        </Button>
      </div>
    </div>
  );
}
