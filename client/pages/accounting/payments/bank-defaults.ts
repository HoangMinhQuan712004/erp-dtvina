/**
 * The bank accounts a payment starts with when its party is picked (`get_party_details` of payment_entry.py 2637 to 2667, which calls
 * `get_party_bank_account` and `get_default_company_bank_account` of bank_account.py 114 to 144). erp2 has one company, so the
 * company of ERPNext's checks is always the same.
 */

/** The part of a bank account of the books these rules read. */
export interface BankAccountRow {
  readonly id: string;
  readonly active?: boolean;
  readonly isDefaultAccount?: boolean;
  readonly isCompanyAccount?: boolean;
  readonly partyType?: string | null;
  readonly party?: string | null;
}

/** `get_party_bank_account`: the party's own account that is its default and in use. */
export function partyBankAccount(
  rows: readonly BankAccountRow[],
  partyType: string,
  party: string,
): string | undefined {
  return rows.find(
    (row) =>
      row.active !== false &&
      row.isDefaultAccount === true &&
      row.partyType === partyType &&
      row.party === party,
  )?.id;
}

/**
 * `get_default_company_bank_account`: the company bank account the party names (`default_bank_account`) while it is in use, else the
 * company's default bank account (a company account, marked default, in use). `named` is the account the party names, read by id.
 */
export function companyBankAccount(
  named: BankAccountRow | undefined,
  rows: readonly BankAccountRow[],
): string | undefined {
  if (named && named.active !== false) return named.id;
  return rows.find(
    (row) =>
      row.active !== false &&
      row.isCompanyAccount === true &&
      row.isDefaultAccount === true,
  )?.id;
}

type Api = {
  request: <T>(options: { path: string }) => Promise<T>;
};

async function list(
  api: Api,
  filter: readonly Record<string, unknown>[],
): Promise<BankAccountRow[]> {
  const path = `documents/bankAccount/records?filter=${encodeURIComponent(JSON.stringify(filter))}&limit=20`;
  const { data } = await api.request<{
    data: { items: Record<string, unknown>[] };
  }>({ path });
  return data.items.map((row) => ({
    id: String(row.id),
    active: row.active !== false,
    isDefaultAccount: row.isDefaultAccount === true,
    isCompanyAccount: row.isCompanyAccount === true,
    partyType: typeof row.partyType === 'string' ? row.partyType : null,
    party: typeof row.party === 'string' ? row.party : null,
  }));
}

/**
 * What a payment starts with once its customer or supplier is picked: the company bank account (the party's own choice, else the
 * company's default) and the party's own default bank account. `named` is the company account the party names, when it has one.
 * A list that cannot be read leaves the cell empty: these only start the form.
 */
export async function bankDefaults(
  api: Api,
  partyType: string,
  party: string,
  named: BankAccountRow | undefined,
): Promise<{ company?: string; party?: string }> {
  if (partyType !== 'customer' && partyType !== 'supplier') return {};
  const active = { field: 'active', op: 'eq', value: true };
  const [company, own] = await Promise.all([
    named && named.active !== false
      ? Promise.resolve<BankAccountRow[]>([])
      : list(api, [
          active,
          { field: 'isCompanyAccount', op: 'eq', value: true },
          { field: 'isDefaultAccount', op: 'eq', value: true },
        ]).catch(() => []),
    list(api, [
      active,
      { field: 'isDefaultAccount', op: 'eq', value: true },
      { field: 'party', op: 'eq', value: party },
    ]).catch(() => []),
  ]);
  return {
    company: companyBankAccount(named, company),
    party: partyBankAccount(own, partyType, party),
  };
}
