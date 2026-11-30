import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Banknote,
  Boxes,
  FileDiff,
  Hand,
  HandCoins,
  MailWarning,
  Undo2,
  Unlink,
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

import { AccountingDocumentBadges } from '#components/accounting-document/document-badges';
import { AfterApprovalEditor } from '#components/accounting-document/after-approval-editor';
import { AfterApprovalTrigger } from '#components/accounting-document/after-approval-trigger';
import { LedgerTab } from '#components/accounting-document/ledger-tab';
import { DeferredScheduleTab } from '../deferred/schedule-tab.js';
import { showsSchedule } from '../deferred/model.js';
import { useDeferredSchedule } from '../deferred/use-schedule.js';
import { PostingConfirmDialog } from '#components/accounting-document/posting-confirm';
import { UnreconcileDialog } from '#components/accounting-document/unreconcile-dialog';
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
import { Button } from '#components/ui/button';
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
  type LineDraft,
} from '../../catalogs/form-model.js';
import {
  useDocumentCan,
  useRouteCan,
} from '../../../routing/document-view-access.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import { useAssetWrites } from '../assets/depreciation.js';
import { AssetLink } from '../assets/asset-link.js';
import { rowsWithoutCard, useInvoiceCards } from '../assets/purchase-cards.js';
import { useRoutePaths } from '../home/use-route-paths.js';
import { PAYMENT_TYPE } from '../payments/kinds.js';
import { today, withPseudo } from './draft.js';
import { useInvoiceSettings } from './engine.js';
import { CreditApprovalDialog } from '#components/accounting-document/credit-dialog';
import {
  creditCrossed,
  type CreditCheck,
} from '#components/accounting-document/credit-check';
import {
  BudgetNotices,
  useBudgetPreviewWarnings,
} from '#components/accounting-document/budget-notice';
import { CreditStrip, DueDateStrip } from './notices.js';
import {
  isDueBeyond,
  useCreditText,
  type CreditWarning,
} from './notice-text.js';
import { editedCells, rebase } from './edited.js';
import { InvoiceForm as InvoiceFormView } from './form.js';
import { InvoiceView } from './view.js';
import { PayDialog } from './pay-dialog.js';
import { INVOICE_KINDS, checkConfigOf, type InvoiceKind } from './kinds.js';

