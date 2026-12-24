import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Undo2 } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useNavigate, useParams } from 'react-router';

import { LedgerTab } from '#components/accounting-document/ledger-tab';
import {
  useSubmitStep,
  type SubmitGate,
} from '#components/approval/submit-actions';
import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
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
import { useFeatureOff } from '#lib/features';
import { useVisibleDescription } from '#lib/visible-type';

import {
  focusFirstInvalid,
  invalidForm,
  useFormProblems,
} from '../../catalogs/errors.js';
import { textOf, type CatalogDraft } from '../../catalogs/form-model.js';
import { editedCells, relatedDocuments } from '../model.js';
import { ORDER_KEY } from '../config.js';
import { PurchaseLinksTab } from '../links-tab.js';
import { AdjustmentDialog, CloseReturnOrder, RefundDialog } from './dialogs.js';
import { ReturnForm } from './form.js';
import {
  draftOfSource,
  isEditable,
  onScreen,
  returnBody,
  returnPath,
  RETURNS_PATH,
  statusOfRecord,
  typedRows,
  type Named,
  type ReturnSource,
  type ReturnType,
  type ReturnView,
} from './model.js';
import { ReturnChip } from './status.js';
import { ReturnViewLeft, ReturnViewMain } from './return-view.js';
import { ReturnDetails, ReturnStock } from './view.js';

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

const changed = (
  source: ReturnSource,
  base: CatalogDraft,
  draft: CatalogDraft,
): boolean =>
  JSON.stringify(returnBody(source, base)) !==
  JSON.stringify(returnBody(source, draft));

/** What both tabs and the head read: the saved return as the server works it out, read again after every change. */
function useReturnView(type: ReturnType, id: string) {
  return useListData<{ data: ReturnView }>(
    `purchasing/returns/${type}/${encodeURIComponent(id)}`,
    {
      keepPreviousData: true,
      scopes: [`documents/${type}`, 'documents/paymentEntry'],
    },
  );
}

function InfoTab({
  type,
  page,
  view,
  source,
  edits,
  onEdit,
  gate,
}: {
  readonly gate: SubmitGate;
  readonly type: ReturnType;
  readonly page: RecordPageContextValue;
  readonly view: ReturnView | undefined;
  readonly source: ReturnSource | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
}): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  // A draft is confirmed from the foot of its own form; the head holds no button for it.
  const step = useSubmitStep({
    type,
    recordId: textOf(page.bundle.record.id),
    gate,
    onChanged: page.reload,
  });
  const errors = page.errors;
  const seenRef = useRef(errors);
  useEffect(() => {
    const before = seenRef.current;
    seenRef.current = errors;
    const fields = Object.keys(errors);
    if (fields.length && fields.length >= Object.keys(before).length)
      focusFirstInvalid(rootRef.current);
  }, [errors]);
  const record = page.bundle.record;
  const draftStatus = isEditable(textOf(record.status));
  if (draftStatus ? !source : !view || isEditable(view.status))
    return <Skeleton className='h-40 w-full' />;
  if (!draftStatus) return <ReturnDetails view={view!} />;
  const stamp = textOf(record.updatedAt);
  const stored = draftOfSource(source!, record);
  const kept =
    edits &&
    (edits.stamp === stamp || changed(source!, edits.base, edits.draft))
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  return (
    // `document-frame` tells the record page that the tab is all form: no padding, so the bar touches the drawer's foot.
    <div ref={rootRef} data-slot='document-frame'>
      <ReturnForm
        inRecord
        source={source!}
        draft={draft}
        onChange={
          page.editable
            ? (next) => {
                onEdit({
                  stamp: kept?.stamp ?? stamp,
                  base: kept?.base ?? stored,
                  draft: next,
                });
                if (Object.keys(page.errors).length) page.replaceErrors({});
              }
            : undefined
        }
        problems={page.errors}
        idPrefix='purchase-return'
        bar={
          page.editable
            ? {
                onSave: () => void page.save(),
                busy: page.saving,
                edited: editedCells(kept?.base ?? stored, draft),
                pageSaves: true,
                send: step?.canSubmit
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
              }
            : undefined
        }
      />
    </div>
  );
}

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

/** "Chứng từ" of a return: what it was made from and the orders the goods were bought on. */
function ReturnLinksTab({
  bundle,
  view,
}: {
  readonly bundle: RecordPageBundle;
  readonly view: ReturnView | undefined;
}): ReactElement {
  if (!view) return <Skeleton className='h-24 w-full' />;
  const made = [
    { type: view.type, typeTitle: bundle.type.title, ...view.source },
    ...view.orders.map((order) => ({
      type: ORDER_KEY,
      typeTitle: 'purchasingDocs.order.title',
      ...order,
    })),
  ] as unknown as RecordPageBundle['related']['ancestors'];
  return (
    <PurchaseLinksTab
      bundle={{
        ...bundle,
        related: { ...bundle.related, ancestors: made, descendants: [] },
      }}
    />
  );
}

