import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, Unlink } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Checkbox } from '#components/ui/checkbox';
import { documentKindKey } from './kind-label.js';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';

/**
 * "Gỡ đối trừ" (docs/design/accounting-ui.md 7.4): the amounts a payment entry or a journal entry has paid, ticked one by one
 * and let go of. It warns first that the document it makes cannot be cancelled (`ACCOUNTING_RECON_UNRECONCILE_NO_CANCEL`):
 * the only way back is to reconcile again.
 */

interface Linked {
  readonly voucherType: 'paymentEntry' | 'journalEntry';
  readonly voucherNo: string;
  /** The number of the payment that holds the row, said under the invoice's number when the dialog opens from an invoice. */
  readonly voucherNumber: string;
  readonly referenceDoctype: string;
  readonly referenceName: string;
  readonly referenceNumber: string | null;
  readonly allocatedAmount: number;
  readonly account: string | null;
}

const key = (
  row: Pick<Linked, 'voucherNo' | 'referenceDoctype' | 'referenceName'>,
): string => `${row.voucherNo}|${row.referenceDoctype}:${row.referenceName}`;

function UnreconcileBody({
  open,
  voucher,
  invoice,
  onClose,
  onDone,
}: {
  readonly open: boolean;
  /** Opened from a payment entry or a journal entry: what it has paid. */
  readonly voucher?: {
    readonly type: 'paymentEntry' | 'journalEntry';
    readonly id: string;
    readonly number: string;
  };
  /**
   * Opened from an invoice: the approved payments of its party that were charged to invoices are read, and only the rows that
   * name this invoice are listed.
   */
  readonly invoice?: {
    readonly type: string;
    readonly id: string;
    readonly number: string;
    readonly partyType: 'customer' | 'supplier';
    readonly party: string;
  };
  readonly onClose: () => void;
  readonly onDone: (numbers: readonly string[]) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const [rows, setRows] = useState<readonly Linked[]>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const scope = JSON.stringify([voucher, invoice]);

  useEffect(() => {
    let live = true;
    const linkedOf = async (
      type: 'paymentEntry' | 'journalEntry',
      id: string,
      number: string,
    ): Promise<Linked[]> => {
      const { data } = await api.request<{
        data: readonly Omit<
          Linked,
          'voucherType' | 'voucherNo' | 'voucherNumber'
        >[];
      }>({
        path: 'accounting/unreconcile/linked',
        query: { voucherType: type, voucherNo: id },
      });
      return data.map((row) => ({
        ...row,
        voucherType: type,
        voucherNo: id,
        voucherNumber: number,
      }));
    };
    void (async () => {
      try {
        if (voucher) {
          const found = await linkedOf(
            voucher.type,
            voucher.id,
            voucher.number,
          );
          if (live) setRows(found);
          return;
        }
        if (!invoice) {
          if (live) setRows([]);
          return;
        }
        const conditions = [
          { field: 'partyType', op: 'eq', value: invoice.partyType },
          { field: 'party', op: 'eq', value: invoice.party },
          { field: 'status', op: 'eq', value: 'approved' },
          { field: 'totalAllocatedAmount', op: 'ne', value: 0 },
        ];
        const listed = await api.request<{
          data: { items: readonly { id: string; number?: string }[] };
        }>({
          path: 'documents/paymentEntry/records',
          query: { filter: JSON.stringify(conditions), limit: '100' },
        });
        const all = await Promise.all(
          listed.data.items.map((payment) =>
            linkedOf('paymentEntry', payment.id, payment.number ?? '').catch(
              () => [] as Linked[],
            ),
          ),
        );
        if (live)
          setRows(
            all
              .flat()
              .filter(
                (row) =>
                  row.referenceDoctype === invoice.type &&
                  row.referenceName === invoice.id,
              ),
          );
      } catch {
        if (!live) return;
        setLoadFailed(true);
        setRows([]);
      }
    })();
    return () => {
      live = false;
    };
    // The callers hand over fresh objects each render: the dialog reads again only when what they name changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps
  }, [api, scope]);

  const money = (value: number) =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      value,
    );
  const toggle = (id: string) =>
    setChosen((held) => {
      const next = new Set(held);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const picked = (rows ?? []).filter((row) => chosen.has(key(row)));
  const total = picked.reduce((sum, row) => sum + row.allocatedAmount, 0);

  async function go(): Promise<void> {
    if (!picked.length || busy) return;
    setBusy(true);
    setFailure(undefined);
    const path = 'accounting/unreconcile';
    // One document per voucher: the rows ticked are grouped by the payment that holds them.
    const byVoucher = new Map<string, Linked[]>();
    for (const row of picked)
      byVoucher.set(`${row.voucherType}|${row.voucherNo}`, [
        ...(byVoucher.get(`${row.voucherType}|${row.voucherNo}`) ?? []),
        row,
      ]);
    try {
      const numbers: string[] = [];
      for (const group of byVoucher.values()) {
        const body = {
          voucherType: group[0].voucherType,
          voucherNo: group[0].voucherNo,
          allocations: group.map((row) => ({
            referenceDoctype: row.referenceDoctype,
            referenceName: row.referenceName,
          })),
        };
        const made = await submission.run(
          { path, body },
          (idempotency, signal) =>
            api
              .request<{ data: { id: string; number: string | null } }>({
                path,
                method: 'POST',
                json: body,
                headers: { 'Idempotency-Key': idempotency },
                signal,
              })
              .then(({ data }) => data),
        );
        if (made?.number) numbers.push(made.number);
      }
      announceDataChange({
        scopes: [
          'documents/paymentEntry',
          'documents/salesInvoice',
          'documents/purchaseInvoice',
          'documents/journalEntry',
          'accounting/reconciliation',
        ],
      });
      onDone(numbers);
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      setFailure(
        t(`docs.errors.${reason}`, {
          defaultValue: t('accountingPayment.unreconcile.failed'),
        }),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      busy={busy}
      size='md'
      header={
        <OverlayHeader
          lead={<TileLead icon={Unlink} tone='rose' />}
          eyebrow={t('accountingPayment.unreconcile.eyebrow')}
          title={t('accountingPayment.unreconcile.title', {
            number: voucher?.number ?? invoice?.number ?? '',
          })}
          description={t('accountingPayment.unreconcile.text')}
        />
      }
      footer={
        <OverlayFooter
          cleanText={t('accountingPayment.unreconcile.pickedNone')}
          changed={
            picked.length
              ? [
                  t('accountingPayment.unreconcile.picked', {
                    count: picked.length,
                    amount: money(total),
                  }),
                ]
              : undefined
          }
          primary={{
            label: t('accountingPayment.unreconcile.confirm'),
            busy,
            disabled: picked.length === 0,
            onClick: () => void go(),
          }}
        />
      }
    >
      <FormSection>
        <Alert data-slot='unreconcile-warning'>
          <CircleAlert />
          <AlertTitle>
            {t('accountingPayment.unreconcile.warnTitle')}
          </AlertTitle>
          <AlertDescription>
            {t('accountingPayment.unreconcile.warnText')}
          </AlertDescription>
        </Alert>
        <div
          data-slot='unreconcile-list'
          className='flex min-w-0 flex-col gap-1'
        >
          {rows === undefined ? (
            <Skeleton className='h-11 w-full' />
          ) : loadFailed ? (
            <p role='alert' className='text-sm text-destructive'>
              {t('accountingPayment.unreconcile.loadFailed')}
            </p>
          ) : rows.length === 0 ? (
            <p
              data-slot='unreconcile-empty'
              className='rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground'
            >
              {t('accountingPayment.unreconcile.empty')}
            </p>
          ) : (
            rows.map((row) => (
              <label
                key={key(row)}
                data-slot='unreconcile-row'
                className='flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-hover'
              >
                <Checkbox
                  checked={chosen.has(key(row))}
                  onCheckedChange={() => toggle(key(row))}
                  aria-label={row.referenceNumber ?? row.referenceName}
                />
                <span className='flex min-w-0 flex-1 flex-col'>
                  <span className='font-medium tabular-nums'>
                    {row.referenceNumber ?? row.referenceName}
                  </span>
                  <span className='text-xs text-muted-foreground'>
                    {invoice
                      ? t('accountingPayment.unreconcile.paidBy', {
                          number: row.voucherNumber,
                        })
                      : t(
                          documentKindKey(
                            row.referenceDoctype,
                            Number(row.allocatedAmount) < 0,
                          ),
                          { defaultValue: row.referenceDoctype },
                        )}
                  </span>
                </span>
                <span className='tabular-nums'>
                  {money(row.allocatedAmount)}
                </span>
              </label>
            ))
          )}
        </div>
        {failure ? (
          <p role='alert' className='text-[13px] text-destructive'>
            {failure}
          </p>
        ) : null}
      </FormSection>
    </FormDialog>
  );
}

/** Mounted when it opens, so each opening reads afresh and starts with nothing ticked. */
export function UnreconcileDialog(
  props: Parameters<typeof UnreconcileBody>[0],
): ReactElement | null {
  return props.open ? <UnreconcileBody {...props} /> : null;
}
