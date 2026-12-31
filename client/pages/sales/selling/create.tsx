import { useApiClient } from '@nocobase/app-client';
import { DraftPapersNote } from '#components/draft-papers';
import { useDraftPapers } from '#hooks/use-draft-papers';
import { useAuthorizationClient } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList, FileText, Truck } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { useFeatureOff } from '#lib/features';
import { useListData } from '#hooks/use-list-data';
import { useVisibleDescription } from '#lib/visible-type';

import { canAccess } from '../../../routing/document-view-access.js';
import { today } from '../../accounting/invoices/draft.js';
import {
  draftOf,
  textOf,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { PurchaseCreateDrawer } from '../../purchasing/create-drawer.js';
import { useSalesDefaults } from './defaults.js';
import { SellingFields } from './fields.js';
import {
  REQUOTE_PARAM,
  type Requote,
  type RequoteState,
} from './requote-dialog.js';
import {
  DELIVERY_KEY,
  DELIVERY_PATH,
  FROM_ORDER_PARAM,
  FROM_QUOTATION_PARAM,
  ORDER_KEY,
  ORDER_PATH,
  QUOTATION_KEY,
  QUOTATION_PATH,
} from './config.js';
import { useCreditStatus } from './credit-status.js';
import { useOrderForContract } from '../../../project/dtvina/contract/new-order.js';

interface DraftAnswer {
  readonly values: Readonly<Record<string, unknown>>;
  readonly lines: Readonly<
    Record<
      string,
      readonly {
        readonly values: Readonly<Record<string, unknown>>;
        readonly source?: {
          readonly type: string;
          readonly id: string;
          readonly lineId: string;
        };
      }[]
    >
  >;
}

/**
 * The lines an order made from a quotation starts with: what remains of each quotation line, every row naming the line it came from
 * (`quotation`, `quotationItem`), so the quotation's "Đã đặt" follows the order.
 */
function useQuotationDraft(
  description: DocumentTypeDescription | undefined,
  quotation: string | null,
): { readonly draft: CatalogDraft | undefined; readonly failed: boolean } {
  const api = useApiClient();
  const [made, setMade] = useState<CatalogDraft>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!description || !quotation) return;
    let live = true;
    void api
      .request<{ data: DraftAnswer }>({
        path: `documents/${ORDER_KEY}/draft`,
        method: 'POST',
        json: { sources: [{ type: QUOTATION_KEY, id: quotation }] },
      })
      .then(({ data }) => {
        if (!live) return;
        const record = {
          ...data.values,
          lines: {
            items: (data.lines.items ?? []).map((row) => ({
              ...row.values,
              quotation: row.source?.id ?? quotation,
              quotationItem: row.source?.lineId ?? '',
            })),
          },
        };
        setMade(draftOf(description, record));
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [api, description, quotation]);
  return { draft: made, failed };
}

/** The body of the POST of an order made from quotations: every line names the quotation line it takes from. */
function withQuotation(made: {
  readonly lines?: Record<
    string,
    readonly { readonly values: Record<string, unknown> }[]
  >;
}): Record<string, unknown> {
  const quotations = new Set<string>();
  const items = (made.lines?.items ?? []).map((line) => {
    const id = textOf(line.values.quotation);
    const lineId = textOf(line.values.quotationItem);
    if (!id || !lineId) return line;
    quotations.add(id);
    return { ...line, source: { type: QUOTATION_KEY, id, lineId } };
  });
  return {
    ...made,
    ...(quotations.size
      ? { sources: [...quotations].map((id) => ({ type: QUOTATION_KEY, id })) }
      : {}),
    lines: { ...made.lines, items },
  };
}

/**
 * "Sửa thêm trên phiếu" of "Báo giá lại": every line of the quotation replaced, with the prices and the last day typed
 * in the box. A price typed there stands as typed, without the discount the old line worked it from.
 */
function useRequoteFields(
  description: DocumentTypeDescription | undefined,
  replaced: string | null,
): { readonly draft: CatalogDraft | undefined; readonly failed: boolean } {
  const api = useApiClient();
  const typed = (useLocation().state as RequoteState | null)?.requote;
  const asked = useRef(typed);
  const [made, setMade] = useState<CatalogDraft>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!description || !replaced) return;
    let live = true;
    void api
      .request<{ data: Requote }>({
        path: `sales/quotations/${encodeURIComponent(replaced)}/requote`,
      })
      .then(({ data }) => {
        if (!live) return;
        const lines = Object.fromEntries(
          Object.entries(data.draft.lines).map(([key, rows]) => [
            key,
            rows.map((row, at) => {
              const rate =
                key === 'items' ? asked.current?.rates[at] : undefined;
              if (rate === undefined || rate === data.items[at]?.rate)
                return row.values;
              const values: Record<string, unknown> = { ...row.values, rate };
              delete values.discountPercentage;
              delete values.discountAmount;
              delete values.marginType;
              delete values.marginRateOrAmount;
              delete values.rateWithMargin;
              return values;
            }),
          ]),
        );
        setMade(
          draftOf(description, {
            ...data.draft.values,
            ...(asked.current ? { validTill: asked.current.validTill } : {}),
            lines,
          }),
        );
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [api, description, replaced]);
  return { draft: made, failed };
}

/** "Lập báo giá": a drawer over the list; the draft is written on the first save. */
export function QuotationCreatePage(): ReactElement {
  const { t } = useTranslation();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${QUOTATION_KEY}`,
  );
  const description = useVisibleDescription(
    QUOTATION_KEY,
    described.data?.data,
  );
  const defaults = useSalesDefaults();
  // eslint-disable-next-line react/hook-use-state -- read once when the page opens, never set
  const day = useState(today)[0];
  const params = useSearchParams()[0];
  const customer = params.get('customer');
  const replaced = params.get(REQUOTE_PARAM);
  const again = useRequoteFields(description, replaced);
  return (
    <PurchaseCreateDrawer
      typeKey={QUOTATION_KEY}
      listPath={QUOTATION_PATH}
      icon={FileText}
      eyebrow={t('sales.screens.quotation.kind')}
      title={t('sales.screens.quotation.newTitle')}
      description={description}
      {...(replaced
        ? {
            body: (made: { readonly values: Record<string, unknown> }) => ({
              ...made,
              values: { ...made.values, supersedes: replaced },
            }),
          }
        : {})}
      notice={
        again.failed
          ? t('sales.screens.quotation.requote.loadFailed')
          : undefined
      }
      initial={
        replaced && !again.failed
          ? undefined
          : {
              transactionDate: day,
              currency: defaults.companyCurrency,
              conversionRate: '1',
              ...(customer ? { customer } : {}),
            }
      }
      initialDraft={again.draft}
    >
      {(form) => (
        <SellingFields
          kind='quotation'
          description={description!}
          draft={form.draft}
          onChange={form.onChange}
          problems={form.problems}
          idPrefix='quotation-new'
          status='draft'
          bar={form.bar}
          companyCurrency={defaults.companyCurrency}
          roundingMethod={defaults.roundingMethod}
        />
      )}
    </PurchaseCreateDrawer>
  );
}

function OrderForm({
  description,
  form,
  companyCurrency,
  roundingMethod,
}: {
  readonly description: DocumentTypeDescription;
  readonly form: Parameters<
    Parameters<typeof PurchaseCreateDrawer>[0]['children']
  >[0];
  readonly companyCurrency: string;
  readonly roundingMethod: string;
}): ReactElement {
  const credit = useCreditStatus(
    form.draft.values.customer ?? '',
    undefined,
    true,
  );
  return (
    <SellingFields
      kind='order'
      description={description}
      draft={form.draft}
      onChange={form.onChange}
      onFill={form.onFill}
      problems={form.problems}
      idPrefix='sales-order-new'
      status='draft'
      bar={form.bar}
      credit={credit}
      companyCurrency={companyCurrency}
      roundingMethod={roundingMethod}
    />
  );
}

/** "Lập đơn bán": a drawer over the list; with `?quotation=` it starts from what remains of that quotation. */
export function OrderCreatePage(): ReactElement {
  const { t } = useTranslation();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${ORDER_KEY}`,
  );
  const description = useVisibleDescription(ORDER_KEY, described.data?.data);
  const defaults = useSalesDefaults();
  // eslint-disable-next-line react/hook-use-state -- read once when the page opens, never set
  const day = useState(today)[0];
  // The short order asks for "Ngày giao": nothing is filled in for the person (chủ dự án 2026-12-22).
  const shortEntry = useFeatureOff('fullEntry');
  const promised = shortEntry ? '' : day;
  const params = useSearchParams()[0];
  const quotation = params.get(FROM_QUOTATION_PARAM);
  const customer = params.get('customer');
  const taken = useQuotationDraft(description, quotation);
  // Project edition: dtvina, an order made for a contract is given to it as it is saved, a draft too.
  const toContract = useOrderForContract();
  return (
    <PurchaseCreateDrawer
      typeKey={ORDER_KEY}
      listPath={ORDER_PATH}
      icon={ClipboardList}
      eyebrow={t('sales.screens.order.kind')}
      title={t('sales.screens.order.newTitle')}
      description={description}
      body={(made) => withQuotation(made)}
      onCreated={toContract}
      notice={
        taken.failed ? t('sales.screens.order.quotationFailed') : undefined
      }
      initial={
        quotation && !taken.draft
          ? undefined
          : {
              transactionDate: day,
              deliveryDate: promised,
              currency: defaults.companyCurrency,
              conversionRate: '1',
              ...(customer ? { customer } : {}),
            }
      }
      initialDraft={
        taken.draft
          ? {
              ...taken.draft,
              values: {
                ...taken.draft.values,
                transactionDate: day,
                deliveryDate: shortEntry
                  ? ''
                  : taken.draft.values.deliveryDate || day,
              },
            }
          : undefined
      }
    >
      {(form) => (
        <OrderForm
          description={description!}
          form={form}
          companyCurrency={defaults.companyCurrency}
          roundingMethod={defaults.roundingMethod}
        />
      )}
    </PurchaseCreateDrawer>
  );
}

