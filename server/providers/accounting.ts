import { ensureFiscalYearFor } from '../accounting/fiscal-year.js';
import { featuresServiceToken } from '../features/service.js';
import { unlessOff } from '../features/jobs.js';
import { booksSwitch } from '../features/books.js';
import { FX_CATALOGS } from '../accounting/fx-types.js';
import { ASSET_CATALOGS } from '../accounting/asset-types.js';
import { MAINTENANCE_CATALOGS } from '../accounting/maintenance-types.js';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import {
  describeNotificationTemplateChannel,
  notificationServiceToken,
  notificationTemplateRegistryToken,
  type NotificationConfigInput,
} from '@nocobase/app-plugin-notification/server';
import type { Application } from '@nocobase/app-server/application';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { i18nToken } from '@nocobase/app-server/i18n';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import {
  ACCOUNTING_TYPES,
  ACCOUNTING_SUBSYSTEM,
  ACCOUNTING_TONE,
} from '../accounting/types.js';
import { companyFramework } from '../accounting/financial/statutory.js';
import {
  AccountingLedger,
  accountingLedgerToken,
} from '../accounting/ledger.js';
import { GL_LEDGER } from '../accounting/ledger-probe.js';
import {
  createJournalEntryRules,
  createJournalEntryType,
} from '../accounting/journal-entry.js';
import {
  JournalReferences,
  journalReferencesToken,
} from '../accounting/journal-references.js';
import {
  checkStoredAllocation,
  costCenterAllocationRules,
} from '../accounting/cost-center-allocation.js';
import {
  accountingDimensionFilterRules,
  accountingDimensionRules,
  createDimensionSaveCheck,
  projectRules,
} from '../accounting/dimension-rules.js';
import { syncDimensionFields } from '../accounting/dimension-schema.js';
import {
  ALLOCATION_TYPE,
  DIMENSION_TYPE,
  DIMENSION_TYPES,
  FILTER_TYPE,
  PROJECT_TYPE,
  createCostCenterAllocationType,
} from '../accounting/dimension-types.js';
import { taxCategoryRules, taxRuleRules } from '../accounting/tax-rules.js';
import {
  TAX_CATEGORY_DECLARED,
  TAX_CATEGORY_TYPE,
  TAX_RULE_DECLARED,
  TAX_RULE_TYPE,
} from '../accounting/tax-types.js';
import {
  FINANCIAL_NOTE_DECLARED,
  FINANCIAL_NOTE_TYPE,
  financialNoteRules,
} from '../accounting/notes/financial-note-type.js';
import {
  LEDGER_MERGE_DECLARED,
  LEDGER_MERGE_TYPE,
  LedgerMergeService,
  ledgerMergeRules,
  ledgerMergeServiceToken,
} from '../accounting/ledger-merge.js';
import {
  REPOST_PAYMENT_TYPE,
  REPOST_TYPE,
  RepostService,
  createRepostAccountingLedgerType,
  createRepostPaymentLedgerType,
  repostAccountingLedgerRules,
  repostPaymentLedgerRules,
  repostServiceToken,
} from '../accounting/repost.js';
import {
  DUNNING_TYPE,
  DUNNING_TYPE_DECLARED,
  DUNNING_TYPE_TYPE,
  createDunningType,
  dunningOnStep,
  dunningRules,
  dunningTypeRules,
} from '../accounting/dunning.js';
import { invoicePaymentsRelated } from '../accounting/invoice-payments-related.js';
import {
  AutoReconcileService,
  PROCESS_RECONCILIATION,
  autoReconcileServiceToken,
  createProcessPaymentReconciliationType,
  processReconciliationRules,
} from '../accounting/auto-reconcile.js';
import { reconciliationServiceToken } from '../accounting/reconciliation.js';
import {
  AccountingMailer,
  accountingMailerToken,
  accountingTemplateDefinitions,
  channelsOf,
} from '../accounting/accounting-mail.js';
import { notificationSettingsToken } from '../notification-settings/service.js';
import type { Translate } from '../excel/service.js';
import {
  PROCESS_SUBSCRIPTION,
  createProcessSubscriptionType,
  processSubscriptionOnStep,
  processSubscriptionRules,
} from '../accounting/process-subscription.js';
import {
  autoRepeatScheduleJob,
  subscriptionScheduleJob,
} from '../accounting/schedules.js';
import {
  autoEmailReportScheduleJob,
  autoReconcileScheduleJob,
} from '../accounting/schedules.js';
import {
  AutoEmailReportService,
  autoEmailReportServiceToken,
} from '../accounting/auto-email-report.js';
import { REPORT_KEYS } from '../accounting/reports/export.js';
import { excelServiceToken } from '../excel/service.js';
import { reportFilterProblem } from '../routes/accounting-reports.js';
import {
  AUTO_REPEAT,
  AUTO_REPEAT_DECLARED,
  autoRepeatRules,
} from '../accounting/auto-repeat.js';
import {
  AutoRepeatService,
  autoRepeatServiceToken,
} from '../accounting/auto-repeat-service.js';
import {
  JOURNAL_TEMPLATE_DECLARED,
  JOURNAL_TEMPLATE_TYPE,
  journalTemplateRules,
} from '../accounting/journal-template.js';
import { readCompany } from '../accounting/company.js';
import { setSubscriptionRefresh } from '../accounting/invoices.js';
import {
  SUBSCRIPTION,
  SUBSCRIPTION_DECLARED,
  SUBSCRIPTION_PLAN,
  SUBSCRIPTION_PLAN_DECLARED,
  subscriptionPlanRules,
  subscriptionRules,
} from '../accounting/subscription.js';
import {
  SubscriptionService,
  subscriptionServiceToken,
} from '../accounting/subscription-service.js';
import {
  PAYMENT_REQUEST,
  createPaymentRequestType,
  paymentRequestOnStep,
  paymentRequestRules,
} from '../accounting/payment-request.js';
import { PostingService, postingServiceToken } from '../accounting/posting.js';
import { accountingTrash } from '../accounting/trash.js';
import {
  accountingPeriodRules,
  createPeriodSaveCheck,
  PCV_TYPE,
} from '../accounting/period.js';
import { PeriodClosingService } from '../accounting/period-closing.js';
import {
  createPeriodClosingVoucherType,
  periodClosingServiceToken,
  periodClosingVoucherRules,
} from '../accounting/period-closing-type.js';
import { postingGateToken } from '../process/posting.js';
import {
  accountRules,
  costCenterRules,
  fiscalYearRules,
} from '../accounting/rules.js';
import {
  bankAccountRules,
  bankRules,
  modeOfPaymentRules,
} from '../accounting/banking.js';
import { itemGroupRules, itemRules } from '../accounting/items.js';
import { itemTaxTemplateRules, taxTemplateRules } from '../accounting/taxes.js';
import { uomRules } from '../catalogs/uom-conversions.js';
import {
  paymentTermRules,
  paymentTermsTemplateRules,
  partyRules,
  priceListRules,
} from '../accounting/party.js';
import {
  AccountingService,
  accountingServiceToken,
} from '../accounting/service.js';
import { SETTINGS_SUBSYSTEM } from '../audit/modules.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { numberingServiceToken } from '../numbering/service.js';
import { organizationServiceToken } from '../organization/service.js';
import { APP_NAMESPACE, appText } from './audit.js';
import { todoServiceToken } from '../todo/service.js';

