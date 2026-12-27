import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { refusalData } from '#lib/refusal-metadata';
import { useStableGate } from '#hooks/use-stable-gate';
import { useMoneySide } from '../../../hooks/use-money-side.js';
import { invoiceWord } from '#components/accounting-document/invoice-words';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Banknote,
  Hand,
  HandCoins,
  MailWarning,
  Undo2,
  Unlink,
} from 'lucide-react';
import {
  useCallback,
  useMemo,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router';

import { CutText } from '#components/cut-text';
import { AccountingDocumentBadges } from '#components/accounting-document/document-badges';
import { AllowOnSubmitProvider } from '#components/accounting-document/allow-on-submit';
import { LedgerTab } from '#components/accounting-document/ledger-tab';
import {
  PostingConfirm,
  type PostingConfirmHandle,
} from '#components/accounting-document/posting-confirm';
import { UnreconcileDialog } from '#components/accounting-document/unreconcile-dialog';
import {
  useSubmitStep,
  type SubmitGate,
} from '#components/approval/submit-actions';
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
  isStatus,
  recordPath,
  withoutRecordTab,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { useRecordRead } from '#components/record-page/record-page';
import { PropertyRow } from '#components/record-page/side-section';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useFeatureOff } from '#lib/features';
import { useIsMobile } from '#hooks/use-mobile';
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
import {
  useDocumentCan,
  useRouteCan,
} from '../../../routing/document-view-access.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import { PAYMENT_TYPE } from '../payments/kinds.js';
import { paymentNewPath } from './payment-link.js';
import { usePaymentRequestFlow } from '../payment-request/request-flow.js';
import { today, withPseudo } from './draft.js';
import { CreditStrip, DueDateStrip } from './notices.js';
import {
  isDueBeyond,
  useCreditText,
  type CreditWarning,
} from './notice-text.js';
import { editedCells, rebase } from './edited.js';
import { InvoiceForm as InvoiceFormView } from './form.js';
import { InvoicePaymentsTab } from './payments-tab.js';
import { paymentsOf } from './payments-of.js';
import { InvoiceView } from './view.js';
import { INVOICE_KINDS, checkConfigOf, type InvoiceKind } from './kinds.js';
import { usesShortInvoice } from '../../purchasing/invoice/invoice-short-model.js';
import {
  inheritingChanges,
  inheritingDraft,
  relatedDocuments,
} from '../../purchasing/model.js';
import { usesShortSale } from '../../sales/invoice/short/model.js';
import {
  InvoiceViewLeft,
  InvoiceViewMain,
} from '../../sales/invoice/invoice-view.js';
import {
  PurchaseViewLeft,
  PurchaseViewMain,
} from '../../purchasing/view/purchase-view.js';
import { ReturnDraftTab } from '../../sales/return/draft.js';
import { useReturnDraft } from '../../sales/return/use-draft.js';
import {
  onTheWay,
  touchesStock,
  useInvoiceGoods,
} from '../../purchasing/invoice/goods-model.js';
import { InvoiceLinksTab } from '../../purchasing/invoice/links.js';
import {
  isGoodsReturn,
  newReturnPath,
  returnPath,
} from '../../purchasing/return/model.js';
import { useLandedMenuItems } from '../../purchasing/landed/entry.js';
import { newReturnPath as newSalesReturnPath } from '../../sales/return/model.js';
import { StatusBadge } from '#components/status-badge';
import { typedLines } from '#components/short-form/use-trailing-blank';
import {
  LinkedDocuments,
  linkedRows,
} from '../../catalogs/linked-documents.js';

/** A form being edited, and the version of the record it started from. */
/** The line's field and the head's it follows while the two are the same. */
const COMMON_WAREHOUSE = [['warehouse', 'setWarehouse']] as const;

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