/**
 * The lines a note made from an order starts with: what the order still waits for, every row naming the order line it takes from
 * (`againstSalesOrder`, `soDetail`), so the order's "Đã giao" follows the note.
 */
function useOrderDraft(
  description: DocumentTypeDescription | undefined,
  order: string | null,
): { readonly draft: CatalogDraft | undefined; readonly failed: boolean } {
  const api = useApiClient();
  const [made, setMade] = useState<CatalogDraft>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!description || !order) return;
    let live = true;
    void api
      .request<{ data: DraftAnswer }>({
        path: `documents/${DELIVERY_KEY}/draft`,
        method: 'POST',
        json: { sources: [{ type: ORDER_KEY, id: order }] },
      })
      .then(({ data }) => {
        if (!live) return;
        setMade(
          draftOf(description, {
            ...data.values,
            lines: {
              items: (data.lines.items ?? []).map((row) => ({
                ...row.values,
                againstSalesOrder: row.source?.id ?? order,
                soDetail: row.source?.lineId ?? '',
              })),
            },
          }),
        );
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [api, description, order]);
  return { draft: made, failed };
}

/** The body of the POST of a note made from orders: every line names the order line it takes from. */
function withOrder(made: {
  readonly lines?: Record<
    string,
    readonly { readonly values: Record<string, unknown> }[]
  >;
}): Record<string, unknown> {
  const orders = new Set<string>();
  const items = (made.lines?.items ?? []).map((line) => {
    const id = textOf(line.values.againstSalesOrder);
    const lineId = textOf(line.values.soDetail);
    if (!id || !lineId) return line;
    orders.add(id);
    return { ...line, source: { type: ORDER_KEY, id, lineId } };
  });
  return {
    ...made,
    ...(orders.size
      ? { sources: [...orders].map((id) => ({ type: ORDER_KEY, id })) }
      : {}),
    lines: { ...made.lines, items },
  };
}

