import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { ChoiceCombobox } from '#components/choice-combobox';
import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';

import { CONTRACT_PATH } from './model.js';
import {
  CONTRACTS_API,
  MONEY_SCOPES,
  type ContractOfOrderAnswer,
} from './money.js';
import { takeNewOrder } from './new-order.js';

/** Over what a sales order says of itself (`../record-parts.ts`): the contract it belongs to, and the way to say another. */
export function ContractOfOrder({
  orderId,
  createdAt,
}: {
  readonly orderId: string;
  readonly createdAt: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const path = `${CONTRACTS_API}/ofOrder/${encodeURIComponent(orderId)}`;
  const read = useListData<{ data: ContractOfOrderAnswer }>(path, {
    scopes: MONEY_SCOPES,
  }).data?.data;

  const write = async (contractId: string | null): Promise<void> => {
    setSaving(true);
    try {
      await api.request({ path, method: 'PUT', json: { contractId } });
      announceDataChange({ scopes: [CONTRACTS_API] });
      setChanging(false);
    } catch {
      toaster.show({ type: 'error', title: t('dtvContract.ofOrder.failed') });
    } finally {
      setSaving(false);
    }
  };
  // Made a moment ago from a contract: it is that one's, whatever its quotation says.
  const told = useRef(false);
  const latest = useRef(write);
  useEffect(() => {
    latest.current = write;
  });
  useEffect(() => {
    if (!read || told.current) return;
    told.current = true;
    const made = takeNewOrder(createdAt);
    if (
      made &&
      made !== read.contract?.id &&
      read.choices.some(({ id }) => id === made)
    )
      void latest.current(made);
  }, [read, createdAt]);

  if (!read || (!read.contract && !read.canChange)) return null;
  const { contract, canChange, choices } = read;
  return (
    <div
      data-slot='dtv-contract-of-order'
      className='grid gap-1.5 rounded-xl border bg-card px-3 py-2.5 text-sm'
    >
      <div className='flex flex-wrap items-center gap-x-2'>
        <span className='text-muted-foreground'>{t('dtvContract.title')}</span>
        {contract ? (
          <Link
            to={`${CONTRACT_PATH}/${encodeURIComponent(contract.id)}`}
            title={contract.title}
            className='font-semibold text-primary hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
          >
            {contract.number ?? contract.title}
          </Link>
        ) : (
          <span>{t('dtvContract.ofOrder.none')}</span>
        )}
        {canChange && !changing ? (
          <Button
            type='button'
            variant='link'
            size='sm'
            className='ml-auto h-auto p-0 pointer-coarse:min-h-11'
            onClick={() => setChanging(true)}
          >
            {t(`dtvContract.ofOrder.${contract ? 'change' : 'choose'}`)}
          </Button>
        ) : null}
      </div>
      {changing ? (
        <ChoiceCombobox
          label={t('dtvContract.title')}
          value={contract?.id ?? ''}
          options={choices.map(({ id, number, title }) => ({
            value: id,
            label: number ?? title,
            note: number ? title : undefined,
          }))}
          placeholder={t('dtvContract.ofOrder.none')}
          clearable
          disabled={saving}
          className='w-full'
          onChange={(value) => void write(value || null)}
        />
      ) : null}
    </div>
  );
}
