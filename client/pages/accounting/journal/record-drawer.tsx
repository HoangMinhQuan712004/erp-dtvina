import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenText, Undo2 } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { AfterApprovalEditor } from '#components/accounting-document/after-approval-editor';
import { AfterApprovalTrigger } from '#components/accounting-document/after-approval-trigger';
import { LedgerTab } from '#components/accounting-document/ledger-tab';
import { BudgetNotices, useBudgetPreviewWarnings } from '#components/accounting-document/budget-notice';
import { PostingConfirmDialog } from '#components/accounting-document/posting-confirm';
import { AccountingDocumentBadges } from '#components/accounting-document/document-badges';
import { DatePicker } from '#components/date-picker';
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
import { StatusBadge } from '#components/status-badge';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import type { SubmitGate } from '#components/approval/submit-actions';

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
import { useCatalogLinks } from '../../catalogs/links.js';
import { useRepeatMenu } from '../recurring/repeat-menu.js';
import { JOURNAL_HEAD, JOURNAL_KEY } from './config.js';
import { editedCells } from './edited.js';
import { JournalFields } from './form.js';
import { withoutZeroSides } from './lines-spec.js';

/** A form being edited, and the version of the record it started from. */
interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

interface Link {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
}

interface Relation {
  readonly reversalOf: Link | null;
  readonly reversedBy: Link | null;
}

interface Warning {
  readonly reason: string;
  readonly line?: number;
  readonly account?: string;
  readonly accounts?: readonly string[];
}

/** "Liên quan": the entry this one reverses and the one that reverses it. */
function Related({
  page,
  relation,
}: {
  readonly page: RecordPageContextValue;
  readonly relation: Relation | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!relation || (!relation.reversalOf && !relation.reversedBy)) return null;
  const link = (item: Link) => (
    <Link
      to={page.linkTo(JOURNAL_KEY, item.id, item.number)}
      className='font-medium underline underline-offset-4'
    >
      {item.number ?? item.id}
    </Link>
  );
  return (
    <div
      data-slot='journal-related'
      className='flex flex-col gap-1 rounded-lg border bg-muted/40 px-3 py-2 text-sm'
    >
      {relation.reversalOf ? (
        <p>
          {t('accountingDocument.journal.reversalOf')}{' '}
          {link(relation.reversalOf)}
        </p>
      ) : null}
      {relation.reversedBy ? (
        <p>
          {t('accountingDocument.journal.reversedBy')}{' '}
          {link(relation.reversedBy)}
        </p>
      ) : null}
    </div>
  );
}

