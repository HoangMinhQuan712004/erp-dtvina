import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Package } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { CatalogPicker } from '#components/catalog-picker';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { FormField } from '#components/overlay';
import { RouteDrawer } from '#components/route-drawer';
import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { settleSubmission } from '#hooks/use-submissions';

import { today } from '../../../pages/accounting/invoices/draft.js';
import { NumberCell } from '../../../pages/accounting/invoices/number-cell.js';
import { useCatalogNoun } from '../../../pages/catalogs/noun.js';
import { COSTING, costingHref, type Suggestion } from './model.js';
import { useReason } from './use-reason.js';

const RECORDS = `documents/${COSTING}/records`;

/** A new estimate: the product, how many, and whether its lines come from the bill or stay empty. `?item=` names the product. */
export default function CreateCostingPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const noun = useCatalogNoun();
  const reason = useReason();
  const submission = useSubmission();
  const [params] = useSearchParams();
  const [itemId, setItemId] = useState(params.get('item') ?? '');
  const [lot, setLot] = useState('');
  const [filled, setFilled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const item = useListData<{ data: { id: string; name?: string } }>(
    `documents/item/records/${encodeURIComponent(itemId)}`,
    { active: Boolean(itemId) },
  ).data?.data;
  const name = item?.id === itemId ? item.name : undefined;

  async function make(): Promise<void> {
    if (!itemId || !name || busy) return;
    setBusy(true);
    setFailed(undefined);
    try {
      const suggested = filled
        ? (
            await api.request<{ data: Suggestion }>({
              path: 'dtv/costing/suggest',
              method: 'POST',
              json: { itemId },
            })
          ).data
        : undefined;
      const body = {
        values: {
          // The name of a paper of the workshop, kept as it is in every language.
          name: `Tính giá thành ${name}`.slice(0, 255),
          itemId,
          postingDate: today(),
          lot: Number(lot) || suggested?.lot || 1,
        },
        lines: {
          items: (suggested?.lines ?? []).map((values) => ({ values })),
        },
      };
      const created = await submission.run(
        { path: RECORDS, body },
        (key, signal) =>
          api
            .request<{ data: { id: string } }>({
              path: RECORDS,
              method: 'POST',
              json: body,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(({ data }) => data),
      );
      if (!created) return;
      announceDataChange({ scopes: [`documents/${COSTING}`] });
      await navigate(costingHref(created.id), { replace: true });
    } catch (error) {
      settleSubmission(submission, error);
      setFailed(reason(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <RouteDrawer
      title={t('dtvCosting.create.title')}
      className={DRAWER_WIDTH.catalogSimple}
      footer={
        <Button disabled={!name || busy} onClick={() => void make()}>
          {t('dtvCosting.create.make')}
        </Button>
      }
    >
      <div className='flex flex-col gap-4' data-slot='dtv-costing-create'>
        <FormField
          id='dtv-costing-item'
          label={t('dtvCosting.fields.itemId')}
          required
        >
          <CatalogPicker
            id='dtv-costing-item'
            label={t('dtvCosting.fields.itemId')}
            noun={noun('item')}
            source={`documents/${COSTING}/options/itemId`}
            value={itemId || null}
            onChange={(id) => setItemId(id ?? '')}
            icon={Package}
            tone='orange'
          />
        </FormField>
        <FormField
          id='dtv-costing-lot'
          label={t('dtvCosting.fields.lot')}
          hint={t('dtvCosting.create.lotHint')}
        >
          <NumberCell
            id='dtv-costing-lot'
            label={t('dtvCosting.fields.lot')}
            unit='number'
            value={lot}
            onChange={setLot}
          />
        </FormField>
        <fieldset className='flex flex-col gap-2 text-sm'>
          <legend className='mb-1.5 text-[13px] font-medium'>
            {t('dtvCosting.create.lines')}
          </legend>
          {([true, false] as const).map((value) => (
            <label
              key={String(value)}
              className='flex items-center gap-2 pointer-coarse:min-h-11'
            >
              <input
                type='radio'
                name='dtv-costing-lines'
                className='accent-primary'
                checked={filled === value}
                onChange={() => setFilled(value)}
              />
              {t(`dtvCosting.create.${value ? 'filled' : 'blank'}`)}
            </label>
          ))}
        </fieldset>
        {failed ? (
          <p role='alert' className='text-sm text-destructive'>
            {failed}
          </p>
        ) : null}
      </div>
    </RouteDrawer>
  );
}
