import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import {
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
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
import { useCatalogLinks } from '../../catalogs/links.js';
import { catalogModule } from '../../catalogs/modules.js';
import { draftFromOriginal, today, withPseudo, type InvoiceForm } from './draft.js';
import { useInvoiceSettings } from './engine.js';
import { InvoiceFields } from './form.js';
import {
  INVOICE_KINDS,
  checkConfigOf,
  type InvoiceKind,
} from './kinds.js';

interface Created {
  readonly id: string;
  readonly number?: string;
}

function CreateHead({
  kind,
  eyebrow,
  title,
}: {
  readonly kind: InvoiceKind;
  readonly eyebrow: string;
  readonly title: string;
}): ReactElement {
  const controls = useDrawerHeadControls();
  const tone = catalogModule(kind.module).tone;
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <IconTile icon={kind.icon} tone={tone} size={40} />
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

function CreateForm({
  kind,
  description,
}: {
  readonly kind: InvoiceKind;
  readonly description: DocumentTypeDescription | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [search] = useState(() => {
    const kept = new URLSearchParams(params);
    kept.delete('returnAgainst');
    kept.delete('form');
    return kept.size ? `?${kept}` : '';
  });
  const links = useCatalogLinks(kind.module);
  const listPath = links.listPath(kind.type) ?? kind.path;
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const { settings, company, ready } = useInvoiceSettings();
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const [typed, setTyped] = useState<CatalogDraft>();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const dirtyRef = useRef(false);

  // A return or a debit note starts from the invoice it is against.
  const against = params.get('returnAgainst') ?? '';
  const form: InvoiceForm =
    params.get('form') === 'debitNote' && kind.forms.includes('debitNote')
      ? 'debitNote'
      : against
        ? 'return'
        : 'regular';
  const original = useListData<{ data: Record<string, unknown> }>(
    `documents/${kind.type}/records/${encodeURIComponent(against)}`,
    { active: Boolean(against) },
  );
  const fromOriginal =
    description && ready && original.data && form !== 'regular'
      ? draftFromOriginal(
          kind,
          description,
          original.data.data,
          form,
          settings.roundingMethod,
        )
      : undefined;
  const fresh = description
    ? withPseudo(
        draftOf(description, undefined, {
          postingDate: today(),
          // The receivable or payable account starts as the company's, as the party's own replaces it when one is picked;
          // left empty it would be a second thing to fix when a customer is missing.
          [kind.accountField]:
            (kind.key === 'sales'
              ? company.defaultReceivableAccount
              : company.defaultPayableAccount) ?? '',
        }),
      )
    : undefined;
  const initial = against ? fromOriginal : fresh;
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
      problemsOf(description, draft, (field) => t(field.title), checkConfigOf(kind)),
    );
    setProblems(found);
    if (Object.keys(found).length) {
      focusFirstInvalid(rootRef.current);
      return;
    }
    const path = `documents/${kind.type}/records`;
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
                defaultValue: t(`${kind.copy}.createFailed`),
              }),
        );
      setBusy(false);
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setBusy(false);
    if (!created) return;
    announceDataChange({ scopes: [`documents/${kind.type}`] });
    dirtyRef.current = false;
    toaster.show({
      type: 'success',
      title: t(`${kind.copy}.created`, { number: created.number ?? '' }),
    });
    await navigate(
      { pathname: `${listPath}/${encodeURIComponent(created.id)}`, search },
      { replace: true },
    );
  }

  // No `<form>` (the overlay would count it as unsaved after saving); Ctrl+Enter saves, Enter in a cell moves down.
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

  const title = t(`${kind.copy}.newTitle.${form}`);
  return (
    <RouteDrawer
      title={title}
      dirty={() => dirtyRef.current && typed !== undefined}
      bare
      expandable
      resizeKey={`documents.${kind.type}`}
      className={DRAWER_WIDTH.invoice}
    >
      <div
        className='flex min-h-full flex-col'
        data-slot='invoice-create-drawer'
      >
        <CreateHead
          kind={kind}
          eyebrow={t(`${kind.copy}.new`)}
          title={title}
        />
        <div className='flex-1 px-4 py-5 sm:px-6'>
          <fieldset
            ref={rootRef}
            disabled={busy}
            onKeyDown={onKeyDown}
            className='@container/overlay flex min-w-0 flex-col gap-4'
          >
            {failure ? (
              <Alert variant='destructive'>
                <CircleAlert />
                <AlertTitle>{failure}</AlertTitle>
              </Alert>
            ) : null}
            {form !== 'regular' ? (
              <p
                data-slot='against-note'
                className='rounded-lg border bg-muted/40 px-3 py-2 text-sm'
              >
                {t(`accountingInvoice.against.${form}`, {
                  number:
                    typeof original.data?.data.number === 'string'
                      ? original.data.data.number
                      : '',
                })}
              </p>
            ) : null}
            {description && draft && ready ? (
              <InvoiceFields
                kind={kind}
                description={description}
                draft={draft}
                onChange={edit}
                problems={problems}
                idPrefix={`${kind.key}-new`}
              />
            ) : (
              <Skeleton className='h-24 w-full' />
            )}
          </fieldset>
        </div>
        <OverlayFooter
          className='sticky bottom-0 z-10'
          primary={{
            label: t(`${kind.copy}.save`),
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

function CreatePage({ kind }: { readonly kind: InvoiceKind }): ReactElement {
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${kind.type}`,
  );
  return <CreateForm kind={kind} description={described.data?.data} />;
}

export function SalesInvoiceCreatePage(): ReactElement {
  return <CreatePage kind={INVOICE_KINDS.sales} />;
}

export function PurchaseInvoiceCreatePage(): ReactElement {
  return <CreatePage kind={INVOICE_KINDS.purchase} />;
}