function ReturnRecord({
  type,
  id,
}: {
  readonly type: ReturnType;
  readonly id: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${type}`,
  );
  const description = useVisibleDescription(type, described.data?.data);
  const noAccounting = useFeatureOff('accounting');
  const shortEntry = useFeatureOff('fullEntry');
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const [edits, setEdits] = useState<Edits>();
  const [bundle, setBundle] = useState<RecordPageBundle>();
  const [dialog, setDialog] = useState<'adjustment' | 'refund'>();
  const [closing, setClosing] = useState<Named>();
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const found = useReturnView(type, id);
  const view = found.data?.data;
  // Entries are amounts: a person who sees no prices has neither the tab nor its count.
  const noLedger = noAccounting || (view !== undefined && !view.money);
  const status = textOf(bundle?.record.status);
  // A step of the approval process reads the record again but announces nothing: read the return view with it.
  const seenStatusRef = useRef('');
  const reloadView = found.reload;
  useEffect(() => {
    if (seenStatusRef.current && seenStatusRef.current !== status) reloadView();
    seenStatusRef.current = status;
  }, [reloadView, status]);
  const sourceId = textOf(bundle?.record.returnAgainst);
  const source = useListData<{ data: ReturnSource }>(
    `purchasing/returns/source?${new URLSearchParams({ type, id: sourceId }).toString()}`,
    {
      active: isEditable(status) && Boolean(sourceId),
      keepPreviousData: true,
      scopes: [`documents/${type}`],
    },
  ).data?.data;
  const dirty =
    source !== undefined &&
    edits !== undefined &&
    isEditable(status) &&
    changed(source, edits.base, edits.draft);

  const oneDate = useFeatureOff('fullEntry');
  const save = useCallback(async () => {
    if (!source || !edits) return;
    const body = returnBody(source, edits.draft, oneDate);
    const path = recordPath(type, id);
    try {
      const saved = await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'PATCH',
            json: {
              ...body,
              ...(edits.base.mark ? { mark: edits.base.mark } : {}),
            },
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!saved) return;
    } catch (error) {
      settleSubmission(submission, error);
      const failed = onScreen(problems.server(error, edits.draft), edits.draft);
      throw Object.keys(failed).length ? invalidForm(failed, error) : error;
    }
    setEdits({ ...edits, base: edits.draft });
    announceDataChange({ scopes: [`documents/${type}`] });
  }, [api, edits, id, oneDate, problems, source, submission, type]);

  const gate: SubmitGate = {
    before: (go) => {
      void (async () => {
        if (dirty) {
          try {
            await save();
          } catch {
            toaster.show({
              type: 'error',
              title: t('purchasingScreens.saveFirstFailed'),
            });
            return;
          }
        }
        void go();
      })();
    },
    onError: (error) => {
      const page = pageRef.current;
      if (!page || !source || !bundle) return false;
      const draft = edits?.draft ?? draftOfSource(source, bundle.record);
      const shown = onScreen(problems.server(error, draft), draft);
      if (!Object.keys(shown).length) return false;
      page.replaceErrors(shown);
      return true;
    },
  };

  // A project of short forms opens a confirmed return on its view.
  const viewing =
    shortEntry &&
    view !== undefined &&
    !isEditable(view.status) &&
    Boolean(status) &&
    !isEditable(status);

  const listTo = `${RETURNS_PATH}${withoutRecordTab(search)}`;
  const count = isEditable(status)
    ? edits
      ? typedRows(edits.draft).length
      : (bundle?.record.lines as { items?: readonly unknown[] } | undefined)
          ?.items?.length
    : view?.lines.length;

  return (
    <>
      <DocumentRecordDrawer
        key={`${type}-${id}`}
        type={type}
        recordId={id}
        width={shortEntry ? DRAWER_WIDTH.shortLines : DRAWER_WIDTH.invoice}
        propertyColumn={!viewing}
        saveInHeader={false}
        icon={Undo2}
        tone='amber'
        list={{ label: t('purchasingReturns.title'), to: listTo }}
        recordHref={(other) => `${returnPath(type, other)}${search}`}
        title={(current) => textOf(current.record.number)}
        typeLabel={() =>
          viewing
            ? 'shortForms.view.types.purchaseReturn'
            : 'purchasingReturns.kind'
        }
        badges={(current) => (
          <>
            <BundleReport bundle={current} onBundle={setBundle} />
            <ReturnChip
              status={
                view?.status ?? statusOfRecord(textOf(current.record.status))
              }
            />
          </>
        )}
        singleStatus={() => true}
        blocks={['quickActions', 'approval', 'assignments', 'owner']}
        comments
        createItems={() => []}
        copyable={false}
        fieldLabel={(name) =>
          t(`purchasingReturns.fields.${name}`, {
            defaultValue: t(`documents.columns.${name}`, {
              defaultValue: name,
            }),
          })
        }
        tabs={[
          {
            value: 'info',
            label: viewing || shortEntry
              ? t('shortForms.view.goodsBack')
              : t('purchasingScreens.lines'),
            count,
            fields: [
              'postingDate',
              'postingTime',
              'returnDocumentNo',
              'collectedBy',
              'adjustmentBy',
              'billNo',
              'billDate',
              'lines',
            ],
            content: (page) => {
              pageRef.current = page;
              if (viewing) return <ReturnViewMain view={view} page={page} />;
              return (
                <InfoTab
                  page={page}
                  view={view}
                  source={source}
                  edits={edits}
                  onEdit={setEdits}
                  gate={gate}
                  type={type}
                />
              );
            },
          },
          {
            value: 'stockLedger',
            label: t('stockScreens.ledger.tab'),
            hidden: status !== 'approved' && status !== 'cancelled',
            count: view?.stock.length,
            content: () =>
              view ? (
                <ReturnStock view={view} />
              ) : (
                <Skeleton className='h-24 w-full' />
              ),
          },
          {
            value: 'ledger',
            label: t('accountingDocument.ledger.tab'),
            hidden: noLedger,
            content: (page) => (
              <LedgerTab
                type={type}
                recordId={id}
                status={textOf(page.bundle.record.status)}
                version={page.refreshKey}
                dirty={dirty}
              />
            ),
          },
          {
            value: 'links',
            label: t('purchasingScreens.links.tab'),
            count: view
              ? 1 + view.orders.length
              : bundle
                ? relatedDocuments(bundle).length
                : undefined,
            content: (page) => (
              <ReturnLinksTab bundle={page.bundle} view={view} />
            ),
          },
        ]}
        stateSteps={() => [
          ...(view?.closeOrders ?? []).map((order) => ({
            key: `close-${order.id}`,
            label:
              view!.closeOrders.length > 1
                ? t('purchasingReturns.view.closeNamed', {
                    number: order.number ?? '',
                  })
                : t('purchasingReturns.view.close'),
            onSelect: () => setClosing(order),
          })),
          ...(view?.buttons.refund.shown
            ? [
                {
                  key: 'refund',
                  label: t('purchasingReturns.refund.title'),
                  disabled: !view.buttons.refund.enabled,
                  onSelect: () => setDialog('refund'),
                },
              ]
            : []),
          ...(view?.buttons.adjustment.shown
            ? [
                {
                  key: 'adjustment',
                  label: t('purchasingReturns.adjustment.open'),
                  disabled: !view.buttons.adjustment.enabled,
                  onSelect: () => setDialog('adjustment'),
                },
              ]
            : []),
        ]}
        stateActionsLast
        submitGate={gate}
        {...(isEditable(status)
          ? { submitInBar: true, submitInBarOnPhone: true }
          : {})}
        {...(viewing
          ? { printPrimary: true, headerPrintLabel: t('purchasingPay.print') }
          : {})}
        fillActionsOnPhone
        frame={viewing ? 'record' : 'document'}
        {...(viewing
          ? {
              shortView: true,
              sideColumn: false,
              leftColumn: (current: RecordPageContextValue) => (
                <ReturnViewLeft view={view} page={current} />
              ),
            }
          : {})}
        {...(noLedger ? {} : { ledgerType: type })}
        dirtyCount={edits ? editedCells(edits.base, edits.draft) : 0}
        dirty={dirty}
        onSave={save}
        onDiscard={() => setEdits(undefined)}
        watch={[`documents/${type}`]}
      />
      {dialog === 'adjustment' && view ? (
        <AdjustmentDialog view={view} onClose={() => setDialog(undefined)} />
      ) : null}
      {dialog === 'refund' && view ? (
        <RefundDialog view={view} onClose={() => setDialog(undefined)} />
      ) : null}
      {closing && view ? (
        <CloseReturnOrder
          order={closing}
          prices={view.money !== undefined}
          currency={view.currency}
          onClose={() => {
            setClosing(undefined);
            void navigate({ search }, { replace: true });
          }}
        />
      ) : null}
    </>
  );
}

/** A return's drawer over the list: a return is a receipt or an invoice, so the address says which. */
export function ReturnRecordPage(): ReactElement {
  const { type, id = '' } = useParams();
  const kind: ReturnType =
    type === 'purchaseInvoice' ? 'purchaseInvoice' : 'purchaseReceipt';
  return <ReturnRecord key={`${kind}-${id}`} type={kind} id={id} />;
}
