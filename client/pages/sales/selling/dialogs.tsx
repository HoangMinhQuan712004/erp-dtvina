import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import { DatePicker } from '#components/date-picker';
import { DocDialog, DocField } from '#components/document-form';
import { ItemUnitSelect } from '#components/item-unit-select';
import { recordPath } from '#components/record-page/model';
import { ShortItem } from '#components/short-form';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Textarea } from '#components/ui/textarea';
import { announceDataChange } from '#hooks/use-data-changes';
import {
  settleSubmission,
} from '#hooks/use-submissions';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { newLineKey, numberOf } from '../../purchasing/model.js';
import { refusalText } from './refusal-text.js';
import { LOST_REASONS, ORDER_KEY, QUOTATION_KEY } from './config.js';
import { WorkDialog } from './work-dialog.js';
import { useTellOwners, type OrderImpact, type WorkAnswer } from './work-impact.js';

export interface CloseLine {
  readonly key: string;
  readonly name: string;
  readonly unit: string;
  readonly qty: unknown;
  readonly deliveredQty: unknown;
  readonly invoicedQty: unknown;
  readonly rate: unknown;
}

/**
 * "Đóng đơn" says what stops being awaited before it does it (mockups/ban-hang/don-ban.html, "Đã đóng"): the part of each line not
 * yet delivered, with its money, and what was delivered and can still be invoiced.
 */
