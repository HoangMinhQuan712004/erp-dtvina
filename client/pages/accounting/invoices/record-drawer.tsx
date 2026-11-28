import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  CircleAlert,
  FileDiff,
  Hand,
  HandCoins,
  Undo2,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';

import { InvoiceStatusBadge } from '#components/accounting-document/payment-status';
import { LedgerTab } from '#components/accounting-document/ledger-tab';
import { PostingConfirmDialog } from '#components/accounting-document/posting-confirm';
import { PostingStatusBadge } from '#components/accounting-document/posting-status';
import { useLedgerEntries } from '#components/accounting-document/ledger';
import type { SubmitGate } from '#components/approval/submit-actions';
import { DatePicker } from '#components/date-picker';
import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  fieldErrorsOf,
  recordPath,
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';

import {
  focusFirstInvalid,
  invalidForm,
  useFormProblems,
} from '../../catalogs/errors.js';
import {
  changesOf,
  draftOf,
  formFields,
  movedProblems,
  problemsOf,
  textOf,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import { withPseudo } from './draft.js';
import { useInvoiceSettings } from './engine.js';
import { InvoiceFields } from './form.js';
import {
  INVOICE_KINDS,
  checkConfigOf,
  type InvoiceKind,
} from './kinds.js';

/** A form being edited, and the version of the record it started from. */
interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

interface Warning {
  readonly reason: string;
  readonly message?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

const money = (language: string, value: unknown): string =>
  new Intl.NumberFormat(language, { maximumFractionDigits: 6 }).format(
    Number(value ?? 0),
  );

function InfoTab({
  kind,
  page,
  description,
  edits,
  onEdit,
  strip,
}: {
  readonly kind: InvoiceKind;
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits) => void;
  readonly strip: ReactNode;
}): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const errors = page.errors;
  const seenRef = useRef(errors);
  const rewrittenRef = useRef<typeof errors>(undefined);
  useEffect(() => {
    const before = seenRef.current;
    seenRef.current = errors;
    const fields = Object.keys(errors);
    const dropped =
      fields.length < Object.keys(before).length &&
      fields.every((field) => before[field] === errors[field]);
    if (fields.length && !dropped && errors !== rewrittenRef.current)
      focusFirstInvalid(rootRef.current);
  }, [errors]);
  if (!description) return <Skeleton className='h-40 w-full' />;
  const record = page.bundle.record;
  const stamp = textOf(record.updatedAt);
  const stored = withPseudo(draftOf(description, record));
  const kept =
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  const edit = (next: CatalogDraft) => {
    onEdit({
      stamp: kept?.stamp ?? stamp,
      base: kept?.base ?? stored,
      draft: next,
    });
    const found = problemsOf(
      description,
      next,
      (field) => field.name,
      checkConfigOf(kind),
    );
    const moved = movedProblems(page.errors, draft, next);
    const still = Object.fromEntries(
      Object.entries(moved).filter(
        ([path]) =>
          found[path] ||
          // A rule the server checks stays until the cell it names changes.
          !(path.startsWith('lines.')
            ? next.lines !== draft.lines
            : next.values[path] !== draft.values[path]),
      ),
    );
    if (
      Object.keys(still).join() !== Object.keys(page.errors).join() ||
      Object.keys(moved).length !== Object.keys(page.errors).length
    ) {
      rewrittenRef.current = still;
      page.replaceErrors(still);
    }
  };
  return (
    <div ref={rootRef} className='flex flex-col gap-5'>
      {strip}
      <InvoiceFields
        kind={kind}
        description={description}
        draft={draft}
        onChange={page.editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        idPrefix={kind.key}
        recordId={String(record.id)}
        saved={record}
      />
    </div>
  );
}

/** "Giữ thanh toán" of an approved purchase invoice: until a date, or until someone releases it. */
function HoldDialog({
  open,
  number,
  holding,
  onClose,
  onDone,
}: {
  readonly open: boolean;
  readonly number: string;
  /** The invoice is on hold now: the dialog releases it. */
  readonly holding: boolean;
  readonly onClose: () => void;
  readonly onDone: (body: {
    onHold: boolean;
    releaseDate: string | null;
    holdComment: string | null;
  }) => Promise<string | undefined>;
}): ReactElement {
  const { t } = useTranslation();
  const [date, setDate] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  async function go(): Promise<void> {
    setBusy(true);
    setFailure(undefined);
    try {
      const failed = await onDone({
        onHold: !holding,
        releaseDate: holding ? null : date || null,
        holdComment: holding ? null : comment.trim() || null,
      });
      if (failed) setFailure(failed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      busy={busy}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={holding ? HandCoins : Hand} tone='amber' />}
          eyebrow={t('accountingInvoice.hold.eyebrow')}
          title={t(
            holding
              ? 'accountingInvoice.hold.releaseTitle'
              : 'accountingInvoice.hold.title',
            { number },
          )}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t(
              holding
                ? 'accountingInvoice.hold.release'
                : 'accountingInvoice.hold.action',
            ),
            busy,
            onClick: () => void go(),
          }}
        />
      }
    >
      <FormSection
        description={t(
          holding
            ? 'accountingInvoice.hold.releaseText'
            : 'accountingInvoice.hold.text',
        )}
      >
        {holding ? null : (
          <>
            <div className='flex flex-col gap-1.5'>
              <label htmlFor='hold-release-date' className='text-sm font-medium'>
                {t('accountingInvoice.hold.releaseDate')}
              </label>
              <DatePicker
                id='hold-release-date'
                value={date}
                onChange={setDate}
                label={t('accountingInvoice.hold.releaseDate')}
              />
              <p className='text-[13px] text-muted-foreground'>
                {t('accountingInvoice.hold.releaseDateHint')}
              </p>
            </div>
            <div className='flex flex-col gap-1.5'>
              <label htmlFor='hold-comment' className='text-sm font-medium'>
                {t('accountingInvoice.hold.comment')}
              </label>
              <Input
                id='hold-comment'
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                maxLength={1000}
              />
            </div>
          </>
        )}
        {failure ? (
          <p role='alert' className='text-[13px] text-destructive'>
            {failure}
          </p>
        ) : null}
      </FormSection>
    </FormDialog>
  );
}

