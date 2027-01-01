import { useTranslation } from '@nocobase/i18n/client';
import { TriangleAlert } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import { Button } from '#components/ui/button';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { newPaperPath } from '../../../pages/manufacturing/paper/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import type { WorkNext } from '../order/model.js';

/** The way to issue the material, or who does it. */
function IssueMaterials({
  orderId,
  issuing,
}: {
  readonly orderId: string;
  /** The button stands elsewhere on the page. */
  readonly issuing: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const can = useDocumentCan('manufactureTransfer', 'create').can;
  if (can && issuing) return null;
  return can ? (
    <Button
      size='sm'
      className='pointer-coarse:min-h-11'
      nativeButton={false}
      render={<Link to={newPaperPath('transfer', orderId)} />}
    >
      {t('dtvOrder.work.issue')}
    </Button>
  ) : (
    <span className='text-13 text-muted-foreground'>
      {t('dtvOrder.next.doneBy', {
        department: t('dtvOrder.next.departments.stock'),
      })}
    </span>
  );
}

function Red({
  title,
  orderId,
  issuing = false,
  children,
}: {
  readonly title: string;
  readonly orderId: string;
  readonly issuing?: boolean;
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <div
      role='alert'
      className='grid justify-items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm'
    >
      <b className='flex items-center gap-1.5 text-destructive'>
        <TriangleAlert aria-hidden className='size-4 shrink-0' />
        {title}
      </b>
      {children}
      <IssueMaterials orderId={orderId} issuing={issuing} />
    </div>
  );
}

/** Over "Ghi sản lượng": nothing, or too little, was issued for the pieces still to be made. */
export function NotIssued({
  next: { issued },
  orderId,
}: {
  readonly next: WorkNext;
  readonly orderId: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const short = issued?.goods.find((good) => good.enough < good.total);
  if (!issued || !short) return null;
  const figure = (value: number): string =>
    formatAmount(String(value), i18n.language);
  return (
    <Red
      orderId={orderId}
      title={
        issued.none
          ? t('dtvOrder.work.notIssued')
          : t('dtvOrder.work.partIssued', {
              enough: figure(short.enough),
              total: figure(short.total),
            })
      }
    >
      <span>{t('dtvOrder.work.firstOnly')}</span>
    </Red>
  );
}

/** Pieces are made and cannot be taken in: why, then each material, then the way out. */
export function ShopLacks({
  next: { held, issued },
  orderId,
  issuing,
}: {
  readonly next: WorkNext;
  readonly orderId: string;
  /** The page has the button that issues the material already. */
  readonly issuing?: boolean;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  if (!held) return null;
  const figure = (value: number): string =>
    formatAmount(String(value), i18n.language);
  return (
    <Red
      orderId={orderId}
      issuing={issuing}
      title={t(
        issued?.none ? 'dtvOrder.work.notIssued' : 'dtvOrder.work.shopShort',
      )}
    >
      <span>
        {t(`dtvOrder.work.${issued?.none ? 'cannotReceive' : 'receivePart'}`, {
          qty: figure(held.qty),
          uom: held.uom.toLocaleLowerCase(),
        })}
      </span>
      <ul className='grid gap-0.5'>
        {held.lacking.map((row) => (
          <li key={row.itemId} className='break-words'>
            {t('dtvOrder.work.lack', {
              item: row.itemName,
              need: figure(row.need),
              inShop: figure(row.inShop),
              missing: figure(row.missing),
              uom: row.uom.toLocaleLowerCase(),
            })}
          </li>
        ))}
      </ul>
    </Red>
  );
}
