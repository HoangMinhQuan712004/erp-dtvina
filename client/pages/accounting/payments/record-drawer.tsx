import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Unlink } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';

import { CutText } from '#components/cut-text';
import { AllowOnSubmitProvider } from '#components/accounting-document/allow-on-submit';
import { AccountingDocumentBadges } from '#components/accounting-document/document-badges';
import { LedgerTab } from '#components/accounting-document/ledger-tab';
import {
  PostingConfirm,
  type PostingConfirmHandle,
} from '#components/accounting-document/posting-confirm';
import { UnreconcileDialog } from '#components/accounting-document/unreconcile-dialog';
import type { SubmitGate } from '#components/approval/submit-actions';
import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  fieldErrorsOf,
  recordPath,
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';

import { useRouteCan } from '../../../routing/document-view-access.js';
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
import { formatAmount } from '../../catalogs/form-model.js';
import { useRepeatMenu } from '../recurring/repeat-menu.js';
import { plain } from './calc.js';
import { editedCells } from './allocation.js';
import { PaymentFields } from './form.js';
import { overAllocated } from './allocation.js';
import { checkConfig, PAYMENT_ICON, PAYMENT_TYPE } from './kinds.js';
import { useFeatureOff } from '#lib/features';
import { usePaymentsBase } from './base.js';

/** A form being edited, and the version of the record it started from. */
interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

