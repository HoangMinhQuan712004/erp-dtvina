import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { databaseManagerToken } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { unlessOff } from '../features/jobs.js';
import { bankAccountBalanceRules } from '../accounting/bank-balance.js';
import { BANK_CATALOGS } from '../accounting/bank-catalogs.js';
import { removeFromBankTransactions } from '../accounting/bank-reconcile.js';
import { bankTransactionRuleRules } from '../accounting/bank-rules.js';
import { BankService, bankServiceToken } from '../accounting/bank-service.js';
import {
  BankStatementService,
  bankStatementServiceToken,
} from '../accounting/bank-statement-service.js';
import {
  bankTransactionOnStep,
  bankTransactionRules,
  createBankTransactionType,
} from '../accounting/bank-transaction.js';
import {
  BANK_ACCOUNT_BALANCE,
  BANK_CLEARANCE_ACCESS,
  BANK_TRANSACTION,
  BANK_TRANSACTION_RULE,
} from '../accounting/bank-types.js';
import { postingServiceToken } from '../accounting/posting.js';
import { readSettings } from '../accounting/settings.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { excelServiceToken } from '../excel/service.js';
import { appText } from './audit.js';

/** The hour in milliseconds: the rules run by the hour (`hourly_maintenance`, hooks.py:541). */
const HOUR_MS = 3_600_000;

export const BANK_SCHEDULE = 'erp2.bank-rules';

/**
 * Registers the bank part (B15, docs/design/accounting-fields/gd2-ngan-hang.md): the bank transaction, the closing balance and the
 * rule catalogs with their rules, the reconciliation service, the listener that lets a cancelled voucher go of the transactions that
 * hold it, the permission item of the clearance tool and the hourly run of the rules. It comes after the accounting and payments
 * providers: the transaction names bank accounts, and the vouchers it matches are theirs.
 */
export default class BankProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/bank';
  private readonly releases: (() => void)[] = [];
  private ruleJob?: ScheduleExecutor;

  override register(): void {
    const container = this.app.container;
    container.singleton(
      bankStatementServiceToken,
      () =>
        new BankStatementService({
          database: () => container.resolve(databaseManagerToken).connection(),
          excel: () => container.resolve(excelServiceToken),
          bank: () => container.resolve(bankServiceToken),
        }),
    );
    container.singleton(
      bankServiceToken,
      () =>
        new BankService({
          database: () => container.resolve(databaseManagerToken).connection(),
          documents: () => container.resolve(documentServiceToken),
          audit: () =>
            container.has(auditServiceToken)
              ? container.resolve(auditServiceToken)
              : undefined,
        }),
    );
  }

  override async boot(): Promise<void> {
    this.registerStatement();
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    const documents = container.resolve(documentServiceToken);
    // The catalogs go first: the transaction links the rule, and the rule links nothing of ours.
    for (const type of BANK_CATALOGS) this.releases.push(registry.add(type));
    this.releases.push(
      registry.add(createBankTransactionType((tx, step) => bankTransactionOnStep(tx, step))),
      documents.useRules(BANK_TRANSACTION, bankTransactionRules()),
      documents.useRules(BANK_TRANSACTION_RULE, bankTransactionRuleRules()),
      documents.useRules(BANK_ACCOUNT_BALANCE, bankAccountBalanceRules()),
      // `remove_from_bank_transaction`: a cancelled payment entry, journal entry or purchase invoice leaves its transactions.
      container
        .resolve(postingServiceToken)
        .useCancelListener((tx, voucher) =>
          removeFromBankTransactions(tx, voucher.type, voucher.id),
        ),
    );
    this.registerAccess();
  }

  /**
   * The statement import runs through the Excel import of the bank transaction: its undo cancels what it made (the transactions
   * are approved as they are made), and its end sets the closing balance and runs the rules.
   */
  private registerStatement(): void {
    const container = this.app.container;
    if (!container.has(excelServiceToken)) return;
    const excel = container.resolve(excelServiceToken);
    this.releases.push(
      excel.undoesByCancel(BANK_TRANSACTION),
      excel.useImportListener(BANK_TRANSACTION, (taskId) =>
        container.resolve(bankStatementServiceToken).afterImport(taskId),
      ),
    );
  }

  /** The permission item of the clearance tool, next to the reconciliation one on the roles' page. */
  private registerAccess(): void {
    const container = this.app.container;
    if (!container.has(authorizationToken)) return;
    const authz = container.resolve(authorizationToken);
    authz.settings.add({
      id: BANK_CLEARANCE_ACCESS.id,
      title: appText('accounting.permissions.bankClearance'),
      actions: BANK_CLEARANCE_ACCESS.actions.map((name) => ({
        name,
        title: appText(`accounting.permissions.actions.${name}`),
      })),
    });
    authz.ui.place(
      { type: 'settings', id: BANK_CLEARANCE_ACCESS.id },
      { section: 'erp2.accounting' },
    );
  }

  override async start(): Promise<void> {
    if (!this.app.container.has(jobExecutorServiceToken)) return;
    const container = this.app.container;
    // The rules mark the transactions no rule has seen, when the setting is on. Any process may run it: a mark is a plain update
    // of the same rows to the same values, so two runs give one result.
    this.ruleJob = container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor(BANK_SCHEDULE);
    await this.ruleJob.addJob({
      name: 'evaluate',
      options: { every: HOUR_MS },
      payload: {},
      execute: unlessOff(this.app.container, 'bank', async () => {
        const connection = container.resolve(databaseManagerToken).connection();
        if (!(await readSettings(connection)).automaticallyRunRulesOnUnreconciledTransactions)
          return;
        await container.resolve(bankServiceToken).runRules(false);
      }),
    });
    await this.ruleJob.setup();
  }

  override async shutdown(): Promise<void> {
    await this.ruleJob?.shutdown();
    for (const release of this.releases.splice(0).reverse()) release();
  }
}

export type { AuthorizationContext };
