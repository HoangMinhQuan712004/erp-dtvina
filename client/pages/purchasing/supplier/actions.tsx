import { useTranslation } from '@nocobase/i18n/client';
import { useMoneySide } from '../../../hooks/use-money-side.js';
import { Banknote, ShoppingBasket } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import type { RecordPageContextValue } from '#components/record-page/context';
import { Button } from '#components/ui/button';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { ORDER_KEY, ORDER_PATH, PAYMENT_PATH } from '../config.js';
import { PAYMENT_ENTRY } from '../pay/model.js';

/** "Lập đơn mua" and "Trả tiền" in the head of a supplier. */
export function SupplierActions({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const order = useDocumentCan(ORDER_KEY, 'create').can;
  const payRight = useDocumentCan(PAYMENT_ENTRY, 'create').can;
  const pay = useMoneySide('pay') && payRight;
  const query = `supplier=${encodeURIComponent(String(page.bundle.record.id))}`;
  return (
    <>
      {order ? (
        <Button
          variant='outline'
          className='pointer-coarse:min-h-11'
          nativeButton={false}
          render={<Link to={`${ORDER_PATH}/new?${query}`} />}
        >
          <ShoppingBasket aria-hidden />
          {t('purchasingScreens.order.new')}
        </Button>
      ) : null}
      {pay ? (
        <Button
          className='pointer-coarse:min-h-11'
          nativeButton={false}
          render={<Link to={`${PAYMENT_PATH}/new?${query}`} />}
        >
          <Banknote aria-hidden />
          {t('purchasingPay.pay')}
        </Button>
      ) : null}
    </>
  );
}
