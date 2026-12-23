import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useState, type ReactElement } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { operationKey } from '#lib/server-clock';
import { DocDialog } from '#components/document-form';
import { Checkbox } from '#components/ui/checkbox';
import { Label } from '#components/ui/label';

import { referenceOf, REQUEST_PATH, requestModule } from './model.js';

/** A payment schedule row the invoice may still ask for (`GET accounting/paymentRequests/availableSchedules`). */
export interface AvailableSchedule {
  readonly id: string;
  readonly paymentTerm: string | null;
  readonly dueDate: string | null;
  readonly paymentAmount: number;
  readonly currency: string | null;
}

interface Available {
  readonly items: readonly AvailableSchedule[];
  readonly askWhich: boolean;
  readonly saveAsDraft: boolean;
}

/** The rows the person ticked, or nothing: the dialog asks again until at least one is ticked. */
export const ticked = (
  items: readonly AvailableSchedule[],
  off: ReadonlySet<string>,
): string[] => items.filter((item) => !off.has(item.id)).map((item) => item.id);

/** Where the person goes without a saved request: the add form, with the invoice (and the rows) chosen. */
export const newRequestTo = (
  type: string,
  id: string,
  schedules: readonly string[],
  module: 'purchasing' | 'accounting' = 'accounting',
): string =>
  `/${module}${REQUEST_PATH}/new?fromInvoice=${type}:${encodeURIComponent(id)}${
    schedules.length
      ? `&schedules=${encodeURIComponent(schedules.join(','))}`
      : ''
  }`;

/**
 * "Yêu cầu thanh toán" of an invoice (transaction.js `make_payment_request_with_schedule` and `make_payment_request`):
 * - asks which payment schedule rows to request when the invoice has rows nobody has asked for and the setting
 *   `fetch_payment_schedule_in_payment_request` is on (every row starts ticked);
 * - then, with `create_pr_in_draft_status` on, the request is saved as a draft at once and its record opens; with it off, the add form
 *   opens with the values filled and nothing saved (`make_payment_request` inserts only when the setting is on).
 * The settings come with the rows, so a person who may only make requests needs no right to read the settings.
 */
export function usePaymentRequestFlow(
  type: string,
  id: string,
): { readonly start: () => void; readonly dialog: ReactElement | null } {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const toaster = useToaster();
  const module = requestModule(useLocation().pathname);
  const [choose, setChoose] = useState<Available | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const failed = useCallback(
    (error: unknown): string => {
      const reason = (error as { reason?: string } | null)?.reason;
      return t(`docs.errors.${reason}`, {
        defaultValue: t('accounting.paymentRequestSchedule.failed'),
      });
    },
    [t],
  );

  const proceed = useCallback(
    async (saveAsDraft: boolean, schedules: readonly string[]) => {
      if (!saveAsDraft) {
        await navigate(newRequestTo(type, id, schedules, module));
        return;
      }
      const { data } = await api.request<{ data: { id: string } }>({
        path: `${module}/paymentRequests/fromInvoice`,
        method: 'POST',
        json: {
          ...referenceOf(module, type),
          referenceName: id,
          ...(schedules.length ? { schedules } : {}),
        },
        headers: { 'Idempotency-Key': operationKey() },
      });
      await navigate(
        `/${module}${REQUEST_PATH}/${encodeURIComponent(data.id)}`,
      );
    },
    [api, id, module, navigate, type],
  );

  const start = useCallback(() => {
    void (async () => {
      try {
        const { data } = await api.request<{ data: Available }>({
          path: `${module}/paymentRequests/availableSchedules`,
          query: { ...referenceOf(module, type), referenceName: id },
        });
        if (data.items.length && data.askWhich) {
          setOff(new Set());
          setProblem(null);
          setChoose(data);
          return;
        }
        await proceed(data.saveAsDraft, []);
      } catch (error) {
        toaster.show({ type: 'error', title: failed(error) });
      }
    })();
  }, [api, failed, id, module, proceed, toaster, type]);

  async function confirm(): Promise<void> {
    if (!choose) return;
    const picked = ticked(choose.items, off);
    if (!picked.length) {
      setProblem(t('accounting.paymentRequestSchedule.pickOne'));
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await proceed(choose.saveAsDraft, picked);
      setChoose(null);
    } catch (error) {
      setProblem(failed(error));
    } finally {
      setBusy(false);
    }
  }

  const dialog = choose ? (
    <DocDialog
      open
      onClose={() => setChoose(null)}
      size='sm'
      busy={busy}
      kind={t('accounting.paymentRequestSchedule.kind')}
      title={t('accounting.paymentRequestSchedule.title')}
      primary={{
        label: t('accounting.paymentRequestSchedule.confirm'),
        disabled: busy,
        onSelect: () => void confirm(),
      }}
    >
      <div
        className='grid gap-3 p-4 sm:px-(--overlay-pad)'
        data-slot='payment-request-schedules'
      >
        <ul className='grid gap-2'>
          {choose.items.map((item) => (
            <li key={item.id}>
              <Label
                htmlFor={`payment-schedule-${item.id}`}
                className='flex min-h-11 items-center gap-3 rounded-md border px-3 py-2 font-normal'
              >
                <Checkbox
                  id={`payment-schedule-${item.id}`}
                  checked={!off.has(item.id)}
                  onCheckedChange={(on) =>
                    setOff((held) => {
                      const next = new Set(held);
                      if (on) next.delete(item.id);
                      else next.add(item.id);
                      return next;
                    })
                  }
                />
                <span className='min-w-0 flex-1'>
                  <span className='block truncate font-medium'>
                    {item.paymentTerm ??
                      t('accounting.paymentRequestSchedule.noTerm')}
                  </span>
                  <span className='block text-xs text-muted-foreground'>
                    {item.dueDate ? dayText(item.dueDate) : ''}
                  </span>
                </span>
                <span className='tabular-nums'>
                  {amountText(item.paymentAmount, i18n.language)}
                </span>
              </Label>
            </li>
          ))}
        </ul>
        {problem ? (
          <p role='alert' className='text-sm text-destructive'>
            {problem}
          </p>
        ) : null}
      </div>
    </DocDialog>
  ) : null;
  return { start, dialog };
}

/** `2026-11-30` as `30/11/2026`. */
const dayText = (value: string): string => {
  const [year, month, day] = value.slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
};
const amountText = (value: number, language: string): string =>
  new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(value);
