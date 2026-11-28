import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { IconTile } from '#components/icon-tile';
import { OverlayFooter } from '#components/overlay';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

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
import { PaymentFields } from './form.js';
import {
  checkConfig,
  PAYMENT_ICON,
  PAYMENT_PATH,
  PAYMENT_TYPE,
} from './kinds.js';
import { parseFromInvoice, usePrefill } from './prefill.js';

interface Created {
  readonly id: string;
  readonly number?: string;
}

const LIST_PATH = `/accounting${PAYMENT_PATH}`;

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
      <IconTile icon={PAYMENT_ICON} tone='green' size={40} />
      <div className='min-w-0 flex-1'>
        <p className='text-xs text-muted-foreground'>{eyebrow}</p>
        <h2 className='font-heading text-lg font-semibold break-words'>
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
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [search] = useState(() => {
    const kept = new URLSearchParams(params);
    kept.delete('fromInvoice');
    return kept.size ? `?${kept}` : '';
  });
  const from = parseFromInvoice(params.get('fromInvoice'));
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const { settings, company, ready } = usePaymentSettings();
  const prefill = usePrefill({ from, description, settings, company, ready });
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [typed, setTyped] = useState<CatalogDraft>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const dirtyRef = useRef(false);

  const fresh = description
    ? draftOf(description, undefined, {
        postingDate: today(),
        paymentType: 'receive',
        partyType: 'customer',
        paidFrom: company.defaultReceivableAccount ?? '',
        paidTo: company.defaultBankAccount ?? '',
      })
    : undefined;
  const initial = from ? prefill.draft : fresh;
  const draft = typed ?? initial;

  function edit(next: CatalogDraft): void {
    dirtyRef.current = true;
    setTyped(next);
    setProblems((held) =>
      draft ? untouchedProblems(held, draft, next) : held,
    );
  }

  async function submit(): Promise<void> {
    if (!description || !draft || busy) return;
    setFailure(undefined);
    const found = problemsText.local(
      problemsOf(description, draft, (field) => t(field.title), checkConfig()),
    );
    setProblems(found);
    if (Object.keys(found).length) {
      focusFirstInvalid(rootRef.current);
      return;
    }
    const path = `documents/${PAYMENT_TYPE}/records`;
    const body = createBody(description, draft);
    setBusy(true);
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
            : t(`docs.errors.${reason}`, {
                defaultValue: t('accountingPayment.createFailed'),
              }),
        );
      setBusy(false);
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setBusy(false);
    if (!created) return;
    announceDataChange({ scopes: [`documents/${PAYMENT_TYPE}`] });
    dirtyRef.current = false;
    toaster.show({
      type: 'success',
      title: t('accountingPayment.created', { number: created.number ?? '' }),
    });
    await navigate(
      { pathname: `${LIST_PATH}/${encodeURIComponent(created.id)}`, search },
      { replace: true },
    );
  }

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

  const title = t(
    from
      ? draft?.values.paymentType === 'pay'
        ? 'accountingPayment.newFrom.pay'
        : 'accountingPayment.newFrom.receive'
      : 'accountingPayment.newTitle',
  );
  return (
    <RouteDrawer
      title={title}
      dirty={() => dirtyRef.current && typed !== undefined}
      bare
      expandable
      resizeKey={`documents.${PAYMENT_TYPE}`}
      className={DRAWER_WIDTH.invoice}
    >
      <div
        className='flex min-h-full flex-col'
        data-slot='payment-create-drawer'
      >
        <CreateHead eyebrow={t('accountingPayment.new')} title={title} />
        <div className='flex-1 px-4 py-5 sm:px-6'>
          <fieldset
            ref={rootRef}
            disabled={busy}
            onKeyDown={onKeyDown}
            className='@container/overlay flex min-w-0 flex-col gap-4'
          >
            {failure || prefill.failed ? (
              <Alert variant='destructive'>
                <CircleAlert />
                <AlertTitle>
                  {failure ?? t('accountingPayment.prefillFailed')}
                </AlertTitle>
              </Alert>
            ) : null}
            {from && prefill.number ? (
              <p
                data-slot='from-note'
                className='rounded-lg border bg-muted/40 px-3 py-2 text-sm'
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
              />
            ) : (
              <Skeleton className='h-24 w-full' />
            )}
          </fieldset>
        </div>
        <OverlayFooter
          className='sticky bottom-0 z-10'
          primary={{
            label: t('accountingPayment.save'),
            busy,
            pendingLabel: t('catalogs.common.adding'),
            disabled: !description || !draft,
            onClick: () => void submit(),
          }}
          errorCount={Object.keys(problems).length}
        />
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