/** A stored day (`yyyy-mm-dd`) as the viewer's language writes it. */
function dayText(value: string, language: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value);
  if (!match) return value;
  return new Intl.DateTimeFormat(language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function InfoTab({
  kind,
  page,
  gate,
  description,
  edits,
  onEdit,
  strip,
  paymentsNode,
}: {
  readonly kind: InvoiceKind;
  readonly page: RecordPageContextValue;
  readonly gate: SubmitGate;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly strip: ReactNode;
  readonly paymentsNode: HTMLElement | null;
}): ReactElement {
  const phone = useIsMobile();
  const shortEntry = useFeatureOff('fullEntry');
  const step = useSubmitStep({
    type: kind.type,
    recordId: textOf(page.bundle.record.id),
    gate,
    onChanged: page.reload,
  });
  const { t } = useTranslation();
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
  // A line of a short sales draft in the common warehouse is empty again, so it follows the head (`inheritingDraft`).
  const stored =
    kind.key === 'sales' && shortEntry
      ? inheritingDraft(
          withPseudo(draftOf(description, record)),
          COMMON_WAREHOUSE,
        )
      : withPseudo(draftOf(description, record));
  const kept =
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  const edit = (next: CatalogDraft, work?: { before: CatalogDraft }) => {
    onEdit({
      stamp: kept?.stamp ?? stamp,
      // What the form worked out or brought in (the figures, a party's details) is not the person's typing.
      base:
        work && work.before !== next
          ? rebase(kept?.base ?? stored, work.before, next)
          : (kept?.base ?? stored),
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
  const status = textOf(record.status);
  const editing =
    page.editable && (status === 'draft' || status === 'returned');
  const label = (key: string) => {
    const field = description.fields.find((item) => item.name === key);
    return field ? t(field.title) : key;
  };
  const edited = editedCells(kept?.base ?? stored, draft);
  return (
    <div ref={rootRef} data-slot='invoice-info-tab'>
      {editing ? (
        <InvoiceFormView
          kind={kind}
          description={description}
          draft={draft}
          onChange={edit}
          problems={page.errors}
          refs={page.bundle.refs?.catalogs}
          idPrefix={kind.key}
          recordId={String(record.id)}
          saved={record}
          strip={strip}
          paymentsNode={paymentsNode}
          save={{
            primary: {
              label: t('doc.frame.saveDraft'),
              onSelect: () => void page.save(),
              shortcut: 'Ctrl S',
              // The head holds "Xác nhận" / "Gửi duyệt", the one bold button of a draft.
              variant: 'outline',
            },
            busy: page.saving,
            edited,
            afterFirstEdit: true,
            pageSaves: true,
            send:
              // A short invoice sends itself from the bar at every width: its head holds no button.
              (kind.key === 'purchase'
                ? phone || (shortEntry && usesShortInvoice(draft.values))
                : shortEntry && usesShortSale(draft.values)) && step?.canSubmit
                ? {
                    label: step.label,
                    disabled: step.busy,
                    onSelect: step.send,
                  }
                : undefined,
            onDiscard: () => {
              onEdit(undefined);
              page.replaceErrors({});
            },
          }}
        />
      ) : (
        // Frappe's `allow_on_submit`: on an approved invoice the fields it marks are inputs in the view itself and the bar
        // turns to "Update" once one changed (`AllowOnSubmitProvider`).
        <AllowOnSubmitProvider
          type={kind.type}
          record={record}
          enabled={status === 'approved'}
          canUpdate={page.bundle.permissions.updateAfterApproval === true}
          label={label}
          lines={{
            items: (draft.lines.items ?? []).map((row) => ({
              id: row.key,
              values: row.values,
            })),
            taxes: (draft.lines.taxes ?? []).map((row) => ({
              id: row.key,
              values: row.values,
            })),
          }}
          onSaved={page.reload}
        >
          <InvoiceView
            kind={kind}
            description={description}
            draft={draft}
            record={record}
            refs={page.bundle.refs?.catalogs}
            status={status}
            strip={strip}
            paymentsNode={paymentsNode}
          />
        </AllowOnSubmitProvider>
      )}
    </div>
  );
}

/** "Giữ thanh toán" of an approved purchase invoice: until a date, or until someone releases it. */
function HoldDialog({
  open,
  number,
  holding,
  changing = false,
  releaseDate = '',
  onClose,
  onDone,
}: {
  readonly open: boolean;
  readonly number: string;
  /** The invoice is on hold now: the dialog releases it. */
  readonly holding: boolean;
  /** "Change Release Date" (purchase_invoice.js): the invoice stays held, only the date moves. */
  readonly changing?: boolean;
  /** The date the invoice is held until now, the start of the change. */
  readonly releaseDate?: string;
  readonly onClose: () => void;
  readonly onDone: (body: {
    onHold: boolean;
    releaseDate: string | null;
    holdComment: string | null;
    changeRelease?: boolean;
  }) => Promise<string | undefined>;
}): ReactElement {
  const { t } = useTranslation();
  const [date, setDate] = useState(changing ? releaseDate : '');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  async function go(): Promise<void> {
    setBusy(true);
    setFailure(undefined);
    try {
      const failed = await onDone(
        changing
          ? {
              onHold: true,
              releaseDate: date || null,
              holdComment: null,
              changeRelease: true,
            }
          : {
              onHold: !holding,
              releaseDate: holding ? null : date || null,
              holdComment: holding ? null : comment.trim() || null,
            },
      );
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
            changing
              ? 'accountingInvoice.hold.changeTitle'
              : holding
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
              changing
                ? 'accountingInvoice.hold.changeAction'
                : holding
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
          changing
            ? 'accountingInvoice.hold.changeText'
            : holding
              ? 'accountingInvoice.hold.releaseText'
              : 'accountingInvoice.hold.text',
        )}
      >
        {holding && !changing ? null : (
          <>
            <div className='flex flex-col gap-1.5'>
              <label
                htmlFor='hold-release-date'
                className='text-sm font-medium'
              >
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
            {changing ? null : (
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
            )}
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

function InvoiceRecord({
  kind,
  id,
}: {
  readonly kind: InvoiceKind;
  readonly id: string;
}): ReactElement {
  const booksOff = useFeatureOff('accounting');
  const noReturns = useFeatureOff('purchaseReturns');
  const shortEntry = useFeatureOff('fullEntry');
  const mayReturn = useDocumentCan('purchaseInvoice', 'create').can;
  const landedItems = useLandedMenuItems(
    'purchaseInvoice',
    id,
    kind.key === 'purchase',
  );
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
  // The hold is its own write on an approved invoice, so it follows the type's update right, not the page's edit right.
  const canHold = useDocumentCan(kind.type, 'update').can;
  // "Ghi nhận thanh toán" makes a payment entry; "Gỡ đối trừ" is the reconciliation tool's own permission.
  const createPayment = useDocumentCan(PAYMENT_TYPE, 'create').can;
  const canPay =
    useMoneySide(kind.type === 'salesInvoice' ? 'collect' : 'pay') &&
    createPayment;
  // "Tạo" menu of ERPNext: the dunning (an overdue sales invoice) and the payment request (an invoice still owed).
  const canDun = useDocumentCan('dunning', 'create').can;
  const canAsk = useDocumentCan('paymentRequest', 'create').can;
  // "Yêu cầu thanh toán": asks which schedule rows, then saves a draft or opens the unsaved form (the settings say which).
  const requestFlow = usePaymentRequestFlow(kind.type, id);
  const canUnreconcile = useRouteCan({
    resource: { type: 'settings', id: 'accounting.reconciliation' },
    action: 'unreconcile',
  }).can;
  const [unreconciling, setUnreconciling] = useState(false);
  const goods = useInvoiceGoods(kind.key === 'purchase' ? id : undefined);
  const [edits, setEdits] = useState<Edits>();
  // What the form draws the payment schedule and the advances into (their state stays in the first tab). The "Thanh toán"
  // tab's box takes this holder when it mounts: the box itself, set as state, drew the whole form a second time.
  const paymentsNode = useMemo<HTMLElement>(() => {
    const holder = document.createElement('div');
    holder.style.display = 'contents';
    return holder;
  }, []);
  const holdPayments = useCallback(
    (box: HTMLDivElement | null) => {
      box?.appendChild(paymentsNode);
    },
    [paymentsNode],
  );
  // One read with the page under it, so the record is known in the same render and nothing draws twice.
  const recordRead = useRecordRead(kind.type, id);
  const bundle = recordRead.data?.data;
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;
  // A draft sales return opens again in the short return form, which saves its own way.
  const returned = useReturnDraft(
    'salesInvoice',
    id,
    kind.key === 'sales' ? bundle?.record : undefined,
    problems,
  );
  const status = bundle ? textOf(bundle.record.status) : '';
  // A returned paper waiting for its maker is read, not edited, by everybody else: it opens on its view.
  const isDraft =
    status === 'draft' ||
    (status === 'returned' && bundle?.permissions.update !== false);
  // A project of short forms opens a confirmed sales invoice on its view (`sales/invoice/invoice-view.tsx`).
  const phone = useIsMobile();
  // A buying list keeps its own screen.
  const viewing =
    shortEntry &&
    Boolean(bundle) &&
    !isDraft &&
    bundle?.record.purchaseKind !== 'buyingList';
  const number = bundle ? textOf(bundle.record.number) : '';

  // The credit limit, said while the invoice is still a draft (previewMode of the accounting settings).
  // The limits are per company account of the customer: with Kế toán off there are none, and the route is closed.
  const watched =
    !booksOff && kind.key === 'sales' && isDraft && Boolean(bundle) && !dirty;
  const warned = useListData<{ data: { warnings: CreditWarning[] } }>(
    `accounting/invoices/${kind.type}/${encodeURIComponent(id)}/warnings`,
    { active: watched, scopes: [`documents/${kind.type}`] },
  );
  const [refused, setRefused] = useState<CreditWarning>();
  const creditWarnings: readonly CreditWarning[] = [
    ...(refused ? [refused] : []),
    ...(watched ? (warned.data?.data.warnings ?? []) : []),
  ];

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body =
      kind.key === 'sales' && shortEntry
        ? inheritingChanges(
            description,
            edits.base,
            edits.draft,
            COMMON_WAREHOUSE,
          )
        : changesOf(description, edits.base, edits.draft);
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
  }, [api, description, edits, id, kind, problems, shortEntry, submission, t]);

  // ---- "Duyệt": ask before posting, with the cautions in front of the person.
  const postingRef = useRef<PostingConfirmHandle>(null);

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

  const unsaved = returned.active ? returned.dirty : dirty;
  const saveNow = returned.active ? returned.save : save;

  const gate = useStableGate({
    before: (go, ask) =>
      (async () => {
        if (unsaved) {
          try {
            await saveNow();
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
        // Credit limit (customer.py:644-685): the server decides on approving, the credit controller passes, anyone else is refused.
        if (ask) postingRef.current?.ask(go);
        else await go();
      })(),
    onError: (error) => {
      const page = pageRef.current;
      return page && returned.active
        ? returned.showError(page, error)
        : showErrors(error);
    },
  });

  const creditText = useCreditText();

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
            { date: dayText(textOf(heldRecord.releaseDate), i18n.language) },
          )}
        </AlertTitle>
        {textOf(heldRecord.holdComment) ? (
          <AlertDescription>{textOf(heldRecord.holdComment)}</AlertDescription>
        ) : null}
      </Alert>
    ) : null;

  const creditOnly = creditWarnings.filter((item) => !isDueBeyond(item.reason));
  const strip: ReactNode = (
    <div className='mb-4 grid gap-3 empty:hidden'>
      {creditOnly.length ? (
        <CreditStrip warnings={creditOnly} refused={Boolean(refused)} />
      ) : (
        holdNote
      )}
      <DueDateStrip warnings={creditWarnings} />
    </div>
  );

  // ---- "Giữ thanh toán" (purchase invoices).
  const [holding, setHolding] = useState(false);
  // "Change Release Date" of a held invoice: the same dialog, with only the date.
  const [changing, setChanging] = useState(false);
  async function hold(body: {
    onHold: boolean;
    releaseDate: string | null;
    holdComment: string | null;
    changeRelease?: boolean;
  }): Promise<string | undefined> {
    const path = `${booksOff ? 'purchasing/invoices' : 'accounting/invoices/purchaseInvoice'}/${encodeURIComponent(id)}/hold`;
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
      setChanging(false);
      toaster.show({
        type: 'success',
        title: t(
          body.changeRelease
            ? 'accountingInvoice.hold.changed'
            : body.onHold
              ? 'accountingInvoice.hold.done'
              : 'accountingInvoice.hold.released',
        ),
      });
      return undefined;
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      return t(`docs.errors.${reason}`, {
        ...refusalData(error),
        defaultValue: t('accountingInvoice.hold.failed'),
      });
    }
  }

  const goNew = (form: 'return') =>
    navigate({
      pathname: `${listPath}/new`,
      search: `?returnAgainst=${encodeURIComponent(id)}&form=${form}${
        search ? `&${search.replace(/^\?/u, '')}` : ''
      }`,
    });

  const approved = status === 'approved';

  // A return of goods has its own screen under "Trả lại hàng mua"; a credit note stays here.
  if (
    kind.key === 'purchase' &&
    !noReturns &&
    bundle &&
    isGoodsReturn(bundle.record)
  )
    return (
      <Navigate to={`${returnPath('purchaseInvoice', id)}${search}`} replace />
    );

  return (
    <>
      <DocumentRecordDrawer
        type={kind.type}
        recordId={id}
        read={recordRead}
        width={DRAWER_WIDTH.invoice}
        // The frame owns the head, the required row, the property column and the bar (record-layout.md rule 34): one column under
        // 64rem of the drawer's width, two from there, so no `sideFromPx`.
        propertyColumn={!viewing}
        {...(viewing
          ? {
              shortView: true,
              sideColumn: false,
              leftColumn: (current: RecordPageContextValue) =>
                kind.key === 'sales' ? (
                  <InvoiceViewLeft page={current} />
                ) : (
                  <PurchaseViewLeft kind='invoice' page={current} />
                ),
              headerPrintLabel: t('print.button'),
            }
          : {})}
        ledgerType={booksOff ? undefined : kind.type}
        saveInHeader={false}
        // Rule 38: the title a person typed, on one line cut with CutText.
        purpose={({ record }) => {
          const title = textOf(record.title);
          return title && title !== textOf(record.number) ? (
            <CutText text={title} lines={1} />
          ) : (
            ''
          );
        }}
        // A buying list says so above its number, not "Hoá đơn mua hàng".
        typeLabel={({ record }) =>
          kind.key === 'purchase' && record.purchaseKind === 'buyingList'
            ? 'purchasingScreens.invoice.buyingList.kind'
            : viewing
              ? record.isReturn === true
                ? kind.key === 'sales'
                  ? 'shortForms.view.types.customerReturn'
                  : 'shortForms.view.types.returnInvoice'
                : kind.key === 'sales'
                  ? 'shortForms.view.types.invoice'
                  : 'shortForms.view.types.purchaseInvoice'
              : undefined
        }
        icon={
          viewing && kind.key === 'sales' && bundle?.record.isReturn === true
            ? Undo2
            : kind.icon
        }
        list={{ label: t(`${kind.copy}.title`), to: listTo }}
        recordHref={(other) =>
          `${listPath}/${encodeURIComponent(other)}${search}`
        }
        title={({ record }) => textOf(record.number) || textOf(record.title)}
        badges={(current) => (
          <>
            {/* The chips follow one rule for every accounting document (`AccountingDocumentBadges`). */}
            <AccountingDocumentBadges
              type={kind.type}
              recordId={id}
              record={current.record}
              // One badge, as in the list: waiting for a correction stands in place of the payment.
              payment={
                current.record.awaitingAdjustment !== true &&
                !takenOff(current.record)
              }
            >
              {shortEntry &&
              !isDraft &&
              current.record.status !== 'approved' &&
              isStatus(current.record.status) ? (
                <StatusBadge status={current.record.status} size='sm'>
                  {t(`docs.statuses.${current.record.status}`)}
                </StatusBadge>
              ) : null}
              {takenOff(current.record) ? (
                <StatusBadge
                  size='sm'
                  className='border-tone-green-border bg-tone-green-surface text-tone-green-foreground'
                >
                  {t('shortForms.view.debtTakenOff')}
                </StatusBadge>
              ) : null}
              {current.record.awaitingAdjustment === true ? (
                <StatusBadge
                  size='sm'
                  className='border-tone-violet-border bg-tone-violet-surface text-tone-violet-foreground'
                >
                  {t('purchasingScreens.invoice.status.awaitingAdjustment')}
                </StatusBadge>
              ) : null}
              {onTheWay(goods).length &&
              current.record.status === 'approved' ? (
                <StatusBadge
                  size='sm'
                  className='border-tone-cyan-border bg-tone-cyan-surface text-tone-cyan-foreground'
                >
                  {t('purchasingScreens.invoice.status.onWay')}
                </StatusBadge>
              ) : null}
              {current.record.onHold === true ? (
                <span className='text-xs font-semibold whitespace-nowrap text-muted-foreground'>
                  {t('accountingInvoice.holdMark')}
                </span>
              ) : null}
            </AccountingDocumentBadges>
          </>
        )}
        blocks={[
          'quickActions',
          'progress',
          'approval',
          'assignments',
          'related',
          'owner',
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
        tabs={[
          {
            value: 'info',
            label: t(
              viewing || shortEntry
                ? bundle?.record.isReturn === true
                  ? kind.key === 'sales'
                    ? 'shortForms.view.goodsCustomerBack'
                    : 'shortForms.view.goodsBack'
                  : kind.key === 'sales'
                    ? 'shortForms.view.goods'
                    : 'shortForms.purchaseView.goods'
                : 'accountingInvoice.tabs.items',
            ),
            count:
              (returned.active ? returned.count : undefined) ??
              typedLines(viewing ? undefined : edits?.draft.lines.items) ??
              (description && bundle
                ? draftOf(description, bundle.record).lines.items?.length
                : undefined),
            fields: [
              ...(description
                ? formFields(description).map((field) => field.name)
                : []),
              'lines',
            ],
            // A draft return is drawn from state of this screen: it follows every draw.
            deps: returned.active
              ? undefined
              : [
                  viewing,
                  kind,
                  description,
                  edits,
                  gate,
                  paymentsNode,
                  // What the strip above the form says.
                  JSON.stringify(creditWarnings),
                  Boolean(refused),
                  heldRecord?.onHold === true
                    ? `${textOf(heldRecord.releaseDate)} ${textOf(heldRecord.holdComment)}`
                    : '',
                ],
            content: (page) => {
              pageRef.current = page;
              if (viewing)
                return kind.key === 'sales' ? (
                  <InvoiceViewMain page={page} />
                ) : (
                  <PurchaseViewMain kind='invoice' page={page} />
                );
              if (returned.active)
                return (
                  <ReturnDraftTab
                    edit={returned}
                    type='salesInvoice'
                    page={page}
                    gate={gate}
                  />
                );
              return (
                <InfoTab
                  kind={kind}
                  page={page}
                  gate={gate}
                  description={description}
                  edits={edits}
                  onEdit={setEdits}
                  strip={strip}
                  paymentsNode={paymentsNode}
                />
              );
            },
          },
          {
            value: 'payments',
            label:
              shortEntry && kind.key !== 'sales'
                ? t('shortForms.purchaseView.pay')
                : invoiceWord(t, kind.key === 'sales', 'tabs.payments'),
            count: paymentsOf(bundle?.related.descendants ?? []).length,
            // An error in a row of the schedule or the advances opens this tab (a line key covers `<line>.<field>`).
            fields: ['paymentSchedule', 'advances'],
            content: (page) => (
              <InvoicePaymentsTab
                sale={kind.key === 'sales'}
                setSlot={holdPayments}
                payments={paymentsOf(page.bundle.related.descendants)}
                invoiceId={String(page.bundle.record.id ?? '')}
                advances={
                  (
                    page.bundle.record.lines as
                      Record<string, Record<string, unknown>[]> | undefined
                  )?.advances ?? []
                }
                linkTo={booksOff ? undefined : page.linkTo}
              />
            ),
          },
          ...(kind.key === 'sales' && viewing
            ? [
                {
                  value: 'links',
                  label: t('purchasingScreens.links.tab'),
                  content: (page: RecordPageContextValue) => (
                    <LinkedDocuments
                      rows={linkedRows(
                        relatedDocuments(page.bundle),
                        SALES_PAPERS,
                        t,
                      )}
                      empty={t('sales.screens.links.empty')}
                      slot='invoice-links'
                    />
                  ),
                },
              ]
            : []),
          ...(kind.key === 'purchase'
            ? [
                {
                  value: 'links',
                  label: t('purchasingScreens.links.tab'),
                  content: (page: RecordPageContextValue) => (
                    <InvoiceLinksTab goods={goods} bundle={page.bundle} />
                  ),
                },
              ]
            : []),
          {
            value: 'ledger',
            label: t('accountingDocument.ledger.tab'),
            // The entries are Kế toán's: with it off the tab is not there.
            hidden: booksOff,
            content: (page) => {
              pageRef.current = page;
              return (
                <LedgerTab
                  kind='invoice'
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
          const items = [];
          // "Trả hàng" of Mua hàng: goods that went into stock go back on their own screen, paid or not.
          if (
            kind.key === 'purchase' &&
            !noReturns &&
            mayReturn &&
            record.isReturn !== true &&
            touchesStock(goods) &&
            ['approved', 'active', 'completed'].includes(
              textOf(record.status),
            ) &&
            // The view of a confirmed invoice holds it as a button of its head.
            !(viewing && !phone && record.status === 'approved')
          )
            items.push({
              key: 'returnGoods',
              label: t('purchasingReturns.make'),
              icon: Undo2,
              onSelect: () =>
                void navigate(newReturnPath('purchaseInvoice', id)),
            });
          if (kind.key === 'purchase' && record.isReturn !== true)
            items.push(...landedItems);
          if (record.status !== 'approved') return items;
          // Returning goods that went into stock is a later step (the server refuses it).
          if (
            permissions.duplicate &&
            (!viewing || phone) &&
            record.isReturn !== true &&
            !(kind.key === 'purchase' && touchesStock(goods))
          )
            items.push(
              kind.key === 'sales'
                ? {
                    // Bán hàng dot 4: a sales return has its own screen (goods back, or a price reduction, with the refund choice).
                    key: 'return',
                    label: t('sales.returns.makeInvoice'),
                    icon: Undo2,
                    onSelect: () =>
                      void navigate(newSalesReturnPath('salesInvoice', id)),
                  }
                : {
                    key: 'return',
                    label: t('accountingInvoice.menu.return'),
                    icon: Undo2,
                    onSelect: () => void goNew('return'),
                  },
            );
          if (
            kind.key === 'purchase' &&
            canHold &&
            !shortEntry &&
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
          // purchase_invoice.js: a held invoice with something owed also offers "Change Release Date".
          if (
            kind.key === 'purchase' &&
            canHold &&
            record.isReturn !== true &&
            record.onHold === true &&
            Number(record.outstandingAmount) !== 0
          )
            items.push({
              key: 'change-release',
              label: t('accountingInvoice.menu.changeRelease'),
              icon: Hand,
              onSelect: () => setChanging(true),
            });
          if (
            canUnreconcile &&
            Math.abs(Number(record.outstandingAmount ?? 0)) !==
              Math.abs(Number(record.roundedTotal || record.grandTotal || 0))
          )
            items.push({
              key: 'unreconcile',
              label: t('accountingPayment.menu.unreconcile'),
              icon: Unlink,
              onSelect: () => setUnreconciling(true),
            });
          const owedNow = Number(record.outstandingAmount ?? 0) > 0;
          // A purchase invoice asks from Mua hàng's own request screens; a sales one only while Kế toán is on.
          if (
            (!booksOff || kind.key === 'purchase') &&
            canAsk &&
            owedNow &&
            record.isReturn !== true
          )
            items.push({
              key: 'paymentRequest',
              label: t('accounting.b13Invoice.paymentRequest'),
              icon: HandCoins,
              onSelect: requestFlow.start,
            });
          if (
            canDun &&
            kind.key === 'sales' &&
            owedNow &&
            record.isReturn !== true &&
            typeof record.dueDate === 'string' &&
            record.dueDate.slice(0, 10) < today()
          )
            items.push({
              key: 'dunning',
              label: t('accounting.b13Invoice.dunning'),
              icon: MailWarning,
              onSelect: () =>
                void navigate(
                  `/accounting/dunnings/new?fromInvoice=${encodeURIComponent(id)}`,
                ),
            });
          return items;
        }}
        stateActions={({ bundle: current }) => {
          const record = current.record;
          if (record.status !== 'approved') return null;
          const owed = Number(record.outstandingAmount ?? 0);
          // A return is paid back: "Hoàn tiền". The payment form starts from this invoice and comes back here once approved.
          const refund = record.isReturn === true || owed < 0;
          const showPay =
            kind.key === 'purchase' &&
            canPay &&
            owed > 0 &&
            record.onHold !== true;
          // A customer pays on the payment form with Kế toán on or off (the form shows a cash or bank source while it is off).
          const showRecord =
            (!booksOff || kind.key === 'sales') &&
            canPay &&
            owed !== 0 &&
            (kind.key !== 'purchase' || owed < 0) &&
            record.onHold !== true;
          // The view keeps the customer's return beside the money.
          const showReturn =
            viewing &&
            kind.key === 'sales' &&
            !phone &&
            record.isReturn !== true;
          const showReturnGoods =
            viewing &&
            !phone &&
            kind.key === 'purchase' &&
            !noReturns &&
            mayReturn &&
            record.isReturn !== true &&
            touchesStock(goods);
          // Nothing to offer (a paid invoice): no node at all, so the head knows its action row holds only "…".
          if (!showPay && !showRecord && !showReturn && !showReturnGoods)
            return null;
          return (
            <>
              {showReturnGoods ? (
                <Button
                  variant='outline'
                  className='pointer-coarse:min-h-11'
                  onClick={() =>
                    void navigate(newReturnPath('purchaseInvoice', id))
                  }
                >
                  <Undo2 aria-hidden />
                  {t('purchasingReturns.make')}
                </Button>
              ) : null}
              {showReturn ? (
                <Button
                  variant='outline'
                  className='pointer-coarse:min-h-11'
                  onClick={() =>
                    void navigate(newSalesReturnPath('salesInvoice', id))
                  }
                >
                  <Undo2 aria-hidden />
                  {t('shortForms.view.makeReturn')}
                </Button>
              ) : null}
              {/* Create > Payment (sales_invoice.js:96, purchase_invoice.js:121-127, hidden while the purchase invoice is on hold):
                  opens the full payment entry form prefilled from this invoice; the person looks, edits and saves it. */}
              {/* A supplier is paid on Mua hàng's own payment screen, with Kế toán on or off. */}
              {showPay ? (
                <Button
                  data-action='pay'
                  className='pointer-coarse:min-h-11'
                  onClick={() =>
                    void navigate(
                      `/purchasing/payments/new?invoice=${encodeURIComponent(id)}`,
                    )
                  }
                >
                  <Banknote aria-hidden />
                  {t('purchasingScreens.invoice.pay.action')}
                </Button>
              ) : null}
              {showRecord ? (
                <Button
                  data-action='record-payment'
                  className='pointer-coarse:min-h-11'
                  onClick={() =>
                    void navigate(
                      `${paymentNewPath({
                        booksOff,
                        refund,
                        type: kind.type,
                        id,
                        customer: textOf(record.customer),
                      })}&back=${encodeURIComponent(`${listPath}/${encodeURIComponent(id)}`)}`,
                    )
                  }
                >
                  <Banknote aria-hidden />
                  {refund
                    ? t('accountingInvoice.refund')
                    : invoiceWord(t, kind.key === 'sales', 'recordPayment')}
                </Button>
              ) : null}
            </>
          );
        }}
        submitGate={gate}
        frame={viewing ? 'record' : 'document'}
        // A buying list's maker and signer are the first rows of the one "Người" group.
        peopleLead={(current) =>
          kind.key === 'purchase' &&
          current.record.purchaseKind === 'buyingList' ? (
            <>
              {(['buyerName', 'signerName'] as const).map((name) => (
                <PropertyRow
                  key={name}
                  label={t(`purchasingScreens.invoice.buyingList.${name}`)}
                >
                  {typeof current.record[name] === 'string' &&
                  current.record[name] ? (
                    current.record[name]
                  ) : (
                    <span className='text-muted-foreground'>
                      {t('purchasingScreens.invoice.buyingList.noPerson')}
                    </span>
                  )}
                </PropertyRow>
              ))}
            </>
          ) : null
        }
        {...(kind.key === 'purchase'
          ? {
              stateActionsLast: true,
              fillActionsOnPhone: true,
              submitInBarOnPhone: true,
              submitInBar:
                shortEntry &&
                bundle !== undefined &&
                usesShortInvoice({
                  purchaseKind: textOf(bundle.record.purchaseKind),
                  returnAgainst: textOf(bundle.record.returnAgainst),
                  isReturn: textOf(bundle.record.isReturn),
                  isDebitNote: textOf(bundle.record.isDebitNote),
                }),
            }
          : {})}
        {...(returned.active
          ? { submitInBar: true, submitInBarOnPhone: true }
          : {})}
        {...(kind.key === 'sales' &&
        shortEntry &&
        bundle !== undefined &&
        usesShortSale({
          returnAgainst: textOf(bundle.record.returnAgainst),
          isReturn: textOf(bundle.record.isReturn),
          isDebitNote: textOf(bundle.record.isDebitNote),
        })
          ? { submitInBar: true, submitInBarOnPhone: true }
          : {})}
        // The view screen wears the one small label every other paper wears; the road behind an arrow is not offered there.
        singleStatus={({ record }) =>
          record.status === 'approved' || (shortEntry && !isDraft)
        }
        dirtyCount={
          returned.active
            ? returned.dirtyCount
            : description && edits
              ? editedCells(edits.base, edits.draft)
              : 0
        }
        dirty={unsaved}
        onSave={saveNow}
        onDiscard={() => {
          setEdits(undefined);
          returned.discard();
        }}
        watch={[`documents/${kind.type}`]}
      />
      <PostingConfirm
        ref={postingRef}
        number={number}
        // Asked only when the press takes effect at once (`SubmitGate.before`), so never in the words of sending.
        wording={kind.key === 'purchase' ? 'purchase' : 'books'}
        warnings={creditOnly.map(creditText)}
      />
      <HoldDialog
        key={String(bundle?.record.onHold === true)}
        open={holding && approved && kind.key === 'purchase'}
        number={number}
        holding={bundle?.record.onHold === true}
        onClose={() => setHolding(false)}
        onDone={hold}
      />
      {requestFlow.dialog}
      <HoldDialog
        key={`change-${changing}-${textOf(bundle?.record.releaseDate)}`}
        open={changing && approved && kind.key === 'purchase'}
        number={number}
        holding
        changing
        releaseDate={textOf(bundle?.record.releaseDate)}
        onClose={() => setChanging(false)}
        onDone={hold}
      />
      <UnreconcileDialog
        open={unreconciling && approved}
        invoice={{
          type: kind.type,
          id,
          number,
          partyType: kind.key === 'sales' ? 'customer' : 'supplier',
          party: bundle ? textOf(bundle.record[kind.party]) : '',
        }}
        onClose={() => setUnreconciling(false)}
        onDone={(made) => {
          setUnreconciling(false);
          toaster.show({
            type: 'success',
            title: t('accountingPayment.unreconcile.done', {
              number: made.join(', '),
            }),
          });
        }}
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
/** Where the papers of a sales invoice open. */
/** A confirmed sales return that came off the debt of the invoice it corrects. */
const takenOff = (record: Readonly<Record<string, unknown>>): boolean =>
  record.isReturn === true &&
  record.updateOutstandingForSelf === false &&
  ['approved', 'completed'].includes(String(record.status));

const SALES_PAPERS: Readonly<Record<string, string>> = {
  quotation: '/sales/quotations',
  salesOrder: '/sales/orders',
  deliveryNote: '/sales/delivery-notes',
  salesInvoice: '/sales/sales-invoices',
};

export function SalesInvoiceRecordPage(): ReactElement {
  return <InvoiceRecordPage kind={INVOICE_KINDS.sales} />;
}

export function PurchaseInvoiceRecordPage(): ReactElement {
  return <InvoiceRecordPage kind={INVOICE_KINDS.purchase} />;
}
