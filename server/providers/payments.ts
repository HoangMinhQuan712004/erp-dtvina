import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { readCompany } from '../accounting/company.js';
import { useInvoicePostingHooks } from '../accounting/invoice-build.js';
import { journalReferencesToken } from '../accounting/journal-references.js';
import {
  createPaymentEntryType,
  paymentEntryRules,
} from '../accounting/payment-entry.js';
import { PAYMENT_TYPE } from '../accounting/payment-types.js';
import { takeAdvances, releasePayments } from '../accounting/payments.js';
import { precisionOf } from '../accounting/posting-math.js';
import { postingServiceToken } from '../accounting/posting.js';
import { readSettings } from '../accounting/settings.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';

/**
 * Registers the payment entry (docs/design/accounting-fields/so-va-thanh-toan.md 3) and plugs it into the invoices: an invoice that
 * is approved takes the advances its rows name, one that is cancelled lets its payments go. It names the modes of payment, the
 * bank accounts and the accounts, and the invoices it pays, so it comes after the invoices provider.
 */
export default class PaymentsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/payments';
  private readonly releases: (() => void)[] = [];

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    const documents = container.resolve(documentServiceToken);
    const database = container.resolve(databaseManagerToken);
    const references = () => container.resolve(journalReferencesToken);
    const posting = () => container.resolve(postingServiceToken);
    this.releases.push(
      registry.add(createPaymentEntryType(references)),
      documents.useRules(
        PAYMENT_TYPE,
        paymentEntryRules({ database, references }),
      ),
      useInvoicePostingHooks({
        afterPost: async (tx, invoice, spec) => {
          const company = await readCompany(tx);
          await takeAdvances(
            tx,
            posting(),
            spec,
            invoice,
            precisionOf(company.defaultCurrency),
          );
        },
        afterCancel: async (tx, invoice, spec) => {
          const company = await readCompany(tx);
          const settings = await readSettings(tx);
          await releasePayments(tx, posting(), spec, String(invoice.id), {
            unlink: settings.unlinkPaymentOnCancellationOfInvoice,
            precision: precisionOf(company.defaultCurrency),
          });
        },
      }),
    );
  }

  override async shutdown(): Promise<void> {
    // Newest first: the hook goes before the type it names.
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
