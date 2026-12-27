import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Banknote, CircleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { focusDocField } from '#components/document-form/focus-field';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { HeadTile } from '#components/head-tile';
import { RouteDrawer } from '#components/route-drawer';
import { useFeatureOff } from '#lib/features';
import { Alert, AlertTitle } from '#components/ui/alert';
import { AMEND_PARAM } from '#hooks/use-amend-draft';
import { useAfterPaint } from '#hooks/use-after-paint';
import { useOneRun } from '#hooks/use-one-run';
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
  bodyOf,
  creditsOf,
  offsetPairs,
  refundBodyOf,
  formOfDetail,
  missingOf,
  bankRefMissing,
  PAYMENT_ENTRY,
  toNumber,
  type PayForm,
  type PaymentDetail,
} from './model.js';
import { filled } from './fill.js';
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

function CreateHead({ refund }: { readonly refund: boolean }): ReactElement {
  const { t } = useTranslation();
  const controls = useDrawerHeadControls();
  // A project of short forms names the screen once, as its other documents do (mb-moi-thu-tien).
  const short = useFeatureOff('fullEntry');
  return (
    <header className='sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <HeadTile icon={Banknote} tone={short ? 'amber' : 'green'} size={40} />
      <div className='min-w-0 flex-1'>
        {short ? null : (
          <p className='text-xs text-muted-foreground'>
            {t('salesCollect.eyebrow')}
          </p>
        )}
        <h2 className='font-heading text-xl font-semibold break-words'>
          {t(
            short
              ? 'salesShort.receiptTitle'
              : refund
                ? 'salesCollect.refundTitle'
                : 'salesCollect.newTitle',
          )}
        </h2>
      </div>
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
  // Worked out once, when the drawer opens.
  // eslint-disable-next-line react/hook-use-state
  const [search] = useState(() => {
    const kept = new URLSearchParams(params);
    for (const name of ['customer', 'invoice', 'order', 'refund', AMEND_PARAM])
      kept.delete(name);
    return kept.size ? `?${kept}` : '';
  });
  const { companyCurrency } = useSalesDefaults();
  const short = useFeatureOff('fullEntry');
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
    // Paying back with nobody named: the list is of who is owed for returns.
    ...(preset.refund && !preset.customer && !preset.invoice
      ? { mode: 'refund' as const }
      : {}),
  }));
  // The form as the screen filled it: what "Bỏ thay đổi" returns to and leaving compares against.
  const [base, setBase] = useState<PayForm>(form);
  const [ready, setReady] = useState('');
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [saving, setSaving] = useState(false);
  const once = useOneRun();
  const busy = saving || once.running;
  const savedRef = useRef(false);

  const data = usePayData(form, setForm, {
    companyCurrency,
    active: true,
    // A cancelled payment being amended keeps its own invoices.
    ...(preset.amend ? {} : { pinned: preset.invoice ? [preset.invoice] : [] }),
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
    data.fresh &&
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
    if (
      preset.invoice &&
      !preset.order &&
      !preset.refund &&
      !data.open.invoices.some((one) => one.id === preset.invoice)
    )
      toaster.show({
        type: 'info',
        title: t('salesCollect.screens.invoicePaid'),
      });
  }

  // Returns that cover the ticked invoices: no money comes in.
  const noMoney =
    form.mode !== 'refund' &&
    toNumber(form.amount) <= 0 &&
    creditsOf(form).length > 0;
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

  const submit = (draft: boolean): Promise<void> => once.run(() => make(draft));

  async function make(draft: boolean): Promise<void> {
    if (busy) return;
    setFailure(undefined);
    savedRef.current = false;
    // Returns that cancel the invoices exactly take no money: no receipt, a credit note of the books (ERPNext, Payment Reconciliation).
    const offset =
      form.mode !== 'refund' &&
      toNumber(form.amount) <= 0 &&
      creditsOf(form).length > 0 &&
      Object.keys(form.invoices).length > 0;
    const needed: string[] = offset
      ? missingOf({ ...form, amount: '1' }, false).filter(
          (name) => name === 'customer' || name === 'date',
        )
      : missingOf(form, data.currency !== data.sourceCurrency).filter(
          (name) =>
            form.mode !== 'refund' ||
            name !== 'amount' ||
            !Object.keys(form.credits).length,
        );
    const missing =
      !draft && !offset && bankRefMissing(form)
        ? [...needed, 'referenceNo']
        : needed;
    setProblems(
      Object.fromEntries(
        missing.map((name) => [name, t(`salesCollect.required.${name}`)]),
      ),
    );
    if (missing.length) {
      // The cursor goes to the first field still to fill, which its error frames in red.
      focusDocField(missing[0] ?? '', () => {});
      return;
    }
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
    setSaving(true);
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
      setSaving(false);
      return;
    }
    setSaving(false);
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

  // The panel and its head first, the body in the frame after (.agents/rules/performance.md).
  const painted = useAfterPaint();
  return (
    <RouteDrawer
      title={t('salesCollect.newTitle')}
      bare
      expandable
      resizeKey='sales.receipts'
      // The short form is as wide as the other documents' (mb-moi-thu-tien).
      className={short ? DRAWER_WIDTH.shortLines : DRAWER_WIDTH.invoice}
    >
      <div
        className='@container/overlay flex min-h-full flex-col'
        data-slot='payment-create-drawer'
      >
        {leave.dialog}
        <CreateHead refund={form.mode === 'refund'} />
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
          {painted ? (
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
                send: {
                  label: t(
                    form.mode === 'refund'
                      ? 'salesCollect.confirmRefund'
                      : noMoney
                        ? 'salesCollect.confirmOffset'
                        : 'salesCollect.confirm',
                  ),
                  onSelect: () => void submit(false),
                  only: noMoney,
                },
                onDiscard: () => {
                  setForm(base);
                  setProblems({});
                  setFailure(undefined);
                },
              }}
            />
          ) : null}
        </fieldset>
      </div>
    </RouteDrawer>
  );
}
