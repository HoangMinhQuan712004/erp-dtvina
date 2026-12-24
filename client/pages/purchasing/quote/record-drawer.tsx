import { useFeatureOff } from '#lib/features';
import { useTranslation } from '@nocobase/i18n/client';
import { ShoppingBasket, TextQuote } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link, useParams } from 'react-router';

import type { DocMetaItem } from '#components/document-form';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import { withoutRecordTab } from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';

import { formFields, textOf } from '../../catalogs/form-model.js';
import { ORDER_PATH } from '../config.js';
import { PurchaseLinksTab } from '../links-tab.js';
import { relatedDocuments } from '../model.js';
import { SupplierLink } from '../order/fields.js';
import { WarehouseDialog } from './dialogs.js';
import { QuotationFields } from './fields.js';
import {
  QUOTATION_KEY,
  QUOTATION_PATH,
  QUOTE_SCOPES,
  quotationViewPath,
  RFQ_PATH,
  type QuotationViewData,
} from './model.js';
import { useDocumentEdits, useMake } from './record-hooks.js';
import { BundleReport, Locked } from './record-shared.js';
import { QuotationChip } from './status.js';

/** Why a confirmed quotation cannot be ordered, when that is worth saying. */
const SAID = new Set(['expired', 'noPrice', 'nothingLeft']);

function QuotationRecord({ id }: { readonly id: string }): ReactElement {
  const shortEntry = useFeatureOff('fullEntry');
  const { t } = useTranslation();
  const search = usePageSearch();
  const listTo = `${QUOTATION_PATH}${withoutRecordTab(search)}`;
  const held = useDocumentEdits(QUOTATION_KEY, id);
  const { description, bundle } = held;
  const { working, make } = useMake();
  const [askingWarehouse, setAskingWarehouse] = useState(false);
  const read = useListData<{ data: QuotationViewData }>(quotationViewPath(id), {
    scopes: QUOTE_SCOPES,
  });
  const view = read.data?.data;
  const stored = textOf(bundle?.record.updatedAt);
  const reload = read.reload;
  // A save or a step of the record changes the stage and what can be ordered.
  useEffect(() => {
    if (stored) reload();
  }, [stored, reload]);

  const order = (warehouse?: string): void =>
    void make(
      `${quotationViewPath(id)}/createOrders`,
      warehouse ? { warehouse } : {},
      ORDER_PATH,
      'purchaseOrder',
    );

  const info = (page: RecordPageContextValue): ReactElement => {
    held.seePage(page);
    if (!description) return <Skeleton className='h-40 w-full' />;
    const record = page.bundle.record;
    const status = textOf(record.status);
    const { draft, edit, bar } = held.draftFor(page);
    const supplierId = textOf(record.supplier);
    const request = view?.requestForQuotation;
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
        key: 'dated',
        label: t('purchasingDocs.quotation.fields.transactionDate'),
        value: dayText(textOf(record.transactionDate)),
      },
      ...(record.validTill
        ? [
            {
              key: 'validTill',
              label: t('purchasingDocs.quotation.fields.validTill'),
              value: dayText(textOf(record.validTill)),
            },
          ]
        : []),
      ...(request
        ? [
            {
              key: 'rfq',
              label: t('purchasingQuotes.rfq.one'),
              value: (
                <Link
                  to={`${RFQ_PATH}/${encodeURIComponent(request.id)}`}
                  className='text-primary tabular-nums underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
                >
                  {request.number}
                </Link>
              ),
            },
          ]
        : []),
    ];
    const reason = view?.actions.createOrders.reason;
    return (
      <div data-slot='purchase-quotation-info-tab'>
        <QuotationFields
          description={description}
          draft={draft}
          onChange={page.editable ? edit : undefined}
          problems={page.errors}
          refs={page.bundle.refs?.catalogs}
          idPrefix='purchase-quotation'
          status={status}
          facts={facts}
          view={view}
          note={
            status !== 'draft' && reason && SAID.has(reason) ? (
              <Locked>{t(`purchasingQuotes.quotation.locks.${reason}`)}</Locked>
            ) : null
          }
          bar={bar(page.editable)}
        />
      </div>
    );
  };

  return (
    <>
      <DocumentRecordDrawer
        type={QUOTATION_KEY}
        recordId={id}
        width={DRAWER_WIDTH.invoice}
        propertyColumn
        saveInHeader={false}
        icon={TextQuote}
        tone='blue'
        list={{ label: t('purchasingQuotes.quotation.title'), to: listTo }}
        recordHref={(other) =>
          `${QUOTATION_PATH}/${encodeURIComponent(other)}${search}`
        }
        title={(current) => textOf(current.record.number)}
        badges={(current) => (
          <>
            <BundleReport bundle={current} onBundle={held.setBundle} />
            {view ? <QuotationChip stage={view.stage} /> : null}
          </>
        )}
        singleStatus={() => true}
        blocks={[
          'quickActions',
          'approval',
          'assignments',
          'owner',
        ]}
        comments
        createItems={() => []}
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
            label: shortEntry
              ? t('shortForms.view.goodsQuoted')
              : t('purchasingScreens.lines'),
            count: (bundle?.record.lines as { items?: unknown[] } | undefined)
              ?.items?.length,
            fields: [
              ...(description
                ? formFields(description).map((field) => field.name)
                : []),
              'lines',
            ],
            content: info,
          },
          {
            value: 'links',
            label: t('purchasingScreens.links.tab'),
            count: bundle ? relatedDocuments(bundle).length : undefined,
            content: (page) => <PurchaseLinksTab bundle={page.bundle} />,
          },
        ]}
        stateActions={() => {
          const action = view?.actions.createOrders;
          // A draft is confirmed first; someone who may not order is not offered it.
          if (
            !action?.shown ||
            action.reason === 'notApproved' ||
            action.reason === 'noPermission'
          )
            return null;
          return (
            <Button
              type='button'
              size='sm'
              className='pointer-coarse:h-11'
              disabled={!action.enabled || working}
              title={
                action.reason
                  ? t(`purchasingQuotes.quotation.locks.${action.reason}`)
                  : undefined
              }
              onClick={() =>
                action.needsWarehouse ? setAskingWarehouse(true) : order()
              }
            >
              <ShoppingBasket data-icon='inline-start' />
              {t('purchasingQuotes.quotation.makeOrder')}
            </Button>
          );
        }}
        {...held.page}
        stateActionsLast
        fillActionsOnPhone
        frame='document'
        watch={QUOTE_SCOPES}
      />
      {askingWarehouse ? (
        <WarehouseDialog
          onClose={() => setAskingWarehouse(false)}
          onPick={(warehouse) => {
            setAskingWarehouse(false);
            order(warehouse);
          }}
        />
      ) : null}
    </>
  );
}

/** A supplier quotation's drawer over its list. */
export function QuotationRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <QuotationRecord key={id} id={id} />;
}
