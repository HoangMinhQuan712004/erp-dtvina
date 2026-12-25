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

import { CutText } from '#components/cut-text';
import type { DocumentTypeDescription } from '#components/document-list';
import { AllowOnSubmitProvider } from '#components/accounting-document/allow-on-submit';
import type { DocMetaItem } from '#components/document-form';
import { LedgerTab } from '#components/accounting-document/ledger-tab';
import {
  PostingConfirm,
  type PostingConfirmHandle,
} from '#components/accounting-document/posting-confirm';
import { AccountingDocumentBadges } from '#components/accounting-document/document-badges';
import { DRAWER_WIDTH } from '#components/drawer-widths';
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

/** "Liên quan": the entry this one reverses and the one that reverses it, as two facts of the head's facts line (rule 3). */
function relatedFacts(
  page: RecordPageContextValue,
  relation: Relation | undefined,
  t: (key: string) => string,
): DocMetaItem[] {
  if (!relation) return [];
  const link = (item: Link) => (
    <Link
      to={page.linkTo(JOURNAL_KEY, item.id, item.number)}
      className='font-medium text-primary underline-offset-4 hover:underline'
    >
      {item.number ?? item.id}
    </Link>
  );
  return [
    ...(relation.reversalOf
      ? [
          {
            key: 'reversalOfLink',
            label: t('accountingDocument.journal.reversalOf'),
            value: link(relation.reversalOf),
          },
        ]
      : []),
    ...(relation.reversedBy
      ? [
          {
            key: 'reversedByLink',
            label: t('accountingDocument.journal.reversedBy'),
            value: link(relation.reversedBy),
          },
        ]
      : []),
  ];
}

function InfoTab({
  page,
  description,
  edits,
  onEdit,
  relation,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly relation: Relation | undefined;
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
      {/* Frappe's `allow_on_submit`: an approved entry's marked fields are inputs in its view; "Update" saves them. */}
      <AllowOnSubmitProvider
        type={JOURNAL_KEY}
        record={record}
        enabled={approved}
        canUpdate={page.bundle.permissions.updateAfterApproval === true}
        label={(key) => {
          const field = description.fields.find((item) => item.name === key);
          return field ? t(field.title) : key;
        }}
        lines={{
          accounts: (draft.lines.accounts ?? []).map((row) => ({
            id: row.key,
            values: row.values,
          })),
        }}
        onSaved={page.reload}
      >
        <JournalFields
          description={description}
          draft={draft}
          onChange={page.editable ? edit : undefined}
          problems={page.errors}
          refs={page.bundle.refs?.catalogs}
          idPrefix='journal'
          status={textOf(record.status)}
          related={relatedFacts(page, relation, t)}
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
      </AllowOnSubmitProvider>
    </div>
  );
}

function JournalRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const search = usePageSearch();
  const [, setSearchParams] = useSearchParams();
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
  const [bundle, setBundle] = useState<RecordPageBundle>();
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const repeat = useRepeatMenu('journalEntry', () => pageRef.current?.reload());
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;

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
  const postingRef = useRef<PostingConfirmHandle>(null);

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

  const gate: SubmitGate = {
    before: (go, ask) =>
      (async () => {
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
        if (ask) postingRef.current?.ask(go);
        else await go();
      })(),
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
  // reverse_journal_entry opens a new form already filled and not saved (journal_entry.js:326-331, mapper.py
  // `make_reverse_journal_entry`): no question comes first, and the person saves it.
  function reverse(): void {
    const kept = new URLSearchParams(withoutRecordTab(search));
    kept.set('reverse', id);
    void navigate({ pathname: `${listPath}/new`, search: `?${kept}` });
  }

  const number = bundle ? textOf(bundle.record.number) : '';
  return (
    <>
      <DocumentRecordDrawer
        type={JOURNAL_KEY}
        recordId={id}
        width={DRAWER_WIDTH.invoice}
        // The frame owns the head, the required row, the property column and the bar (record-layout.md rule 34), as on an invoice.
        propertyColumn
        saveInHeader={false}
        // The entry's one sentence of purpose (rule 2): only the note the person wrote, on one line cut with CutText (rule 38). A
        // draft has its "Diễn giải" box in the band (rule 17): the line is not printed then. The sentence the system made is the
        // "Diễn giải tự động" row of the property column's "Khác", never a line under the code.
        purpose={({ record }) =>
          textOf(record.status) !== 'draft' && textOf(record.userRemark) ? (
            <CutText text={textOf(record.userRemark)} lines={1} />
          ) : (
            ''
          )
        }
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
            // Rule 33: the first tab is named for the entry's main content, with its count ("Định khoản" is the debit and credit
            // lines); the ledger tab keeps the name the invoices give it, "Bút toán".
            label: t('accountingJournal.entriesTab'),
            count:
              edits?.draft.lines.accounts?.length ??
              (description && bundle
                ? draftOf(description, bundle.record).lines.accounts?.length
                : undefined),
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
                  kind='journal'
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
                  onSelect: () => void reverse(),
                },
              ]
            : []),
          ...repeat.items(record),
        ]}
        submitGate={gate}
        frame='document'
        ledgerType={JOURNAL_KEY}
        dirtyCount={
          description && edits ? editedCells(edits.base, edits.draft) : 0
        }
        dirty={dirty}
        onSave={save}
        onDiscard={() => setEdits(undefined)}
        watch={[`documents/${JOURNAL_KEY}`]}
      />
      {repeat.dialog}
      <PostingConfirm<Warning>
        ref={postingRef}
        number={number}
        load={async () =>
          (
            await api.request<{ data: { warnings: Warning[] } }>({
              path: `accounting/journalEntries/${encodeURIComponent(id)}/warnings`,
            })
          ).data.warnings
        }
        format={warningText}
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
