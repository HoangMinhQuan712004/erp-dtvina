import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

/**
 * What the rules of accounts, cost centres and the company ask of the ledger: "does this account have entries" and its
 * balance (account.py `check_gle_exists` 501 to 502, `has_ledger_entries_in_subtree` 541 to 553, `get_balance_on`;
 * cost_center.py `check_gle_exists` 83 to 84).
 *
 * TODO(B4): the general ledger table (`GL Entry`) is built in step B4. Until then the probe answers "no entry, balance zero"
 * for everything, so every rule that waits on the ledger passes and the rest of the rules run. B4 replaces
 * `NO_LEDGER` with the real reads (`setLedgerProbe` on the provider) and its tests turn on the branches below. A cancelled
 * entry counts as an entry (account.py 501 to 502 does not filter `is_cancelled`).
 */
export interface LedgerProbe {
  /** An entry of the general ledger names this account. */
  accountHasEntries(
    tx: DatabaseConnection,
    accountId: string,
  ): Promise<boolean>;
  /** An entry names one of the accounts whose `lft` lies in `[lft, rgt]` (the account and everything below it). */
  subtreeHasEntries(
    tx: DatabaseConnection,
    range: { readonly lft: number; readonly rgt: number },
  ): Promise<boolean>;
  /** The account's balance, debit minus credit (`get_balance_on`), over its whole life. */
  balanceOf(tx: DatabaseConnection, accountId: string): Promise<number>;
  /** An entry names this cost centre. */
  costCenterHasEntries(
    tx: DatabaseConnection,
    costCenterId: string,
  ): Promise<boolean>;
  /** The company has any transaction at all (company.py `check_if_transactions_exist` 457; the chart loader's guard). */
  hasAnyEntries(tx: DatabaseConnection): Promise<boolean>;
}

/** The probe of a database with no ledger yet. */
export const NO_LEDGER: LedgerProbe = {
  accountHasEntries: () => Promise.resolve(false),
  subtreeHasEntries: () => Promise.resolve(false),
  balanceOf: () => Promise.resolve(0),
  costCenterHasEntries: () => Promise.resolve(false),
  hasAnyEntries: () => Promise.resolve(false),
};

/** Holds the probe in use; the accounting provider registers it and B4 sets the real one. */
export class AccountingLedger {
  private probe: LedgerProbe = NO_LEDGER;

  get current(): LedgerProbe {
    return this.probe;
  }

  /** Replaces the probe; returns the way back. */
  use(probe: LedgerProbe): () => void {
    const previous = this.probe;
    this.probe = probe;
    return () => {
      if (this.probe === probe) this.probe = previous;
    };
  }
}

export const accountingLedgerToken: ServiceToken<AccountingLedger> =
  createServiceToken<AccountingLedger>('erp2.accountingLedger');