/** The hour now as `HH:MM:SS`, the default of "Giờ giao". */
const timeNow = (): string => new Date().toTimeString().slice(0, 8);

/** "Lập phiếu giao": a drawer over the list; with `?source=salesOrder:<id>` it starts from what the order still waits for. */
export function DeliveryCreatePage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const authz = useAuthorizationClient();
  // Without the right to create, nothing is asked of the server (no draft, no 403 in the console) and the list opens instead.
  const [mayCreate, setMayCreate] = useState<boolean | undefined>();
  useEffect(() => {
    let live = true;
    void canAccess(api, authz, {
      resource: { type: 'composite', id: `doc.${DELIVERY_KEY}` },
      action: 'create',
    })
      .catch(() => false)
      .then((answer) => live && setMayCreate(answer));
    return () => {
      live = false;
    };
  }, [api, authz]);
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${DELIVERY_KEY}`,
  );
  const description = useVisibleDescription(DELIVERY_KEY, described.data?.data);
  const defaults = useSalesDefaults();
  // eslint-disable-next-line react/hook-use-state -- read once when the page opens, never set
  const day = useState(today)[0];
  const params = useSearchParams()[0];
  const [sourceType, sourceId] = (params.get(FROM_ORDER_PARAM) ?? '').split(
    ':',
  );
  const order = sourceType === ORDER_KEY && sourceId ? sourceId : null;
  const customer = params.get('customer');
  const taken = useOrderDraft(mayCreate ? description : undefined, order);
  const drafts = useDraftPapers(
    'salesOrder',
    order ?? '',
    'deliveryNote',
    Boolean(order),
  );
  const nothing = Boolean(taken.draft && !taken.draft.lines.items?.length);
  if (mayCreate === false) return <Navigate to={DELIVERY_PATH} replace />;
  return (
    <PurchaseCreateDrawer
      typeKey={DELIVERY_KEY}
      listPath={DELIVERY_PATH}
      icon={Truck}
      eyebrow={t('sales.screens.delivery.kind')}
      title={t('sales.screens.delivery.newTitle')}
      description={description}
      body={(made) => withOrder(made)}
      notice={
        taken.failed ? t('sales.screens.delivery.orderFailed') : undefined
      }
      note={
        drafts?.papers.length || nothing ? (
          <DraftPapersNote
            target='deliveryNote'
            found={drafts}
            nothing={nothing}
          />
        ) : undefined
      }
      initial={
        order && !taken.draft
          ? undefined
          : {
              postingDate: day,
              postingTime: timeNow(),
              setPostingTime: 'true',
              currency: defaults.companyCurrency,
              conversionRate: '1',
              ...(customer ? { customer } : {}),
            }
      }
      initialDraft={
        taken.draft
          ? {
              ...taken.draft,
              values: {
                ...taken.draft.values,
                postingDate: day,
                postingTime: timeNow(),
                setPostingTime: 'true',
              },
            }
          : undefined
      }
    >
      {(form) => (
        <SellingFields
          kind='delivery'
          description={description!}
          draft={form.draft}
          onChange={form.onChange}
          onFill={form.onFill}
          problems={form.problems}
          idPrefix='delivery-note-new'
          status='draft'
          bar={form.bar}
          companyCurrency={defaults.companyCurrency}
          roundingMethod={defaults.roundingMethod}
        />
      )}
    </PurchaseCreateDrawer>
  );
}