function InfoTab({
  page,
  description,
  edits,
  onEdit,
  relation,
  afterOpen,
  onAfterOpen,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly relation: Relation | undefined;
  readonly afterOpen: boolean;
  readonly onAfterOpen: (open: boolean) => void;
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
  const stored = withoutZeroSides(draftOf(description, record));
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
      JOURNAL_HEAD,
    );
    const moved = movedProblems(page.errors, draft, next);
    const still = Object.fromEntries(
      Object.entries(moved).filter(
        ([path]) =>
          found[path] ||
          // The balance is checked by the server: the error stays until the amounts change.
          !(path.startsWith('lines.')
            ? next.lines !== draft.lines
            : path === 'difference'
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
  const approved = record.status === 'approved';
  return (
    <div ref={rootRef} data-slot='journal-info-tab'>
      <BudgetNotices
        voucherType={JOURNAL_KEY}
        voucherId={String(record.id)}
        approved={approved}
        version={page.refreshKey}
      />
      <JournalFields
        description={description}
        draft={draft}
        onChange={page.editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        idPrefix='journal'
        status={textOf(record.status)}
        related={<Related page={page} relation={relation} />}
        afterApproval={
          approved ? (
            <AfterApprovalEditor
              type={JOURNAL_KEY}
              id={String(record.id)}
              record={record}
              label={(key) => {
                const field = description.fields.find(
                  (item) => item.name === key,
                );
                return field ? t(field.title) : key;
              }}
              open={afterOpen}
              onOpenChange={onAfterOpen}
              onSaved={page.reload}
              // `journal_entry_account.cost_center` is `allow_on_submit` in ERPNext: each line's cost centre may change after
              // approval (the server takes `lines.accounts.<id>.costCenter` and writes the ledgers again).
              rows={[
                {
                  table: 'accounts',
                  title: t('accountingJournal.linesTitle'),
                  columns: [
                    {
                      key: 'costCenter',
                      label: t(
                        'accountingInvoice.doc.afterApproval.costCenter',
                      ),
                      kind: 'costCenter',
                    },
                  ],
                  rows: (draft.lines.accounts ?? []).map((row, index) => ({
                    id: row.key,
                    name: `${index + 1}. ${
                      page.bundle.refs?.catalogs?.account?.[
                        row.values.account ?? ''
                      ]?.name ?? ''
                    }`.trim(),
                    values: row.values,
                  })),
                },
              ]}
            />
          ) : undefined
        }
        bar={
          page.editable
            ? {
                onSave: () => void page.save(),
                busy: page.saving,
                edited: editedCells(kept?.base ?? stored, draft),
                pageSaves: true,
                onDiscard: () => {
                  onEdit(undefined);
                  page.replaceErrors({});
                },
              }
            : undefined
        }
      />
    </div>
  );
}

function ReverseDialog({
  open,
  number,
  onClose,
  onReverse,
}: {
  readonly open: boolean;
  readonly number: string;
  readonly onClose: () => void;
  readonly onReverse: (postingDate: string) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const [date, setDate] = useState(() => {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  });
  const [busy, setBusy] = useState(false);
  async function go(): Promise<void> {
    setBusy(true);
    try {
      await onReverse(date);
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
          lead={<TileLead icon={Undo2} tone='amber' />}
          eyebrow={t('accountingDocument.reverse.eyebrow')}
          title={t('accountingDocument.reverse.title', { number })}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t('accountingDocument.reverse.action'),
            busy,
            disabled: !date,
            onClick: () => void go(),
          }}
        />
      }
    >
      <FormSection description={t('accountingDocument.reverse.description')}>
        <div className='flex flex-col gap-1.5'>
          <label htmlFor='journal-reverse-date' className='text-sm font-medium'>
            {t('accountingDocument.reverse.postingDate')}
          </label>
          <DatePicker
            id='journal-reverse-date'
            value={date}
            onChange={setDate}
            label={t('accountingDocument.reverse.postingDate')}
          />
        </div>
      </FormSection>
    </FormDialog>
  );
}

function JournalRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const search = usePageSearch();
  const [searchParams, setSearchParams] = useSearchParams();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${JOURNAL_KEY}`,
  );
  const description = described.data?.data;
  const links = useCatalogLinks('accounting');
  const listPath = links.listPath(JOURNAL_KEY) ?? '/accounting/journal-entries';
  const listTo = `${listPath}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const [edits, setEdits] = useState<Edits>();
  const [afterOpen, setAfterOpen] = useState(false);
  const [bundle, setBundle] = useState<RecordPageBundle>();
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const repeatItems = useRepeatMenu('journalEntry');
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;
  const status = bundle ? textOf(bundle.record.status) : '';

  const relationRead = useListData<{ data: Relation }>(
    `accounting/journalEntries/${encodeURIComponent(id)}/reversal`,
    { active: Boolean(bundle) },
  );
  const relation = relationRead.data?.data;

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const found = problems.local(
      problemsOf(
        description,
        edits.draft,
        (field) => t(field.title),
        JOURNAL_HEAD,
      ),
    );
    if (Object.keys(found).length) throw invalidForm(found);
    const path = recordPath(JOURNAL_KEY, id);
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
    announceDataChange({ scopes: [`documents/${JOURNAL_KEY}`] });
  }, [api, description, edits, id, problems, submission, t]);

  // ---- "Xác nhận": ask before posting, with the server's cautions in front of the person.
  const [confirm, setConfirm] = useState<{
    readonly go: () => Promise<void>;
  }>();
  const [warnings, setWarnings] = useState<readonly Warning[] | null>(null);
  // What approving would let through of a budget (`preview` → `warnings`), asked with the cautions.
  const previewBudget = useBudgetPreviewWarnings();
  const [budgetNotes, setBudgetNotes] = useState<readonly ReactNode[]>([]);

  /** Shows a refusal at its cell: the errors go to the form, and the person is taken to the tab that holds it. */
  const showErrors = useCallback(
    (error: unknown): boolean => {
      const page = pageRef.current;
      if (!page || !description || !bundle) return false;
      const draft =
        edits?.draft ?? withoutZeroSides(draftOf(description, bundle.record));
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

  // "Lưu và duyệt" of the add form lands here with `?approve=1`: the draft is approved through the same questions as a click.
  const wantsApprove = searchParams.get('approve') === '1';
  const status0 = status === 'draft' || status === 'returned';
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
    if (wantsApprove && bundle && !status0) dropApprove();
  }, [wantsApprove, bundle, status0, dropApprove]);

  const gate: SubmitGate = {
    autoStart: wantsApprove && status0,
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
                title: t('accountingDocument.journal.saveFirstFailed'),
              });
            return;
          }
        }
        setWarnings(null);
        setBudgetNotes([]);
        setConfirm({ go });
        void previewBudget(JOURNAL_KEY, id).then(setBudgetNotes);
        try {
          const { data } = await api.request<{
            data: { warnings: Warning[] };
          }>({
            path: `accounting/journalEntries/${encodeURIComponent(id)}/warnings`,
          });
          setWarnings(data.warnings);
        } catch {
          // The cautions are only advice: the question is asked without them.
          setWarnings([]);
        }
      })();
    },
    onError: showErrors,
  };

  function warningText(warning: Warning): ReactNode {
    const names = (ids: readonly string[]) =>
      ids
        .map((value) => bundle?.refs?.catalogs?.account?.[value]?.name ?? value)
        .join(', ');
    return t(`accountingDocument.warnings.${warning.reason}`, {
      defaultValue: warning.reason,
      line: warning.line ?? '',
      account: warning.account ? names([warning.account]) : '',
      accounts: warning.accounts ? names(warning.accounts) : '',
    });
  }

  // ---- "Đảo bút toán"
  const [reversing, setReversing] = useState(false);
  async function reverse(postingDate: string): Promise<void> {
    const path = `accounting/journalEntries/${encodeURIComponent(id)}/reverse`;
    const body = { postingDate };
    try {
      // The operation key comes from the submission provider (a retried click makes one reversal, not two).
      const data = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: { id: string } }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then((answer) => answer.data),
      );
      if (!data) return;
      announceDataChange({ scopes: [`documents/${JOURNAL_KEY}`] });
      setReversing(false);
      toaster.show({
        type: 'success',
        title: t('accountingDocument.reverse.done'),
      });
      await navigate({
        pathname: `${listPath}/${encodeURIComponent(data.id)}`,
        search: withoutRecordTab(search),
      });
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, {
          defaultValue: t('accountingDocument.reverse.failed'),
        }),
      });
    }
  }

  const number = bundle ? textOf(bundle.record.number) : '';
  const isDraft = status === 'draft' || status === 'returned';

  return (
    <>
      <DocumentRecordDrawer
        type={JOURNAL_KEY}
        recordId={id}
        width={DRAWER_WIDTH.invoice}
        sideFromPx={1100}
        icon={BookOpenText}
        list={{ label: t('accountingDocument.journal.title'), to: listTo }}
        recordHref={(other) =>
          `${listPath}/${encodeURIComponent(other)}${search}`
        }
        title={({ record }) => textOf(record.number) || textOf(record.title)}
        badges={(current) => (
          <>
            <BundleReport bundle={current} onBundle={setBundle} />
            <AccountingDocumentBadges
              type={JOURNAL_KEY}
              recordId={id}
              record={current.record}
            >
              {current.record.reversalOf ? (
                <StatusBadge tone='neutral' size='sm'>
                  {t('accountingDocument.journal.reversalBadge')}
                </StatusBadge>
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
            label: t('accountingDocument.journal.infoTab'),
            fields: [
              ...(description
                ? formFields(description).map((field) => field.name)
                : []),
              'lines',
              'difference',
            ],
            content: (page) => {
              pageRef.current = page;
              return (
                <InfoTab
                  page={page}
                  description={description}
                  edits={edits}
                  onEdit={setEdits}
                  relation={relation}
                  afterOpen={afterOpen}
                  onAfterOpen={setAfterOpen}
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
                  type={JOURNAL_KEY}
                  recordId={id}
                  status={textOf(page.bundle.record.status)}
                  version={page.refreshKey}
                  dirty={dirty}
                />
              );
            },
          },
        ]}
        menuItems={({ record, permissions }) => [
          ...(record.status === 'approved' && permissions.duplicate
            ? [
                {
                  key: 'reverse',
                  label: t('accountingDocument.reverse.menu'),
                  icon: Undo2,
                  disabled:
                    Boolean(relation?.reversedBy) || Boolean(record.reversalOf),
                  onSelect: () => setReversing(true),
                },
              ]
            : []),
          ...repeatItems(record),
        ]}
        stateActions={({ bundle: current }) =>
          current.record.status === 'approved' && !afterOpen ? (
            <AfterApprovalTrigger onOpen={() => setAfterOpen(true)} />
          ) : null
        }
        submitGate={gate}
        cancelNote={({ record }) =>
          // A draft has no entries to reverse: the sentence is for a posted entry only.
          record.status === 'approved'
            ? t('accountingDocument.journal.cancelNote')
            : null
        }
        frame='document'
        dirtyCount={
          description && edits ? editedCells(edits.base, edits.draft) : 0
        }
        dirty={dirty}
        onSave={save}
        onDiscard={() => setEdits(undefined)}
        watch={[`documents/${JOURNAL_KEY}`]}
      />
      <PostingConfirmDialog
        open={confirm !== undefined}
        number={number}
        warnings={
          warnings === null
            ? null
            : [...warnings.map(warningText), ...budgetNotes]
        }
        onConfirm={async () => {
          const pending = confirm;
          setConfirm(undefined);
          await pending?.go();
        }}
        onClose={() => setConfirm(undefined)}
      />
      <ReverseDialog
        open={reversing && !isDraft}
        number={number}
        onClose={() => setReversing(false)}
        onReverse={reverse}
      />
    </>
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

/** A journal entry's drawer over its list: the shared record page with the entries tab and the posting question. */
export function JournalRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <JournalRecord key={id} id={id} />;
}
