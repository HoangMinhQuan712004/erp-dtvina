import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Banknote, CircleAlert, Send } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { HeadTile } from '#components/head-tile';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { AMEND_PARAM } from '#hooks/use-amend-draft';
import { announceDataChange } from '#hooks/use-data-changes';
import { prefetchRemembered, useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { usePageLeave } from '../../../routing/route-leave-boundary.js';
import { today } from '../../accounting/invoices/draft.js';
import { PAYMENT_PATH } from './paths.js';
import { useSalesDefaults } from '../selling/defaults.js';
import { PayFields } from './fields.js';
import {
  amountOfRows,
  bodyOf,
  creditsOf,
  offsetPairs,
  refundBodyOf,
  formOfDetail,
  missingOf,
  PAYMENT_ENTRY,
  plainNumber,
  toNumber,
  type PayForm,
  type PaymentDetail,
  type PayOpen,
} from './model.js';
import { emptyForm, usePayData } from './use-pay.js';

/** What the address asks the new payment to start with: `?customer=`, `?invoice=`, `?order=` or `?amend=`. */
interface Preset {
  readonly customer: string;
  readonly invoice: string;
  readonly order: string;
  readonly amend: string;
  /** `?refund=1`: pay the customer back for returned goods. */
  readonly refund: boolean;
}

/** A first filling of the lines once the customer's debts are known. */
function filled(
  form: PayForm,
  open: PayOpen,
  preset: {
    readonly invoice?: string;
    readonly order?: string;
    readonly refund?: boolean;
  },
): PayForm {
  const bank = open.sources.find((one) => one.id !== 'cash');
  const source = form.source || bank?.id || 'cash';
  const order = open.orders.find((one) => one.id === preset.order);
  const invoice = open.invoices.find((one) => one.id === preset.invoice);
  let next: PayForm;
  if (preset.refund) {
    const currency = open.credits[0]?.currency ?? open.currencies[0] ?? '';
    const credits = Object.fromEntries(
      open.credits
        .filter((one) => one.currency === currency)
        .map((one) => [one.invoiceId, plainNumber(one.amount)]),
    );
    next = {
      ...form,
      source: form.source || 'cash',
      currency,
      mode: 'refund',
      invoices: {},
      orders: {},
      credits,
    };
    return { ...next, amount: amountOfRows(next) };
  }
  if (order)
    next = {
      ...form,
      source,
      mode: 'orders',
      currency: order.currency,
      invoices: {},
      orders: {
        [order.id]: plainNumber(order.advance?.amount ?? order.left),
      },
    };
  else if (invoice)
    next = {
      ...form,
      source,
      mode: 'invoices',
      currency: invoice.currency,
      invoices: { [invoice.id]: plainNumber(invoice.outstanding) },
      orders: {},
    };
  else {
    const currency = open.currencies[0] ?? '';
    const mine = new Set(
      open.invoices
        .filter((one) => one.currency === currency)
        .map((one) => one.id),
    );
    next = {
      ...form,
      source,
      currency,
      mode: !open.invoices.length && open.orders.length ? 'orders' : 'invoices',
      invoices: Object.fromEntries(
        open.suggestion
          .filter((one) => mine.has(one.id))
          .map((one) => [one.id, plainNumber(one.amount)]),
      ),
      orders: {},
    };
  }
  // What the customer owes for returns is suggested off the invoices, as long as something is still left to pay.
  let room = Object.values(next.invoices).reduce(
    (sum, value) => sum + Number(value || 0),
    0,
  );
  const credits: Record<string, string> = {};
  for (const one of open.credits)
    if (one.currency === next.currency && one.amount < room) {
      credits[one.invoiceId] = plainNumber(one.amount);
      room -= one.amount;
    }
  next = { ...next, credits };
  // The rate is not known yet for a foreign bank; the amount follows once it is.
  return { ...next, amount: amountOfRows(next) };
}

function CreateHead({
  label,
  refund,
  weak,
  busy,
  onConfirm,
}: {
  readonly label: string;
  readonly refund: boolean;
  /** Cash that loses the deduction: the button is not the recommended one. */
  readonly weak: boolean;
  readonly busy: boolean;
  readonly onConfirm: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const controls = useDrawerHeadControls();
  return (
    <header className='sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <HeadTile icon={Banknote} tone='green' size={40} />
      <div className='min-w-0 flex-1'>
        <p className='text-xs text-muted-foreground'>
          {t('salesCollect.eyebrow')}
        </p>
        <h2 className='font-heading text-xl font-semibold break-words'>
          {t(refund ? 'salesCollect.refundTitle' : 'salesCollect.newTitle')}
        </h2>
      </div>
      <Button
        type='button'
        variant={weak ? 'outline' : 'default'}
        className='order-last w-full pointer-coarse:min-h-11 sm:order-none sm:w-auto'
        disabled={busy}
        onClick={onConfirm}
      >
        <Send aria-hidden className='size-4' />
        {label}
      </Button>
      {controls?.end}
    </header>
  );
}

export default function PaymentCreatePage(): ReactElement {
  const [params] = useSearchParams();
  const preset: Preset = {
    customer: params.get('customer') ?? '',
    invoice: params.get('invoice') ?? '',
    order: params.get('order') ?? '',
    amend: params.get(AMEND_PARAM) ?? '',
    refund: params.get('refund') === '1',
  };
  return <CreateDrawer preset={preset} />;
}

function CreateDrawer({ preset }: { readonly preset: Preset }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [search] = useState(() => {
    const kept = new URLSearchParams(params);
    for (const name of ['customer', 'invoice', 'order', 'refund', AMEND_PARAM])
      kept.delete(name);
    return kept.size ? `?${kept}` : '';
  });
  const { companyCurrency } = useSalesDefaults();
  const submission = useSubmission();
  const rootRef = useRef<HTMLFieldSetElement>(null);

  // The source of an address that names one: its customer.
  const from = preset.invoice
    ? `documents/salesInvoice/records/${encodeURIComponent(preset.invoice)}`
    : `documents/salesOrder/records/${encodeURIComponent(preset.order)}`;
  const origin = useListData<{ data: { customer?: string } }>(from, {
    active: Boolean(preset.invoice || preset.order),
  });
  const amended = useListData<{ data: PaymentDetail }>(
    `sales/receipts/${encodeURIComponent(preset.amend)}`,
    { active: Boolean(preset.amend) },
  );

  const [form, setForm] = useState<PayForm>(() => ({
    ...emptyForm(today()),
    customer: preset.customer,
  }));
  // The form as the screen filled it: what "Bỏ thay đổi" returns to and leaving compares against.
  const [base, setBase] = useState<PayForm>(form);
  const [ready, setReady] = useState('');
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const savedRef = useRef(false);

  const data = usePayData(form, setForm, {
    companyCurrency,
    active: true,
    onFill: (next) => {
      setForm(next);
      if (JSON.stringify(form) === JSON.stringify(base)) setBase(next);
    },
  });

  const originCustomer = origin.data?.data.customer;
  if (originCustomer && !form.customer && ready !== 'origin') {
    setReady('origin');
    setForm({ ...form, customer: originCustomer });
  }
  const source = amended.data?.data;
  if (source && ready !== `amend:${source.id}`) {
    setReady(`amend:${source.id}`);
    const kept = { ...formOfDetail(source, companyCurrency), date: today() };
    setForm(kept);
    setBase(kept);
  }
  if (
    !preset.amend &&
    data.open &&
    form.customer &&
    ready !== form.customer &&
    !Object.keys(form.invoices).length &&
    !Object.keys(form.orders).length &&
    !Object.keys(form.credits).length
  ) {
    setReady(form.customer);
    const next = filled(form, data.open, preset);
    setForm(next);
    setBase(next);
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(base);
  const edited = dirty ? 1 : 0;
  const submitRef = useRef<(draft: boolean) => Promise<void>>(
    async () => undefined,
  );
  const leave = usePageLeave(dirty && !busy, busy, () => setForm(base), {
    save: async () => {
      await submitRef.current(true);
      return savedRef.current;
    },
    summary: t('doc.leave.title', { count: edited }),
  });

  async function submit(draft: boolean): Promise<void> {
    if (busy) return;
    setFailure(undefined);
    savedRef.current = false;
    // Returns that cancel the invoices exactly take no money: no receipt, a credit note of the books (ERPNext, Payment Reconciliation).
    const offset =
      form.mode === 'invoices' &&
      toNumber(form.amount) <= 0 &&
      creditsOf(form).length > 0 &&
      Object.keys(form.invoices).length > 0;
    const missing = offset
      ? missingOf({ ...form, amount: '1' }, false).filter(
          (name) => name === 'customer' || name === 'date',
        )
      : missingOf(form, data.currency !== data.sourceCurrency).filter(
          (name) =>
            form.mode !== 'refund' ||
            name !== 'amount' ||
            !Object.keys(form.credits).length,
        );
    setProblems(
      Object.fromEntries(
        missing.map((name) => [name, t(`salesCollect.required.${name}`)]),
      ),
    );
    if (missing.length) return;
    const refund = form.mode === 'refund';
    const json = offset
      ? {
          customer: form.customer,
          date: form.date,
          pairs: offsetPairs(form),
        }
      : refund
        ? refundBodyOf(form, {
            draft,
            companyCurrency,
            foreign: data.foreign,
          })
        : bodyOf(form, {
            draft,
            ...(preset.amend ? { amendedFrom: preset.amend } : {}),
            companyCurrency,
            foreign: data.foreign,
          });
    const path = offset
      ? 'sales/collect/offset'
      : refund
        ? 'sales/collect/refund'
        : 'sales/collect';
    setBusy(true);
    let made:
      | {
          id: string;
          number?: string | null;
          notes?: { id: string }[] | undefined;
        }
      | undefined;
    try {
      made = await submission.run({ path, body: json }, (key, signal) =>
        api
          .request<{ data: Record<string, unknown> }>({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then((answer) => ({
            id: typeof answer.data.id === 'string' ? answer.data.id : '',
            number: (answer.data.number as string | null | undefined) ?? null,
            notes: answer.data.notes as { id: string }[] | undefined,
          })),
      );
    } catch (error) {
      settleSubmission(submission, error);
      const found = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
      } | null;
      setFailure(
        isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t(`docs.errors.${found?.reason ?? ''}`, {
              ...found?.metadata,
              defaultValue: t('salesCollect.screens.createFailed'),
            }),
      );
      setBusy(false);
      return;
    }
    setBusy(false);
    if (!made) return;
    announceDataChange({ scopes: [`documents/${PAYMENT_ENTRY}`] });
    savedRef.current = true;
    leave.allow();
    if (offset) {
      toaster.show({
        type: 'success',
        title: t('salesCollect.screens.offsetDone'),
      });
      await navigate({ pathname: PAYMENT_PATH, search }, { replace: true });
      return;
    }
    // The record is read before it is shown, so its drawer opens filled.
    await prefetchRemembered(
      api,
      `sales/receipts/${encodeURIComponent(made.id)}`,
      new AbortController().signal,
    );
    toaster.show({
      type: 'success',
      title: t('salesCollect.screens.created', { number: made.number ?? '' }),
    });
    await navigate(
      { pathname: `${PAYMENT_PATH}/${encodeURIComponent(made.id)}`, search },
      { replace: true, state: location.state as unknown },
    );
  }
  useEffect(() => {
    submitRef.current = submit;
  });

  return (
    <RouteDrawer
      title={t('salesCollect.newTitle')}
      bare
      expandable
      resizeKey='sales.receipts'
      className={DRAWER_WIDTH.invoice}
    >
      <div
        className='@container/overlay flex min-h-full flex-col'
        data-slot='payment-create-drawer'
      >
        {leave.dialog}
        <CreateHead
          refund={form.mode === 'refund'}
          label={t(
            form.mode === 'refund'
              ? 'salesCollect.confirmRefund'
              : toNumber(form.amount) <= 0 && creditsOf(form).length
                ? 'salesCollect.confirmOffset'
                : 'salesCollect.confirm',
          )}
          weak={false}
          busy={busy}
          onConfirm={() => void submit(false)}
        />
        {failure ? (
          <div className='px-3 pt-3 @min-[40rem]/overlay:px-6'>
            <Alert variant='destructive'>
              <CircleAlert />
              <AlertTitle>{failure}</AlertTitle>
            </Alert>
          </div>
        ) : null}
        <fieldset
          ref={rootRef}
          disabled={busy}
          className='@container/overlay flex min-h-0 min-w-0 flex-1 flex-col'
        >
          <PayFields
            standalone
            form={form}
            data={data}
            onChange={(next) => {
              setForm(next);
              setProblems({});
            }}
            companyCurrency={companyCurrency}
            problems={problems}
            errors={Object.entries(problems).map(([field, label]) => ({
              field,
              label,
            }))}
            idPrefix='pay-new'
            bar={{
              edited,
              busy,
              onSave: () => void submit(true),
              onDiscard: () => {
                setForm(base);
                setProblems({});
                setFailure(undefined);
              },
            }}
          />
        </fieldset>
      </div>
    </RouteDrawer>
  );
}
