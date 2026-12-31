import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList, Handshake, Printer } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useNavigate, useParams } from 'react-router';

import type { SubmitGate } from '#components/approval/submit-actions';
import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import { recordPath, withoutRecordTab } from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import {
  useRecordRead,
  type RecordStep,
} from '#components/record-page/record-page';
import { typedLines } from '#components/short-form/use-trailing-blank';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { refusalData } from '#lib/refusal-metadata';
import { useVisibleDescription } from '#lib/visible-type';

import {
  focusFirstInvalid,
  invalidForm,
  useFormProblems,
} from '../../../pages/catalogs/errors.js';
import {
  changesOf,
  draftOf,
  formFields,
  problemsOf,
  textOf,
  type CatalogDraft,
} from '../../../pages/catalogs/form-model.js';
import { editedCells } from '../../../pages/stock/entry/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { writtenLines } from '../goods/model.js';
import { ContractForm } from './form.js';
import {
  CONTRACT_KEY,
  CONTRACT_PATH,
  figuresIn,
  quotationNumberOf,
  splitProblems,
} from './model.js';
import { useContractOrders } from './money.js';
import { newOrderPath } from './new-order.js';
import { ContractMoneyFacts, ContractOrdersTab } from './orders-tab.js';
import { ContractPrintDialog } from './print.js';
import { ContractStatus } from './status.js';
import { ContractViewLeft, ContractViewMain } from './view.js';

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

/** A draft is written, anything later is read. */
const isDraft = (status: string): boolean =>
  status === 'draft' || status === 'returned';

function InfoTab({
  page,
  description,
  edits,
  onEdit,
  notices,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly notices: readonly string[];
}): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const errors = page.errors;
  const seenRef = useRef(errors);
  useEffect(() => {
    const before = seenRef.current;
    seenRef.current = errors;
    const count = Object.keys(errors).length;
    if (count && count >= Object.keys(before).length)
      focusFirstInvalid(rootRef.current);
  }, [errors]);
  if (!description) return <Skeleton className='h-40 w-full' />;
  const record = page.bundle.record;
  if (!page.editable || !isDraft(textOf(record.status)))
    return <ContractViewMain page={page} description={description} />;
  const stamp = textOf(record.updatedAt);
  const stored = draftOf(description, record);
  const kept =
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  return (
    <div ref={rootRef} data-slot='contract-info-tab' className='contents'>
      <ContractForm
        description={description}
        draft={kept?.draft ?? stored}
        onChange={(next) => {
          onEdit({
            stamp: kept?.stamp ?? stamp,
            base: kept?.base ?? stored,
            draft: next,
          });
          if (Object.keys(page.errors).length) page.replaceErrors({});
        }}
        problems={page.errors}
        notices={notices}
        refs={page.bundle.refs?.catalogs}
        idPrefix='contract'
        quotationNumber={quotationNumberOf(page)}
        figures={figuresIn(record)}
        bar={{
          onSave: () => void page.save(),
          busy: page.saving,
          pageSaves: true,
          onDiscard: () => {
            onEdit(undefined);
            page.replaceErrors({});
          },
        }}
      />
    </div>
  );
}

function ContractRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const search = usePageSearch();
  const canOrder = useDocumentCan('salesOrder', 'create').can;
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${CONTRACT_KEY}`,
  );
  const description = useVisibleDescription(CONTRACT_KEY, described.data?.data);
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const [edits, setEdits] = useState<Edits>();
  const [notices, setNotices] = useState<readonly string[]>([]);
  const [printing, setPrinting] = useState(false);
  const recordRead = useRecordRead(CONTRACT_KEY, id);
  const bundle = recordRead.data?.data;
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const draft = writtenLines(edits.draft);
    const body = changesOf(description, edits.base, draft);
    if (!body) return;
    setNotices([]);
    const found = problems.local(
      problemsOf(description, draft, (field) => t(field.title)),
    );
    if (Object.keys(found).length) throw invalidForm(found);
    const path = recordPath(CONTRACT_KEY, id);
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
      const { shown, homeless } = splitProblems(
        problems.server(error, edits.draft),
      );
      setNotices(homeless);
      throw Object.keys(shown).length ? invalidForm(shown, error) : error;
    }
    setEdits({ ...edits, base: edits.draft });
    announceDataChange({ scopes: [`documents/${CONTRACT_KEY}`] });
  }, [api, description, edits, id, problems, submission, t]);

  /** Runs `next` once what was typed is saved. */
  const afterSave = async (next: () => void): Promise<void> => {
    setNotices([]);
    if (dirty) {
      try {
        await save();
      } catch {
        toaster.show({
          type: 'error',
          title: t('dtvContract.form.saveFirstFailed'),
        });
        return;
      }
    }
    next();
  };

  const gate: SubmitGate = {
    before: (go) => void afterSave(() => void go()),
    onError: (error) => {
      const page = pageRef.current;
      if (!page || !description || !bundle) return false;
      const { shown, homeless } = splitProblems(
        problems.server(
          error,
          edits?.draft ?? draftOf(description, bundle.record),
        ),
      );
      const reason = (error as { reason?: string } | null)?.reason ?? '';
      setNotices(
        homeless.length || Object.keys(shown).length
          ? homeless
          : [
              t(`docs.errors.${reason}`, {
                ...refusalData(error),
                defaultValue: t('approval.submit.failed'),
              }),
            ],
      );
      page.replaceErrors(shown);
      // The form that shows the notices is there only while the contract is written.
      return page.editable;
    },
  };

  const status = textOf(bundle?.record.status);
  const viewing = Boolean(status) && !isDraft(status);
  const newOrder =
    bundle && status === 'approved' && canOrder
      ? newOrderPath({
          id,
          quotation: textOf(bundle.record.quotation),
          customerId: textOf(bundle.record.customerId),
        })
      : undefined;
  const orders = useContractOrders(id).data?.data;
  const steps: RecordStep[] = [
    {
      key: 'print',
      label: t('dtvContract.print.button'),
      icon: Printer,
      quiet: true,
      // The paper is read from the server.
      onSelect: () => void afterSave(() => setPrinting(true)),
    },
    ...(newOrder
      ? [
          {
            key: 'order',
            label: t('dtvContract.makeOrder'),
            icon: ClipboardList,
            onSelect: () => void navigate(newOrder),
          },
        ]
      : []),
  ];
  return (
    <>
      <DocumentRecordDrawer
        type={CONTRACT_KEY}
        recordId={id}
        read={recordRead}
        width={DRAWER_WIDTH.invoice}
        propertyColumn={!viewing}
        saveInHeader={false}
        icon={Handshake}
        list={{
          label: t('dtvContract.title'),
          to: `${CONTRACT_PATH}${withoutRecordTab(search)}`,
        }}
        recordHref={(other) =>
          `${CONTRACT_PATH}/${encodeURIComponent(other)}${search}`
        }
        title={({ record }) => textOf(record.number)}
        badges={({ record }) => (
          <ContractStatus status={textOf(record.status)} />
        )}
        singleStatus={() => true}
        blocks={['quickActions', 'approval', 'assignments', 'related', 'owner']}
        comments={false}
        stateSteps={() => steps}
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
            label: t('dtvContract.lines.items'),
            count:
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
            content: (page) => {
              pageRef.current = page;
              return (
                <InfoTab
                  page={page}
                  description={description}
                  edits={edits}
                  onEdit={setEdits}
                  notices={notices}
                />
              );
            },
          },
          {
            value: 'orders',
            label: t('dtvContract.orders.title'),
            count: orders && orders.orders.length + orders.hidden,
            content: () => (
              <ContractOrdersTab contractId={id} newOrder={newOrder} />
            ),
          },
        ]}
        submitGate={gate}
        frame={viewing ? 'record' : 'document'}
        dirtyCount={
          description && edits ? editedCells(edits.base, edits.draft) : 0
        }
        dirty={dirty}
        onSave={save}
        onDiscard={() => {
          setEdits(undefined);
          setNotices([]);
        }}
        watch={[`documents/${CONTRACT_KEY}`]}
        {...(viewing
          ? {
              shortView: true,
              sideColumn: false,
              leftColumn: (page: RecordPageContextValue) => (
                <>
                  <ContractMoneyFacts contractId={id} />
                  <ContractViewLeft page={page} />
                </>
              ),
              typeLabel: () => 'dtvContract.title',
            }
          : {})}
      />
      {printing ? (
        <ContractPrintDialog id={id} onClose={() => setPrinting(false)} />
      ) : null}
    </>
  );
}

export default function ContractRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <ContractRecord key={id} id={id} />;
}
