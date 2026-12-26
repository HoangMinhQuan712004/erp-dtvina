import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { draftPath, useDraftPapers } from '#hooks/use-draft-papers';
import { useTranslation } from '@nocobase/i18n/client';
import { PackageCheck, ReceiptText, Undo2 } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  useContext,
} from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';

import { LedgerTab } from '#components/accounting-document/ledger-tab';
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
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import {
  useSubmitStep,
  type SubmitGate,
} from '#components/approval/submit-actions';
import { announceDataChange } from '#hooks/use-data-changes';
import { useIsMobile } from '#hooks/use-mobile';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { MachineCards } from './machine-cards.js';
import { ReceiptStrip } from '../view/receipt-strip.js';
import { ViewSlotsContext } from '#components/short-form/view-slots';
import { typedLines } from '#components/short-form/use-trailing-blank';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';
import { PurchaseViewLeft, PurchaseViewMain } from '../view/purchase-view.js';
import { useVisibleDescription } from '#lib/visible-type';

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
import { useStockLedgerRows } from '../../stock/ledger-rows.js';
import { StockLedgerTab } from '../../stock/ledger-tab.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { QUALITY_KEY } from '../../stock/quality/config.js';
import { useVoucherQuality } from '../../stock/quality/voucher-hook.js';
import { ORDER_KEY, RECEIPT_KEY, RECEIPT_PATH } from '../config.js';
import { PurchaseLinksTab, useReturnsOf } from '../links-tab.js';
import { isGoodsReturn, newReturnPath, returnPath } from '../return/model.js';
import {
  editedCells,
  numberOf,
  receiptShown,
  round,
  viewableCount,
} from '../model.js';
import { ShownChip } from '../shared.js';
import {
  hasReceiptCharges,
  ReceiptCharges,
} from '../landed/receipt-charges.js';
import { useLandedMenuItems } from '../landed/entry.js';
import { OrderLink, ReceiptFields } from './fields.js';
import { ReturnDialog, type HeldLine } from './return-dialog.js';

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

interface Returned {
  readonly id: string;
  readonly lineId: string;
  readonly qty: number;
  readonly returnDate: string;
  readonly slipNumber: string | null;
}

/** "Đã trả": each time goods were handed back, under what is still held. */
function ReturnHistory({
  found,
  what,
}: {
  readonly found: readonly Returned[];
  /** "5 kg Thép cuộn" for a quantity of one line. */
  readonly what: (lineId: string, qty: number) => string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <ul
      className='grid gap-1 text-12 text-muted-foreground'
      data-slot='return-history'
    >
      {found.map((entry) => (
        <li key={entry.id}>
          {t('purchasingScreens.receipt.return.history', {
            qty: what(entry.lineId, entry.qty),
            date: dayText(entry.returnDate.slice(0, 10)),
          })}
          {entry.slipNumber ? ` (${entry.slipNumber})` : ''}
        </li>
      ))}
    </ul>
  );
}