function PostingBadge({
  kind,
  recordId,
  bundle,
}: {
  readonly kind: InvoiceKind;
  readonly recordId: string;
  readonly bundle: RecordPageBundle;
}): ReactElement | null {
  const status = textOf(bundle.record.status);
  const read = useLedgerEntries(kind.type, recordId, {
    active: status !== 'draft' && status !== 'returned',
    version: Date.parse(textOf(bundle.record.updatedAt)) || 0,
  });
  return (
    <PostingStatusBadge status={read.data?.data.postingStatus ?? undefined} />
  );
}

/** Hands the record the page read to the drawer, which lives above the page. */
function BundleReport({
  bundle,
  onBundle,
}: {
  readonly bundle: RecordPageBundle;
  readonly onBundle: (bundle: RecordPageBundle) => void;
}): null {
  useEffect(() => onBundle(bundle), [bundle, onBundle]);
  return null;
}

function InvoiceRecord({
  kind,
  id,
}: {
  readonly kind: InvoiceKind;
  readonly id: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const search = usePageSearch();
  const [, setSearchParams] = useSearchParams();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${kind.type}`,
  );
  const description = described.data?.data;
  const links = useCatalogLinks(kind.module);
  const listPath = links.listPath(kind.type) ?? kind.path;
  const listTo = `${listPath}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const { settings } = useInvoiceSettings();
  // The hold is its own write on an approved invoice, so it follows the type's update right, not the page's edit right.
  const canHold = useDocumentCan(kind.type, 'update').can;
  const [edits, setEdits] = useState<Edits>();
  const [bundle, setBundle] = useState<RecordPageBundle>();
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;
  const status = bundle ? textOf(bundle.record.status) : '';
  const isDraft = status === 'draft' || status === 'returned';
  const number = bundle ? textOf(bundle.record.number) : '';

  // The credit limit, said while the invoice is still a draft (previewMode of the accounting settings).
  const watched =
    kind.key === 'sales' && isDraft && Boolean(bundle) && !dirty;
  const warned = useListData<{ data: { warnings: Warning[] } }>(
    `accounting/invoices/salesInvoice/${encodeURIComponent(id)}/warnings`,
    { active: watched, scopes: [`documents/${kind.type}`] },
  );
  const [refused, setRefused] = useState<Warning>();
  const creditWarnings: readonly Warning[] = [
    ...(refused ? [refused] : []),
    ...(watched ? (warned.data?.data.warnings ?? []) : []),
  ];

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const found = problems.local(
      problemsOf(
        description,
        edits.draft,
        (field) => t(field.title),
        checkConfigOf(kind),
      ),
    );
    if (Object.keys(found).length) throw invalidForm(found);
    const path = recordPath(kind.type, id);
    try {
      const saved = await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'PATCH',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!saved) return;
    } catch (error) {
      settleSubmission(submission, error);
      const failed = problems.server(error, edits.draft);
      throw Object.keys(failed).length ? invalidForm(failed, error) : error;
    }
    setEdits({ ...edits, base: edits.draft });
    setRefused(undefined);
    announceDataChange({ scopes: [`documents/${kind.type}`] });
  }, [api, description, edits, id, kind, problems, submission, t]);

  // ---- "Duyệt": ask before posting, with the cautions in front of the person.
  const [confirm, setConfirm] = useState<{
    readonly go: () => Promise<void>;
  }>();

  /** Shows a refusal at its cell: the errors go to the form, and the person is taken to the tab that holds it. */
  const showErrors = useCallback(
    (error: unknown): boolean => {
      const reason = (error as { reason?: string } | null)?.reason ?? '';
      if (
        reason === 'ACCOUNTING_CREDIT_LIMIT_EXCEEDED' ||
        reason === 'ACCOUNTING_OVERDUE_LIMIT_EXCEEDED'
      ) {
        const payload = (
          error as {
            payload?: {
              error?: { metadata?: Record<string, unknown>; message?: string };
            };
          }
        ).payload;
        setRefused({
          reason,
          message: payload?.error?.message,
          metadata: payload?.error?.metadata,
        });
        return true;
      }
      const page = pageRef.current;
      if (!page || !description || !bundle) return false;
      const draft =
        edits?.draft ?? withPseudo(draftOf(description, bundle.record));
      const shown = Object.keys(fieldErrorsOf(error)).length
        ? problems.server(error, draft)
        : {};
      if (!Object.keys(shown).length) return false;
      page.replaceErrors(shown);
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.set('detailTab', 'info');
          return next;
        },
        { replace: true },
      );
      return true;
    },
    [bundle, description, edits, problems, setSearchParams],
  );

  const gate: SubmitGate = {
    before: (go) => {
      void (async () => {
        if (dirty) {
          try {
            await save();
          } catch (error) {
            if (!showErrors(error))
              toaster.show({
                type: 'error',
                title: t(`${kind.copy}.saveFirstFailed`),
              });
            return;
          }
        }
        setRefused(undefined);
        setConfirm({ go });
      })();
    },
    onError: showErrors,
  };

  const creditText = (warning: Warning): string => {
    const metadata = warning.metadata ?? {};
    const limit = Number(metadata.limit ?? 0);
    const outstanding = Number(metadata.outstanding ?? 0);
    return t(`accountingInvoice.credit.${warning.reason}`, {
      defaultValue: warning.message ?? warning.reason,
      limit: money(i18n.language, limit),
      outstanding: money(i18n.language, outstanding),
      excess: money(i18n.language, Math.max(0, outstanding - limit)),
    });
  };

  const heldRecord = bundle?.record;
  const holdNote: ReactNode =
    heldRecord?.onHold === true ? (
      <Alert data-slot='hold-note'>
        <Hand />
        <AlertTitle>
          {t(
            textOf(heldRecord.releaseDate)
              ? 'accountingInvoice.hold.heldUntil'
              : 'accountingInvoice.hold.heldOpen',
            { date: textOf(heldRecord.releaseDate) },
          )}
        </AlertTitle>
        {textOf(heldRecord.holdComment) ? (
          <AlertDescription>{textOf(heldRecord.holdComment)}</AlertDescription>
        ) : null}
      </Alert>
    ) : null;

  const strip: ReactNode = creditWarnings.length ? (
    <Alert
      variant={refused ? 'destructive' : 'default'}
      data-slot='credit-warnings'
      className={refused ? undefined : 'border-warning/40'}
    >
      <CircleAlert />
      <AlertTitle>
        {t(
          refused
            ? 'accountingInvoice.credit.refusedTitle'
            : 'accountingInvoice.credit.title',
        )}
      </AlertTitle>
      <AlertDescription>
        <ul className='flex flex-col gap-1'>
          {creditWarnings.map((warning) => (
            <li key={creditText(warning)} className='break-words'>
              {creditText(warning)}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  ) : (
    holdNote
  );

  // ---- "Giữ thanh toán" (purchase invoices).
  const [holding, setHolding] = useState(false);
  async function hold(body: {
    onHold: boolean;
    releaseDate: string | null;
    holdComment: string | null;
  }): Promise<string | undefined> {
    const path = `accounting/invoices/purchaseInvoice/${encodeURIComponent(id)}/hold`;
    try {
      const done = await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!done) return undefined;
      announceDataChange({ scopes: [`documents/${kind.type}`] });
      setHolding(false);
      toaster.show({
        type: 'success',
        title: t(
          body.onHold
            ? 'accountingInvoice.hold.done'
            : 'accountingInvoice.hold.released',
        ),
      });
      return undefined;
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      return t(`docs.errors.${reason}`, {
        defaultValue: t('accountingInvoice.hold.failed'),
      });
    }
  }

  const goNew = (form: 'return' | 'debitNote') =>
    navigate({
      pathname: `${listPath}/new`,
      search: `?returnAgainst=${encodeURIComponent(id)}&form=${form}${
        search ? `&${search.replace(/^\?/u, '')}` : ''
      }`,
    });

  const approved = status === 'approved';

  return (
    <>
      <DocumentRecordDrawer
        type={kind.type}
        recordId={id}
        width={DRAWER_WIDTH.record}
        icon={kind.icon}
        list={{ label: t(`${kind.copy}.title`), to: listTo }}
        recordHref={(other) =>
          `${listPath}/${encodeURIComponent(other)}${search}`
        }
        title={({ record }) => textOf(record.number) || textOf(record.title)}
        badges={(current) => (
          <>
            <BundleReport bundle={current} onBundle={setBundle} />
            {/* A draft's own status is the page's status control; the payment status shows once approved. */}
            {current.record.status === 'approved' ? (
              <InvoiceStatusBadge record={current.record} size='sm' />
            ) : null}
            {current.record.onHold === true ? (
              <span className='text-xs font-semibold whitespace-nowrap text-muted-foreground'>
                {t('accountingInvoice.holdMark')}
              </span>
            ) : null}
            <PostingBadge kind={kind} recordId={id} bundle={current} />
          </>
        )}
        blocks={[
          'quickActions',
          'progress',
          'approval',
          'related',
          'owner',
          'attachments',
        ]}
        comments
        fieldLabel={(name) => {
          const field = description
            ? formFields(description).find((item) => item.name === name)
            : undefined;
          return field && !field.common
            ? t(field.title)
            : t(`documents.columns.${name}`, { defaultValue: name });
        }}
        summary={({ record }) => [
          {
            label: t('accountingInvoice.totals.grandTotal'),
            value: money(i18n.language, record.roundedTotal || record.grandTotal),
          },
          ...(record.status === 'approved'
            ? [
                {
                  label: t('accountingInvoice.totals.outstanding'),
                  value: money(i18n.language, record.outstandingAmount),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: 'info',
            label: t('accountingInvoice.tabs.details'),
            fields: [
              ...(description
                ? formFields(description).map((field) => field.name)
                : []),
              'lines',
            ],
            content: (page) => {
              pageRef.current = page;
              return (
                <InfoTab
                  kind={kind}
                  page={page}
                  description={description}
                  edits={edits}
                  onEdit={setEdits}
                  strip={strip}
                />
              );
            },
          },
          {
            value: 'ledger',
            label: t('accountingDocument.ledger.tab'),
            content: (page) => {
              pageRef.current = page;
              return (
                <LedgerTab
                  type={kind.type}
                  recordId={id}
                  status={textOf(page.bundle.record.status)}
                  version={page.refreshKey}
                  dirty={dirty}
                />
              );
            },
          },
        ]}
        menuItems={({ record, permissions }) => {
          if (record.status !== 'approved') return [];
          const items = [];
          if (permissions.duplicate && record.isReturn !== true)
            items.push({
              key: 'return',
              label: t('accountingInvoice.menu.return'),
              icon: Undo2,
              onSelect: () => void goNew('return'),
            });
          if (
            permissions.duplicate &&
            kind.forms.includes('debitNote') &&
            record.isReturn !== true &&
            record.isDebitNote !== true
          )
            items.push({
              key: 'debitNote',
              label: t('accountingInvoice.menu.debitNote'),
              icon: FileDiff,
              onSelect: () => void goNew('debitNote'),
            });
          if (
            kind.key === 'purchase' &&
            canHold &&
            record.isReturn !== true &&
            (record.onHold === true || Number(record.outstandingAmount) > 0)
          )
            items.push({
              key: 'hold',
              label: t(
                record.onHold === true
                  ? 'accountingInvoice.menu.release'
                  : 'accountingInvoice.menu.hold',
              ),
              icon: record.onHold === true ? HandCoins : Hand,
              onSelect: () => setHolding(true),
            });
          return items;
        }}
        submitGate={gate}
        cancelNote={({ record }) =>
          record.status === 'approved' ? (
            <span className='flex flex-col gap-1.5'>
              <span>{t('accountingInvoice.cancel.ledger')}</span>
              <span>
                {t(
                  settings.unlinkPaymentOnCancellationOfInvoice === false
                    ? 'accountingInvoice.cancel.paymentsKept'
                    : 'accountingInvoice.cancel.paymentsUnlinked',
                )}
              </span>
              {Number(record.totalAdvance) !== 0 ? (
                <span>{t('accountingInvoice.cancel.advances')}</span>
              ) : null}
            </span>
          ) : null
        }
        dirty={dirty}
        onSave={save}
        onDiscard={() => setEdits(undefined)}
        watch={[`documents/${kind.type}`]}
      />
      <PostingConfirmDialog
        open={confirm !== undefined}
        number={number}
        warnings={
          creditWarnings.length ? creditWarnings.map(creditText) : []
        }
        onConfirm={async () => {
          const pending = confirm;
          setConfirm(undefined);
          await pending?.go();
        }}
        onClose={() => setConfirm(undefined)}
      />
      <HoldDialog
        key={String(bundle?.record.onHold === true)}
        open={holding && approved && kind.key === 'purchase'}
        number={number}
        holding={bundle?.record.onHold === true}
        onClose={() => setHolding(false)}
        onDone={hold}
      />
    </>
  );
}

function InvoiceRecordPage({
  kind,
}: {
  readonly kind: InvoiceKind;
}): ReactElement {
  const { id = '' } = useParams();
  return <InvoiceRecord key={id} kind={kind} id={id} />;
}

/** A sales invoice's drawer over its list: the shared record page with the entries tab and the posting question. */
export function SalesInvoiceRecordPage(): ReactElement {
  return <InvoiceRecordPage kind={INVOICE_KINDS.sales} />;
}

export function PurchaseInvoiceRecordPage(): ReactElement {
  return <InvoiceRecordPage kind={INVOICE_KINDS.purchase} />;
}
