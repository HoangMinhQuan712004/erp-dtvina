import { useListData } from '#hooks/use-list-data';

/**
 * The ledger account of a company bank account (its `companyAccount`). The clearance tool and the statement report work on the
 * ledger account, while the person chooses the bank account; `undefined` until it is read or when the bank account has none.
 */
export function useLedgerAccount(bankAccount: string): {
  readonly ledger: string | undefined;
  readonly loading: boolean;
} {
  const record = useListData<{ data: { companyAccount?: string | null } }>(
    bankAccount
      ? `documents/bankAccount/records/${encodeURIComponent(bankAccount)}`
      : '',
    { active: bankAccount !== '', scopes: ['documents/bankAccount'] },
  );
  return {
    ledger: record.data?.data.companyAccount ?? undefined,
    loading: record.loading,
  };
}
