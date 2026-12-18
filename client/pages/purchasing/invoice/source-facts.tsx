import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import { RECEIPT_PATH } from '../config.js';
import type { InvoiceGoods } from './goods-model.js';

const ORDER_PATH = '/purchasing/purchase-orders';
const LINK =
  'relative font-medium text-primary underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3.5';

const openLinksTab = (): void => {
  const tab = document.querySelector<HTMLElement>(
    '[role="tab"][id$="-trigger-links"], [role="tab"][data-value="links"]',
  );
  tab?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  tab?.click();
};

/**
 * The head of an invoice made from an order or a receipt (mock "Hoá đơn từ phiếu"): the supplier and what the rows were
 * taken from, as text with links, above the four fields still typed. More than two receipts are counted and open the
 * "Chứng từ" tab.
 */
export function SourceFacts({
  supplier,
  supplierPath,
  goods,
}: {
  readonly supplier: string;
  readonly supplierPath?: string;
  readonly goods: InvoiceGoods | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const of = (key: 'order' | 'receipt'): [string, string][] => [
    ...new Map(
      (goods?.lines ?? []).flatMap((line) =>
        line[key] ? [[line[key].id, line[key].number] as const] : [],
      ),
    ),
  ];
  const links = (found: [string, string][], path: string): ReactNode =>
    found.map(([id, number]) => (
      <Link key={id} to={`${path}/${encodeURIComponent(id)}`} className={LINK}>
        {number}
      </Link>
    ));
  const orders = of('order');
  const receipts = of('receipt');
  const fact = (label: string, value: ReactNode): ReactElement => (
    <div className='grid min-w-0 gap-0.5'>
      <span className='text-12 text-muted-foreground'>{label}</span>
      <span className='flex min-w-0 flex-wrap gap-x-2 text-13'>{value}</span>
    </div>
  );
  return (
    <div
      data-slot='invoice-source-facts'
      data-band-wide
      className='flex max-w-none! min-w-0 basis-full! flex-wrap gap-x-8 gap-y-2'
    >
      {fact(
        t('purchasingScreens.supplier'),
        supplierPath ? (
          <Link to={supplierPath} className={LINK}>
            {supplier}
          </Link>
        ) : (
          <span className='font-medium'>{supplier}</span>
        ),
      )}
      {orders.length
        ? fact(
            t('purchasingScreens.invoice.facts.order'),
            links(orders, ORDER_PATH),
          )
        : null}
      {receipts.length
        ? fact(
            t('purchasingScreens.invoice.facts.receipt'),
            receipts.length > 2 ? (
              <button type='button' className={LINK} onClick={openLinksTab}>
                {t('purchasingScreens.invoice.side.receipts', {
                  count: receipts.length,
                })}
              </button>
            ) : (
              links(receipts, RECEIPT_PATH)
            ),
          )
        : null}
    </div>
  );
}
