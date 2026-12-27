import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { draftPath, useDraftPapers } from '#hooks/use-draft-papers';
import { useStableGate } from '#hooks/use-stable-gate';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ClipboardList,
  FileText,
  Mail,
  PencilLine,
  Receipt,
  RefreshCw,
  ThumbsDown,
  Truck,
  Undo2,
  type LucideIcon,
  Banknote,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  lazy,
  Suspense,
  type ReactElement,
} from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import type { DocMetaItem } from '#components/document-form';
import type { DocumentTypeDescription } from '#components/document-list';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  recordPath,
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { LedgerTab } from '#components/accounting-document/ledger-tab';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { useRecordRead } from '#components/record-page/record-page';
import type {
  RecordCreateItem,
  RecordStep,
} from '#components/record-page/record-page';
import { Skeleton } from '#components/ui/skeleton';
import {
  useSubmitStep,
  type SubmitGate,
} from '#components/approval/submit-actions';
import { typedLines } from '#components/short-form/use-trailing-blank';
import { announceDataChange } from '#hooks/use-data-changes';
import { useIsMobile } from '#hooks/use-mobile';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch, usePageSearchParams } from '#hooks/use-page-search';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';
import { useVisibleDescription } from '#lib/visible-type';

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
import {
  editedCells,
  numberOf,
  relatedDocuments,
  viewableCount,
} from '../../purchasing/model.js';
import {
  LinkedDocuments,
  linkedRows,
} from '../../catalogs/linked-documents.js';
import { useMoneySide } from '../../../hooks/use-money-side.js';
import { PAYMENT_ENTRY } from '../receipts/model.js';
import { PAYMENT_PATH } from '../receipts/paths.js';
import { useMoney } from '../../purchasing/shared-hooks.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { today } from '../../accounting/invoices/draft.js';
import { SellingViewLeft, SellingViewMain } from './selling-view.js';
import {
  ReturnedNotice,
  ReturnOfNotice,
  ReturnSourceLink,
} from '../return/notice.js';
import { CancelledNotice, UnbilledNotice } from './unbilled-notice.js';
import { StockLedgerTab } from '../../stock/ledger-tab.js';
import { useCreateMenuState } from '#lib/create-menu';
import { SellingChip } from './chips.js';
import {
  DELIVERY_KEY,
  DELIVERY_PATH,
  ORDER_KEY,
  ORDER_PATH,
  QUOTATION_KEY,
  QUOTATION_PATH,
} from './config.js';
import { goesOver, useCreditStatus } from './credit-status.js';
import { useSalesDefaults } from './defaults.js';
import {
  CloseOrderDialog,
  UpdateItemsDialog,
  type CloseLine,
} from './dialogs.js';
import { ReturnDraftTab } from '../return/draft.js';
import { useReturnDraft } from '../return/use-draft.js';
import { SellingFields } from './fields.js';
import { SendQuotationDialog } from './send-dialog.js';
import type { MailAgain } from './mail-reader.js';
import { MailCard } from './mail-card.js';
import { mailsOf } from './mail-words.js';
import { EndOrderWorkDialog } from './work-dialog.js';
import { useEndImpact } from './work-impact.js';
import { deliveryShown, orderShown, quotationShown } from './model.js';
import type { LostWords } from './conversation-data.js';
import type { RequoteState } from './requote-dialog.js';
import { LostDialog } from './lost-dialog.js';
import { useOrderFromQuotation } from './use-order-from-quotation.js';

type Kind = 'quotation' | 'order' | 'delivery';

// Loaded when a letter is first opened: the record page does not carry it.
const MailReader = lazy(() => import('./mail-reader.js'));
const RequoteDialog = lazy(() => import('./requote-dialog.js'));

/** `?mail=<id>` opens that letter (card, list, Hộp thư); `?mail=at:<time>` the one nearest a moment (Nhật ký). */
const MAIL_PARAM = 'mail';

interface Edits {
  readonly stamp: string;
  readonly base: CatalogDraft;
  readonly draft: CatalogDraft;
}

const SPEC = {
  quotation: {
    key: QUOTATION_KEY,
    path: QUOTATION_PATH,
    icon: FileText as LucideIcon,
    prefix: 'quotation',
  },
  order: {
    key: ORDER_KEY,
    path: ORDER_PATH,
    icon: ClipboardList as LucideIcon,
    prefix: 'sales-order',
  },
  delivery: {
    key: DELIVERY_KEY,
    path: DELIVERY_PATH,
    icon: Truck as LucideIcon,
    prefix: 'delivery-note',
  },
} as const;

