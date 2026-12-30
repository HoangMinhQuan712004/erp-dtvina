import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import type { RecordPageContextValue } from '#components/record-page/context';
import { ShortFacts, ShortMore, ShortParty } from '#components/short-form';
import { ViewFact } from '#components/short-form/view';
import { dayText } from '#lib/day-text';

import {
  draftOf,
  textOf,
  type LineDraft,
} from '../../../pages/catalogs/form-model.js';
import { relatedDocuments } from '../../../pages/purchasing/model.js';
import { QUOTATION_PATH } from '../../../pages/sales/selling/config.js';
import { useCatalogRows } from '../../../pages/stock/catalog-rows.js';
import {
  useViewText,
  viewItem,
  ViewLines,
} from '../../../pages/stock/view-parts.js';
import { contractColumns } from './columns.js';
import { figuresIn } from './model.js';
import { ContractTotals } from './totals.js';

/** The number of the quotation, for who may open it. */
export const quotationNumberOf = (
  page: Pick<RecordPageContextValue, 'bundle'>,
): string => {
  const id = textOf(page.bundle.record.quotation);
  return (
    relatedDocuments(page.bundle).find(
      (item) => item.type === 'quotation' && item.id === id && !item.forbidden,
    )?.number ?? ''
  );
};

export function ContractViewLeft({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const text = useViewText();
  const { record, refs } = page.bundle;
  const label = (name: string): string => t(`dtvContract.fields.${name}`);
  const customer = textOf(record.customerId);
  const quotation = quotationNumberOf(page);
  const fact = (name: string, value: string): ReactElement => (
    <ViewFact
      key={name}
      secondary
      label={label(name)}
      empty={t('dtvContract.form.blank')}
    >
      {value}
    </ViewFact>
  );
  return (
    <>
      <ShortParty
        label={label('customerId')}
        id={customer}
        name={textOf(refs?.catalogs?.customer?.[customer]?.name)}
      />
      <ShortFacts>
        <ViewFact label={label('title')}>{textOf(record.title)}</ViewFact>
        {quotation ? (
          <ViewFact label={label('quotation')}>
            <Link
              to={`${QUOTATION_PATH}/${encodeURIComponent(textOf(record.quotation))}`}
              className='font-semibold text-primary'
            >
              {quotation}
            </Link>
          </ViewFact>
        ) : null}
        {(['signDate', 'startDate', 'endDate'] as const).map((name) =>
          fact(name, dayText(textOf(record[name]))),
        )}
        {fact('depositPercent', `${text.qty(record.depositPercent)}%`)}
        {(['buyerRep', 'sellerRep', 'deliveryAddress', 'terms'] as const).map(
          (name) => fact(name, textOf(record[name])),
        )}
        <ShortMore />
      </ShortFacts>
    </>
  );
}

export function ContractViewMain({
  page,
  description,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription;
}): ReactElement {
  const { t } = useTranslation();
  const text = useViewText();
  const items = useCatalogRows('item');
  const uoms = useCatalogRows('uom');
  const { record, refs } = page.bundle;
  const rows = draftOf(description, record).lines.items ?? [];
  const figures = figuresIn(record);
  const nameOf = (row: LineDraft): string =>
    textOf(refs?.catalogs?.item?.[row.values.itemId ?? '']?.name) ||
    items.name(row.values.itemId);
  const cell = (row: LineDraft, key: string): ReactNode => {
    switch (key) {
      case 'itemId':
        return viewItem(row.values.itemId ?? '', nameOf(row));
      case 'qty':
        return <b className='tabular-nums'>{text.qty(row.values.qty)}</b>;
      case 'uom':
        return (
          textOf(refs?.catalogs?.uom?.[row.values.uom ?? '']?.name) ||
          uoms.name(row.values.uom)
        );
      case 'rate':
        return (
          <span className='tabular-nums'>{text.money(row.values.rate)}</span>
        );
      case 'vatPercent':
        return (
          <span className='tabular-nums'>
            {`${text.qty(row.values.vatPercent)}%`}
          </span>
        );
      case 'amount':
        return <b className='tabular-nums'>{text.money(row.values.amount)}</b>;
      default:
        return null;
    }
  };
  return (
    <div data-slot='view-main'>
      <ViewLines
        tableId='dtv.contractView'
        rows={rows}
        columns={contractColumns(t, Boolean(figures))}
        cell={cell}
        nameOf={nameOf}
      />
      {figures ? <ContractTotals figures={figures} /> : null}
    </div>
  );
}
