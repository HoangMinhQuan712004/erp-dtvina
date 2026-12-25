import { freeOf } from '#components/pending-note';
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
import { Alert, AlertTitle } from '#components/ui/alert';
import { AMEND_PARAM } from '#hooks/use-amend-draft';
import { useOneRun } from '#hooks/use-one-run';
import { announceDataChange } from '#hooks/use-data-changes';
import { prefetchRemembered, useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { usePageLeave } from '../../../routing/route-leave-boundary.js';
import { today } from '../../accounting/invoices/draft.js';
import { PAYMENT_PATH } from '../config.js';
import { usePurchaseDefaults } from '../shared-hooks.js';
import { PayEditForm } from './edit-form.js';
import {
  amountOfRows,
  bodyOf,
  formOfDetail,
  missingOf,
  bankRefMissing,
  PAYMENT_ENTRY,
  plainNumber,
  sameForm,
  type PayForm,
  type PaymentDetail,
  type PayOpen,
} from './model.js';
import { emptyForm, usePayData } from './use-pay.js';

/** What the address asks the new payment to start with: `?supplier=`, `?invoice=`, `?order=` or `?amend=`. */
interface Preset {
  readonly supplier: string;
  readonly invoice: string;
  readonly order: string;
  readonly amend: string;
}

/** A first filling of the lines once the supplier's debts are known. */
function filled(
  form: PayForm,
  open: PayOpen,
  preset: { readonly invoice?: string; readonly order?: string },
): PayForm {
  const bank = open.sources.find((one) => one.id !== 'cash');
  const source = form.source || bank?.id || 'cash';
  const order = open.orders.find((one) => one.id === preset.order);
  const invoice = open.invoices.find((one) => one.id === preset.invoice);
  let next: PayForm;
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
      invoices: {
        [invoice.id]: plainNumber(freeOf(invoice.outstanding, invoice)),
      },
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
  // What the supplier owes for returns is suggested off the invoices, as long as something is still left to pay.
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

function CreateHead(): ReactElement {
  const { t } = useTranslation();
  const controls = useDrawerHeadControls();
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <HeadTile icon={Banknote} tone='green' size={40} />
      <h2 className='min-w-0 flex-1 font-heading text-xl font-semibold break-words'>
        {t('purchasingPay.newTitle')}
      </h2>
      {controls?.end}
    </header>
  );
}

export default function PaymentCreatePage(): ReactElement {
  const [params] = useSearchParams();
  const preset: Preset = {
    supplier: params.get('supplier') ?? '',
    invoice: params.get('invoice') ?? '',
    order: params.get('order') ?? '',
    amend: params.get(AMEND_PARAM) ?? '',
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
    for (const name of ['supplier', 'invoice', 'order', AMEND_PARAM])
      kept.delete(name);
    return kept.size ? `?${kept}` : '';
  });
  const { companyCurrency } = usePurchaseDefaults();
  const short = useFeatureOff('fullEntry');
  const submission = useSubmission();
  const rootRef = useRef<HTMLFieldSetElement>(null);

  // The source of an address that names one: its supplier.
  const from = preset.invoice
    ? `documents/purchaseInvoice/records/${encodeURIComponent(preset.invoice)}`
    : `documents/purchaseOrder/records/${encodeURIComponent(preset.order)}`;
  const origin = useListData<{ data: { supplier?: string } }>(from, {
    active: Boolean(preset.invoice || preset.order),
  });
  const amended = useListData<{ data: PaymentDetail }>(
    `purchasing/payments/${encodeURIComponent(preset.amend)}`,
    { active: Boolean(preset.amend) },
  );

  const [form, setForm] = useState<PayForm>(() => ({
    ...emptyForm(today()),
    supplier: preset.supplier,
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
    onFill: (next) => {
      setForm(next);
      if (sameForm(form, base)) setBase(next);
    },
  });

  const originSupplier = origin.data?.data.supplier;
  if (originSupplier && !form.supplier && ready !== 'origin') {
    setReady('origin');
    setForm({ ...form, supplier: originSupplier });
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
    form.supplier &&
    ready !== form.supplier &&
    !Object.keys(form.invoices).length &&
    !Object.keys(form.orders).length
  ) {
    setReady(form.supplier);
    const next = filled(form, data.open, preset);
    setForm(next);
    setBase(next);
  }

  const dirty = !sameForm(form, base);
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

  const cashLoses =
    form.source === 'cash' && Boolean(data.preview?.cashWarning);

  const submit = (draft: boolean): Promise<void> => once.run(() => make(draft));

  async function make(draft: boolean): Promise<void> {
    if (busy) return;
    setFailure(undefined);
    savedRef.current = false;
    const missing: string[] = [
      ...missingOf(form, data.currency !== data.sourceCurrency),
      ...(!draft && bankRefMissing(form) ? ['referenceNo'] : []),
    ];
    setProblems(
      Object.fromEntries(
        missing.map((name) => [name, t(`purchasingPay.required.${name}`)]),
      ),
    );
    if (missing.length) {
      // The cursor goes to the first field still to fill, which its error frames in red.
      focusDocField(missing[0] ?? '', () => {});
      return;
    }
    const json = bodyOf(form, {
      draft,
      confirmCash: !draft && cashLoses,
      ...(preset.amend ? { amendedFrom: preset.amend } : {}),
      companyCurrency,
      foreign: data.foreign,
      debts: data.open?.invoices,
    });
    const path = 'purchasing/pay';
    setSaving(true);
    let made: { id: string; number?: string | null } | undefined;
    try {
      made = await submission.run({ path, body: json }, (key, signal) =>
        api
          .request<{ data: { id: string; number?: string | null } }>({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then((answer) => answer.data),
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
              defaultValue: t('purchasingScreens.createFailed'),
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
    // The record is read before it is shown, so its drawer opens filled.
    await prefetchRemembered(
      api,
      `purchasing/payments/${encodeURIComponent(made.id)}`,
      new AbortController().signal,
    );
    toaster.show({
      type: 'success',
      title: t('purchasingScreens.created', { number: made.number ?? '' }),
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
      title={t('purchasingPay.newTitle')}
      bare
      expandable
      resizeKey='purchasing.payments'
      // The short form is as wide as the other short forms.
      className={short ? DRAWER_WIDTH.shortLines : DRAWER_WIDTH.invoice}
    >
      <div
        className='@container/overlay flex min-h-full flex-col'
        data-slot='payment-create-drawer'
      >
        {leave.dialog}
        <CreateHead />
        {failure ? (
          <div className='px-3 pt-3 @min-[40rem]/overlay:px-6'>
            <Alert variant='destructive'>
              <CircleAlert />
              <AlertTitle>{failure}</AlertTitle>
            </Alert>
          </div>
        ) : null}
        {/* `contents`: a fieldset gives its children no height to fill, so the form is a child of the column itself. */}
        <fieldset ref={rootRef} disabled={busy} className='contents'>
          <PayEditForm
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
              busy,
              onSave: () => void submit(true),
              onDiscard: () => {
                setForm(base);
                setProblems({});
                setFailure(undefined);
              },
              send: {
                label: t(
                  cashLoses
                    ? 'purchasingPay.payCashAnyway'
                    : 'purchasingPay.confirm',
                ),
                weak: cashLoses,
                onSelect: () => void submit(false),
              },
            }}
          />
        </fieldset>
      </div>
    </RouteDrawer>
  );
}