function InfoTab({
  page,
  gate,
  description,
  edits,
  onEdit,
  recordId,
  onReturn,
}: {
  readonly page: RecordPageContextValue;
  readonly gate: SubmitGate;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly recordId: string;
  readonly onReturn?: () => void;
}): ReactElement {
  const phone = useIsMobile();
  const step = useSubmitStep({
    type: RECEIPT_KEY,
    recordId: recordId,
    gate,
    onChanged: page.reload,
  });
  const { t } = useTranslation();
  const warehouses = useCatalogRows('warehouse');
  const uoms = useCatalogRows('uom');
  const shortEntry = useFeatureOff('fullEntry');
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
  // Read here so that a receipt with nothing held and nothing returned shows no empty heading.
  const returns = useListData<{ data: readonly Returned[] }>(
    `purchasing/receipts/${encodeURIComponent(recordId)}/returns`,
    { scopes: [`documents/${RECEIPT_KEY}`] },
  ).data?.data;
  const quality = useVoucherQuality(RECEIPT_KEY, recordId, page.refreshKey);
  const mayInspect = useDocumentCan(QUALITY_KEY, 'create').can;
  if (!description) return <Skeleton className='h-40 w-full' />;
  const stamp = textOf(record.updatedAt);
  const stored = draftOf(description, record);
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
  const supplier = textOf(
    page.bundle.refs?.catalogs?.supplier?.[textOf(record.supplier)]?.name ??
      record.supplierName ??
      '',
  );
  const orders = page.bundle.related.ancestors.filter(
    (item) => item.type === ORDER_KEY && item.id,
  );
  const facts: DocMetaItem[] = [
    {
      key: 'supplier',
      label: t('purchasingScreens.supplier'),
      value: supplier,
      strong: true,
    },
    ...(orders.length
      ? [
          {
            key: 'order',
            label: t('purchasingScreens.receipt.order'),
            value: (
              <span className='inline-flex flex-wrap gap-x-2'>
                {orders.map((order) => (
                  <OrderLink
                    key={order.id}
                    id={order.id!}
                    number={order.number ?? ''}
                  />
                ))}
              </span>
            ),
          },
        ]
      : []),
    ...(record.setWarehouse
      ? [
          {
            key: 'warehouse',
            label: t(
              shortEntry
                ? 'receiptShort.headWarehouse'
                : 'purchasingScreens.warehouse',
            ),
            value: warehouses.name(record.setWarehouse),
          },
        ]
      : []),
    ...(status === 'draft'
      ? []
      : [
          {
            key: 'at',
            label: t('purchasingScreens.receipt.receivedAt'),
            value: `${dayText(textOf(record.postingDate))} ${textOf(record.postingTime).slice(0, 5)}`,
          },
        ]),
  ];
  const returnedWhat = (lineId: string, qty: number): string => {
    const lines = (
      record.lines as Record<string, Record<string, unknown>[]> | undefined
    )?.items;
    const line = lines?.find((item) => textOf(item.id) === lineId);
    const name = textOf(
      page.bundle.refs?.catalogs?.item?.[textOf(line?.itemCode)]?.name ??
        line?.itemName ??
        '',
    );
    return `${qty} ${uoms.name(line?.uom)} ${name}`;
  };
  return (
    <div ref={rootRef} data-slot='purchase-receipt-info-tab'>
      <ReceiptFields
        description={description}
        draft={draft}
        onChange={page.editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        idPrefix='purchase-receipt'
        status={status}
        recordId={recordId}
        facts={facts}
        quality={quality}
        canMakeInspection={mayInspect}
        onReturn={onReturn}
        charges={
          hasReceiptCharges(description) ? (
            <ReceiptCharges
              draft={draft}
              onChange={page.editable && status === 'draft' ? edit : undefined}
              problems={page.errors}
              idPrefix='purchase-receipt'
              recordId={recordId}
              supplierName={(id) =>
                String(page.bundle.refs?.catalogs?.supplier?.[id]?.name ?? '')
              }
            />
          ) : undefined
        }
        returned={
          status !== 'draft' && returns?.length ? (
            <ReturnHistory found={returns} what={returnedWhat} />
          ) : undefined
        }
        bar={
          // The bar stands after the first change; a phone keeps it for the one step the head no longer holds.
          page.editable &&
          (kept ||
            editedCells(stored, draft) > 0 ||
            Object.keys(page.errors).length > 0 ||
            (phone && step?.canSubmit))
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

/**
 * The strip of the equipment tab. A phone hoists the strip over the tabs and the goods tab, kept mounted, already sends it
 * there: a second one would stand under the first.
 */
function DeskStrip({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  return useContext(ViewSlotsContext)?.steps ? null : (
    <ReceiptStrip page={page} />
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

function ReceiptRecord({ id }: { readonly id: string }): ReactElement {
  const shortEntry = useFeatureOff('fullEntry');
  const returnsOf = useReturnsOf(id);
  // The right the server asks of a correction after approval.
  const maySubmit = useDocumentCan(RECEIPT_KEY, 'submit').can;
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${RECEIPT_KEY}`,
  );
  const description = useVisibleDescription(RECEIPT_KEY, described.data?.data);
  const noAccounting = useFeatureOff('accounting');
  const noReturns = useFeatureOff('purchaseReturns');
  const landedItems = useLandedMenuItems(RECEIPT_KEY, id);
  const mayReturn = useDocumentCan(RECEIPT_KEY, 'create').can;
  const listTo = `${RECEIPT_PATH}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const uoms = useCatalogRows('uom');
  const [edits, setEdits] = useState<Edits>();
  const [bundle, setBundle] = useState<RecordPageBundle>();
  // A person without the price group gets no grandTotal and the books refuse them: no Bút toán tab then.
  const unpriced = bundle ? bundle.record.grandTotal === undefined : false;
  const [returning, setReturning] = useState(false);
  const canBill = useDocumentCan('purchaseInvoice', 'create').can;
  const drafts = useDraftPapers(
    'purchaseReceipt',
    id,
    'purchaseInvoice',
    canBill,
  );
  const draftTo = drafts?.covered ? draftPath('purchaseInvoice', drafts) : '';
  const navigate = useNavigate();
  const pageRef = useRef<RecordPageContextValue>(undefined);
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;
  const status = textOf(bundle?.record.status);
  // A project of short forms opens a confirmed receipt on its view; a draft opens the entry form.
  const shortFrame = useFeatureOff('fullEntry');
  const viewing =
    shortFrame &&
    bundle !== undefined &&
    (!['draft', 'returned'].includes(status) ||
      (status === 'returned' && !bundle.permissions.update)) &&
    !isGoodsReturn(bundle.record);
  const ledger = useStockLedgerRows(
    'receipts',
    id,
    status,
    0,
    Boolean(bundle) && status !== 'draft',
  );

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const path = recordPath(RECEIPT_KEY, id);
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
    announceDataChange({ scopes: [`documents/${RECEIPT_KEY}`] });
  }, [api, description, edits, id, problems, submission]);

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
      if (!page || !description || !bundle) return false;
      const draft = edits?.draft ?? draftOf(description, bundle.record);
      const shown = problems.server(error, draft);
      if (!Object.keys(shown).length) return false;
      page.replaceErrors(shown);
      return true;
    },
  };

  const lines =
    (
      bundle?.record.lines as
        Record<string, Record<string, unknown>[]> | undefined
    )?.items ?? [];
  const held: HeldLine[] = lines
    .map((line) => ({
      lineId: textOf(line.id),
      name: textOf(
        bundle?.refs?.catalogs?.item?.[textOf(line.itemCode)]?.name ??
          line.itemName ??
          '',
      ),
      unit: uoms.name(line.uom),
      qty: round(
        numberOf(line.rejectedQty) +
          (line.surplusHandling === 'hold' ? numberOf(line.surplusQty) : 0) -
          numberOf(line.returnedToSupplierQty),
      ),
    }))
    .filter((line) => line.qty > 0);
  const canReturn =
    maySubmit && ['approved', 'active', 'completed'].includes(status);

  // Confirmed, the receipt has made a card a unit of each machine line.
  const machines = lines.reduce(
    (sum, line) =>
      line.isFixedAsset === true || line.isFixedAsset === 1
        ? sum + Math.trunc(numberOf(line.qty))
        : sum,
    0,
  );

  // A return has its own screen under "Trả lại hàng mua".
  if (!noReturns && bundle && isGoodsReturn(bundle.record))
    return <Navigate to={`${returnPath(RECEIPT_KEY, id)}${search}`} replace />;

  return (
    <>
      <DocumentRecordDrawer
        type={RECEIPT_KEY}
        recordId={id}
        width={DRAWER_WIDTH.invoice}
        propertyColumn
        saveInHeader={false}
        icon={PackageCheck}
        tone='teal'
        list={{ label: t('purchasingScreens.receipt.title'), to: listTo }}
        recordHref={(other) =>
          `${RECEIPT_PATH}/${encodeURIComponent(other)}${search}`
        }
        title={(current) => textOf(current.record.number)}
        badges={(current) => (
          <>
            <BundleReport bundle={current} onBundle={setBundle} />
            <ShownChip shown={receiptShown(current.record)} />
          </>
        )}
        singleStatus={() => true}
        blocks={['quickActions', 'approval', 'assignments', 'owner']}
        comments
        createItems={() => []}
        menuItems={({ record }) => [
          ...(!noReturns &&
          mayReturn &&
          record.isReturn !== true &&
          ['approved', 'active', 'completed'].includes(textOf(record.status))
            ? [
                {
                  key: 'returnGoods',
                  label: t('purchasingReturns.make'),
                  icon: Undo2,
                  onSelect: () => void navigate(newReturnPath(RECEIPT_KEY, id)),
                },
              ]
            : []),
          ...(record.isReturn !== true ? landedItems : []),
        ]}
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
            label:
              viewing || shortEntry
                ? t('shortForms.purchaseView.goodsIn')
                : t('purchasingScreens.lines'),
            count:
              typedLines(viewing ? undefined : edits?.draft.lines.items) ??
              (bundle ? lines.length : undefined),
            fields: [
              ...(description
                ? formFields(description).map((field) => field.name)
                : []),
              'lines',
            ],
            content: (page) => {
              pageRef.current = page;
              if (viewing)
                return <PurchaseViewMain kind='receipt' page={page} />;
              return (
                <InfoTab
                  page={page}
                  gate={gate}
                  description={description}
                  edits={edits}
                  onEdit={setEdits}
                  recordId={id}
                  onReturn={canReturn ? () => setReturning(true) : undefined}
                />
              );
            },
          },
          {
            value: 'equipment',
            label: t('receiptShort.equipment'),
            hidden: !viewing || machines === 0,
            count: machines || undefined,
            content: (page) => (
              <div className='grid content-start gap-3 pt-4'>
                <DeskStrip page={page} />
                <MachineCards receiptId={id} />
              </div>
            ),
          },
          {
            value: 'stockLedger',
            label: t('stockScreens.ledger.tab'),
            count: ledger.ready ? ledger.rows.length : undefined,
            content: (page) =>
              textOf(page.bundle.record.status) === 'draft' ? (
                <p className='py-6 text-center text-13 text-muted-foreground'>
                  {t('purchasingScreens.receipt.ledgerAfter')}
                </p>
              ) : (
                <StockLedgerTab
                  kind='receipts'
                  recordId={id}
                  status={textOf(page.bundle.record.status)}
                  version={0}
                />
              ),
          },
          {
            value: 'ledger',
            label: t('accountingDocument.ledger.tab'),
            hidden: noAccounting || unpriced,
            content: (page) => (
              <LedgerTab
                type={RECEIPT_KEY}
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
            count: bundle
              ? viewableCount(bundle) + returnsOf.length
              : undefined,
            content: (page) => <PurchaseLinksTab bundle={page.bundle} />,
          },
        ]}
        stateActions={(page) =>
          !viewing &&
          canBill &&
          ['approved', 'active'].includes(textOf(page.bundle.record.status)) &&
          numberOf(page.bundle.record.progressInvoiced) < 100 ? (
            <Button
              type='button'
              size='sm'
              className='pointer-coarse:h-11'
              onClick={() =>
                void navigate({
                  pathname: '/purchasing/purchase-invoices/new',
                  search: `?receipt=${encodeURIComponent(id)}`,
                })
              }
            >
              <ReceiptText data-icon='inline-start' />
              {t('purchasingScreens.invoice.make')}
            </Button>
          ) : null
        }
        submitGate={gate}
        submitInBarOnPhone
        headerPrintLabel={
          status && status !== 'draft' && status !== 'cancelled'
            ? t('purchasingScreens.receipt.print')
            : undefined
        }
        fillActionsOnPhone
        frame='document'
        {...(noAccounting || unpriced ? {} : { ledgerType: RECEIPT_KEY })}
        dirtyCount={
          description && edits ? editedCells(edits.base, edits.draft) : 0
        }
        dirty={dirty}
        onSave={save}
        onDiscard={() => setEdits(undefined)}
        watch={[`documents/${RECEIPT_KEY}`]}
        {...(viewing
          ? {
              shortView: true,
              propertyColumn: false,
              sideColumn: false,
              frame: 'record' as const,
              leftColumn: (current: RecordPageContextValue) => (
                <PurchaseViewLeft kind='receipt' page={current} />
              ),
              typeLabel: () => 'shortForms.view.types.purchaseReceipt',
              // Rejected goods still held are handed back from here; the invoice is the main button.
              stateSteps: (current: RecordPageContextValue) => {
                const billable =
                  canBill &&
                  ['approved', 'active'].includes(
                    textOf(current.bundle.record.status),
                  ) &&
                  numberOf(current.bundle.record.progressInvoiced) < 100;
                // Beside the invoice; alone it would read as the next thing to do, so then it stays in ⋯.
                const giveBack =
                  canReturn && held.length
                    ? () => setReturning(true)
                    : billable &&
                        !noReturns &&
                        mayReturn &&
                        current.bundle.record.isReturn !== true
                      ? () => void navigate(newReturnPath(RECEIPT_KEY, id))
                      : null;
                return [
                  ...(giveBack
                    ? [
                        {
                          key: 'giveBack',
                          label: t('homeBoard.actions.giveBack'),
                          icon: Undo2,
                          onSelect: giveBack,
                        },
                      ]
                    : []),
                  ...(billable && draftTo
                    ? [
                        {
                          key: 'bill',
                          label: t('draftPapers.open.purchaseInvoice'),
                          icon: ReceiptText,
                          onSelect: () => void navigate(draftTo),
                        },
                      ]
                    : billable && !drafts?.covered
                      ? [
                          {
                            key: 'bill',
                            label: t('purchasingScreens.invoice.make'),
                            icon: ReceiptText,
                            onSelect: () =>
                              void navigate({
                                pathname: '/purchasing/purchase-invoices/new',
                                search: `?receipt=${encodeURIComponent(id)}`,
                              }),
                          },
                        ]
                      : []),
                ];
              },
            }
          : {})}
      />
      {returning && bundle ? (
        <ReturnDialog
          recordId={id}
          number={textOf(bundle.record.number)}
          supplier={textOf(bundle.record.supplierName)}
          lines={held}
          onClose={() => setReturning(false)}
        />
      ) : null}
    </>
  );
}

/** A goods receipt's drawer over its list. */
export function ReceiptRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <ReceiptRecord key={id} id={id} />;
}
