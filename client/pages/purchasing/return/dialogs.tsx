import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
import { DocDialog, DocField } from '#components/document-form';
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
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { today } from '../../accounting/invoices/draft.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { numberOf } from '../model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { ORDER_KEY } from '../config.js';
import { CloseOrderDialog } from '../order/close-dialog.js';
import { useMoney, usePurchaseDefaults } from '../shared-hooks.js';
import { sourceLabel, type PayOpen } from '../pay/model.js';
import type { Named, ReturnView } from './model.js';

/** A command of a return: POST with its operation key, the server's refusal as a toast. */
function useReturnCommand(done: () => void, failed: string) {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [busy, setBusy] = useState(false);
  const run = async (
    path: string,
    json: Record<string, unknown>,
    success: string,
  ): Promise<void> => {
    setBusy(true);
    try {
      const sent = await submission.run({ path, body: json }, (key, signal) =>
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
      const found = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
      } | null;
      toaster.show({
        type: 'error',
        title: isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t(`docs.errors.${found?.reason ?? ''}`, {
              ...found?.metadata,
              defaultValue: failed,
            }),
      });
      setBusy(false);
      return;
    }
    announceDataChange({
      scopes: [
        'documents/purchaseInvoice',
        'documents/purchaseReceipt',
        'documents/paymentEntry',
      ],
    });
    toaster.show({ type: 'success', title: success });
    done();
  };
  return { run, busy };
}

