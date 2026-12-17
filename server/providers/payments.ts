import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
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
import {
  ReconciliationService,
  reconciliationServiceToken,
} from '../accounting/reconciliation.js';
import { accountingServiceToken } from '../accounting/service.js';
import { readSettings } from '../accounting/settings.js';
import {
  createUnreconcilePaymentType,
  RECONCILIATION_ACCESS,
  UNRECONCILE_TYPE,
  unreconcileApproved,
  unreconcileRules,
} from '../accounting/unreconcile.js';
import { exchangeGainLossServiceToken } from '../accounting/exchange-gain-loss.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { booksSwitch } from '../features/books.js';
import { isSystemWrite } from '../documents/system-write.js';
import { appText } from './audit.js';

/**
 * Registers the payment entry (docs/design/accounting-fields/so-va-thanh-toan.md 3) and plugs it into the invoices: an invoice that
 * is approved takes the advances its rows name, one that is cancelled lets its payments go. It names the modes of payment, the
 * bank accounts and the accounts, and the invoices it pays, so it comes after the invoices provider.
 */
export default class PaymentsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/payments';
  private readonly releases: (() => void)[] = [];

  override register(): void {
    const container = this.app.container;
    container.singleton(
      reconciliationServiceToken,
      () =>
        new ReconciliationService({
          database: () => container.resolve(databaseManagerToken).connection(),
          posting: () => container.resolve(postingServiceToken),
          documents: () => container.resolve(documentServiceToken),
          audit: () =>
            container.has(auditServiceToken)
              ? container.resolve(auditServiceToken)
              : undefined,
          exchangeGainLoss: async (paymentId, actorId) => {
            await container
              .resolve(exchangeGainLossServiceToken)
              .bookForPayment(paymentId, actorId);
          },
          moveRevaluation: async (move) => {
            await container
              .resolve(exchangeGainLossServiceToken)
              .moveRevaluation(move);
          },
          advanceGainLoss: async (advance) => {
            await container
              .resolve(exchangeGainLossServiceToken)
              .bookForAdvance(advance);
          },
        }),
    );
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    const documents = container.resolve(documentServiceToken);
    const database = container.resolve(databaseManagerToken);
    const references = () => container.resolve(journalReferencesToken);
    const posting = () => container.resolve(postingServiceToken);
    const audit = () =>
      container.has(auditServiceToken)
        ? container.resolve(auditServiceToken)
        : undefined;
    const may =
      (action: 'reconcile' | 'unreconcile') =>
      (caller: { readonly authz: AuthorizationContext }) =>
        // The Purchasing routes check their own item and then write for the person (documents/system-write.ts).
        isSystemWrite(UNRECONCILE_TYPE)
          ? Promise.resolve(true)
          : caller.authz.can({
              resource: { type: 'settings', id: RECONCILIATION_ACCESS.id },
              action,
            });
    this.releases.push(
      registry.add(
        createPaymentEntryType(references, booksSwitch(container).booksOff),
      ),
      // Unreconcile Payment: a document that lets a payment or a journal entry go of the invoices it paid, when it is approved.
      registry.add(
        createUnreconcilePaymentType((tx, step) =>
          unreconcileApproved(
            tx,
            {
              posting: posting(),
              audit: audit(),
              actorId: step.actorId,
              cancelGainLoss: async (inner, parent, only, actorId) => {
                await container
                  .resolve(documentServiceToken)
                  .join(inner, () =>
                    container
                      .resolve(exchangeGainLossServiceToken)
                      .cancelFor(parent, actorId, only),
                  );
              },
            },
            step.id,
          ).then(() => undefined),
        ),
      ),
      documents.useRules(
        UNRECONCILE_TYPE,
        unreconcileRules({
          mayUnreconcile: may('unreconcile'),
          frozenBypass: async (userId) => {
            const role = (await readCompany(database.connection()))
              .roleAllowedForFrozenEntries;
            return role
              ? container
                  .resolve(accountingServiceToken)
                  .holdsRole(userId, role)
              : false;
          },
        }),
      ),
      documents.useRules(
        PAYMENT_TYPE,
        paymentEntryRules({
          database,
          references,
          ...booksSwitch(container),
        }),
      ),
      useInvoicePostingHooks({
        afterPost: async (tx, invoice, spec, step) => {
          const company = await readCompany(tx);
          const differing = await takeAdvances(
            tx,
            posting(),
            spec,
            invoice,
            precisionOf(company.defaultCurrency),
          );
          // Money dated after the invoice is booked at the invoice's rate, so what its own rate differs by is an exchange gain
          // or loss, made in the approval's transaction as a reconciliation makes it.
          for (const move of differing.moves)
            await documents.join(tx, () =>
              container
                .resolve(exchangeGainLossServiceToken)
                .moveRevaluation({ ...move, actorId: step?.actorId }),
            );
          for (const advance of differing.advances)
            await documents.join(tx, () =>
              container
                .resolve(exchangeGainLossServiceToken)
                .bookForAdvance({ ...advance, actorId: step?.actorId }),
            );
          for (const paymentId of differing.payments)
            await documents.join(tx, () =>
              container
                .resolve(exchangeGainLossServiceToken)
                .bookForPayment(paymentId, step?.actorId),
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
    this.registerAccess();
  }

  /** The permission item of both tools, on the roles' page next to System settings › Kế toán. */
  private registerAccess(): void {
    const container = this.app.container;
    if (!container.has(authorizationToken)) return;
    const authz = container.resolve(authorizationToken);
    authz.settings.add({
      id: RECONCILIATION_ACCESS.id,
      title: appText('accounting.permissions.reconciliation'),
      actions: RECONCILIATION_ACCESS.actions.map((name) => ({
        name,
        title: appText(`accounting.permissions.actions.${name}`),
      })),
    });
    authz.ui.place(
      { type: 'settings', id: RECONCILIATION_ACCESS.id },
      { section: 'erp2.accounting' },
    );
  }

  override async shutdown(): Promise<void> {
    // Newest first: the hook goes before the type it names.
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