/** A form being edited, and the version of the record it started from. */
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
  settings,
  page,
  description,
  edits,
  onEdit,
  afterOpen,
  onAfterOpen,
  strip,
}: {
  readonly kind: InvoiceKind;
  readonly settings: ReturnType<typeof useInvoiceSettings>['settings'];
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  /** "Sửa sau khi duyệt" is open: the trigger is in the header bar, the card is here. */
  readonly afterOpen: boolean;
  readonly onAfterOpen: (open: boolean) => void;
  readonly strip: ReactNode;
}): ReactElement {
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
  const stored = withPseudo(draftOf(description, record));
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
  const rowName = (row: LineDraft, index: number) =>
    `${index + 1}. ${row.values.itemName || row.values.itemCode || ''}`.trim();
  const afterApproval =
    status === 'approved' ? (
      <AfterApprovalEditor
        type={kind.type}
        id={String(record.id)}
        record={record}
        label={label}
        open={afterOpen}
        onOpenChange={onAfterOpen}
        rows={[
          {
            table: 'items',
            title: t('accountingInvoice.doc.items.title'),
            columns: [
              {
                key: kind.itemAccount,
                label: t(
                  description.lines
                    .find((line) => line.key === 'items')
                    ?.fields.find((item) => item.name === kind.itemAccount)
                    ?.title ?? kind.itemAccount,
                ),
                kind: 'account',
              },
              {
                key: 'costCenter',
                label: t('accountingInvoice.doc.afterApproval.costCenter'),
                kind: 'costCenter',
              },
              ...(kind.key === 'sales' && settings.enableDiscountAccounting
                ? [
                    {
                      key: 'discountAccount',
                      label: t(
                        'accountingInvoice.doc.afterApproval.discountAccount',
                      ),
                      kind: 'account' as const,
                    },
                  ]
                : []),
            ],
            rows: (draft.lines.items ?? []).map((row, index) => ({
              id: row.key,
              name: rowName(row, index),
              values: row.values,
            })),
          },
          {
            table: 'taxes',
            title: t('accountingInvoice.taxesTitle'),
            columns: [
              {
                key: 'accountHead',
                label: t('accountingInvoice.doc.columns.account'),
                kind: 'account',
              },
              {
                key: 'costCenter',
                label: t('accountingInvoice.doc.afterApproval.costCenter'),
                kind: 'costCenter',
              },
            ],
            rows: (draft.lines.taxes ?? []).map((row, index) => ({
              id: row.key,
              name: `${index + 1}. ${row.values.description || ''}`.trim(),
              values: row.values,
            })),
          },
        ]}
        onSaved={page.reload}
      />
    ) : undefined;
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
          save={{
            primary: {
              label: t('accountingInvoice.doc.save'),
              onSelect: () => void page.save(),
              shortcut: 'Ctrl S',
            },
            busy: page.saving,
            edited,
            pageSaves: true,
            onDiscard: () => {
              onEdit(undefined);
              page.replaceErrors({});
            },
          }}
        />
      ) : (
        <InvoiceView
          kind={kind}
          description={description}
          draft={draft}
          record={record}
          refs={page.bundle.refs?.catalogs}
          status={status}
          afterApproval={afterApproval}
          strip={strip}
        />
      )}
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
  const [searchParams, setSearchParams] = useSearchParams();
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
  // "Ghi nhận thanh toán" makes a payment entry; "Gỡ đối trừ" is the reconciliation tool's own permission.
  const canPay = useDocumentCan(PAYMENT_TYPE, 'create').can;
  // "Tạo" menu of ERPNext: the dunning (an overdue sales invoice) and the payment request (an invoice still owed).
  const canDun = useDocumentCan('dunning', 'create').can;
  const canAsk = useDocumentCan('paymentRequest', 'create').can;
  // B20-3: "Tạo thẻ" makes the cards an approved purchase invoice should have made and has not (`makeAssets`).
  const canMakeCards = useDocumentCan('asset', 'create').can;
  const assetWrites = useAssetWrites();
  const canUnreconcile = useRouteCan({
    resource: { type: 'settings', id: 'accounting.reconciliation' },
    action: 'unreconcile',
  }).can;
  const [unreconciling, setUnreconciling] = useState(false);
  const [paying, setPaying] = useState<{ readonly refund: boolean }>();
  const [edits, setEdits] = useState<Edits>();
  const [afterOpen, setAfterOpen] = useState(false);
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
  const watched = kind.key === 'sales' && isDraft && Boolean(bundle) && !dirty;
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

  const [creditAsk, setCreditAsk] = useState<{
    readonly check: CreditCheck;
    readonly go: () => Promise<void>;
  }>();
  const ageingPath = useRoutePaths(['accountingAgingReceivable']).get(
    'accountingAgingReceivable',
  );
  // "Lưu và duyệt" of the add form lands here with `?approve=1`: the draft is approved through the same questions as a click.
  const wantsApprove = searchParams.get('approve') === '1';
  const dropApprove = useCallback(
    () =>
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.delete('approve');
          return next;
        },
        { replace: true },
      ),
    [setSearchParams],
  );
  useEffect(() => {
    if (wantsApprove && bundle && !isDraft) dropApprove();
  }, [wantsApprove, bundle, isDraft, dropApprove]);
  const previewBudget = useBudgetPreviewWarnings();
  const [budgetNotes, setBudgetNotes] = useState<readonly ReactNode[] | null>(
    [],
  );
  const gate: SubmitGate = {
    autoStart: wantsApprove && isDraft,
    onAutoStarted: dropApprove,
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
        // A sales invoice asks first what approving would do to the customer's credit; the person is told before the server refuses.
        if (kind.key === 'sales') {
          try {
            const { data } = await api.request<{ data: CreditCheck }>({
              path: `accounting/invoices/salesInvoice/${encodeURIComponent(id)}/creditCheck`,
            });
            if (creditCrossed(data)) {
              setCreditAsk({ check: data, go });
              return;
            }
          } catch {
            // The check is a courtesy: when it cannot be read the ordinary question follows and the server still decides.
          }
        }
        setBudgetNotes(null);
        setConfirm({ go });
        setBudgetNotes(await previewBudget(kind.type, id));
      })();
    },
    onError: showErrors,
  };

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
      <BudgetNotices
        bare
        voucherType={kind.type}
        voucherId={id}
        approved={heldRecord?.status === 'approved'}
        version={bundle?.record.updatedAt}
      />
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
  // The rows that buy an asset and have no card: read only for an approved purchase invoice that has such a row.
  const assetRows = (
    description && bundle
      ? (draftOf(description, bundle.record).lines.items ?? [])
      : []
  ).filter((row) => row.values.isFixedAsset === 'true');
  const invoiceCards = useInvoiceCards(
    id,
    kind.key === 'purchase' && approved && assetRows.length > 0,
  );
  const cardless = invoiceCards.cards
    ? rowsWithoutCard(assetRows, invoiceCards.cards)
    : [];
  // The cards of an invoice just approved can be made a moment after the page was read: while a row still lacks its card, read the cards
  // again (at most 5 times, 1.5 s apart) and, once the count grows, read the page again so "Liên quan" lists them.
  const cardCount = invoiceCards.cards?.length ?? -1;
  const knownCountRef = useRef(cardCount);
  const reloadCards = invoiceCards.reload;
  useEffect(() => {
    if (cardCount < 0) return;
    if (cardCount > knownCountRef.current && knownCountRef.current >= 0)
      pageRef.current?.reload();
    knownCountRef.current = cardCount;
  }, [cardCount]);
  useEffect(() => {
    if (cardless.length === 0) return;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      reloadCards();
      if (tries >= 5) clearInterval(timer);
    }, 1500);
    return () => clearInterval(timer);
  }, [cardless.length, reloadCards]);
  const makeCards = async (): Promise<void> => {
    try {
      const made = await assetWrites.makeAssets(id);
      toaster.show({
        type: 'success',
        title: t(
          made.length
            ? 'accounting.assetInvoice.cardsMade'
            : 'accounting.assetInvoice.cardsNone',
          { count: made.length },
        ),
      });
      invoiceCards.reload();
    } catch (error) {
      const reason = (error as { reason?: string } | null)?.reason ?? '';
      toaster.show({
        type: 'error',
        title:
          reason && t(`docs.errors.${reason}`) !== `docs.errors.${reason}`
            ? t(`docs.errors.${reason}`)
            : t('accounting.assetInvoice.cardsFailed'),
      });
    }
  };
  // B19: the "Lịch phân bổ" tab, for an invoice with a deferred row that was approved (the server reads rows with the switch on).
  const deferred = useDeferredSchedule(
    kind.type,
    id,
    status === 'approved' || status === 'cancelled',
  );

  return (
    <>
      <DocumentRecordDrawer
        type={kind.type}
        recordId={id}
        width={DRAWER_WIDTH.invoice}
        // The reading table of the item rows needs about 700px: the side column stands beside the fields only from 1100px.
        sideFromPx={1100}
        icon={kind.icon}
        list={{ label: t(`${kind.copy}.title`), to: listTo }}
        recordHref={(other) =>
          `${listPath}/${encodeURIComponent(other)}${search}`
        }
        title={({ record }) => textOf(record.number) || textOf(record.title)}
        badges={(current) => (
          <>
            <BundleReport bundle={current} onBundle={setBundle} />
            {/* The chips follow one rule for every accounting document (`AccountingDocumentBadges`). */}
            <AccountingDocumentBadges
              type={kind.type}
              recordId={id}
              record={current.record}
              payment
            >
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
                  settings={settings}
                  page={page}
                  description={description}
                  edits={edits}
                  onEdit={setEdits}
                  afterOpen={afterOpen}
                  onAfterOpen={setAfterOpen}
                  strip={
                    <>
                      {strip}
                      {invoiceCards.cards?.length ? (
                        <p
                          data-slot='invoice-asset-cards'
                          className='mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm'
                        >
                          <span className='text-muted-foreground'>
                            {t('accounting.assetInvoice.cardsOf')}
                          </span>
                          {invoiceCards.cards.map((card) => (
                            <AssetLink key={card.id} id={card.id} />
                          ))}
                        </p>
                      ) : null}
                    </>
                  }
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
          {
            value: 'deferred',
            label: t('accounting.deferred.schedule.tab'),
            hidden: !showsSchedule(status, deferred.schedule),
            content: (
              <DeferredScheduleTab
                schedule={deferred.schedule}
                loading={deferred.loading}
                failed={deferred.failed}
                cancelled={status === 'cancelled'}
              />
            ),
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
          if (kind.key === 'purchase' && canMakeCards && cardless.length > 0)
            items.push({
              key: 'makeAssets',
              label: t('accounting.assetInvoice.makeCards'),
              icon: Boxes,
              onSelect: () => void makeCards(),
            });
          const owedNow = Number(record.outstandingAmount ?? 0) > 0;
          if (canAsk && owedNow && record.isReturn !== true)
            items.push({
              key: 'paymentRequest',
              label: t('accounting.b13Invoice.paymentRequest'),
              icon: HandCoins,
              onSelect: () =>
                void navigate(
                  `/accounting/payment-requests/new?fromInvoice=${kind.type}:${encodeURIComponent(id)}`,
                ),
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
          return (
            <>
              {/* Third tier (ghost): the rare fix of an approved invoice sits with the buttons, not on a row of its own. */}
              {afterOpen ? null : (
                <AfterApprovalTrigger onOpen={() => setAfterOpen(true)} />
              )}
              {canPay && owed !== 0 ? (
                // First tier: the one thing to do with an approved invoice that is still owed.
                <Button
                  data-action='record-payment'
                  className='pointer-coarse:min-h-11'
                  onClick={() => setPaying({ refund })}
                >
                  <Banknote aria-hidden />
                  {t(
                    refund
                      ? 'accountingInvoice.refund'
                      : 'accountingInvoice.recordPayment',
                  )}
                </Button>
              ) : null}
            </>
          );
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
        frame='document'
        singleStatus={({ record }) => record.status === 'approved'}
        dirtyCount={
          description && edits ? editedCells(edits.base, edits.draft) : 0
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
          budgetNotes === null
            ? null
            : [...creditOnly.map(creditText), ...budgetNotes]
        }
        onConfirm={async () => {
          const pending = confirm;
          setConfirm(undefined);
          await pending?.go();
        }}
        onClose={() => setConfirm(undefined)}
      />
      <CreditApprovalDialog
        open={creditAsk !== undefined}
        check={creditAsk?.check ?? null}
        number={number}
        onOpenAgeing={
          ageingPath && creditAsk?.check.customer
            ? () => {
                const customer = creditAsk.check.customer ?? '';
                setCreditAsk(undefined);
                void navigate(
                  `${ageingPath}?parties=${encodeURIComponent(customer)}`,
                );
              }
            : undefined
        }
        onApprove={async () => {
          const pending = creditAsk;
          setCreditAsk(undefined);
          await pending?.go();
        }}
        onClose={() => setCreditAsk(undefined)}
      />
      <HoldDialog
        key={String(bundle?.record.onHold === true)}
        open={holding && approved && kind.key === 'purchase'}
        number={number}
        holding={bundle?.record.onHold === true}
        onClose={() => setHolding(false)}
        onDone={hold}
      />
      <PayDialog
        open={paying !== undefined && approved}
        kind={kind}
        invoiceId={id}
        number={number}
        refund={paying?.refund ?? false}
        onClose={() => setPaying(undefined)}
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
export function SalesInvoiceRecordPage(): ReactElement {
  return <InvoiceRecordPage kind={INVOICE_KINDS.sales} />;
}

export function PurchaseInvoiceRecordPage(): ReactElement {
  return <InvoiceRecordPage kind={INVOICE_KINDS.purchase} />;
}
