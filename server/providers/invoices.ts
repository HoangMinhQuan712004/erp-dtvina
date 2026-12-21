import type { Application } from '@nocobase/app-server/application';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { invoiceRules } from '../accounting/invoice-build.js';
import { invoiceTypes } from '../accounting/invoice-type.js';
import {
  PURCHASE_INVOICE,
  SALES_INVOICE,
} from '../accounting/invoice-types.js';
import {
  registerInvoiceReferences,
  sweepOverdue,
} from '../accounting/invoices.js';
import { journalReferencesToken } from '../accounting/journal-references.js';
import { accountingServiceToken } from '../accounting/service.js';
import { recordAttachmentServiceToken } from '../documents/attachments.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { booksSwitch } from '../features/books.js';
import { purchasingDeps } from '../purchasing/deps.js';
import { salesDeps } from '../sales/deps.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';

/**
 * Registers the sales and the purchase invoice (docs/design/accounting-fields/hoa-don.md). They name catalogs of the customers,
 * the items and the suppliers, so this provider comes after the catalogs and purchasing providers. A journal entry line may name
 * an invoice (`reference_type`), and every day a job turns an unpaid invoice that fell due Overdue.
 */
export default class InvoicesProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/invoices';
  private readonly releases: (() => void)[] = [];
  private statusJob?: ScheduleExecutor;

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    const documents = container.resolve(documentServiceToken);
    const database = container.resolve(databaseManagerToken);
    const types = invoiceTypes();
    const deps = {
      database,
      holdsRole: (userId: string, role: string) =>
        container.resolve(accountingServiceToken).holdsRole(userId, role),
      // A terms template that says so gives its files to the invoice (`copy_attachments_to_transaction`).
      copyFiles: (
        tx: DatabaseConnection,
        from: { readonly type: string; readonly id: string },
        to: {
          readonly type: string;
          readonly id: string;
          readonly label?: string;
        },
        userId: string,
      ) =>
        container
          .resolve(recordAttachmentServiceToken)
          .copyAll(tx, from, to, userId),
      ...booksSwitch(container),
      goods: purchasingDeps(container),
      salesChain: salesDeps(container),
    };
    this.releases.push(
      registry.add(types.salesInvoice),
      registry.add(types.purchaseInvoice),
      documents.useRules('salesInvoice', invoiceRules(SALES_INVOICE, deps)),
      documents.useRules(
        'purchaseInvoice',
        invoiceRules(PURCHASE_INVOICE, deps),
      ),
      registerInvoiceReferences(container.resolve(journalReferencesToken)),
    );
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) return;
    const database = container.resolve(databaseManagerToken);
    // One run for the whole deployment (the job executor), shortly after midnight in the company's calendar. A run that finds
    // nothing to change writes nothing, so a second one is harmless.
    this.statusJob = container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.accounting-invoice-status');
    await this.statusJob.addJob({
      name: 'overdue',
      options: { cron: '15 0 * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      execute: async () => {
        await database
          .connection()
          .transaction((tx: DatabaseConnection) => sweepOverdue(tx));
      },
    });
    await this.statusJob.setup();
  }

  override async shutdown(): Promise<void> {
    await this.statusJob?.shutdown();
    // Newest first: a type goes before the ones it names.
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