/** Where the related documents open. */
const PATHS: Readonly<Record<string, string>> = {
  quotation: QUOTATION_PATH,
  salesOrder: ORDER_PATH,
  deliveryNote: DELIVERY_PATH,
  salesInvoice: '/sales/sales-invoices',
};

function LinksTab({
  bundle,
}: {
  readonly bundle: RecordPageBundle;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <LinkedDocuments
      rows={linkedRows(relatedDocuments(bundle), PATHS, t)}
      empty={t('sales.screens.links.empty')}
      slot='selling-links'
    />
  );
}

function InfoTab({
  kind,
  page,
  gate,
  description,
  edits,
  onEdit,
  recordId,
  onMail,
}: {
  readonly onMail?: (id: string) => void;
  readonly kind: Kind;
  readonly page: RecordPageContextValue;
  readonly gate: SubmitGate;
  readonly description: DocumentTypeDescription | undefined;
  readonly edits: Edits | undefined;
  readonly onEdit: (edits: Edits | undefined) => void;
  readonly recordId: string;
}): ReactElement {
  const phone = useIsMobile();
  const spec = SPEC[kind];
  const step = useSubmitStep({
    type: spec.key,
    recordId,
    gate,
    onChanged: page.reload,
  });
  const { t } = useTranslation();
  const accountingOff = useFeatureOff('accounting');
  const stockOff = useFeatureOff('stock');
  const defaults = useSalesDefaults();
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
  const status = textOf(record.status);
  const stamp = textOf(record.updatedAt);
  const stored = description ? draftOf(description, record) : undefined;
  const kept =
    description &&
    stored &&
    edits &&
    (edits.stamp === stamp ||
      changesOf(description, edits.base, edits.draft) !== undefined)
      ? edits
      : undefined;
  const draft = kept?.draft ?? stored;
  const credit = useCreditStatus(
    textOf(record.customer),
    recordId,
    kind === 'order' && ['draft', 'review', 'returned'].includes(status),
  );
  if (!description || !stored || !draft)
    return <Skeleton className='h-40 w-full' />;
  const edit = (next: CatalogDraft): void => {
    onEdit({
      stamp: kept?.stamp ?? stamp,
      base: kept?.base ?? stored,
      draft: next,
    });
    if (Object.keys(page.errors).length) page.replaceErrors({});
  };
  const editable =
    page.editable ||
    (page.bundle.permissions.updateAfterApproval === true &&
      (status === 'approved' || status === 'active'));
  const customerId = textOf(record.customer);
  const quotationOf = relatedDocuments(page.bundle).find(
    (item) => item.type === 'quotation' && !item.forbidden && item.id,
  );
  const orderOf = relatedDocuments(page.bundle).find(
    (item) => item.type === 'salesOrder' && !item.forbidden && item.id,
  );
  const facts: DocMetaItem[] = [
    {
      key: 'customer',
      label: t('sales.screens.customer'),
      value: (
        <Link
          to={`/sales/customers/${encodeURIComponent(customerId)}`}
          className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
        >
          {textOf(
            page.bundle.refs?.catalogs?.customer?.[customerId]?.name ??
              record.customerName ??
              '',
          )}
        </Link>
      ),
      strong: true,
    },
    {
      key: 'date',
      label: t(`sales.screens.${kind}.dateOn`),
      // A confirmed delivery note carries the hour it left (mock: "Giao lúc 03/12/2026 13:00").
      value:
        kind === 'delivery'
          ? `${dayText(textOf(record.postingDate))}${
              status !== 'draft' && textOf(record.postingTime)
                ? ` ${textOf(record.postingTime).slice(0, 5)}`
                : ''
            }`
          : dayText(textOf(record.transactionDate)),
    },
    // A return note names the note it returns (phieu-giao-phieu-tra-1440: "Trả theo phiếu").
    ...(kind === 'delivery' &&
    record.isReturn === true &&
    textOf(record.returnAgainst)
      ? [
          {
            key: 'returnAgainst',
            label: t('sales.returns.from.deliveryNote'),
            value: (
              <ReturnSourceLink
                type={DELIVERY_KEY}
                id={textOf(record.returnAgainst)}
              />
            ),
          },
        ]
      : []),
    ...(kind === 'quotation' && record.validTill
      ? [
          {
            key: 'validTill',
            label: t('sales.screens.quotation.validTill'),
            value: dayText(textOf(record.validTill)),
          },
        ]
      : []),
    ...(kind === 'order' && record.deliveryDate
      ? [
          {
            key: 'delivery',
            label: t('sales.screens.order.deliveryDate'),
            value: dayText(textOf(record.deliveryDate)),
          },
        ]
      : []),
    // A delivery note's head (phieu-giao-chi-tiet-kt-1440): the order, the customer's own number and the warehouse the goods leave.
    ...(kind === 'delivery'
      ? [
          ...(orderOf
            ? [
                {
                  key: 'order',
                  label: t('sales.screens.delivery.order'),
                  value: (
                    <Link
                      to={`${ORDER_PATH}/${encodeURIComponent(orderOf.id ?? '')}`}
                      className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
                    >
                      {String(orderOf.number ?? '')}
                    </Link>
                  ),
                },
              ]
            : []),
          ...(record.poNo
            ? [
                {
                  key: 'poNo',
                  label: t('sales.screens.order.poNo'),
                  value: textOf(record.poNo),
                },
              ]
            : []),
          ...(record.setWarehouse
            ? [
                {
                  key: 'warehouse',
                  // "Kho Kho Thủ Đức" on a return (the goods go back there), "Kho xuất" on a delivery.
                  label: t(
                    record.isReturn === true
                      ? 'sales.returns.warehouse'
                      : 'sales.screens.delivery.warehouse',
                  ),
                  value: textOf(
                    page.bundle.refs?.catalogs?.warehouse?.[
                      textOf(record.setWarehouse)
                    ]?.name ?? record.setWarehouse,
                  ),
                },
              ]
            : []),
        ]
      : []),
    // The order's head as in the mock: the quotation it came from, the customer's own number and the delivering warehouse.
    ...(kind === 'order'
      ? [
          ...(quotationOf
            ? [
                {
                  key: 'quotation',
                  label: t('sales.screens.order.quotation'),
                  value: (
                    <Link
                      to={`${QUOTATION_PATH}/${encodeURIComponent(quotationOf.id ?? '')}`}
                      className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
                    >
                      {String(quotationOf.number ?? '')}
                    </Link>
                  ),
                },
              ]
            : []),
          ...(record.poNo
            ? [
                {
                  key: 'poNo',
                  label: t('sales.screens.order.poNo'),
                  value: textOf(record.poNo),
                },
              ]
            : []),
          ...(record.setWarehouse
            ? [
                {
                  key: 'warehouse',
                  label: t('sales.screens.order.warehouse'),
                  value: textOf(
                    page.bundle.refs?.catalogs?.warehouse?.[
                      textOf(record.setWarehouse)
                    ]?.name ?? record.setWarehouse,
                  ),
                },
              ]
            : []),
        ]
      : []),
  ];
  return (
    <div ref={rootRef} data-slot={`${spec.prefix}-info-tab`}>
      <SellingFields
        kind={kind}
        description={description}
        draft={draft}
        onChange={editable ? edit : undefined}
        problems={page.errors}
        refs={page.bundle.refs?.catalogs}
        idPrefix={spec.prefix}
        status={status}
        record={record}
        facts={facts}
        companyCurrency={defaults.companyCurrency}
        roundingMethod={defaults.roundingMethod}
        credit={credit}
        note={
          kind === 'delivery' &&
          status === 'cancelled' &&
          textOf(record.statusChangedAt) ? (
            <CancelledNotice
              date={textOf(record.statusChangedAt).slice(0, 10)}
              stock={!stockOff}
              type={DELIVERY_KEY}
              recordId={recordId}
            />
          ) : kind === 'delivery' &&
            record.isReturn === true &&
            textOf(record.returnAgainst) ? (
            <ReturnOfNotice type={DELIVERY_KEY} id={recordId} record={record} />
          ) : kind === 'delivery' && numberOf(record.progressReturned) > 0 ? (
            <ReturnedNotice
              type={DELIVERY_KEY}
              id={recordId}
              percent={numberOf(record.progressReturned)}
            />
          ) : kind === 'delivery' &&
            ['toBill', 'partlyBilled'].includes(deliveryShown(record)) &&
            textOf(record.postingDate) ? (
            <UnbilledNotice date={textOf(record.postingDate)} today={today()} />
          ) : undefined
        }
        {...(kind === 'delivery' &&
        !accountingOff &&
        description.lines
          .find((line) => line.key === 'items')
          ?.fields.some((field) => field.name === 'rate')
          ? {
              posted: {
                type: DELIVERY_KEY,
                id: recordId,
                version: page.refreshKey,
              },
            }
          : {})}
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
      {(
        [
          ['replacedBy', 'supersededBy', 'supersededByNumber'],
          ['replaces', 'supersedes', 'supersedesNumber'],
        ] as const
      ).map(([label, to, number]) =>
        textOf(page.bundle.record[to]) ? (
          <p key={label} className='mt-3 flex gap-2 px-4 text-13 sm:px-5'>
            <span className='text-muted-foreground'>
              {t(`sales.screens.quotation.${label}`)}
            </span>
            <Link
              to={`${QUOTATION_PATH}/${encodeURIComponent(textOf(page.bundle.record[to]))}`}
              className='font-semibold text-primary hover:underline'
            >
              {textOf(page.bundle.record[number])}
            </Link>
          </p>
        ) : null,
      )}
      {kind === 'quotation' && onMail ? (
        <div className='mt-3 max-w-md'>
          <MailCard mails={mailsOf(page.bundle.extras)} onOpen={onMail} />
        </div>
      ) : null}
    </div>
  );
}

