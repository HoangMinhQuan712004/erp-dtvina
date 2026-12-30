import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FileText, Users } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { CatalogPicker } from '#components/catalog-picker';
import {
  FormDialog,
  FormField,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { announceDataChange } from '#hooks/use-data-changes';

import { NumberCell } from '../../../pages/accounting/invoices/number-cell.js';
import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { useCatalogNoun } from '../../../pages/catalogs/noun.js';
import { numberOf, priceOf } from './model.js';
import { useReason } from './use-reason.js';

const START_MARGIN = 20;
const MOST_MARGIN = 100;

/** "Lập báo giá": the customer and the margin; the price follows the slider and is the one the server writes. */
export function QuoteDialog({
  costingId,
  productName,
  unitCost,
  lot,
  onClose,
}: {
  readonly costingId: string;
  readonly productName: string;
  readonly unitCost: number;
  readonly lot: number;
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const noun = useCatalogNoun();
  const reason = useReason();
  const [customer, setCustomer] = useState<string | null>(null);
  const [qty, setQty] = useState(String(lot || 1));
  const [margin, setMargin] = useState(START_MARGIN);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const money = (value: number): string =>
    `${formatAmount(String(Math.round(value)), i18n.language)} ${t('stockScreens.currency')}`;
  const price = priceOf(unitCost, margin);
  const pieces = numberOf(qty);

  async function make(): Promise<void> {
    if (!customer || !(pieces > 0) || busy) return;
    setBusy(true);
    setFailed(undefined);
    try {
      const { data } = await api.request<{ data: { id: string } }>({
        path: `dtv/costing/${encodeURIComponent(costingId)}/quote`,
        method: 'POST',
        json: { customerId: customer, margin, qty: pieces },
      });
      announceDataChange({ scopes: ['documents/quotation'] });
      await navigate(`/sales/quotations/${encodeURIComponent(data.id)}`);
    } catch (error) {
      setFailed(reason(error));
      setBusy(false);
    }
  }

  return (
    <FormDialog
      open
      onClose={onClose}
      busy={busy}
      header={
        <OverlayHeader
          lead={<TileLead icon={FileText} tone='orange' />}
          eyebrow={t('dtvCosting.quote.title')}
          title={productName}
        />
      }
      footer={
        <OverlayFooter
          cleanText={t('dtvCosting.quote.note')}
          primary={{
            label: t('dtvCosting.quote.make'),
            onClick: () => void make(),
            disabled: !customer || !(pieces > 0),
            busy,
          }}
        />
      }
    >
      <div className='flex flex-col gap-4' data-slot='dtv-costing-quote'>
        <FormField
          id='dtv-quote-customer'
          label={t('dtvCosting.quote.customer')}
          required
        >
          <CatalogPicker
            id='dtv-quote-customer'
            label={t('dtvCosting.quote.customer')}
            noun={noun('customer')}
            source='documents/quotation/options/customer'
            value={customer}
            onChange={setCustomer}
            icon={Users}
            tone='orange'
          />
        </FormField>
        <FormField id='dtv-quote-qty' label={t('dtvCosting.quote.qty')}>
          <NumberCell
            id='dtv-quote-qty'
            label={t('dtvCosting.quote.qty')}
            unit='number'
            value={qty}
            onChange={setQty}
          />
        </FormField>
        <FormField
          id='dtv-quote-margin'
          label={`${t('dtvCosting.quote.margin')}: ${margin}%`}
        >
          <input
            id='dtv-quote-margin'
            type='range'
            min={0}
            max={MOST_MARGIN}
            step={1}
            value={margin}
            onChange={(event) => setMargin(Number(event.target.value))}
            className='h-8 w-full accent-primary'
          />
        </FormField>
        <dl className='grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 rounded-lg bg-muted/60 p-4 text-sm tabular-nums'>
          <dt className='text-muted-foreground'>
            {t('dtvCosting.fields.unitCost')}
          </dt>
          <dd className='text-right'>{money(unitCost)}</dd>
          <dt className='font-medium'>{t('dtvCosting.quote.price')}</dt>
          <dd
            className='text-right text-xl font-semibold'
            data-slot='dtv-quote-price'
          >
            {money(price)}
          </dd>
          <dt className='text-muted-foreground'>
            {t('dtvCosting.quote.profit')}
          </dt>
          <dd className='text-right'>{money(price - unitCost)}</dd>
          <dt className='text-muted-foreground'>
            {t('dtvCosting.quote.total')}
          </dt>
          <dd className='text-right'>{money(price * pieces)}</dd>
        </dl>
        {failed ? (
          <p role='alert' className='text-sm text-destructive'>
            {failed}
          </p>
        ) : null}
      </div>
    </FormDialog>
  );
}