/** The settings item of System settings › Kế toán: the company, Accounts Settings and the chart loader. */
export const ACCOUNTING_SETTINGS = {
  id: 'accounting.settings',
  actions: ['read', 'update'],
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Registers the Kế toán module (docs/design/accounting.md): the catalogs Account, Cost Center, Fiscal Year, Payment Term and
 * Payment Terms Template with their
 * rules, the service behind the company, Accounts Settings and the chart loader, the permission item `accounting.settings`,
 * the audit object types of the settings, and the daily job that makes the next fiscal year (`auto_create_fiscal_year`).
 * Roles grant the catalogs like any type; no grant is seeded for anyone.
 */
export default class AccountingProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/accounting';
  private readonly releases: (() => void)[] = [];
  private fiscalYearJob?: ScheduleExecutor;
  private closingJob?: ScheduleExecutor;
  private repostJob?: ScheduleExecutor;

  override register(): void {
    const container = this.app.container;
    container.singleton(accountingLedgerToken, () => new AccountingLedger());
    container.singleton(
      accountingServiceToken,
      () =>
        new AccountingService({
          database: container.resolve(databaseManagerToken),
          registry: container.resolve(documentRegistryToken),
          numbering: () => container.resolve(numberingServiceToken),
          audit: () =>
            container.has(auditServiceToken)
              ? container.resolve(auditServiceToken)
              : undefined,
          authz: () => container.resolve(authorizationToken),
          organization: () => container.resolve(organizationServiceToken),
          ledger: container.resolve(accountingLedgerToken),
          changed: () => container.resolve(postingServiceToken).forget(),
        }),
    );
    // The ledger's posting path (B4), also the gate the process engine calls after every step.
    container.singleton(
      postingServiceToken,
      () =>
        new PostingService({
          database: container.resolve(databaseManagerToken),
          registry: container.resolve(documentRegistryToken),
          holdsRole: (userId, role) =>
            container.resolve(accountingServiceToken).holdsRole(userId, role),
          openYear: async (connection, day) => {
            if (!container.has(featuresServiceToken)) return;
            const off = await container
              .resolve(featuresServiceToken)
              .closed(connection);
            if (!off.has('accounting')) return;
            const type = container
              .resolve(documentRegistryToken)
              .get('fiscalYear');
            if (type) await ensureFiscalYearFor(connection, type, day);
          },
          booksOff: booksSwitch(container).booksOff,
        }),
    );
    // The period closing voucher's own path (B10): the days of the period, the entries and the closing balances.
    container.singleton(
      periodClosingServiceToken,
      () =>
        new PeriodClosingService({
          database: container.resolve(databaseManagerToken),
          registry: container.resolve(documentRegistryToken),
        }),
    );
    // The repost tools' job (B12): a voucher at a time, claimed atomically, so any process may run it.
    container.singleton(
      repostServiceToken,
      () =>
        new RepostService({
          database: container.resolve(databaseManagerToken),
          registry: container.resolve(documentRegistryToken),
          posting: () => container.resolve(postingServiceToken),
        }),
    );
    // B13: the automatic reconciliation's job (gd2-so-ky-chieu.md 7): a document at a time under a lease, a batch (one payment's pairs)
    // at a time through the manual tool's own service, so any process may carry it on.
    container.singleton(
      autoReconcileServiceToken,
      () =>
        new AutoReconcileService({
          database: container.resolve(databaseManagerToken),
          reconciliation: () => container.resolve(reconciliationServiceToken),
          callerFor: (userId) =>
            userId && container.has(authorizationToken)
              ? {
                  authz: container
                    .resolve(authorizationToken)
                    .for({ principal: { type: 'user', id: userId } }),
                  userId,
                }
              : undefined,
        }),
    );
    container.singleton(
      ledgerMergeServiceToken,
      () =>
        new LedgerMergeService({
          database: container.resolve(databaseManagerToken),
          registry: container.resolve(documentRegistryToken),
          audit: () =>
            container.has(auditServiceToken)
              ? container.resolve(auditServiceToken)
              : undefined,
        }),
    );
    // The letters and notices of the accounting module: the dunning, the payment request, the auto repeat (accounting-mail.ts).
    container.singleton(accountingMailerToken, () => {
      const config = this.app.config;
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('accounting-mail')
        : undefined;
      const locale =
        config.get<{ defaultLocale?: string }>('i18n')?.defaultLocale ??
        'vi-VN';
      const translator = async (wanted: string): Promise<Translate> => {
        if (!container.has(i18nToken)) return (key) => key;
        const i18n = container.resolve(i18nToken);
        await i18n.ensureLocaleLoaded(wanted);
        const t = i18n.i18n.getFixedT(wanted, APP_NAMESPACE);
        return (key, variables) =>
          String(
            t(key, {
              ...(variables ?? {}),
              interpolation: { escapeValue: false },
            }),
          );
      };
      return new AccountingMailer({
        notifications: () =>
          container.has(notificationServiceToken)
            ? container.resolve(notificationServiceToken)
            : undefined,
        channels: () =>
          channelsOf(config.get<NotificationConfigInput>('notification')),
        locale,
        translator,
        settings: () =>
          container.has(notificationSettingsToken)
            ? container.resolve(notificationSettingsToken)
            : undefined,
        ...(logger
          ? {
              logger: {
                warn: (bindings: object, message: string) =>
                  logger.warn(bindings, message),
              },
            }
          : {}),
      });
    });
    // B14: the callers the jobs act as (the owner of a record), and the two services.
    const callerFor = (userId: string) =>
      userId && container.has(authorizationToken)
        ? {
            authz: container
              .resolve(authorizationToken)
              .for({ principal: { type: 'user', id: userId } }),
            userId,
          }
        : undefined;
    const jobLogger = () =>
      container.has(loggingToken)
        ? (() => {
            const logger = container
              .resolve(loggingToken)
              .getLogger('accounting-recurring');
            return {
              warn: (bindings: object, message: string) =>
                logger.warn(bindings, message),
            };
          })()
        : undefined;
    container.singleton(autoRepeatServiceToken, () => {
      const logger = jobLogger();
      return new AutoRepeatService({
        database: container.resolve(databaseManagerToken),
        registry: container.resolve(documentRegistryToken),
        documents: () => container.resolve(documentServiceToken),
        callerFor,
        mailer: () => container.resolve(accountingMailerToken),
        todos: () => container.resolve(todoServiceToken),
        ...(logger ? { logger } : {}),
      });
    });
    // F112: the Auto Email Report (accounting/auto-email-report.ts).
    container.singleton(autoEmailReportServiceToken, () => {
      return new AutoEmailReportService({
        connection: () => container.resolve(databaseManagerToken).connection(),
        exporter: () => {
          const exporter = container
            .resolve(excelServiceToken)
            .reportExporter();
          if (!exporter)
            throw new Error('The accounting reports are not available.');
          return exporter;
        },
        mailer: () => container.resolve(accountingMailerToken),
        audit: () =>
          container.has(auditServiceToken)
            ? container.resolve(auditServiceToken)
            : undefined,
        checkFilters: reportFilterProblem,
        reportKeys: REPORT_KEYS,
        // The files of the emails (`.agents/rules/notifications.md`, "Email attachments (patched)") and the PDF format.
        files: () => container.resolve(driveManagerToken).use(),
        pdf: (source, orientation) =>
          container.resolve(excelServiceToken).reportPdf(source, orientation),
      });
    });
    container.singleton(subscriptionServiceToken, () => {
      const logger = jobLogger();
      return new SubscriptionService({
        database: container.resolve(databaseManagerToken),
        documents: () => container.resolve(documentServiceToken),
        callerFor,
        ...(logger ? { logger } : {}),
      });
    });
    // Where B6 and later steps plug in the vouchers a journal entry line may refer to (journal_entry/services/reference_validator.py).
    container.singleton(journalReferencesToken, () => new JournalReferences());
    container.singleton(postingGateToken, () =>
      container.resolve(postingServiceToken),
    );
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    this.releases.push(
      registry.declareSubsystemTone(ACCOUNTING_SUBSYSTEM, ACCOUNTING_TONE),
    );
    for (const type of ACCOUNTING_TYPES) this.releases.push(registry.add(type));
    // B11: the project, the accounting dimension and its filter, and the cost centre allocation (after the cost centres they name).
    for (const type of DIMENSION_TYPES) this.releases.push(registry.add(type));
    // B17: the currencies, the exchange rates and the finance books (named by accounts, rows of invoices and journal entries).
    for (const type of FX_CATALOGS) this.releases.push(registry.add(type));
    // B20-1: the asset category, the location and the shift factor (the items name the category, the cards name the location).
    for (const type of ASSET_CATALOGS) this.releases.push(registry.add(type));
    // The maintenance team and the asset maintenance (the maintenance names the category and the team; the log, a document, comes with the cards).
    for (const type of MAINTENANCE_CATALOGS)
      this.releases.push(registry.add(type));
    this.releases.push(registry.add(createCostCenterAllocationType()));
    // B12: the tax category (named by the templates, by `late`) and the tax rule (which names the templates).
    this.releases.push(registry.add(TAX_CATEGORY_DECLARED));
    this.releases.push(registry.add(TAX_RULE_DECLARED));
    // The Thuyết minh (B09) of a fiscal year, a catalog (after the fiscal years it names).
    this.releases.push(registry.add(FINANCIAL_NOTE_DECLARED));
    // B12: the ledger merge, a catalog (after the accounts it names).
    this.releases.push(registry.add(LEDGER_MERGE_DECLARED));
    // B14: the journal entry template (named by the entry's `fromTemplate`) and the subscription plan (named by the payment request's
    // plan rows and by the subscription), then the subscription.
    this.releases.push(registry.add(JOURNAL_TEMPLATE_DECLARED));
    this.releases.push(registry.add(SUBSCRIPTION_PLAN_DECLARED));
    this.releases.push(registry.add(SUBSCRIPTION_DECLARED));
    // The Process Subscription (a document): approving it runs the subscriptions as of its posting date.
    this.releases.push(
      registry.add(
        createProcessSubscriptionType(
          processSubscriptionOnStep({
            run: ({ postingDate, subscription }) =>
              container
                .resolve(subscriptionServiceToken)
                .processAll(postingDate, subscription),
          }),
        ),
      ),
    );
    // B13: the dunning type (a catalog) and the dunning (a document; it posts nothing, a receipt's deduction collects its fee).
    this.releases.push(registry.add(DUNNING_TYPE_DECLARED));
    this.releases.push(registry.add(createDunningType(dunningOnStep)));
    // B13: the process payment reconciliation: approving and cancelling are `AutoReconcileService.onStep`.
    const autoReconcile = container.resolve(autoReconcileServiceToken);
    this.releases.push(
      registry.add(
        createProcessPaymentReconciliationType((tx, step) =>
          autoReconcile.onStep(tx, step),
        ),
      ),
    );
    // B13: the payment request (a document; it posts nothing, the payment entry made from it does).
    this.releases.push(
      registry.add(createPaymentRequestType(paymentRequestOnStep)),
    );
    // The journal entry names catalogs registered above (accounts, cost centres, modes of payment, bank accounts).
    const references = () => container.resolve(journalReferencesToken);
    this.releases.push(registry.add(createJournalEntryType(references)));
    this.releases.push(registry.add(createPeriodClosingVoucherType()));
    // B14: the auto repeat repeats a journal entry or a payment entry, so it comes after them.
    this.releases.push(registry.add(AUTO_REPEAT_DECLARED));
    // B12: the repost tools (gd2-so-ky-chieu.md 5): what approving and cancelling do is `RepostService.onStep`.
    const repost = container.resolve(repostServiceToken);
    this.releases.push(
      registry.add(
        createRepostAccountingLedgerType((tx, step) =>
          repost.onStep(tx, REPOST_TYPE, step),
        ),
      ),
    );
    this.releases.push(
      registry.add(
        createRepostPaymentLedgerType((tx, step) =>
          repost.onStep(tx, REPOST_PAYMENT_TYPE, step),
        ),
      ),
    );
    const documents = container.resolve(documentServiceToken);
    const ledger = container.resolve(accountingLedgerToken);
    // B14: an invoice a subscription made changed (submitted, paid, cancelled): the subscription's status is read again.
    const subscriptions = container.resolve(subscriptionServiceToken);
    setSubscriptionRefresh((tx, id, today) =>
      subscriptions.refreshStatus(tx, id, today),
    );
    this.releases.push(() => setSubscriptionRefresh(null));
    // The rules of accounts and cost centres read the real general ledger from here on.
    this.releases.push(ledger.use(GL_LEDGER));
    const service = container.resolve(accountingServiceToken);
    // Approving a period closing voucher starts its process, cancelling it reverses what it wrote (period-closing.ts).
    const closing = container.resolve(periodClosingServiceToken);
    this.releases.push(
      container
        .resolve(postingServiceToken)
        .useStepHandler(PCV_TYPE, async (tx, step, plan) => {
          const checks = {
            bypassFrozen: plan?.bypassFrozen ?? false,
            exemptedRoles: plan?.exemptedRoles ?? [],
          };
          if (
            step.to === 'approved' &&
            (step.transition === 'submit' || step.transition === 'approve')
          )
            await closing.start(tx, step.id, checks);
          else if (step.to === 'cancelled' && step.transition === 'cancel')
            await closing.cancel(tx, step.id, checks);
        }),
    );
    // Approving an allocation checks it again against the allocations approved since it was saved.
    this.releases.push(
      container
        .resolve(postingServiceToken)
        .useStepHandler(ALLOCATION_TYPE, async (tx, step) => {
          if (step.to === 'approved') await checkStoredAllocation(tx, step.id);
        }),
    );
    const deps = {
      ledger: () => ledger.current,
      mayFreeze: (userId: string) => service.mayFreeze(userId),
    };
    this.releases.push(
      // Frappe's on_trash of a voucher: what deleting a cancelled document does to the ledger and to what names it.
      documents.onTrash(accountingTrash()),
      documents.useRules('account', accountRules(deps)),
      documents.useRules('costCenter', costCenterRules(deps)),
      documents.useRules('fiscalYear', fiscalYearRules()),
      documents.useRules(
        'journalEntry',
        createJournalEntryRules({
          database: container.resolve(databaseManagerToken),
          references,
        }),
      ),
      documents.useRules(
        'accountingPeriod',
        accountingPeriodRules({ registry }),
      ),
      documents.useRules(PROJECT_TYPE, projectRules()),
      documents.useRules(
        DIMENSION_TYPE,
        accountingDimensionRules({ registry }),
      ),
      documents.useRules(FILTER_TYPE, accountingDimensionFilterRules()),
      documents.useRules(ALLOCATION_TYPE, costCenterAllocationRules()),
      documents.useRules(TAX_CATEGORY_TYPE, taxCategoryRules()),
      documents.useRules(TAX_RULE_TYPE, taxRuleRules()),
      documents.useRules(
        FINANCIAL_NOTE_TYPE,
        financialNoteRules(() =>
          companyFramework(
            container.resolve(databaseManagerToken).connection(),
          ),
        ),
      ),
      documents.useRules(LEDGER_MERGE_TYPE, ledgerMergeRules()),
      documents.useRules(JOURNAL_TEMPLATE_TYPE, journalTemplateRules()),
      documents.useRules(SUBSCRIPTION_PLAN, subscriptionPlanRules()),
      documents.useRules(PROCESS_SUBSCRIPTION, processSubscriptionRules()),
      documents.useRules(
        SUBSCRIPTION,
        subscriptionRules({
          companyCurrency: async (tx) =>
            (await readCompany(tx)).defaultCurrency,
          afterInsert: (tx, id) =>
            documents.join(tx, () =>
              container.resolve(subscriptionServiceToken).afterInsert(id),
            ),
        }),
      ),
      documents.useRules(
        AUTO_REPEAT,
        autoRepeatRules({
          mayChange: async (caller, typeKey) => {
            const type = registry.get(typeKey);
            return (
              !!type &&
              (await documents.roleScope(caller, type, 'update')) !== false
            );
          },
          collectionOf: (typeKey) => registry.get(typeKey)?.collection,
          inTest: process.env.NODE_ENV === 'test',
        }),
      ),
      // The payments of an invoice are linked by their reference rows, not by the chain: the invoice's "Thanh toán" tab lists them.
      documents.useRelated(
        'salesInvoice',
        invoicePaymentsRelated('salesInvoice'),
      ),
      documents.useRelated(
        'purchaseInvoice',
        invoicePaymentsRelated('purchaseInvoice'),
      ),
      documents.useRules(DUNNING_TYPE_TYPE, dunningTypeRules()),
      documents.useRules(DUNNING_TYPE, dunningRules()),
      documents.useRules(PAYMENT_REQUEST, paymentRequestRules()),
      documents.useRules(PROCESS_RECONCILIATION, processReconciliationRules()),
      documents.useRules(
        REPOST_TYPE,
        repostAccountingLedgerRules({ registry }),
      ),
      documents.useRules(
        REPOST_PAYMENT_TYPE,
        repostPaymentLedgerRules({ registry }),
      ),
      documents.useSaveCheck(createDimensionSaveCheck({ registry })),
      documents.useRules(
        PCV_TYPE,
        periodClosingVoucherRules({
          connection: () =>
            container.resolve(databaseManagerToken).connection(),
          holdsRole: (userId, role) => service.holdsRole(userId, role),
        }),
      ),
      // The closed period stops the save of a draft of every type it lists, not only the posting (accounting_period.py:105).
      documents.useSaveCheck(
        createPeriodSaveCheck({
          registry,
          connection: () =>
            container.resolve(databaseManagerToken).connection(),
          holdsRole: (userId, role) => service.holdsRole(userId, role),
        }),
      ),
      documents.useRules('bank', bankRules()),
      documents.useRules('modeOfPayment', modeOfPaymentRules()),
      documents.useRules(
        'bankAccount',
        bankAccountRules(booksSwitch(container)),
      ),
      documents.useRules(
        'salesTaxesAndChargesTemplate',
        taxTemplateRules('sales'),
      ),
      documents.useRules(
        'purchaseTaxesAndChargesTemplate',
        taxTemplateRules('purchase', booksSwitch(container)),
      ),
      documents.useRules(
        'itemTaxTemplate',
        itemTaxTemplateRules(booksSwitch(container)),
      ),
      documents.useRules('paymentTerm', paymentTermRules()),
      documents.useRules('paymentTermsTemplate', paymentTermsTemplateRules()),
      // The Sales catalogs' own accounting rules (customers, groups, price lists); the types are the catalogs provider's.
      documents.useRules('customer', partyRules('customer')),
      documents.useRules('customerGroup', partyRules('customerGroup')),
      documents.useRules('priceList', priceListRules()),
      // The Stock catalogs' accounting rules (items and item groups).
      documents.useRules(
        'item',
        itemRules(
          booksSwitch(container).booksOff,
          booksSwitch(container).shortForms,
        ),
      ),
      documents.useRules('itemGroup', itemGroupRules()),
      documents.useRules('uom', uomRules()),
    );
    if (container.has(authorizationToken)) {
      const authz = container.resolve(authorizationToken);
      authz.ui.sections.add({
        name: 'erp2.accounting',
        title: appText('accounting.permissions.section'),
        parent: 'administration',
      });
      authz.settings.add({
        id: ACCOUNTING_SETTINGS.id,
        title: appText('accounting.permissions.settings'),
        actions: ACCOUNTING_SETTINGS.actions.map((name) => ({
          name,
          title: appText(`accounting.permissions.actions.${name}`),
        })),
      });
      authz.ui.place(
        { type: 'settings', id: ACCOUNTING_SETTINGS.id },
        { section: 'erp2.accounting' },
      );
    }
    // The template directory (`.agents/rules/notification-templates.md`): one scenario for each kind, synthetic samples only.
    if (container.has(notificationTemplateRegistryToken)) {
      const notification =
        this.app.config.get<NotificationConfigInput>('notification');
      const channels = channelsOf(notification);
      const registry = container.resolve(notificationTemplateRegistryToken);
      for (const definition of accountingTemplateDefinitions(
        container.resolve(accountingMailerToken),
        () =>
          [channels.inbox, channels.email]
            .filter((name): name is string => !!name)
            .map((name) =>
              describeNotificationTemplateChannel(notification, name),
            ),
      ))
        this.releases.push(registry.register(definition));
    }
    if (container.has(auditServiceToken)) {
      const audit = container.resolve(auditServiceToken);
      for (const type of [
        'accounting.company',
        'accounting.settings',
        'accounting.chart',
        'accounting.vatReturn',
      ])
        audit.registerObjectType({
          type,
          subsystem: SETTINGS_SUBSYSTEM,
          module: 'accounting',
        });
    }
  }

  override async start(): Promise<void> {
    // The cells of the accounting dimensions that exist (their columns were added while an earlier process ran).
    await syncDimensionFields(
      this.app.container.resolve(databaseManagerToken).connection(),
      this.app.container.resolve(documentRegistryToken),
      { force: true },
    ).catch(() => undefined);
    if (!this.app.container.has(jobExecutorServiceToken)) return;
    const service = this.app.container.resolve(accountingServiceToken);
    // Every process may run it: a year that exists is skipped and the name is unique (fiscal-year.ts).
    this.fiscalYearJob = this.app.container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.accounting-fiscal-year');
    await this.fiscalYearJob.addJob({
      name: 'autoCreate',
      options: { every: DAY_MS },
      payload: {},
      execute: async () => {
        await service.autoCreateFiscalYear();
      },
    });
    await this.fiscalYearJob.setup();
    // The sweep that carries a period closing voucher on when the process that began it died: it claims the days still queued, and
    // the days a dead process left running past `pcvJobTimeout`. Any process may run it; a day is claimed by an atomic update.
    const closing = this.app.container.resolve(periodClosingServiceToken);
    this.closingJob = this.app.container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.accounting-pcv');
    await this.closingJob.addJob({
      name: 'sweep',
      options: { every: 60_000 },
      payload: {},
      execute: async () => {
        await closing.sweep();
      },
    });
    await this.closingJob.setup();
    // The same for the repost tools: a document approved and not finished (its process died) is carried on by whichever process
    // sweeps next; each voucher is claimed by an atomic update, and one running past the timeout is taken again.
    const repost = this.app.container.resolve(repostServiceToken);
    this.repostJob = this.app.container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.accounting-repost');
    await this.repostJob.addJob({
      name: 'sweep',
      options: { every: 60_000 },
      payload: {},
      execute: async () => {
        await repost.sweep();
        await this.app.container.resolve(ledgerMergeServiceToken).sweep();
      },
    });
    // The automatic reconciliation (B13): carries on a document whose process died, and at the minutes `0/N * * * *` names starts the
    // queued ones. Any process may run it: a document is held by a lease taken with an atomic update.
    await this.repostJob.addJob(
      this.gated(
        'autoReconcile',
        autoReconcileScheduleJob(() =>
          this.app.container.resolve(autoReconcileServiceToken),
        ),
      ),
    );
    // B14: the auto repeat's and the subscription's daily work. The auto repeat runs every hour (safe to repeat: a date is made once);
    // the subscription's sweep runs once a day as ERPNext's `create_subscription_process` does (hooks.py:570, `daily_long`), and its first
    // invoice is made on the save (`after_insert`, the rule's `afterCreate`).
    await this.repostJob.addJob(
      this.gated(
        'autoRepeat',
        autoRepeatScheduleJob(() =>
          this.app.container.resolve(autoRepeatServiceToken),
        ),
      ),
    );
    await this.repostJob.addJob(
      this.gated(
        'subscription',
        subscriptionScheduleJob(() =>
          this.app.container.resolve(subscriptionServiceToken),
        ),
      ),
    );
    await this.repostJob.addJob(
      this.gated(
        'autoEmailReport',
        autoEmailReportScheduleJob(
          () => this.app.container.resolve(autoEmailReportServiceToken),
          (message, error) => {
            const c = this.app.container;
            if (c.has(loggingToken))
              c.resolve(loggingToken)
                .getLogger('accounting-auto-email')
                .warn({ error: String(error) }, message);
          },
        ),
      ),
    );
    await this.repostJob.setup();
  }

  /** A job of a part that can be switched off: skipped while it is (.agents/rules/features.md). */
  private gated<J extends { execute: (...args: never[]) => Promise<void> }>(
    name: string,
    job: J,
  ): J {
    return {
      ...job,
      execute: unlessOff(this.app.container, name, job.execute),
    };
  }

  override async shutdown(): Promise<void> {
    await this.fiscalYearJob?.shutdown();
    await this.closingJob?.shutdown();
    await this.repostJob?.shutdown();
    // Newest first: a type goes before the ones it names.
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
