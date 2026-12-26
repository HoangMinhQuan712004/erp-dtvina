/** "Máy đã lập" under the lines of a customer's return: the note that took the goods back and the invoice it came off. */
import { useTranslation } from '@nocobase/i18n/client';
import { PackageCheck, Receipt } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import type { RecordPageContextValue } from '#components/record-page/context';
import { useListData } from '#hooks/use-list-data';

import { textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';

function Card({
  icon,
  to,
  number,
  note,
  figure,
}: {
  readonly icon: ReactNode;
  readonly to: string;
  readonly number: string;
  readonly note: string;
  readonly figure: ReactNode;
}): ReactElement {
  return (
    <div className='flex items-center gap-3 rounded-lg border bg-card px-4 py-2 [&>svg]:size-4 [&>svg]:shrink-0'>
      {icon}
      <span className='grid min-w-0 flex-1'>
        <Link to={to} className='text-14 font-bold text-primary hover:underline pointer-coarse:py-3'>
          {number}
        </Link>
        <small className='text-13 text-muted-foreground'>{note}</small>
      </span>
      <b className='text-14 tabular-nums'>{figure}</b>
    </div>
  );
}

export function ReturnMade({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const record = page.bundle.record;
  const sourceId = textOf(record.returnAgainst);
  const source = useListData<{ data: Record<string, unknown> }>(
    `documents/salesInvoice/records/${encodeURIComponent(sourceId)}?v=${page.refreshKey}`,
    { active: Boolean(sourceId) },
  ).data?.data;
  // The note that brought the goods back hangs below the invoice; the one they left with stands above it.
  const note = page.bundle.related.descendants.find(
    (item) => item.type === 'deliveryNote' && !item.forbidden && item.id,
  );
  // Counted on the note itself: the credit note may also return what no note ever took out (#276).
  const taken = useListData<{
    data: { lines?: { items?: unknown[] } };
  }>(`documents/deliveryNote/records/${encodeURIComponent(note?.id ?? '')}`, {
    active: Boolean(note?.id),
  }).data?.data.lines?.items;
  const number = (value: unknown): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(
      Math.abs(numberOf(value)),
    );
  if (!note?.id && !source) return null;
  const deducted = record.updateOutstandingForSelf === false;
  return (
    <section className='mt-3 grid gap-2'>
      <h3 className='text-14 font-bold'>{t('shortForms.view.machineMade')}</h3>
      <div className='grid gap-2 md:grid-cols-2'>
        {note?.id ? (
          <Card
            icon={<PackageCheck aria-hidden />}
            to={`/sales/delivery-notes/${encodeURIComponent(note.id)}`}
            number={note.number ?? ''}
            note={t('shortForms.view.returnNoteMade')}
            figure={
              taken
                ? t('shortForms.view.itemCount', { count: taken.length })
                : null
            }
          />
        ) : null}
        {source ? (
          <Card
            icon={<Receipt aria-hidden />}
            to={`/sales/sales-invoices/${encodeURIComponent(sourceId)}`}
            number={textOf(source.number)}
            note={t('shortForms.view.sourceInvoiceLeft', { amount: number(source.outstandingAmount) })}
            figure={deducted ? `−${number(record.grandTotal)}` : null}
          />
        ) : null}
      </div>
    </section>
  );
}