function InfoTab({
  page,
  description,
  edits,
  onEdit,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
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
  const stored = draftOf(description, record);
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
      checkConfig(),
    );
    const moved = movedProblems(page.errors, draft, next);
    const still = Object.fromEntries(
      Object.entries(moved).filter(
        ([path]) =>
          found[path] ||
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
  const approved = record.status === 'approved';
  return (
    <div ref={rootRef} data-slot='payment-info-tab'>
      {/* Frappe's `allow_on_submit`: an approved payment's marked fields are inputs in its view; "Update" saves them. */}
      <AllowOnSubmitProvider
        type={PAYMENT_TYPE}
        record={record}
        enabled={approved}
        canUpdate={page.bundle.permissions.updateAfterApproval === true}
        label={(key) => {
          const field = description.fields.find((item) => item.name === key);
          return field ? t(field.title) : key;
        }}
        lines={{
          deductions: (draft.lines.deductions ?? []).map((row) => ({
            id: row.key,
            values: row.values,
          })),
        }}
        onSaved={page.reload}
      >
        <PaymentFields
          description={description}
          draft={draft}
          onChange={page.editable ? edit : undefined}
          problems={page.errors}
          refs={page.bundle.refs?.catalogs}
          idPrefix='payment'
          status={textOf(record.status)}
          saved={{
            id: String(record.id),
            number: textOf(record.number),
          }}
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

function PaymentRecord({ id }: { readonly id: string }): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const search = usePageSearch();
  const booksOff = useFeatureOff('accounting');
  const [params, setSearchParams] = useSearchParams();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${PAYMENT_TYPE}`,
  );
  const description = described.data?.data;
  const listPath = usePaymentsBase();
  const listTo = `${listPath}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const mayUnreconcile = useRouteCan({
    resource: { type: 'settings', id: 'accounting.reconciliation' },
    action: 'unreconcile',
  }).can;
  const [edits, setEdits] = useState<Edits>();
  const [bundle, setBundle] = useState<RecordPageBundle>();
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const repeat = useRepeatMenu('paymentEntry', () => pageRef.current?.reload());
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;
  const status = bundle ? textOf(bundle.record.status) : '';
  const number = bundle ? textOf(bundle.record.number) : '';
  const [unreconciling, setUnreconciling] = useState(false);
  // "Sửa sau khi duyệt" is opened from the header bar (a ghost button there), so the closed editor takes no row of its own.

  // Started from an invoice ("Ghi nhận thanh toán"): once the payment is approved, the person goes back to that invoice, which
  // now shows what is still owed.
  const back = params.get('back');
  const seenStatusRef = useRef<string>(undefined);
  useEffect(() => {
    const before = seenStatusRef.current;
    seenStatusRef.current = status;
    if (!back || !before || before === status || status !== 'approved') return;
    // Only a path inside the application: `back` comes from the address.
    if (!back.startsWith('/') || back.startsWith('//')) return;
    void navigate(back, { replace: true });
  }, [back, navigate, status]);

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const found = problems.local(
      problemsOf(
        description,
        edits.draft,
        (field) => t(field.title),
        checkConfig(),
      ),
    );
    // A row never takes more than its document owes (the server reads the amount again when it saves).
    (edits.draft.lines.references ?? []).forEach((row, index) => {
      const limit = overAllocated(row);
      if (limit !== undefined)
        found[`lines.references.${index}.allocatedAmount`] = t(
          'accountingPayment.references.over',
          { amount: formatAmount(plain(limit), i18n.language) },
        );
    });
    if (Object.keys(found).length) throw invalidForm(found);
    const path = recordPath(PAYMENT_TYPE, id);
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
    announceDataChange({ scopes: [`documents/${PAYMENT_TYPE}`] });
  }, [api, description, edits, i18n.language, id, problems, submission, t]);

  const postingRef = useRef<PostingConfirmHandle>(null);

  /** Shows a refusal at its cell and takes the person to the tab that holds it. */
  const showErrors = useCallback(
    (error: unknown): boolean => {
      const page = pageRef.current;
      if (!page || !description || !bundle) return false;
      const draft = edits?.draft ?? draftOf(description, bundle.record);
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
                title: t('accountingPayment.saveFirstFailed'),
              });
            return;
          }
        }
        postingRef.current?.ask(go);
      })();
    },
    onError: showErrors,
  };

  const approved = status === 'approved';
  const shownDraft =
    edits?.draft ??
    (description && bundle ? draftOf(description, bundle.record) : undefined);
  const paymentKind =
    shownDraft?.values.paymentType ?? textOf(bundle?.record.paymentType);
  const infoCount =
    paymentKind === 'internalTransfer'
      ? shownDraft?.lines.deductions?.length
      : shownDraft?.lines.references?.length;

  return (
    <>
      <DocumentRecordDrawer
        type={PAYMENT_TYPE}
        recordId={id}
        width={DRAWER_WIDTH.invoice}
        // The frame owns the head, the required row, the property column and the bar (record-layout.md rule 34), as an invoice does.
        propertyColumn
        saveInHeader={false}
        // Rule 38: the line shows only what a person typed, on one line cut with CutText. A draft with "Diễn giải tự nhập" on has
        // it in a box of its own (rule 17), so it is not printed twice; the sentence the server makes is the "Diễn giải tự động" row
        // of the property column's "Khác", not a line under the code.
        purpose={({ record }) =>
          textOf(record.status) !== 'draft' &&
          String(record.customRemarks) === 'true' &&
          textOf(record.remarks) ? (
            <CutText text={textOf(record.remarks)} lines={1} />
          ) : (
            ''
          )
        }
        icon={PAYMENT_ICON}
        list={{ label: t('accountingPayment.title'), to: listTo }}
        recordHref={(other) =>
          `${listPath}/${encodeURIComponent(other)}${search}`
        }
        title={({ record }) => textOf(record.number) || textOf(record.title)}
        badges={(current) => (
          <>
            <BundleReport bundle={current} onBundle={setBundle} />
            <span
              data-slot='kind-chip'
              className='text-xs font-semibold whitespace-nowrap text-muted-foreground'
            >
              {t(
                `accountingPayment.kinds.${textOf(current.record.paymentType)}`,
                {
                  defaultValue: '',
                },
              )}
            </span>
            <AccountingDocumentBadges
              type={PAYMENT_TYPE}
              recordId={id}
              record={current.record}
            />
          </>
        )}
        blocks={[
          'quickActions',
          'progress',
          'approval',
          'assignments',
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
            // Named after what the tab holds (rule 5): the allocation table; a transfer has none, so the deductions.
            label: t(
              paymentKind === 'internalTransfer'
                ? 'accountingPayment.tabs.deductions'
                : 'accountingPayment.tabs.allocation',
            ),
            count: infoCount,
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
                  page={page}
                  description={description}
                  edits={edits}
                  onEdit={setEdits}
                />
              );
            },
          },
          {
            value: 'ledger',
            label: t('accountingDocument.ledger.tab'),
            // The entries are Kế toán's: with it off the tab is not there.
            hidden: booksOff,
            content: (page) => {
              pageRef.current = page;
              return (
                <LedgerTab
                  kind='payment'
                  type={PAYMENT_TYPE}
                  recordId={id}
                  status={textOf(page.bundle.record.status)}
                  version={page.refreshKey}
                  dirty={dirty}
                />
              );
            },
          },
        ]}
        menuItems={({ record }) => [
          ...(record.status === 'approved' &&
          mayUnreconcile &&
          Number(record.totalAllocatedAmount ?? 0) !== 0
            ? [
                {
                  key: 'unreconcile',
                  label: t('accountingPayment.menu.unreconcile'),
                  icon: Unlink,
                  onSelect: () => setUnreconciling(true),
                },
              ]
            : []),
          ...repeat.items(record),
        ]}
        submitGate={gate}
        frame='document'
        ledgerType={booksOff ? undefined : PAYMENT_TYPE}
        dirtyCount={
          description && edits ? editedCells(edits.base, edits.draft) : 0
        }
        dirty={dirty}
        onSave={save}
        onDiscard={() => setEdits(undefined)}
        watch={[`documents/${PAYMENT_TYPE}`]}
      />
      {repeat.dialog}
      <PostingConfirm ref={postingRef} number={number} />
      <UnreconcileDialog
        open={unreconciling && approved}
        voucher={{ type: 'paymentEntry', id, number }}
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

/** A payment entry's drawer over its list: the shared record page with the entries tab and the posting question. */
export function PaymentRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <PaymentRecord key={id} id={id} />;
}