/** "Nhập hoá đơn điều chỉnh": the supplier's invoice for the returned goods, and the day it arrived. */
export function AdjustmentDialog({
  view,
  onClose,
}: {
  readonly view: ReturnView;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const command = useReturnCommand(
    onClose,
    t('purchasingReturns.adjustment.failed'),
  );
  const [billNo, setBillNo] = useState('');
  const [billDate, setBillDate] = useState('');
  const [receivedDate, setReceivedDate] = useState(today);
  return (
    <DocDialog
      open
      onClose={onClose}
      size='sm'
      kind={t('purchasingReturns.kind')}
      title={t('purchasingReturns.adjustment.title')}
      dirty={Boolean(billNo || billDate)}
      busy={command.busy}
      primary={{
        label: t('purchasingReturns.adjustment.confirm'),
        disabled: !billNo.trim() || !billDate || !receivedDate,
        onSelect: () =>
          void command.run(
            `purchasing/returns/${encodeURIComponent(view.id)}/adjustment`,
            { billNo: billNo.trim(), billDate, receivedDate },
            t('purchasingReturns.adjustment.done'),
          ),
      }}
    >
      <div className='grid gap-3'>
        <DocField
          name='billNo'
          label={t('purchasingReturns.fields.billNo')}
          required
          htmlFor='return-adjustment-no'
        >
          <Input
            id='return-adjustment-no'
            value={billNo}
            onChange={(event) => setBillNo(event.target.value)}
            maxLength={140}
          />
        </DocField>
        <DocField
          name='billDate'
          label={t('purchasingReturns.fields.billDate')}
          required
          htmlFor='return-adjustment-date'
        >
          <DatePicker
            id='return-adjustment-date'
            label={t('purchasingReturns.fields.billDate')}
            value={billDate}
            onChange={setBillDate}
            clearable={false}
            className='w-full'
          />
        </DocField>
        <DocField
          name='receivedDate'
          label={t('purchasingReturns.adjustment.receivedDate')}
          required
          htmlFor='return-adjustment-received'
        >
          <DatePicker
            id='return-adjustment-received'
            label={t('purchasingReturns.adjustment.receivedDate')}
            value={receivedDate}
            onChange={setReceivedDate}
            clearable={false}
            className='w-full'
          />
        </DocField>
      </div>
    </DocDialog>
  );
}

/** "Nhận tiền về": what the supplier owes back, into cash or a bank account. */
export function RefundDialog({
  view,
  onClose,
}: {
  readonly view: ReturnView;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const command = useReturnCommand(
    onClose,
    t('purchasingReturns.refund.failed'),
  );
  const { companyCurrency } = usePurchaseDefaults();
  const withUnit = useMoney(view.currency, companyCurrency);
  const open = useListData<{ data: PayOpen }>(
    `purchasing/pay/open?${new URLSearchParams({ supplier: view.supplier }).toString()}`,
  ).data?.data;
  const owed = view.money?.owedBack ?? 0;
  const [source, setSource] = useState('');
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState(() => String(owed));
  const cash = t('purchasingPay.cash');
  const options = (open?.sources ?? []).map((one) => ({
    value: one.id,
    label: sourceLabel(one, cash),
  }));
  const chosen = source || options[0]?.value || '';
  return (
    <DocDialog
      open
      onClose={onClose}
      size='sm'
      kind={t('purchasingReturns.kind')}
      title={t('purchasingReturns.refund.title')}
      note={t('purchasingReturns.refund.owes', { amount: withUnit(owed) })}
      busy={command.busy}
      primary={{
        label: t('purchasingReturns.refund.confirm'),
        disabled: !chosen || !date || !(numberOf(amount) > 0),
        onSelect: () =>
          void command.run(
            `purchasing/returns/${encodeURIComponent(view.id)}/refund`,
            { source: chosen, date, amount: numberOf(amount) },
            t('purchasingReturns.refund.done'),
          ),
      }}
    >
      <div className='grid gap-3'>
        <DocField
          name='source'
          label={t('purchasingReturns.refund.into')}
          required
          htmlFor='return-refund-source'
        >
          <Select
            value={chosen}
            onValueChange={(next) => setSource(String(next))}
            items={options}
          >
            <SelectTrigger id='return-refund-source' className='w-full'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((one) => (
                <SelectItem key={one.value} value={one.value}>
                  {one.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </DocField>
        <DocField
          name='date'
          label={t('purchasingReturns.refund.date')}
          required
          htmlFor='return-refund-date'
        >
          <DatePicker
            id='return-refund-date'
            label={t('purchasingReturns.refund.date')}
            value={date}
            onChange={setDate}
            clearable={false}
            className='w-full'
          />
        </DocField>
        <DocField
          name='amount'
          label={t('purchasingReturns.refund.amount')}
          required
          htmlFor='return-refund-amount'
        >
          <NumberCell
            value={amount}
            onChange={setAmount}
            unit='money'
            column='amount'
            label={t('purchasingReturns.refund.amount')}
            className='w-full pointer-coarse:h-11'
          />
        </DocField>
      </div>
    </DocDialog>
  );
}

interface OrderRecord {
  readonly number: string;
  readonly lines?: {
    readonly items?: readonly Record<string, unknown>[];
  };
}

/** "Đóng đơn mua" from a return: the order's own dialog, with the order read when it is asked for. */
export function CloseReturnOrder({
  order,
  prices,
  currency,
  onClose,
}: {
  readonly order: Named;
  readonly prices: boolean;
  readonly currency: string;
  readonly onClose: () => void;
}): ReactElement | null {
  const path = `documents/${ORDER_KEY}/records/${encodeURIComponent(order.id)}`;
  const record = useListData<{ data: OrderRecord }>(path).data?.data;
  const process = useListData<{ data: { version: number } }>(`${path}/process`)
    .data?.data;
  const uoms = useCatalogRows('uom');
  const { companyCurrency } = usePurchaseDefaults();
  const money = useMoney(currency, companyCurrency);
  if (!record || !process) return null;
  return (
    <CloseOrderDialog
      recordId={order.id}
      number={order.number ?? ''}
      version={process.version}
      lines={(record.lines?.items ?? []).map((line) => ({
        key: String(line.id),
        name: typeof line.itemName === 'string' ? line.itemName : '',
        unit: uoms.name(line.uom),
        qty: line.qty,
        receivedQty: line.receivedQty,
        rate: line.rate,
      }))}
      prices={prices}
      money={money}
      onClose={onClose}
      onDone={() => {
        announceDataChange({
          scopes: [
            'documents/purchaseInvoice',
            'documents/purchaseReceipt',
            'documents/purchaseOrder',
          ],
        });
        onClose();
      }}
    />
  );
}
