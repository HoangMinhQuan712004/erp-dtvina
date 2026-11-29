import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { DocDialog } from '#components/document-form';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Checkbox } from '#components/ui/checkbox';
import { Skeleton } from '#components/ui/skeleton';
import { dayText } from '#lib/day-text';

import { formatAmount } from '../../catalogs/form-model.js';
import { textOf } from '../doc-screen/text.js';

/** An overdue sales invoice of the customer, as the dialog lists it. */
export interface OverdueInvoice {
  readonly id: string;
  readonly number: string;
  readonly dueDate: string;
  readonly outstanding: number;
}

/**
 * "Fetch Overdue Payments" of dunning.js: the customer's approved sales invoices that are overdue (`status: Overdue`), ticked in a
 * list. The rows are the payment schedule rows still owed and past due; the dialog only chooses the invoices, the server works
 * the rows out (`create_dunning`). An invoice already in the table is shown ticked and cannot be taken twice.
 */
function OverdueDialogBody({
  open,
  customer,
  customerName,
  taken,
  onClose,
  onTake,
}: {
  readonly open: boolean;
  readonly customer: string;
  readonly customerName: string;
  /** Invoice ids the table already holds. */
  readonly taken: ReadonlySet<string>;
  readonly onClose: () => void;
  readonly onTake: (invoices: readonly OverdueInvoice[]) => Promise<void>;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const [found, setFound] = useState<readonly OverdueInvoice[]>();
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !customer) return undefined;
    let live = true;
    const filter = JSON.stringify([
      { field: 'customer', op: 'eq', value: customer },
      { field: 'paymentStatus', op: 'in', value: ['overdue'] },
    ]);
    void api
      .request<{ data: readonly Record<string, unknown>[] }>({
        path: `documents/salesInvoice/records?filter=${encodeURIComponent(filter)}&sort=dueDate&limit=100`,
      })
      .then(({ data }) => {
        if (!live) return;
        setFound(
          data
            .filter((row) => row.status === 'approved')
            .map((row) => ({
              id: textOf(row.id),
              number: textOf(row.number),
              dueDate: textOf(row.dueDate).slice(0, 10),
              outstanding: Number(textOf(row.outstandingAmount) || '0'),
            })),
        );
      })
      .catch(() => {
        if (live) {
          setFound([]);
          setFailed(true);
        }
      });
    return () => {
      live = false;
    };
  }, [api, customer, open]);

  const free = (found ?? []).filter((item) => !taken.has(item.id));
  const picked = free.filter((item) => chosen.has(item.id));
  const money = (value: number) => formatAmount(String(value), i18n.language);
  const toggle = (id: string): void =>
    setChosen((held) => {
      const next = new Set(held);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const all = free.length > 0 && picked.length === free.length;

  async function take(): Promise<void> {
    setBusy(true);
    try {
      await onTake(picked);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <DocDialog
      open={open}
      onClose={onClose}
      size='lg'
      kind={t('accounting.dunningScreen.title')}
      title={t('accounting.dunningScreen.overdue.title')}
      note={t('accounting.dunningScreen.overdue.note', {
        count: picked.length,
      })}
      busy={busy}
      primary={{
        label: t('accounting.dunningScreen.overdue.take'),
        onSelect: () => void take(),
        disabled: picked.length === 0,
      }}
    >
      <div className='grid gap-3' data-slot='overdue-dialog'>
        <p className='text-sm text-muted-foreground'>
          {t('accounting.dunningScreen.overdue.of', { customer: customerName })}
        </p>
        {found === undefined ? <Skeleton className='h-32 w-full' /> : null}
        {failed ? (
          <Alert variant='destructive'>
            <CircleAlert />
            <AlertDescription>
              {t('accounting.dunningScreen.overdue.failed')}
            </AlertDescription>
          </Alert>
        ) : null}
        {found && !failed && found.length === 0 ? (
          <p
            data-slot='overdue-empty'
            className='rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground'
          >
            {t('accounting.dunningScreen.overdue.none')}
          </p>
        ) : null}
        {found && found.length > 0 ? (
          <ul className='grid gap-1.5' role='list'>
            <li className='flex items-center gap-3 px-3 text-xs text-muted-foreground'>
              <Checkbox
                aria-label={t('accounting.dunningScreen.overdue.all')}
                checked={all}
                disabled={free.length === 0}
                onCheckedChange={(next) =>
                  setChosen(
                    next ? new Set(free.map((item) => item.id)) : new Set(),
                  )
                }
              />
              <span className='min-w-0 flex-1'>
                {t('accounting.dunningScreen.overdue.invoice')}
              </span>
              <span className='w-28 text-right'>
                {t('accounting.dunningScreen.overdue.due')}
              </span>
              <span className='w-32 text-right'>
                {t('accounting.dunningScreen.overdue.owed')}
              </span>
            </li>
            {found.map((item) => {
              const held = taken.has(item.id);
              return (
                <li key={item.id}>
                  <label
                    className={cn(
                      'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm',
                      held && 'cursor-default opacity-60',
                    )}
                  >
                    <Checkbox
                      checked={held || chosen.has(item.id)}
                      disabled={held}
                      onCheckedChange={() => toggle(item.id)}
                    />
                    <span className='min-w-0 flex-1 font-medium break-words'>
                      {item.number}
                      {held ? (
                        <span className='ml-2 text-xs font-normal text-muted-foreground'>
                          {t('accounting.dunningScreen.overdue.alreadyIn')}
                        </span>
                      ) : null}
                    </span>
                    <span className='w-28 text-right tabular-nums'>
                      {dayText(item.dueDate)}
                    </span>
                    <span className='w-32 text-right tabular-nums'>
                      {money(item.outstanding)}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </DocDialog>
  );
}

/** Mounted only while open, so every opening reads the invoices again and starts with nothing ticked. */
export function OverdueDialog(
  props: Parameters<typeof OverdueDialogBody>[0],
): ReactElement | null {
  return props.open ? <OverdueDialogBody {...props} /> : null;
}