function SellingRecord({
  kind,
  id,
}: {
  readonly kind: Kind;
  readonly id: string;
}): ReactElement {
  const spec = SPEC[kind];
  const Icon = spec.icon;
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${spec.key}`,
  );
  const description = useVisibleDescription(spec.key, described.data?.data);
  const listTo = `${spec.path}${withoutRecordTab(search)}`;
  const problems = useFormProblems(description);
  const submission = useSubmission();
  const canOrder = useDocumentCan(ORDER_KEY, 'create').can;
  const canSubmit = useDocumentCan(spec.key, 'submit').can;
  const orderingOff = useFeatureOff('salesOrdering');
  const stockOff = useFeatureOff('stock');
  const defaults = useSalesDefaults();
  const uoms = useCatalogRows('uom');
  const [edits, setEdits] = useState<Edits>();
  // One read with the page under it, so the record is known in the same render and nothing draws twice.
  const recordRead = useRecordRead(spec.key, id);
  const bundle = recordRead.data?.data;
  const [closing, setClosing] = useState(false);
  const [ending, setEnding] = useState<'cancel' | 'close'>();
  const [updating, setUpdating] = useState(false);
  const [losing, setLosing] = useState<{ words?: LostWords | null }>();
  const canCreate = useDocumentCan(spec.key, 'create').can;
  const location = useLocation();
  const [requoting, setRequoting] = useState(false);
  // A quotation just made by "Báo giá lại" opens with the box that sends it.
  const [sending, setSending] = useState<boolean | MailAgain>(
    () =>
      kind === 'quotation' &&
      (location.state as RequoteState | null)?.sendQuotation === true,
  );
  // Asked once: coming back or reading the page again does not open the box.
  useEffect(() => {
    const state = location.state as RequoteState | null;
    if (!state?.sendQuotation) return;
    void navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: { ...state, sendQuotation: false } },
    );
  }, [location, navigate]);
  const [params, setParams] = usePageSearchParams();
  const openMail = useCallback(
    (mail: string | null): void =>
      setParams(
        (held) => {
          const next = new URLSearchParams(held);
          if (mail === null) next.delete(MAIL_PARAM);
          else next.set(MAIL_PARAM, mail);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const mails = kind === 'quotation' ? mailsOf(bundle?.extras) : [];
  const asked = kind === 'quotation' ? params.get(MAIL_PARAM) : null;
  const shownMail = asked?.startsWith('at:')
    ? mails.reduce<string | undefined>((best, one, index) => {
        const at = Date.parse(asked.slice(3));
        const gap = (row: (typeof mails)[number]) =>
          Math.abs(Date.parse(row.at) - at);
        return best === undefined ||
          gap(one) < gap(mails.find((m) => m.id === best) ?? mails[index])
          ? one.id
          : best;
      }, undefined)
    : (asked ?? undefined);
  // A letter on its way is looked at again a few times, then left to the next visit.
  const onItsWay = mails.some((one) => one.status === 'sending');
  const looks = useRef(0);
  useEffect(() => {
    if (!onItsWay) {
      looks.current = 0;
      return undefined;
    }
    if (looks.current >= 10) return undefined;
    const timer = window.setTimeout(() => {
      looks.current += 1;
      if (document.visibilityState === 'visible')
        announceDataChange({ scopes: [`documents/${QUOTATION_KEY}`] });
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [onItsWay, bundle]);
  // "Đặt đơn bán" on a quotation past its last day asks for a new one first.
  const ordering = useOrderFromQuotation(id, textOf(bundle?.record.number));
  const pageRef = useRef<RecordPageContextValue>(undefined);
  // A draft return opens again in the short return form, which saves its own way.
  const endImpact = useEndImpact(
    kind === 'order' ? id : undefined,
    bundle ? textOf(bundle.record.status) : '',
  );
  const returned = useReturnDraft(
    'deliveryNote',
    id,
    kind === 'delivery' ? bundle?.record : undefined,
    problems,
  );
  // "Tạo ▾" of an order: what other modules register (`#lib/create-menu`), the delivery note first.
  const { createItems: orderCreateItems, dialog: createDialog } =
    useCreateMenuState(ORDER_KEY, t);
  const noAccounting = useFeatureOff('accounting');
  // "Thu trước" in "Tạo": for who may take a customer's money.
  const collectRight = useDocumentCan(PAYMENT_ENTRY, 'create').can;
  const collects = useMoneySide('collect') && collectRight;
  const dirty =
    description !== undefined &&
    edits !== undefined &&
    changesOf(description, edits.base, edits.draft) !== undefined;
  const money = useMoney(
    textOf(bundle?.record.currency),
    defaults.companyCurrency,
  );
  // Only a paper not yet confirmed asks: its button reads "Vẫn xác nhận" over the limit.
  const credit = useCreditStatus(
    textOf(bundle?.record.customer),
    id,
    kind === 'order' &&
      ['draft', 'review', 'returned'].includes(textOf(bundle?.record.status)),
  );

  const save = useCallback(async () => {
    if (!description || !edits) return;
    const body = changesOf(description, edits.base, edits.draft);
    if (!body) return;
    const path = recordPath(spec.key, id);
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
    announceDataChange({ scopes: [`documents/${spec.key}`] });
  }, [api, description, edits, id, problems, spec.key, submission]);

  const record = bundle?.record;
  const status = textOf(record?.status);
  // A project of short forms opens a sent order on its view (`order-view.tsx`); a draft opens the entry form.
  const shortEntry = useFeatureOff('fullEntry');
  // A draft return opens again in the short return form; a returned paper is read by all but its maker.
  const viewing =
    shortEntry &&
    Boolean(record) &&
    !['draft', 'returned'].includes(
      bundle?.permissions.update === false && status === 'returned'
        ? ''
        : status,
    ) &&
    (kind === 'delivery' || record?.isReturn !== true);
  const viewingBack = viewing && record?.isReturn === true;
  const { createItems: noteCreateItems, dialog: noteDialog } =
    useCreateMenuState(DELIVERY_KEY, t);
  // The view's one main button is the next thing to do: deliver, else invoice. The rest stays in "Tạo".
  // "Thu trước": what is still to invoice can be paid ahead; after that the money is on the invoice.
  const advanceOf = (
    row: Readonly<Record<string, unknown>>,
  ): RecordCreateItem[] =>
    collects &&
    viewing &&
    ['approved', 'active'].includes(textOf(row.status)) &&
    numberOf(row.progressInvoiced) < 100 &&
    numberOf(row.advancePaid) < numberOf(row.grandTotal)
      ? [
          {
            key: 'advance',
            label: t('shortForms.view.advanceReceipt'),
            to: `${PAYMENT_PATH}/new?order=${encodeURIComponent(id)}`,
          },
        ]
      : [];
  const offered =
    viewing && record && !viewingBack
      ? kind === 'order'
        ? orderCreateItems({ record })
        : kind === 'delivery'
          ? noteCreateItems({ record })
          : []
      : [];
  // The work the person holds, or may claim, leads: invoicing for who invoices, delivering for who delivers.
  const mine = new Set(
    (bundle?.process?.progress ?? []).flatMap((part) =>
      part.mine ? [part.type] : [],
    ),
  );
  const next =
    offered.find((item) => item.key === 'deliveryNote' && mine.has(item.key)) ??
    offered.find((item) => item.key === 'salesInvoice' && mine.has(item.key)) ??
    offered.find((item) => item.key === 'deliveryNote') ??
    offered.find((item) => item.key === 'salesInvoice') ??
    // For who only takes money, "Thu tiền" is the next thing to do.
    (kind === 'order' && record ? advanceOf(record)[0] : undefined);
  // "Lập hoá đơn" with every good already on a draft opens that draft instead of an empty paper (#278).
  const target =
    next?.key === 'salesInvoice' || next?.key === 'deliveryNote'
      ? next.key
      : '';
  const drafts = useDraftPapers(
    kind === 'order' ? 'salesOrder' : 'deliveryNote',
    id,
    target,
    kind !== 'quotation' && Boolean(target),
  );
  const draftTo = drafts?.covered ? draftPath(target, drafts) : '';
  // Beside it, a delivery note keeps "Khách trả hàng" in the head.
  const beside =
    kind === 'delivery' ? offered.find((item) => item !== next) : undefined;
  // Over the limit: the button of the credit controller reads "Vẫn xác nhận", as a choice not recommended.
  const grand = numberOf(record?.baseGrandTotal);
  const over =
    kind === 'order' &&
    credit?.controller === true &&
    goesOver(
      credit,
      grand * ((100 - numberOf(record?.progressInvoiced)) / 100),
    );

  const unsaved = returned.active ? returned.dirty : dirty;
  const saveNow = returned.active ? returned.save : save;

  /** "Xác nhận": the draft is saved first; a refusal is shown at its cell. */
  const gate = useStableGate({
    before: (go) => {
      void (async () => {
        if (unsaved) {
          try {
            await saveNow();
          } catch {
            toaster.show({
              type: 'error',
              title: t('sales.screens.saveFirstFailed'),
            });
            return;
          }
        }
        void go();
      })();
    },
    onError: (error) => {
      const page = pageRef.current;
      if (page && returned.active) return returned.showError(page, error);
      if (!page || !description || !bundle) return false;
      const draft = edits?.draft ?? draftOf(description, bundle.record);
      const shown = problems.server(error, draft);
      if (!Object.keys(shown).length) return false;
      page.replaceErrors(shown);
      return true;
    },
    ...(over ? { warningLabel: t('sales.screens.order.confirmAnyway') } : {}),
  });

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
    deliveredQty: line.deliveredQty,
    invoicedQty: line.invoicedQty,
    rate: line.rate,
  }));
  const prices = Boolean(
    description?.lines
      .find((line) => line.key === 'items')
      ?.fields.some((field) => field.name === 'rate'),
  );

  const record0 = bundle?.record;
  const sendable =
    kind === 'quotation' &&
    canSubmit &&
    record0 !== undefined &&
    ['approved', 'active', 'completed'].includes(textOf(record0.status)) &&
    record0.isLost !== true &&
    record0.isSuperseded !== true;
  const orderable =
    kind === 'quotation' &&
    canOrder &&
    !orderingOff &&
    record0 !== undefined &&
    ['approved', 'active'].includes(textOf(record0.status)) &&
    record0.isLost !== true &&
    record0.isSuperseded !== true;
  // "Báo giá lại": a confirmed quotation, still open, that no order was made from, by who may make and confirm one.
  const requotable =
    kind === 'quotation' &&
    canSubmit &&
    canCreate &&
    prices &&
    record0 !== undefined &&
    textOf(record0.status) === 'approved' &&
    record0.isLost !== true &&
    record0.isSuperseded !== true &&
    !(numberOf(record0.progressOrdered) > 0);

  return (
    <>
      <DocumentRecordDrawer
        type={spec.key}
        recordId={id}
        read={recordRead}
        width={DRAWER_WIDTH.invoice}
        propertyColumn={!viewing}
        {...(viewing
          ? {
              shortView: true,
              sideColumn: false,
              leftColumn: (current: RecordPageContextValue) => (
                <SellingViewLeft kind={kind} page={current} onMail={openMail} />
              ),
              headerPrintLabel: t('print.button'),
            }
          : {})}
        saveInHeader={false}
        // The mock of a cancelled note has no "Sửa đổi" and the menu no "Tạo bản sao": a note is made from its order again.
        copyable={kind !== 'delivery'}
        icon={Icon}
        {...(viewing
          ? {
              typeLabel: () =>
                `shortForms.view.types.${viewingBack ? 'returnNote' : kind}`,
            }
          : {})}
        tone='blue'
        list={{ label: t(`sales.screens.${kind}.title`), to: listTo }}
        recordHref={(other) =>
          `${spec.path}/${encodeURIComponent(other)}${search}`
        }
        title={(current) => textOf(current.record.number)}
        badges={(current) => (
          <>
            <SellingChip
              kind={kind}
              shown={
                kind === 'quotation'
                  ? quotationShown(current.record)
                  : kind === 'delivery'
                    ? deliveryShown(current.record)
                    : orderShown(current.record)
              }
            />
          </>
        )}
        singleStatus={() => true}
        blocks={['quickActions', 'approval', 'assignments', 'owner']}
        comments
        createItems={
          kind === 'order'
            ? (current) =>
                [
                  ...orderCreateItems(current),
                  ...advanceOf(current.record),
                ].filter((item) => item.key !== next?.key)
            : () => []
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
          if (kind !== 'order') return false;
          // An order with work orders asks about them first (mock `noi-10`).
          if (endImpact && (name === 'cancel' || name === 'close')) {
            setEnding(name);
            return true;
          }
          if (name !== 'close') return false;
          setClosing(true);
          return true;
        }}
        menuItems={(current) => {
          const status = textOf(current.record.status);
          if (!canSubmit || kind === 'delivery') return [];
          if (kind === 'order')
            return ['approved', 'active', 'paused', 'completed'].includes(
              status,
            )
              ? [
                  {
                    key: 'updateItems',
                    label: t('sales.screens.order.update.menu'),
                    icon: PencilLine,
                    onSelect: () => setUpdating(true),
                  },
                ]
              : [];
          // "Đánh dấu mất": an open quotation nobody has ordered from.
          return status === 'approved' &&
            current.record.isLost !== true &&
            current.record.isSuperseded !== true
            ? [
                ...(requotable
                  ? [
                      {
                        key: 'requote',
                        label: t('sales.screens.quotation.requote.menu'),
                        icon: RefreshCw,
                        onSelect: () => setRequoting(true),
                      },
                    ]
                  : []),
                {
                  key: 'markLost',
                  label: t('sales.screens.quotation.lost.menu'),
                  icon: ThumbsDown,
                  onSelect: () => {
                    const said = mails.find(
                      (one) =>
                        one.direction === 'in' && one.status === 'received',
                    );
                    setLosing({
                      words: said?.preview
                        ? {
                            text: said.preview,
                            name: said.name ?? said.address,
                            at: said.at,
                          }
                        : null,
                    });
                  },
                },
              ]
            : [];
        }}
        tabs={[
          {
            value: 'info',
            label: t(
              viewingBack
                ? 'shortForms.view.goodsBack'
                : viewing || shortEntry
                  ? kind === 'quotation'
                    ? 'shortForms.view.goodsQuoted'
                    : kind === 'delivery'
                      ? 'shortForms.view.goodsDelivered'
                      : 'shortForms.view.goods'
                  : 'sales.screens.lines',
            ),
            count:
              (returned.active ? returned.count : undefined) ??
              typedLines(viewing ? undefined : edits?.draft.lines.items) ??
              (bundle ? storedLines.length : undefined),
            fields: [
              ...(description
                ? formFields(description).map((field) => field.name)
                : []),
              'lines',
            ],
            // A draft return is drawn from state of this screen: it follows every draw.
            deps: returned.active
              ? undefined
              : [viewing, kind, description, edits, gate, id, openMail],
            content: (page) => {
              pageRef.current = page;
              if (viewing) return <SellingViewMain kind={kind} page={page} />;
              if (returned.active)
                return (
                  <ReturnDraftTab
                    edit={returned}
                    type='deliveryNote'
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
                  recordId={id}
                  onMail={openMail}
                />
              );
            },
          },
          ...(kind === 'delivery'
            ? [
                {
                  value: 'stockLedger',
                  label: t('stockScreens.ledger.tab'),
                  content: (page: RecordPageContextValue) =>
                    textOf(page.bundle.record.status) === 'draft' ? (
                      <p className='py-6 text-center text-13 text-muted-foreground'>
                        {t('sales.screens.delivery.ledgerAfter')}
                      </p>
                    ) : (
                      <StockLedgerTab
                        kind='deliveries'
                        recordId={id}
                        status={textOf(page.bundle.record.status)}
                        version={page.refreshKey}
                      />
                    ),
                },
                {
                  value: 'ledger',
                  label: t('accountingDocument.ledger.tab'),
                  hidden: noAccounting || !prices,
                  content: (page: RecordPageContextValue) => (
                    <LedgerTab
                      type={DELIVERY_KEY}
                      recordId={id}
                      status={textOf(page.bundle.record.status)}
                      version={page.refreshKey}
                      dirty={dirty}
                    />
                  ),
                },
              ]
            : []),
          {
            value: 'links',
            label: t('sales.screens.links.tab'),
            count: bundle ? viewableCount(bundle) : undefined,
            content: (page) => <LinksTab bundle={page.bundle} />,
          },
        ]}
        stateSteps={(page) => {
          const current = page.bundle.record;
          const status = textOf(current.status);
          const steps: RecordStep[] = [];
          // "Đặt đơn bán": the order is made from what remains of the quotation (the same button as ERPNext's "Create ▸ Sales Order").
          if (
            kind === 'quotation' &&
            canOrder &&
            !orderingOff &&
            (status === 'approved' || status === 'active') &&
            current.isLost !== true &&
            current.isSuperseded !== true
          )
            steps.push({
              key: 'order',
              label: t('sales.screens.quotation.makeOrder'),
              icon: ClipboardList,
              onSelect: ordering.start,
            });
          // "Gửi khách": an approved quotation, not lost, goes to the customer by email with its PDF (an expired one opens the
          // box too: it moves the last day there before sending).
          // (docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md, mục 10). Who may submit it may send it, as on the request for quotation.
          if (
            kind === 'quotation' &&
            canSubmit &&
            ['approved', 'active', 'completed'].includes(status) &&
            current.isLost !== true &&
            current.isSuperseded !== true
          )
            steps.push({
              key: 'send',
              label: t('sales.screens.quotation.send.button'),
              icon: Mail,
              onSelect: () => setSending(true),
            });
          if (beside)
            steps.push({
              key: 'beside',
              label: t('shortForms.view.makeReturn'),
              icon: Undo2,
              onSelect: () => {
                if (beside.to) void navigate(beside.to);
                else beside.onSelect?.();
              },
            });
          if (draftTo)
            steps.push({
              key: 'next',
              label: t(`draftPapers.open.${target}`),
              icon: Receipt,
              onSelect: () => void navigate(draftTo),
            });
          else if (next && !drafts?.covered)
            steps.push({
              key: 'next',
              label: t(
                next.key === 'deliveryNote'
                  ? 'shortForms.view.makeDelivery'
                  : next.key === 'advance'
                    ? 'salesCollect.pay'
                    : 'shortForms.view.makeInvoice',
              ),
              icon:
                next.key === 'deliveryNote'
                  ? Truck
                  : next.key === 'advance'
                    ? Banknote
                    : Receipt,
              onSelect: () => {
                if (next.to) void navigate(next.to);
                else next.onSelect?.();
              },
            });
          // The last step is the main button: a quotation is ordered, sending it stands beside.
          if (viewing)
            steps.sort(
              (a, b) => Number(a.key === 'order') - Number(b.key === 'order'),
            );
          return steps;
        }}
        submitGate={gate}
        submitInBarOnPhone
        {...(returned.active ? { submitInBar: true } : {})}
        stateActionsLast
        fillActionsOnPhone
        frame={viewing ? 'record' : 'document'}
        {...(kind === 'delivery' && !noAccounting && prices
          ? { ledgerType: DELIVERY_KEY }
          : {})}
        {...(kind === 'delivery' && status !== 'draft' && status !== 'cancelled'
          ? { headerPrintLabel: t('sales.screens.delivery.print') }
          : {})}
        {...(viewingBack ? { printPrimary: true } : {})}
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
        watch={[
          `documents/${spec.key}`,
          `documents/${ORDER_KEY}`,
          `documents/${QUOTATION_KEY}`,
        ]}
      />
      {createDialog}
      {noteDialog}
      {ending && endImpact && bundle ? (
        <EndOrderWorkDialog
          step={ending}
          orderId={id}
          number={textOf(bundle.record.number)}
          impact={endImpact}
          onClose={() => setEnding(undefined)}
        />
      ) : null}
      {closing && bundle ? (
        <CloseOrderDialog
          recordId={id}
          number={textOf(bundle.record.number)}
          version={bundle.process?.version}
          lines={storedLines}
          prices={prices}
          money={money}
          stockOff={stockOff}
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
      {sending && bundle ? (
        <SendQuotationDialog
          recordId={id}
          number={textOf(bundle.record.number)}
          {...(typeof sending === 'object' ? { again: sending } : {})}
          onClose={() => setSending(false)}
          onDone={() => setSending(false)}
        />
      ) : null}
      {shownMail && bundle && mails.length ? (
        <Suspense fallback={null}>
          <MailReader
            recordId={id}
            number={textOf(bundle.record.number)}
            selected={shownMail}
            onClose={() => openMail(null)}
            priced={bundle.record.grandTotal !== undefined}
            summary={[
              bundle.record.grandTotal === undefined
                ? ''
                : money(numberOf(bundle.record.grandTotal)),
              t('sales.screens.quotation.send.items', {
                count: storedLines.length,
              }),
            ]
              .filter(Boolean)
              .join(', ')}
            {...(sendable
              ? {
                  onResend: (again: MailAgain) => {
                    openMail(null);
                    setSending(again);
                  },
                }
              : {})}
            {...(orderable
              ? {
                  onOrder: () => {
                    openMail(null);
                    ordering.start();
                  },
                }
              : {})}
            {...(requotable
              ? {
                  onRequote: () => {
                    openMail(null);
                    setRequoting(true);
                  },
                }
              : {})}
            onLost={(words) => {
              openMail(null);
              setLosing({ words });
            }}
          />
        </Suspense>
      ) : null}
      {ordering.dialog}
      {requoting ? (
        <Suspense fallback={null}>
          <RequoteDialog recordId={id} onClose={() => setRequoting(false)} />
        </Suspense>
      ) : null}
      {losing && bundle ? (
        <LostDialog
          recordId={id}
          number={textOf(bundle.record.number)}
          words={losing.words}
          onClose={() => setLosing(undefined)}
          onDone={() => setLosing(undefined)}
        />
      ) : null}
    </>
  );
}

export function QuotationRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <SellingRecord key={id} kind='quotation' id={id} />;
}

export function OrderRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <SellingRecord key={id} kind='order' id={id} />;
}

export function DeliveryRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <SellingRecord key={id} kind='delivery' id={id} />;
}
