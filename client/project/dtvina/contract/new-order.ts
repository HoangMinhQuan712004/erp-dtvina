import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useSearchParams } from 'react-router';

import { announceDataChange } from '#hooks/use-data-changes';

import {
  FROM_QUOTATION_PARAM,
  ORDER_PATH,
} from '../../../pages/sales/selling/config.js';
import { CONTRACTS_API } from './money.js';

/** Names the contract a new order is made for, beside what the core's form reads. */
const CONTRACT_PARAM = 'contract';

/** A new order of a contract: from its quotation, or for its customer when it was written by hand. */
export const newOrderPath = (contract: {
  readonly id: string;
  readonly quotation: string;
  readonly customerId: string;
}): string =>
  `${ORDER_PATH}/new?${new URLSearchParams({
    ...(contract.quotation
      ? { [FROM_QUOTATION_PARAM]: contract.quotation }
      : { customer: contract.customerId }),
    [CONTRACT_PARAM]: contract.id,
  }).toString()}`;

/** Which contract an order belongs to, asked and said. */
export const contractOfOrderPath = (orderId: string): string =>
  `${CONTRACTS_API}/ofOrder/${encodeURIComponent(orderId)}`;

/**
 * For the core's form of a new order (`client/pages/sales/selling/create.tsx`), which knows nothing of contracts: gives the order it
 * has just made to the contract the address names, a draft as well. A refusal is said, for the order itself is there.
 */
export function useOrderForContract(): (orderId: string) => void {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const contractId = useSearchParams()[0].get(CONTRACT_PARAM);
  return (orderId) => {
    if (!contractId) return;
    void api
      .request({
        path: contractOfOrderPath(orderId),
        method: 'PUT',
        json: { contractId },
      })
      .then(() => announceDataChange({ scopes: [CONTRACTS_API] }))
      .catch(() =>
        toaster.show({
          type: 'error',
          title: t('dtvContract.ofOrder.notGiven'),
        }),
      );
  };
}
