import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { draftPath, useDraftPapers } from '#hooks/use-draft-papers';
import { useStableGate } from '#hooks/use-stable-gate';
import { useMoneySide } from '../../../hooks/use-money-side.js';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Banknote,
  PackageCheck,
  PencilLine,
  ShoppingBasket,
  Info,
  ReceiptText,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useNavigate, useParams, Link } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import type { DocMetaItem } from '#components/document-form';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  recordPath,
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { useRecordRead } from '#components/record-page/record-page';
import type { RecordStep } from '#components/record-page/record-page';
import { Skeleton } from '#components/ui/skeleton';
import {
  useSubmitStep,
  type SubmitGate,
} from '#components/approval/submit-actions';
import { typedLines } from '#components/short-form/use-trailing-blank';
import { announceDataChange } from '#hooks/use-data-changes';
import { useIsMobile } from '#hooks/use-mobile';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';
import { PurchaseViewLeft, PurchaseViewMain } from '../view/purchase-view.js';
import { useVisibleDescription } from '#lib/visible-type';

import { PAYMENT_ENTRY } from '../pay/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  focusFirstInvalid,
  invalidForm,
  useFormProblems,
} from '../../catalogs/errors.js';
import {
  changesOf,
  draftOf,
  formFields,
  textOf,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import {
  ORDER_KEY,
  ORDER_PATH,
  RECEIPT_KEY,
  RECEIPT_PATH,
  PAYMENT_PATH,
} from '../config.js';
import { PurchaseLinksTab, useReturnsOf } from '../links-tab.js';
import {
  editedCells,
  numberOf,
  orderShown,
  viewableCount,
  inheritingChanges,
  inheritingDraft,
} from '../model.js';
import { ShownChip } from '../shared.js';
import { useMoney, usePurchaseDefaults } from '../shared-hooks.js';
import { CloseOrderDialog, type CloseLine } from './close-dialog.js';
import { TakeRequests } from '../request/take.js';
import { OrderFields, SupplierLink } from './fields.js';
import { UpdateItemsDialog } from './update-items-dialog.js';

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

interface Pending {
  readonly id: string;
  readonly number: string | null;
  readonly createdById: string;
  readonly lines: readonly {
    readonly itemCode: string;
    readonly qty: number;
    readonly uom: string;
  }[];
}

const RUNNING = new Set(['approved', 'active']);
/** What an empty box of a line takes from the head (short form). */
const INHERITED = [
  ['scheduleDate', 'scheduleDate'],
  ['warehouse', 'setWarehouse'],
] as const;

/**
 * An order made from a request or a work may carry the warehouse on its lines only. When they all say the same one, the head's box
 * shows it. The lines keep their own value, so nothing is lost on save, and the box counts as no change.
 */
function withCommonWarehouse(draft: CatalogDraft): CatalogDraft {
  if (draft.values.setWarehouse) return draft;
  const held = new Set(
    (draft.lines.items ?? []).map((row) => row.values.warehouse ?? ''),
  );
  const [only] = [...held];
  return held.size === 1 && only
    ? { ...draft, values: { ...draft.values, setWarehouse: only } }
    : draft;
}

/** "Lê Văn Khoa đang ghi phiếu nhận …": a receipt still in draft, so the buyer neither chases nor writes a second one. */
const NUMBER_HERE = '\u0000';

function PendingNote({
  recordId,
  bundle,
}: {
  readonly recordId: string;
  readonly bundle: RecordPageBundle;
}): ReactElement | null {
  const { t } = useTranslation();
  const off = useFeatureOff('purchaseOrdering');
  const uoms = useCatalogRows('uom');
  const read = useListData<{ data: readonly Pending[] }>(
    `purchasing/orders/${encodeURIComponent(recordId)}/pendingReceipts`,
    { active: !off },
  );
  const found = read.data?.data ?? [];
  if (!found.length) return null;
  return (
    <>
      {found.map((receipt) => {
        const who = bundle.refs?.users?.[receipt.createdById];
        const lines = receipt.lines
          .map(
            (line) =>
              `${line.qty} ${uoms.name(line.uom)} ${String(bundle.refs?.catalogs?.item?.[line.itemCode]?.name ?? '')}`,
          )
          .join(', ');
        // The receipt's number is a link: the sentence is cut where the number goes (mock, "có phiếu nhập").
        const [before, after = ''] = t(
          who
            ? 'purchasingScreens.order.pending.by'
            : 'purchasingScreens.order.pending.someone',
          { who, number: NUMBER_HERE, lines },
        ).split(NUMBER_HERE);
        return (
          <p
            key={receipt.id}
            data-slot='pending-receipt'
            className='flex gap-2 rounded-lg border border-primary/15 bg-primary/8 px-3 py-2 text-13'
          >
            <Info aria-hidden className='mt-0.5 size-4 shrink-0 text-primary' />
            <span>
              {before}
              <Link
                to={`${RECEIPT_PATH}/${encodeURIComponent(receipt.id)}`}
                className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
              >
                {receipt.number ?? ''}
              </Link>
              {after}
            </span>
          </p>
        );
      })}
    </>
  );
}

function InfoTab({
  page,
  gate,
  description,
  edits,
  onEdit,
  recordId,
}: {
  readonly page: RecordPageContextValue;
  readonly gate: SubmitGate;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly recordId: string;
}): ReactElement {
  const phone = useIsMobile();
  const step = useSubmitStep({
    type: ORDER_KEY,
    recordId: recordId,
    gate,
    onChanged: page.reload,
  });
  const { t } = useTranslation();
  const noStock = useFeatureOff('stock');
  const shortEntry = useFeatureOff('fullEntry');
  const warehouses = useCatalogRows('warehouse');
  const rootRef = useRef<HTMLDivElement>(null);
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
  if (!description) return <Skeleton className='h-40 w-full' />;
  const stamp = textOf(record.updatedAt);
  const stored =
    shortEntry && ['draft', 'returned'].includes(textOf(record.status))
      ? withCommonWarehouse(
          inheritingDraft(draftOf(description, record), INHERITED),
        )
      : draftOf(description, record);
  const kept =
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  const edit = (next: CatalogDraft): void => {
    onEdit({
      stamp: kept?.stamp ?? stamp,
      base: kept?.base ?? stored,
      draft: next,
    });
    if (Object.keys(page.errors).length) page.replaceErrors({});
  };
  const status = textOf(record.status);
  const editable =
    page.editable ||
    (page.bundle.permissions.updateAfterApproval === true &&
      (status === 'approved' || status === 'active'));
  const supplierId = textOf(record.supplier);
  const facts: DocMetaItem[] = [
    {
      key: 'supplier',
      label: t('purchasingScreens.supplier'),
      value: (
        <SupplierLink
          id={supplierId}
          name={textOf(
            page.bundle.refs?.catalogs?.supplier?.[supplierId]?.name ??
              record.supplierName ??
              '',
          )}
        />
      ),
      strong: true,
    },
    {
      key: 'ordered',
      label: t('purchasingScreens.order.orderedOn'),
      value: dayText(textOf(record.transactionDate)),
    },
    ...(!noStock && record.setWarehouse
      ? [
          {
            key: 'warehouse',
            label: t('purchasingScreens.warehouse'),
            value: warehouses.name(record.setWarehouse),
          },
        ]
      : []),
  ];
  return (
    <div ref={rootRef} data-slot='purchase-order-info-tab'>
      <OrderFields
        description={description}
        draft={draft}
        onChange={editable ? edit : undefined}
        addExtra={
          editable && (status === 'draft' || status === 'returned') ? (
            <TakeRequests draft={draft} onChange={edit} />
          ) : undefined
        }
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        idPrefix='purchase-order'
        status={status}
        record={record}
        facts={facts}
        note={
          RUNNING.has(status) ? (
            <PendingNote recordId={recordId} bundle={page.bundle} />
          ) : null
        }
        bar={
          // The bar stands after the first change; a phone keeps it for the one step the head no longer holds.
          editable &&
          (kept ||
            (status === 'draft' &&
              (editedCells(stored, draft) > 0 ||
                Object.keys(page.errors).length > 0 ||
                (phone && step?.canSubmit))))
            ? {
                onSave: () => void page.save(),
                busy: page.saving,
                edited: editedCells(kept?.base ?? stored, draft),
                pageSaves: true,
                send:
                  phone && step?.canSubmit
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

function OrderRecord({ id }: { readonly id: string }): ReactElement {
  const returnsOf = useReturnsOf(id);
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${ORDER_KEY}`,
  );
  const description = useVisibleDescription(ORDER_KEY, described.data?.data);
  const listTo = `${ORDER_PATH}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const canReceive = useDocumentCan(RECEIPT_KEY, 'create').can;
  const canBill = useDocumentCan('purchaseInvoice', 'create').can;
  const billDrafts = useDraftPapers(
    'purchaseOrder',
    id,
    'purchaseInvoice',
    canBill,
  );
  const receiptDrafts = useDraftPapers(
    'purchaseOrder',
    id,
    'purchaseReceipt',
    canReceive,
  );
  const canPayRight = useDocumentCan(PAYMENT_ENTRY, 'create').can;
  const canPay = useMoneySide('pay') && canPayRight;
  const canSubmit = useDocumentCan(ORDER_KEY, 'submit').can;
  const noStock = useFeatureOff('stock');
  const shortEntry = useFeatureOff('fullEntry');
  const defaults = usePurchaseDefaults();
  const uoms = useCatalogRows('uom');
  const [edits, setEdits] = useState<Edits>();
  // One read with the page under it, so the record is known in the same render and nothing draws twice.
  const recordRead = useRecordRead(ORDER_KEY, id);
  const bundle = recordRead.data?.data;
  const [closing, setClosing] = useState(false);
  const [updating, setUpdating] = useState(false);
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;
  const money = useMoney(
    textOf(bundle?.record.currency),
    defaults.companyCurrency,
  );
  // A project of short forms opens a confirmed order on its view; a draft opens the entry form.
  const viewing =
    shortEntry &&
    bundle !== undefined &&
    (!['draft', 'returned'].includes(textOf(bundle.record.status)) ||
      // Returned, waiting for its maker: read by everybody else.
      (bundle.record.status === 'returned' && !bundle.permissions.update));

  /** The next things to do, the main one last. */
  const nextSteps = (current: Record<string, unknown>): RecordStep[] => {
    const status = textOf(current.status);
    const open = (pathname: string) => () =>
      void navigate({
        pathname,
        search: `?order=${encodeURIComponent(id)}`,
      });
    const steps: RecordStep[] = [];
    // Money ahead of the invoices: the payment opens on this order.
    if (
      canPay &&
      RUNNING.has(status) &&
      numberOf(current.progressInvoiced) < 100 &&
      numberOf(current.advancePaid) < numberOf(current.grandTotal)
    )
      steps.push({
        key: 'pay',
        label: t('purchasingPay.pay'),
        icon: Banknote,
        onSelect: open(`${PAYMENT_PATH}/new`),
      });
    if (
      canBill &&
      (RUNNING.has(status) || status === 'completed') &&
      numberOf(current.progressInvoiced) < 100
    )
      steps.push({
        key: 'bill',
        ...(billDrafts?.covered && draftPath('purchaseInvoice', billDrafts)
          ? {
              label: t('draftPapers.open.purchaseInvoice'),
              onSelect: () =>
                void navigate(draftPath('purchaseInvoice', billDrafts)),
            }
          : {
              label: t('purchasingScreens.invoice.make'),
              onSelect: open('/purchasing/purchase-invoices/new'),
            }),
        icon: ReceiptText,
      });
    if (
      canReceive &&
      !noStock &&
      RUNNING.has(status) &&
      numberOf(current.progressReceived) < 100
    )
      steps.push({
        key: 'receive',
        ...(receiptDrafts?.covered &&
        draftPath('purchaseReceipt', receiptDrafts)
          ? {
              label: t('draftPapers.open.purchaseReceipt'),
              onSelect: () =>
                void navigate(draftPath('purchaseReceipt', receiptDrafts)),
            }
          : {
              label: t('purchasingScreens.order.receive'),
              onSelect: open(`${RECEIPT_PATH}/new`),
            }),
        icon: PackageCheck,
      });
    return steps;
  };

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = inheritingChanges(
      description,
      edits.base,
      edits.draft,
      shortEntry ? INHERITED : [],
    );
    if (!body) return;
    const path = recordPath(ORDER_KEY, id);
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
    announceDataChange({ scopes: [`documents/${ORDER_KEY}`] });
  }, [api, description, edits, id, problems, shortEntry, submission]);

  /** "Xác nhận": the draft is saved first; a refusal is shown at its cell. */
  const gate = useStableGate({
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
      if (!page || !description || !bundle) return false;
      const draft = edits?.draft ?? draftOf(description, bundle.record);
      const shown = problems.server(error, draft);
      if (!Object.keys(shown).length) return false;
      page.replaceErrors(shown);
      return true;
    },
  });

  const record = bundle?.record;
  const storedLines = (
    (record?.lines as Record<string, Record<string, unknown>[]> | undefined)
      ?.items ?? []
  ).map((line): CloseLine => ({
    key: textOf(line.id),
    name: textOf(
      bundle?.refs?.catalogs?.item?.[textOf(line.itemCode)]?.name ??
        line.itemName ??
        '',
    ),
    unit: uoms.name(line.uom),
    qty: line.qty,
    receivedQty: line.receivedQty,
    rate: line.rate,
  }));
  const prices = Boolean(
    description?.lines
      .find((line) => line.key === 'items')
      ?.fields.some((field) => field.name === 'rate'),
  );

  return (
    <>
      <DocumentRecordDrawer
        type={ORDER_KEY}
        recordId={id}
        read={recordRead}
        width={DRAWER_WIDTH.invoice}
        propertyColumn
        saveInHeader={false}
        icon={ShoppingBasket}
        tone='blue'
        list={{ label: t('purchasingScreens.order.title'), to: listTo }}
        recordHref={(other) =>
          `${ORDER_PATH}/${encodeURIComponent(other)}${search}`
        }
        title={(current) => textOf(current.record.number)}
        badges={(current) => (
          <>
            <ShownChip shown={orderShown(current.record)} />
          </>
        )}
        singleStatus={() => true}
        blocks={['quickActions', 'approval', 'assignments', 'owner']}
        comments
        createItems={(current) =>
          viewing
            ? nextSteps(current.record)
                .slice(0, -1)
                .map((step) => ({
                  key: step.key,
                  label: step.label,
                  onSelect: step.onSelect,
                }))
            : []
        }
        fieldLabel={(name) => {
          const field = description
            ? formFields(description).find((item) => item.name === name)
            : undefined;
          return field && !field.common
            ? t(field.title)
            : t(`documents.columns.${name}`, { defaultValue: name });
        }}
        takeStep={(name) => {
          if (name !== 'close') return false;
          setClosing(true);
          return true;
        }}
        menuItems={(current) =>
          canSubmit &&
          ['approved', 'active', 'paused', 'completed'].includes(
            textOf(current.record.status),
          )
            ? [
                {
                  key: 'updateItems',
                  label: t('purchasingScreens.order.update.menu'),
                  icon: PencilLine,
                  onSelect: () => setUpdating(true),
                },
              ]
            : []
        }
        tabs={[
          {
            value: 'info',
            label:
              viewing || shortEntry
                ? t('shortForms.purchaseView.goods')
                : t('purchasingScreens.lines'),
            count:
              typedLines(viewing ? undefined : edits?.draft.lines.items) ??
              (bundle ? storedLines.length : undefined),
            fields: [
              ...(description
                ? formFields(description).map((field) => field.name)
                : []),
              'lines',
            ],
            deps: [viewing, description, edits, gate, id],
            content: (page) => {
              pageRef.current = page;
              if (viewing) return <PurchaseViewMain kind='order' page={page} />;
              return (
                <InfoTab
                  page={page}
                  gate={gate}
                  description={description}
                  edits={edits}
                  onEdit={setEdits}
                  recordId={id}
                />
              );
            },
          },
          {
            value: 'links',
            label: t('purchasingScreens.links.tab'),
            count: bundle
              ? viewableCount(bundle) + returnsOf.length
              : undefined,
            content: (page) => <PurchaseLinksTab bundle={page.bundle} />,
          },
        ]}
        // The view has one main button, the next thing to do; the others stand under "Tạo".
        stateSteps={(page) => {
          const steps = nextSteps(page.bundle.record);
          return viewing ? steps.slice(-1) : steps;
        }}
        submitGate={gate}
        submitInBarOnPhone
        stateActionsLast
        fillActionsOnPhone
        frame='document'
        dirtyCount={
          description && edits ? editedCells(edits.base, edits.draft) : 0
        }
        dirty={dirty}
        onSave={save}
        onDiscard={() => setEdits(undefined)}
        watch={[`documents/${ORDER_KEY}`, `documents/${RECEIPT_KEY}`]}
        {...(viewing
          ? {
              shortView: true,
              propertyColumn: false,
              headerPrintLabel: t('purchasingScreens.printRecord'),
              sideColumn: false,
              frame: 'record' as const,
              leftColumn: (current: RecordPageContextValue) => (
                <PurchaseViewLeft kind='order' page={current} />
              ),
              typeLabel: () => 'shortForms.view.types.purchaseOrder',
            }
          : {})}
      />
      {closing && bundle ? (
        <CloseOrderDialog
          recordId={id}
          number={textOf(bundle.record.number)}
          version={bundle.process?.version}
          lines={storedLines}
          prices={prices}
          money={money}
          onClose={() => setClosing(false)}
          onDone={() => setClosing(false)}
        />
      ) : null}
      {updating && bundle && description ? (
        <UpdateItemsDialog
          recordId={id}
          number={textOf(bundle.record.number)}
          record={bundle.record}
          description={description}
          refs={bundle.refs?.catalogs}
          prices={prices}
          onClose={() => setUpdating(false)}
        />
      ) : null}
    </>
  );
}

/** A purchase order's drawer over its list. */
export function OrderRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <OrderRecord key={id} id={id} />;
}
