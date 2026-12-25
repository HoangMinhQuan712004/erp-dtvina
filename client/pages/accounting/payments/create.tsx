import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { HeadTile } from '#components/head-tile';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { AmendNote } from '#components/amend-note';
import { AMEND_PARAM, useAmendDraft } from '#hooks/use-amend-draft';
import { useOneRun } from '#hooks/use-one-run';
import { announceDataChange } from '#hooks/use-data-changes';
import { useFeatureOff } from '#lib/features';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { refusalData } from '#lib/refusal-metadata';
import { usePageLeave } from '../../../routing/route-leave-boundary.js';
import { focusFirstInvalid, useFormProblems } from '../../catalogs/errors.js';
import {
  createBody,
  draftOf,
  problemsOf,
  untouchedProblems,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { today } from '../invoices/draft.js';
import { usePaymentSettings } from './engine.js';
import { editedCells } from './allocation.js';
import { PaymentFields } from './form.js';
import { overAllocated } from './allocation.js';
import { SALES_RECEIPTS, usePaymentsBase } from './base.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { plain } from './calc.js';
import { checkConfig, PAYMENT_ICON, PAYMENT_TYPE } from './kinds.js';
import {
  parseFromInvoice,
  serverPrefillPath,
  usePrefill,
  useServerPrefill,
} from './prefill.js';

interface Created {
  readonly id: string;
  readonly number?: string;
}

function CreateHead({
  eyebrow,
  title,
}: {
  readonly eyebrow: string;
  readonly title: string;
}): ReactElement {
  const controls = useDrawerHeadControls();
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <HeadTile icon={PAYMENT_ICON} tone='green' size={40} />
      <div className='min-w-0 flex-1'>
        <p className='text-xs text-muted-foreground'>{eyebrow}</p>
        <h2 className='font-heading text-xl font-semibold break-words'>
          {title}
        </h2>
      </div>
      {controls?.end}
    </header>
  );
}