export function CloseOrderDialog({
  recordId,
  number,
  version,
  lines,
  prices,
  money,
  stockOff,
  onClose,
  onDone,
}: {
  readonly recordId: string;
  readonly number: string;
  readonly version: number | undefined;
  readonly lines: readonly CloseLine[];
  readonly prices: boolean;
  readonly money: (value: number) => string;
  readonly stockOff: boolean;
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const figure = (value: number): string =>
    formatAmount(String(Math.round(value * 1e6) / 1e6), i18n.language);
  // With the stock off nothing is delivered: what is not invoiced is what stops being awaited.
  const done = (line: CloseLine): number =>
    numberOf(stockOff ? line.invoicedQty : line.deliveredQty);
  const waiting = lines
    .map((line) => ({ ...line, left: Math.max(0, numberOf(line.qty) - done(line)) }))
    .filter((line) => line.left > 0);
  const gone = waiting.reduce((sum, line) => sum + line.left * numberOf(line.rate), 0);
  const kept = lines.reduce(
    (sum, line) =>
      sum + Math.max(0, done(line) - numberOf(line.invoicedQty)) * numberOf(line.rate),
    0,
  );

  async function close(): Promise<void> {
    if (!reason.trim()) {
      setMissing(true);
      return;
    }
    const path = `${recordPath(ORDER_KEY, recordId)}/transitions/close`;
    const json = {
      reason: reason.trim(),
      ...(version === undefined ? {} : { expectVersion: version }),
    };
    setBusy(true);
    try {
      const sent = await submission.run({ path, json }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!sent) {
        setBusy(false);
        return;
      }
    } catch (error) {
      settleSubmission(submission, error);
      toaster.show({
        type: 'error',
        title: refusalText(error, t, t('sales.screens.order.close.failed')),
      });
      setBusy(false);
      return;
    }
    announceDataChange({ scopes: [`documents/${ORDER_KEY}`] });
    onDone();
  }

  return (
    <DocDialog
      open
      onClose={onClose}
      size='lg'
      title={t('sales.screens.order.close.title', { number })}
      busy={busy}
      dirty={Boolean(reason)}
      primary={{
        label: t('sales.screens.order.close.confirm'),
        onSelect: () => void close(),
      }}
    >
      <div className='grid gap-3 px-4 py-3 sm:px-(--overlay-pad)'>
        <p className='text-sm text-muted-foreground'>
          {t('sales.screens.order.close.text')}
        </p>
        {waiting.length ? (
          <table className='w-full border-collapse text-13'>
            <thead>
              <tr className='border-b text-12 text-muted-foreground'>
                <th className='py-1.5 text-left font-medium'>
                  {t('sales.screens.order.close.notAwaited')}
                </th>
                <th className='border-l px-2 py-1.5 text-right font-medium'>
                  {t('sales.screens.qty')}
                </th>
                {prices ? (
                  <th className='border-l py-1.5 pl-2 text-right font-medium'>
                    {t('sales.screens.net')}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {waiting.map((line) => (
                <tr key={line.key} className='border-b'>
                  <td className='py-1.5 pr-2'>{line.name}</td>
                  <td className='border-l px-2 py-1.5 text-right tabular-nums'>
                    {figure(line.left)} {line.unit}
                  </td>
                  {prices ? (
                    <td className='border-l py-1.5 pl-2 text-right tabular-nums'>
                      {figure(line.left * numberOf(line.rate))}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
            {prices ? (
              <tfoot>
                <tr className='font-semibold'>
                  <td className='py-1.5' colSpan={2}>
                    {t('sales.screens.order.close.sum')}
                  </td>
                  <td className='py-1.5 pl-2 text-right tabular-nums'>{money(gone)}</td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        ) : null}
        {prices && kept > 0 ? (
          <p className='text-13'>
            {t('sales.screens.order.close.stillBilled', { amount: money(kept) })}
          </p>
        ) : null}
        <DocField
          label={t('sales.screens.order.close.reason')}
          required
          htmlFor='close-reason'
          error={
            missing && !reason.trim()
              ? t('sales.screens.order.close.reasonNeeded')
              : undefined
          }
        >
          <Textarea
            id='close-reason'
            rows={2}
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
          />
        </DocField>
      </div>
    </DocDialog>
  );
}

/**
 * "Đánh dấu mất" of an open quotation (`POST /api/sales/quotations/:id/markLost`): at least one of five reasons and a free note. The
 * quotation stays approved; the list and the chip say "Mất".
 */
export function LostDialog({
  recordId,
  number,
  onClose,
  onDone,
}: {
  readonly recordId: string;
  readonly number: string;
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();

  async function save(): Promise<void> {
    const path = `sales/quotations/${encodeURIComponent(recordId)}/markLost`;
    const json = { reasons: picked, ...(note.trim() ? { note: note.trim() } : {}) };
    setBusy(true);
    setFailure(undefined);
    try {
      const sent = await submission.run({ path, json }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!sent) {
        setBusy(false);
        return;
      }
    } catch (error) {
      settleSubmission(submission, error);
      setFailure(refusalText(error, t, t('sales.screens.quotation.lost.failed')));
      setBusy(false);
      return;
    }
    announceDataChange({ scopes: [`documents/${QUOTATION_KEY}`] });
    toaster.show({
      type: 'success',
      title: t('sales.screens.quotation.lost.done', { number }),
    });
    onDone();
  }

  return (
    <DocDialog
      open
      onClose={onClose}
      size='md'
      title={t('sales.screens.quotation.lost.title', { number })}
      busy={busy}
      dirty={picked.length > 0 || Boolean(note)}
      primary={{
        label: t('sales.screens.quotation.lost.confirm'),
        onSelect: () => void save(),
        disabled: picked.length === 0,
      }}
    >
      <div className='grid gap-3 px-4 py-3 sm:px-(--overlay-pad)'>
        <p className='text-sm text-muted-foreground'>
          {t('sales.screens.quotation.lost.text')}
        </p>
        {failure ? (
          <p role='alert' className='text-13 text-destructive'>
            {failure}
          </p>
        ) : null}
        <fieldset className='grid gap-1'>
          <legend className='mb-1 text-13 font-medium'>
            {t('sales.screens.quotation.lost.reasons')}
          </legend>
          {LOST_REASONS.map((reason) => (
            <label
              key={reason}
              className='flex min-h-9 items-center gap-2 text-sm pointer-coarse:min-h-11'
            >
              <Checkbox
                checked={picked.includes(reason)}
                onCheckedChange={(on) =>
                  setPicked((held) =>
                    on ? [...held, reason] : held.filter((one) => one !== reason),
                  )
                }
              />
              {t(`sales.screens.quotation.lost.reason.${reason}`)}
            </label>
          ))}
        </fieldset>
        <DocField label={t('sales.screens.quotation.lost.note')} htmlFor='lost-note'>
          <Textarea
            id='lost-note'
            rows={2}
            value={note}
            maxLength={500}
            onChange={(event) => setNote(event.target.value)}
          />
        </DocField>
      </div>
    </DocDialog>
  );
}

interface EditLine {
  readonly key: string;
  readonly id?: string;
  readonly values: Readonly<Record<string, string>>;
}

/**
 * "Sửa đơn" of an approved order (`POST /api/sales/orders/:id/updateItems`): the whole list of lines is sent; a kept line keeps its
 * item and unit, one that was delivered or invoiced cannot be removed or cut below what was done.
 */
export function UpdateItemsDialog({
  recordId,
  number,
  record,
  description,
  refs,
  prices,
  onClose,
}: {
  readonly recordId: string;
  readonly number: string;
  readonly record: Readonly<Record<string, unknown>>;
  readonly description: DocumentTypeDescription;
  readonly refs?: CatalogRefs;
  readonly prices: boolean;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const stored = (
    (record.lines as Record<string, Record<string, unknown>[]> | undefined)?.items ?? []
  ).map((line) => ({
    key: textOf(line.id),
    id: textOf(line.id),
    values: Object.fromEntries(
      [
        'itemCode',
        'itemName',
        'qty',
        'uom',
        'rate',
        'deliveryDate',
        'deliveredQty',
        'invoicedQty',
      ].map((name) => [name, textOf(line[name])]),
    ),
  }));
  const [rows, setRows] = useState<readonly EditLine[]>(stored);
  const itemField = description.lines
    .find((line) => line.key === 'items')
    ?.fields.find((field) => field.name === 'itemCode');
  const patch = (key: string, next: Record<string, string>): void =>
    setRows((held) =>
      held.map((row) =>
        row.key === key ? { ...row, values: { ...row.values, ...next } } : row,
      ),
    );
  const dirty = JSON.stringify(rows) !== JSON.stringify(stored);
  // Set when the new quantities concern work orders: the question replaces this dialog, the rows stay.
  const [asked, setAsked] = useState<OrderImpact>();
  const tellOwners = useTellOwners();

  async function save(answer?: WorkAnswer): Promise<void> {
    const path = `sales/orders/${encodeURIComponent(recordId)}/updateItems`;
    const kept = rows.filter((row) => row.values.itemCode);
    const before = new Map(stored.map((row) => [row.id, row.values]));
    const json = {
      lines: kept.map((row) => {
        const was = row.id ? before.get(row.id) : undefined;
        return {
          ...(row.id ? { id: row.id } : { itemCode: row.values.itemCode }),
          qty: numberOf(row.values.qty),
          ...(row.values.uom && !row.id ? { uom: row.values.uom } : {}),
          ...(row.values.deliveryDate
            ? { deliveryDate: row.values.deliveryDate.slice(0, 10) }
            : {}),
          // An untouched price is left to the order; a typed one is sent.
          ...(prices && row.values.rate && row.values.rate !== was?.rate
            ? { rate: numberOf(row.values.rate) }
            : {}),
        };
      }),
    };
    setBusy(true);
    setFailure(undefined);
    try {
      if (!answer) {
        const found = await api.request<{ data: OrderImpact }>({
          path: `sales/orders/${encodeURIComponent(recordId)}/workImpact`,
          method: 'POST',
          json: { lines: json.lines },
        });
        if (found.data.lines.length) {
          setAsked(found.data);
          setBusy(false);
          return;
        }
      }
      const body = answer
        ? { ...json, work: { lines: answer.lines, requests: answer.requests } }
        : json;
      const sent = await submission.run({ path, json: body }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!sent) {
        setBusy(false);
        return;
      }
    } catch (error) {
      settleSubmission(submission, error);
      setFailure(refusalText(error, t, t('sales.screens.order.update.failed')));
      // Delivered or invoiced since the dialog opened: read the order again, so each line says the same figure as the refusal.
      if (
        String((error as { reason?: string }).reason).startsWith(
          'SALES_QTY_BELOW_',
        )
      )
        announceDataChange({ scopes: [`documents/${ORDER_KEY}`] });
      setBusy(false);
      return;
    }
    if (
      asked &&
      answer?.lines.some((line) => line.action !== 'keep' && line.action !== 'later')
    )
      await tellOwners(asked, number);
    announceDataChange({ scopes: [`documents/${ORDER_KEY}`] });
    toaster.show({
      type: 'success',
      title: t('sales.screens.order.update.done', { number }),
    });
    onClose();
  }

  const name = (row: EditLine): string =>
    String(
      refs?.item?.[row.values.itemCode ?? '']?.name ?? row.values.itemName ?? '',
    );

  if (asked)
    return (
      <WorkDialog
        mode='change'
        number={number}
        impact={asked}
        busy={busy}
        failure={failure}
        onBack={() => setAsked(undefined)}
        onConfirm={(answer) => void save(answer)}
      />
    );

  const columns = prices
    ? 'sm:grid-cols-[minmax(0,1fr)_6rem_6rem_8rem_10rem_3rem]'
    : 'sm:grid-cols-[minmax(0,1fr)_6rem_6rem_10rem_3rem]';
  const cell = 'grid content-center gap-1 sm:border-l sm:px-2 sm:py-2';

  return (
    <DocDialog
      open
      onClose={onClose}
      size='xl'
      cancelLabel={t('shortForms.dismiss')}
      title={t('sales.screens.order.update.title', { number })}
      busy={busy}
      dirty={dirty}
      primary={{
        label: t('sales.screens.order.update.save'),
        onSelect: () => void save(),
        disabled: !dirty,
      }}
    >
      <div className='grid gap-3 px-4 py-3 sm:px-(--overlay-pad)'>
        {failure ? (
          <p role='alert' className='text-13 text-destructive'>
            {failure}
          </p>
        ) : null}
        <div className='grid sm:overflow-hidden sm:rounded-xl sm:border' data-slot='update-lines'>
          {/* A table on a wide screen, one card a line on a phone: the same boxes. */}
          <div
            aria-hidden
            className={cn(
              'hidden bg-muted/50 text-12 font-medium text-muted-foreground sm:grid',
              columns,
            )}
          >
            <span className='px-3 py-2'>{t('sales.screens.item')}</span>
            <span className='border-l px-2 py-2 text-right'>{t('sales.screens.qty')}</span>
            <span className='border-l px-2 py-2'>{t('catalogs.fields.uom')}</span>
            {prices ? (
              <span className='border-l px-2 py-2 text-right'>{t('sales.screens.rate')}</span>
            ) : null}
            <span className='border-l px-2 py-2'>{t('sales.screens.order.deliveryDate')}</span>
            <span className='border-l' />
          </div>
          <ul className='grid gap-3 sm:gap-0'>
            {rows.map((row, index) => {
              // The order's figure as last read, not the one the row was opened with.
              const now =
                stored.find((line) => line.id === row.id)?.values ?? row.values;
              const delivered = numberOf(now.deliveredQty);
              const invoiced = numberOf(now.invoicedQty);
              return (
                <li
                  key={row.key}
                  data-slot='update-line'
                  className={cn(
                    'relative grid grid-cols-2 gap-3 rounded-xl border p-3 text-foreground sm:gap-0 sm:rounded-none sm:border-0 sm:border-t sm:p-0',
                    columns,
                  )}
                >
                  <div className='col-span-2 min-w-0 pr-11 sm:col-span-1 sm:self-center sm:px-3 sm:py-2'>
                    <ShortItem
                      itemCode={row.values.itemCode ?? ''}
                      {...(delivered > 0 || invoiced > 0
                        ? {
                            sub: t('sales.screens.order.update.progress', {
                              delivered,
                              invoiced,
                            }),
                          }
                        : {})}
                    >
                      {!row.id && itemField ? (
                        <DocControl
                          docType={ORDER_KEY}
                          field={itemField}
                          line='items'
                          id={`update-item-${index}`}
                          label={t(itemField.title)}
                          value={row.values.itemCode ?? ''}
                          onChange={(next) => patch(row.key, { itemCode: next, uom: '' })}
                          head={row.values}
                          refs={refs}
                          clearable={false}
                          placeholder={t('sales.screens.pickItem')}
                        />
                      ) : (
                        <span data-short-item-name>{name(row)}</span>
                      )}
                    </ShortItem>
                  </div>
                  <label className={cell}>
                    <span className='text-12 text-muted-foreground sm:sr-only'>
                      {t('sales.screens.qty')}
                    </span>
                    <NumberCell
                      value={row.values.qty ?? ''}
                      onChange={(next) => patch(row.key, { qty: next })}
                      unit='number'
                      label={`${t('sales.screens.qty')} ${index + 1}`}
                      className='w-full text-foreground pointer-coarse:h-11'
                    />
                  </label>
                  <div className={cell}>
                    <span className='text-12 text-muted-foreground sm:sr-only'>
                      {t('catalogs.fields.uom')}
                    </span>
                    <ItemUnitSelect
                      itemId={row.values.itemCode || undefined}
                      value={row.values.uom ?? ''}
                      label={t('catalogs.fields.uom')}
                      disabled={Boolean(row.id)}
                      onChange={(uom) => patch(row.key, { uom })}
                      className='w-full gap-1 px-2 pointer-coarse:h-11'
                    />
                  </div>
                  {prices ? (
                    <label className={cell}>
                      <span className='text-12 text-muted-foreground sm:sr-only'>
                        {t('sales.screens.rate')}
                      </span>
                      <NumberCell
                        value={row.values.rate ?? ''}
                        onChange={(next) => patch(row.key, { rate: next })}
                        unit='money'
                        label={`${t('sales.screens.rate')} ${index + 1}`}
                        className='w-full text-foreground pointer-coarse:h-11'
                      />
                    </label>
                  ) : null}
                  <label className={cell}>
                    <span className='text-12 text-muted-foreground sm:sr-only'>
                      {t('sales.screens.order.deliveryDate')}
                    </span>
                    <DatePicker
                      label={`${t('sales.screens.order.deliveryDate')} ${index + 1}`}
                      value={(row.values.deliveryDate ?? '').slice(0, 10)}
                      onChange={(next) => patch(row.key, { deliveryDate: next })}
                      clearable={false}
                      className='w-full'
                    />
                  </label>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon'
                    className='absolute top-2 right-2 sm:static sm:self-center sm:justify-self-center sm:border-l pointer-coarse:size-11'
                    disabled={delivered > 0 || invoiced > 0}
                    aria-label={t('sales.screens.removeLine', { number: index + 1 })}
                    onClick={() =>
                      setRows((held) => held.filter((item) => item.key !== row.key))
                    }
                  >
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='justify-self-start pointer-coarse:h-11'
          onClick={() =>
            setRows((held) => [...held, { key: newLineKey(held.length), values: {} }])
          }
        >
          <Plus data-icon='inline-start' />
          {t('sales.screens.addLine')}
        </Button>
      </div>
    </DocDialog>
  );
}