/** The add form of a payment entry, a blank one or one started from an invoice (`?fromInvoice=salesInvoice:<id>`). */
function CreateForm({
  description,
}: {
  readonly description: DocumentTypeDescription | undefined;
}): ReactElement {
  const listPath = usePaymentsBase();
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [search] = useState(() => {
    const kept = new URLSearchParams(params);
    kept.delete('fromInvoice');
    kept.delete(AMEND_PARAM);
    kept.delete('fromDunning');
    kept.delete('fromRequest');
    kept.delete('party');
    return kept.size ? `?${kept}` : '';
  });
  const from = parseFromInvoice(params.get('fromInvoice'));
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const { settings, company, ready } = usePaymentSettings();
  const booksOff = useFeatureOff('accounting');
  const prefill = usePrefill({ from, description, settings, company, ready });
  // From a dunning or a payment request the server makes the values and rows (get_payment_entry, make_payment_entry).
  const serverPath = serverPrefillPath(params);
  const seeded = useServerPrefill({
    path: serverPath,
    description,
    settings,
    company,
    ready,
  });
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [typed, setTyped] = useState<CatalogDraft>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [saving, setSaving] = useState(false);
  const once = useOneRun();
  const busy = saving || once.running;
  const savedRef = useRef(false);

  const fresh = description
    ? draftOf(description, undefined, {
        postingDate: today(),
        paymentType: 'receive',
        partyType: 'customer',
        // From the box of an order over the credit limit (Bán hàng): the customer to collect from.
        ...(params.get('party') ? { party: params.get('party') ?? '' } : {}),
        // With Kế toán off nobody picks an account: the money goes to the cash box until a source is chosen (`paymentSource`).
        ...(booksOff
          ? { paymentSource: 'cash' }
          : {
              paidFrom: company.defaultReceivableAccount ?? '',
              paidTo: company.defaultBankAccount ?? '',
            }),
      })
    : undefined;
  // Sửa đổi: the form opens on the copy of the cancelled payment and saves nothing until it is saved (form.js amend_doc).
  const amend = useAmendDraft(PAYMENT_TYPE);
  const amended =
    description && amend.draft
      ? draftOf(description, amend.draft.record)
      : undefined;
  const initial = amend.id
    ? amended
    : from
      ? prefill.draft
      : serverPath
        ? seeded.draft
        : fresh;
  const draft = typed ?? initial;

  function edit(next: CatalogDraft): void {
    setTyped(next);
    setProblems((held) =>
      draft ? untouchedProblems(held, draft, next) : held,
    );
  }

  const edited = draft && initial ? editedCells(initial, draft) : 0;
  const dirty = typed !== undefined && edited > 0;
  const submitRef = useRef<() => Promise<void>>(async () => undefined);
  // The question of luồng 8: "Còn N ô chưa lưu" with save and leave, discard and stay. A refused save keeps the person here,
  // where the strip says what was refused.
  const leave = usePageLeave(dirty && !busy, busy, () => setTyped(undefined), {
    save: async () => {
      await submitRef.current();
      return savedRef.current;
    },
    summary: t('doc.leave.title', { count: edited }),
  });

  const submit = (): Promise<void> => once.run(make);

  async function make(): Promise<void> {
    if (!description || !draft || busy) return;
    setFailure(undefined);
    savedRef.current = false;
    const found = problemsText.local(
      problemsOf(description, draft, (field) => t(field.title), checkConfig()),
    );
    // A row never takes more than its document owes (the server reads the amount again when it saves).
    (draft.lines.references ?? []).forEach((row, index) => {
      const limit = overAllocated(row);
      if (limit !== undefined)
        found[`lines.references.${index}.allocatedAmount`] = t(
          'accountingPayment.references.over',
          { amount: formatAmount(plain(limit), i18n.language) },
        );
    });
    setProblems(found);
    if (Object.keys(found).length) {
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    const path = `documents/${PAYMENT_TYPE}/records`;
    const made = createBody(description, draft);
    const body = amend.draft ? { ...made, amendedFrom: amend.draft.id } : made;
    setSaving(true);
    let created: Created | undefined;
    try {
      created = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: Created }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      const fields = problemsText.server(error, draft);
      setProblems(fields);
      if (!Object.keys(fields).length)
        setFailure(
          isPendingSubmission(error)
            ? t(PENDING_SUBMISSION_MESSAGE)
            : t(`docs.errors.${reason}`, { ...refusalData(error),
                defaultValue: t('accountingPayment.createFailed'),
              }),
        );
      setSaving(false);
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setSaving(false);
    if (!created) return;
    announceDataChange({ scopes: [`documents/${PAYMENT_TYPE}`] });
    savedRef.current = true;
    leave.allow();
    toaster.show({
      type: 'success',
      title: t('accountingPayment.created', { number: created.number ?? '' }),
    });
    await navigate(
      { pathname: `${listPath}/${encodeURIComponent(created.id)}`, search },
      { replace: true },
    );
  }

  useEffect(() => {
    submitRef.current = submit;
  });

  // No `<form>` (the overlay would count it as unsaved after saving); Ctrl+Enter saves.
  function onKeyDown(event: KeyboardEvent): void {
    if (
      event.key !== 'Enter' ||
      event.defaultPrevented ||
      !(event.ctrlKey || event.metaKey)
    )
      return;
    event.preventDefault();
    void submit();
  }

  const receipts = listPath === SALES_RECEIPTS;
  const title = t(
    receipts
      ? 'sales.payment.newTitle'
      : from || serverPath
        ? draft?.values.paymentType === 'pay'
          ? 'accountingPayment.newFrom.pay'
          : 'accountingPayment.newFrom.receive'
        : 'accountingPayment.newTitle',
  );
  return (
    <RouteDrawer
      title={title}
      bare
      expandable
      resizeKey={`documents.${PAYMENT_TYPE}`}
      className={DRAWER_WIDTH.invoice}
    >
      <div
        className='flex min-h-full flex-col'
        data-slot='payment-create-drawer'
      >
        {leave.dialog}
        <CreateHead
          eyebrow={t(
            receipts ? 'sales.payment.listTitle' : 'accountingPayment.new',
          )}
          title={title}
        />
        <AmendNote draft={amend.draft} />
        <fieldset
          ref={rootRef}
          disabled={busy}
          onKeyDown={onKeyDown}
          className='@container/overlay flex min-h-0 min-w-0 flex-1 flex-col'
        >
          {failure || prefill.failed || seeded.failed ? (
            <div className='px-3 pt-3 @min-[40rem]/overlay:px-6'>
              <Alert variant='destructive'>
                <CircleAlert />
                <AlertTitle>
                  {failure ?? t('accountingPayment.prefillFailed')}
                </AlertTitle>
              </Alert>
            </div>
          ) : null}
          {from && prefill.number ? (
            <p
              data-slot='from-note'
              className='mx-3 mt-3 rounded-lg border bg-muted/40 px-3 py-2 text-sm @min-[40rem]/overlay:mx-6'
            >
              {t('accountingPayment.fromNote', { number: prefill.number })}
            </p>
          ) : null}
          {description && draft && ready ? (
            <PaymentFields
              description={description}
              draft={draft}
              onChange={edit}
              problems={problems}
              idPrefix='payment-new'
              bar={{
                onSave: () => void submit(),
                busy,
                edited,
                onDiscard: () => {
                  setTyped(undefined);
                  setProblems({});
                  setFailure(undefined);
                },
              }}
            />
          ) : (
            <div className='px-3 py-4 @min-[40rem]/overlay:px-6'>
              <Skeleton className='h-24 w-full' />
            </div>
          )}
        </fieldset>
      </div>
    </RouteDrawer>
  );
}

export function PaymentCreatePage(): ReactElement {
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${PAYMENT_TYPE}`,
  );
  return <CreateForm description={described.data?.data} />;
}
