import {
  resolveAppClientContributions,
  type AppClientRegisteredRoute,
  type AppClientRouteComponentLoader,
} from '@nocobase/app-client/plugins';
import { describe, expect, it } from 'vitest';

import applicationRoutes, {
  createApplicationRoutes,
} from '../../client/routes.ts';

// A catalog page opens for whoever may view its records (owner decision 2026-11-25), not through a page grant.
const catalogPages = (name: string, key: string) =>
  [name, `${name}New`, `${name}Record`].map((route) => ({
    name: route,
    authorizedAs: `composite:doc.${key}`,
  }));

describe('app client routes', () => {
  it('registers System settings › Thông báo with three tabs, two drawers and the old template address', () => {
    // docs/design/notification-settings.md: the module no longer depends on a configured mailer.
    const built = resolveAppClientContributions([
      {
        packageName: '@nocobase/app-template-default',
        source: 'application',
        routes: createApplicationRoutes({}),
      },
    ]);
    expect(
      pagePaths(built.routes).filter((path) =>
        path.startsWith('/settings/notifications'),
      ),
    ).toEqual([
      '/settings/notifications/types',
      '/settings/notifications/types/:scenarioId',
      '/settings/notifications/channels',
      '/settings/notifications/history',
      '/settings/notifications/history/:logId',
      '/settings/notifications/templates',
      '/settings/notifications/templates/:templateId',
    ]);
    const module = built.routes
      .flatMap((route) => [route, ...(route.children ?? [])])
      .flatMap((route) => [route, ...(route.children ?? [])])
      .find((route) => route.name === 'notificationManagement');
    expect(module?.parent ?? 'settingsSystem').toBe('settingsSystem');
  });

  it('keeps the landing page and the authentication pages', () => {
    // The authentication plugin and this application have to agree on these paths: it sends an unknown visitor to
    // /login, sends a signed-in user who opens a guest page back to /, and mails a reset link to /reset-password,
    // while the sign-in form links to /forgot-password. Only their presence is asserted, so a page the
    // application adds is not a defect. Whether these four are guest pages is not checked here either: app-client
    // refuses any route that claims one of those paths without `auth: 'guest'`.
    expect(pagePaths(resolveRoutes().routes)).toEqual(
      expect.arrayContaining([
        '/',
        '/login',
        '/forgot-password',
        '/reset-password',
        // The page `deviceAuthorization()`'s verificationUri names, where a CLI's sign-in is approved.
        '/device',
      ]),
    );
  });

  it('loads every page component', async () => {
    const resolved = resolveRoutes();
    const loaders = componentLoadersIn(resolved.routes);
    // The tree above is filtered by loader, so an empty list would make the loop below pass without loading
    // anything at all.
    expect(loaders).not.toHaveLength(0);

    for (const componentLoader of loaders) {
      // The registered loader is already the wrapped one, so awaiting it holds every page to the contract that its
      // module default-exports a component. A page that moved or lost its default export fails here.
      await expect(componentLoader()).resolves.toMatchObject({
        default: expect.any(Function),
      });
    }
  });

  it('pins the page authorization of every signed-in page', () => {
    // A stored page grant records the page's `authz` resource id (`authorizedAs`), not its route `name`: changing an
    // id is a data change that has to migrate the grants that reference it, not a refactor — so changing this list
    // deliberately is the point. A new page that requires sign-in adds an entry here, because a page that checks
    // access is a new grant somebody has to be given.
    const resolved = resolveRoutes();

    // The landing page and the inbox opted out of page authorization, so they are reachable by every signed-in user.
    expect(pageAuthorizations(resolved.routes)).toEqual([
      { name: 'home', authorizedAs: null },
      { name: 'inbox', authorizedAs: null },
      { name: 'pushDevices', authorizedAs: null },
      { name: 'search', authorizedAs: null },
      // Phase 11: the record address notices carry; it forwards to the type's record page.
      { name: 'recordForward', authorizedAs: null },
      // The Sales and Stock modules and their catalogs (docs/design/catalogs.md). A module's home shows only what the
      // viewer reads; each list opens with view on its catalog, which its add form and record drawer inherit.
      { name: 'sales', authorizedAs: null },
      ...catalogPages('salesInvoices', 'salesInvoice'),
      ...catalogPages('salesItems', 'item'),
      ...catalogPages('salesItemGroups', 'itemGroup'),
      ...catalogPages('salesPriceLists', 'priceList'),
      ...catalogPages('salesCustomers', 'customer'),
      ...catalogPages('salesCustomerGroups', 'customerGroup'),
      ...catalogPages('salesTerritories', 'territory'),
      { name: 'stock', authorizedAs: null },
      ...catalogPages('stockItems', 'item'),
      ...catalogPages('stockItemGroups', 'itemGroup'),
      ...catalogPages('stockWarehouses', 'warehouse'),
      ...catalogPages('stockUoms', 'uom'),
      // The Accounting module (docs/design/accounting-ui.md): documents and catalogs open for whoever may view the
      // record; the setup screens and reports each have one settings grant.
      { name: 'accounting', authorizedAs: null },
      ...catalogPages('accountingJournalEntries', 'journalEntry'),
      ...catalogPages('accountingPaymentEntries', 'paymentEntry'),
      {
        name: 'accountingReconciliation',
        authorizedAs: 'settings:accounting.reconciliation',
      },
      {
        name: 'accountingOpeningInvoices',
        authorizedAs: 'settings:accounting.openingInvoices',
      },
      {
        name: 'accountingOpeningInvoicesSalesInvoice',
        authorizedAs: 'settings:accounting.openingInvoices',
      },
      {
        name: 'accountingOpeningInvoicesPurchaseInvoice',
        authorizedAs: 'settings:accounting.openingInvoices',
      },
      ...catalogPages('accountingPeriodClosings', 'periodClosingVoucher'),
      {
        name: 'accountingGeneralLedger',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingGeneralLedgerSalesInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingGeneralLedgerPurchaseInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingGeneralLedgerJournalEntry',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingTrialBalance',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingReceivable',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingReceivableSalesInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingReceivablePurchaseInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingReceivableJournalEntry',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingPayable',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingPayableSalesInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingPayablePurchaseInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingPayableJournalEntry',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingPartyLedger',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingPartyLedgerSalesInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingPartyLedgerPurchaseInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingPartyLedgerJournalEntry',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingTaxStatement',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingTaxStatementSalesInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingTaxStatementPurchaseInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingTaxStatementJournalEntry',
        authorizedAs: 'settings:accounting.reports',
      },
      ...catalogPages('accountingAccounts', 'account'),
      ...catalogPages('accountingCostCenters', 'costCenter'),
      ...catalogPages('accountingFiscalYears', 'fiscalYear'),
      ...catalogPages('accountingAccountingPeriods', 'accountingPeriod'),
      ...catalogPages(
        'accountingPaymentTermsTemplates',
        'paymentTermsTemplate',
      ),
      ...catalogPages('accountingPaymentTerms', 'paymentTerm'),
      ...catalogPages('accountingBanks', 'bank'),
      ...catalogPages('accountingBankAccounts', 'bankAccount'),
      ...catalogPages('accountingModeOfPayments', 'modeOfPayment'),
      ...catalogPages(
        'accountingSalesTaxTemplates',
        'salesTaxesAndChargesTemplate',
      ),
      ...catalogPages(
        'accountingPurchaseTaxTemplates',
        'purchaseTaxesAndChargesTemplate',
      ),
      ...catalogPages('accountingItemTaxTemplates', 'itemTaxTemplate'),
      // Purchasing module: the purchase invoice, suppliers and their groups.
      { name: 'purchasing', authorizedAs: null },
      ...catalogPages('purchaseInvoices', 'purchaseInvoice'),
      ...catalogPages('purchasingSuppliers', 'supplier'),
      ...catalogPages('purchasingSupplierGroups', 'supplierGroup'),
      // Phase 12: the person's own Excel history, its task drawer and the import page; the server answers only the
      // caller's own tasks and checks the type's import action (.agents/rules/import-export.md).
      { name: 'excel', authorizedAs: null },
      { name: 'excelTask', authorizedAs: null },
      { name: 'excelImport', authorizedAs: null },
      { name: 'settingsHome', authorizedAs: null },
      ...USERS_AND_ROLES,
      // Application change: System settings → Organisation (docs/design/organization.md).
      { name: 'settingsOrganization', authorizedAs: 'settings:org.units' },
      // Its add and edit dialogs are child routes that need update on the same settings item.
      {
        name: 'settingsOrganizationUnitNew',
        authorizedAs: 'settings:org.units',
      },
      {
        name: 'settingsOrganizationUnitEdit',
        authorizedAs: 'settings:org.units',
      },
      // A line of a unit's Nhật ký opens the audit trail's detail drawer over the page, on the audit grant.
      {
        name: 'settingsOrganizationAuditEvent',
        authorizedAs: 'settings:audit.events',
      },
      // A unit opened from the table is a drawer, its edit dialog stacked on it (docs/design/drawer.md).
      { name: 'settingsOrganizationUnit', authorizedAs: 'settings:org.units' },
      {
        name: 'settingsOrganizationUnitDrawerEdit',
        authorizedAs: 'settings:org.units',
      },
      // A person's profile drawer over the page (owner, 2026-11-24), as under Người dùng and Vai trò.
      { name: 'settingsOrganizationUser', authorizedAs: 'user:*' },
      // Accounting setup, one settings grant (.agents/rules/accounting.md).
      {
        name: 'accountingCompany',
        authorizedAs: 'settings:accounting.settings',
      },
      {
        name: 'accountingAccountsSettings',
        authorizedAs: 'settings:accounting.settings',
      },
      {
        name: 'accountingChartLoader',
        authorizedAs: 'settings:accounting.settings',
      },
      {
        name: 'accountingClosing',
        authorizedAs: 'settings:accounting.settings',
      },
      // Application change: System settings → Audit, one settings item per tab (docs/design/audit.md).
      { name: 'auditEvents', authorizedAs: 'settings:audit.events' },
      { name: 'auditEvent', authorizedAs: 'settings:audit.events' },
      { name: 'auditRetention', authorizedAs: 'settings:audit.retention' },
      // Application change: System settings → Document numbering, its dialogs need update (docs/design/numbering.md).
      { name: 'numberingSettings', authorizedAs: 'settings:numbering.series' },
      { name: 'numberingSeriesNew', authorizedAs: 'settings:numbering.series' },
      {
        name: 'numberingSeriesEdit',
        authorizedAs: 'settings:numbering.series',
      },
      {
        name: 'numberingSeriesNext',
        authorizedAs: 'settings:numbering.series',
      },
      // A pattern opened from its row is a drawer, with both dialogs stacked on it (docs/design/drawer.md).
      { name: 'numberingSeries', authorizedAs: 'settings:numbering.series' },
      {
        name: 'numberingSeriesDrawerEdit',
        authorizedAs: 'settings:numbering.series',
      },
      {
        name: 'numberingSeriesDrawerNext',
        authorizedAs: 'settings:numbering.series',
      },
      // Application change: System settings → Quy trình, one action of settings:process per tab (approval.md).
      { name: 'processDefinitions', authorizedAs: 'settings:process' },
      { name: 'processDefinition', authorizedAs: 'settings:process' },
      { name: 'processParameters', authorizedAs: 'settings:process' },
      { name: 'processFlows', authorizedAs: 'settings:process' },
      { name: 'processFlowNew', authorizedAs: 'settings:process' },
      { name: 'processFlow', authorizedAs: 'settings:process' },
      { name: 'processDelegations', authorizedAs: 'settings:process' },
      { name: 'processRuns', authorizedAs: 'settings:process' },
      { name: 'processRun', authorizedAs: 'settings:process' },
      // Application change: System settings › Thông báo (docs/design/notification-settings.md); the history keeps the
      // plugin's log page grant, the old template address forwards to the matrix.
      {
        name: 'notificationTypes',
        authorizedAs: 'settings:notification.settings',
      },
      {
        name: 'notificationType',
        authorizedAs: 'settings:notification.settings',
      },
      {
        name: 'notificationChannels',
        authorizedAs: 'settings:notification.settings',
      },
      { name: 'notificationHistory', authorizedAs: 'notification.logs' },
      { name: 'notificationLog', authorizedAs: 'notification.logs' },
      {
        name: 'notificationLegacy',
        authorizedAs: 'settings:notification.settings',
      },
      {
        name: 'notificationLegacyTemplate',
        authorizedAs: 'settings:notification.settings',
      },
      // Phase 12: System settings → Nhập và xuất Excel, everyone's history and the row limit.
      { name: 'excelAdminHistory', authorizedAs: 'settings:erp.excel' },
      { name: 'excelAdminTask', authorizedAs: 'settings:erp.excel' },
      { name: 'excelAdminSettings', authorizedAs: 'settings:erp.excel' },
      { name: 'printTemplates', authorizedAs: 'settings:erp.print' },
      { name: 'printTemplate', authorizedAs: 'settings:erp.print' },
      { name: 'printTags', authorizedAs: 'settings:erp.print' },
      { name: 'printSettings', authorizedAs: 'settings:erp.print' },
      { name: 'printLog', authorizedAs: 'settings:audit.events' },
      // System settings → Việc nền, the Redis jobs backend (docs/design/redis-plugins.md).
      { name: 'backgroundJobs', authorizedAs: 'settings:jobs.backend' },
      { name: 'backgroundJobsFailed', authorizedAs: 'settings:jobs.backend' },
      { name: 'databaseExplorer', authorizedAs: 'database-explorer' },
    ]);
  });

  it('does not declare the sign-up page while self-registration is off', () => {
    // docs/design/platform.md: administrators create accounts.
    expect(pagePaths(resolveRoutes().routes)).not.toContain('/register');
  });

  it('includes database browsing and supports business settings registration', async () => {
    // The built-in database browser joins the settings home without enabling business administration.
    expect(
      pagePaths(resolveRoutes().routes).filter((path) =>
        path.startsWith('/settings'),
      ),
    ).toEqual([
      '/settings',
      '/settings/users',
      '/settings/users/create',
      '/settings/users/invitations',
      '/settings/users/:userId',
      '/settings/users/:userId/edit',
      '/settings/permissions',
      '/settings/permissions/roles/new',
      '/settings/permissions/users/:userId',
      '/settings/permissions/log/:eventId',
      '/settings/organization',
      '/settings/organization/units/new',
      '/settings/organization/units/edit/:unitId',
      '/settings/organization/log/:eventId',
      '/settings/organization/units/:unitId',
      '/settings/organization/units/:unitId/edit',
      '/settings/organization/users/:userId',
      '/settings/accounting/company',
      '/settings/accounting/settings',
      '/settings/accounting/chart',
      '/settings/accounting/closing',
      '/settings/audit/events',
      '/settings/audit/events/:eventId',
      '/settings/audit/retention',
      '/settings/numbering',
      '/settings/numbering/new',
      '/settings/numbering/edit/:seriesId',
      '/settings/numbering/next/:seriesId',
      '/settings/numbering/:seriesId',
      '/settings/numbering/:seriesId/edit',
      '/settings/numbering/:seriesId/next',
      '/settings/process/definitions',
      '/settings/process/definitions/:type',
      '/settings/process/definitions/:type/parameters',
      '/settings/process/flows',
      '/settings/process/flows/new',
      '/settings/process/flows/:flowId',
      '/settings/process/delegations',
      '/settings/process/runs',
      '/settings/process/runs/:type/:recordId',
      '/settings/notifications/types',
      '/settings/notifications/types/:scenarioId',
      '/settings/notifications/channels',
      '/settings/notifications/history',
      '/settings/notifications/history/:logId',
      '/settings/notifications/templates',
      '/settings/notifications/templates/:templateId',
      '/settings/excel',
      '/settings/excel/tasks/:taskId',
      '/settings/excel/settings',
      '/settings/print/templates',
      '/settings/print/templates/:templateId',
      '/settings/print/tags',
      '/settings/print/settings',
      '/settings/print/log',
      '/settings/background-jobs',
      '/settings/background-jobs/failed',
      '/settings/database-explorer',
    ]);
    const built = resolveAppClientContributions([
      {
        packageName: '@nocobase/app-template-default',
        routes: applicationRoutes,
        source: 'application',
      },
    ]);
    expect(pageAuthorizations(built.routes)).toEqual([
      { name: 'home', authorizedAs: null },
      { name: 'inbox', authorizedAs: null },
      { name: 'pushDevices', authorizedAs: null },
      { name: 'search', authorizedAs: null },
      // Phase 11: the record address notices carry; it forwards to the type's record page.
      { name: 'recordForward', authorizedAs: null },
      // The Sales and Stock modules and their catalogs (docs/design/catalogs.md). A module's home shows only what the
      // viewer reads; each list opens with view on its catalog, which its add form and record drawer inherit.
      { name: 'sales', authorizedAs: null },
      ...catalogPages('salesInvoices', 'salesInvoice'),
      ...catalogPages('salesItems', 'item'),
      ...catalogPages('salesItemGroups', 'itemGroup'),
      ...catalogPages('salesPriceLists', 'priceList'),
      ...catalogPages('salesCustomers', 'customer'),
      ...catalogPages('salesCustomerGroups', 'customerGroup'),
      ...catalogPages('salesTerritories', 'territory'),
      { name: 'stock', authorizedAs: null },
      ...catalogPages('stockItems', 'item'),
      ...catalogPages('stockItemGroups', 'itemGroup'),
      ...catalogPages('stockWarehouses', 'warehouse'),
      ...catalogPages('stockUoms', 'uom'),
      // The Accounting module (docs/design/accounting-ui.md): documents and catalogs open for whoever may view the
      // record; the setup screens and reports each have one settings grant.
      { name: 'accounting', authorizedAs: null },
      ...catalogPages('accountingJournalEntries', 'journalEntry'),
      ...catalogPages('accountingPaymentEntries', 'paymentEntry'),
      {
        name: 'accountingReconciliation',
        authorizedAs: 'settings:accounting.reconciliation',
      },
      {
        name: 'accountingOpeningInvoices',
        authorizedAs: 'settings:accounting.openingInvoices',
      },
      {
        name: 'accountingOpeningInvoicesSalesInvoice',
        authorizedAs: 'settings:accounting.openingInvoices',
      },
      {
        name: 'accountingOpeningInvoicesPurchaseInvoice',
        authorizedAs: 'settings:accounting.openingInvoices',
      },
      ...catalogPages('accountingPeriodClosings', 'periodClosingVoucher'),
      {
        name: 'accountingGeneralLedger',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingGeneralLedgerSalesInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingGeneralLedgerPurchaseInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingGeneralLedgerJournalEntry',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingTrialBalance',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingReceivable',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingReceivableSalesInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingReceivablePurchaseInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingReceivableJournalEntry',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingPayable',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingPayableSalesInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingPayablePurchaseInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingAgingPayableJournalEntry',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingPartyLedger',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingPartyLedgerSalesInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingPartyLedgerPurchaseInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingPartyLedgerJournalEntry',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingTaxStatement',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingTaxStatementSalesInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingTaxStatementPurchaseInvoice',
        authorizedAs: 'settings:accounting.reports',
      },
      {
        name: 'accountingTaxStatementJournalEntry',
        authorizedAs: 'settings:accounting.reports',
      },
      ...catalogPages('accountingAccounts', 'account'),
      ...catalogPages('accountingCostCenters', 'costCenter'),
      ...catalogPages('accountingFiscalYears', 'fiscalYear'),
      ...catalogPages('accountingAccountingPeriods', 'accountingPeriod'),
      ...catalogPages(
        'accountingPaymentTermsTemplates',
        'paymentTermsTemplate',
      ),
      ...catalogPages('accountingPaymentTerms', 'paymentTerm'),
      ...catalogPages('accountingBanks', 'bank'),
      ...catalogPages('accountingBankAccounts', 'bankAccount'),
      ...catalogPages('accountingModeOfPayments', 'modeOfPayment'),
      ...catalogPages(
        'accountingSalesTaxTemplates',
        'salesTaxesAndChargesTemplate',
      ),
      ...catalogPages(
        'accountingPurchaseTaxTemplates',
        'purchaseTaxesAndChargesTemplate',
      ),
      ...catalogPages('accountingItemTaxTemplates', 'itemTaxTemplate'),
      // Purchasing module: the purchase invoice, suppliers and their groups.
      { name: 'purchasing', authorizedAs: null },
      ...catalogPages('purchaseInvoices', 'purchaseInvoice'),
      ...catalogPages('purchasingSuppliers', 'supplier'),
      ...catalogPages('purchasingSupplierGroups', 'supplierGroup'),
      // Phase 12: the person's own Excel history, its task drawer and the import page; the server answers only the
      // caller's own tasks and checks the type's import action (.agents/rules/import-export.md).
      { name: 'excel', authorizedAs: null },
      { name: 'excelTask', authorizedAs: null },
      { name: 'excelImport', authorizedAs: null },
      { name: 'settingsHome', authorizedAs: null },
      ...USERS_AND_ROLES,
      // Application change: System settings → Organisation (docs/design/organization.md).
      { name: 'settingsOrganization', authorizedAs: 'settings:org.units' },
      // Its add and edit dialogs are child routes that need update on the same settings item.
      {
        name: 'settingsOrganizationUnitNew',
        authorizedAs: 'settings:org.units',
      },
      {
        name: 'settingsOrganizationUnitEdit',
        authorizedAs: 'settings:org.units',
      },
      // A line of a unit's Nhật ký opens the audit trail's detail drawer over the page, on the audit grant.
      {
        name: 'settingsOrganizationAuditEvent',
        authorizedAs: 'settings:audit.events',
      },
      // A unit opened from the table is a drawer, its edit dialog stacked on it (docs/design/drawer.md).
      { name: 'settingsOrganizationUnit', authorizedAs: 'settings:org.units' },
      {
        name: 'settingsOrganizationUnitDrawerEdit',
        authorizedAs: 'settings:org.units',
      },
      // A person's profile drawer over the page (owner, 2026-11-24), as under Người dùng and Vai trò.
      { name: 'settingsOrganizationUser', authorizedAs: 'user:*' },
      // Accounting setup, one settings grant (.agents/rules/accounting.md).
      {
        name: 'accountingCompany',
        authorizedAs: 'settings:accounting.settings',
      },
      {
        name: 'accountingAccountsSettings',
        authorizedAs: 'settings:accounting.settings',
      },
      {
        name: 'accountingChartLoader',
        authorizedAs: 'settings:accounting.settings',
      },
      {
        name: 'accountingClosing',
        authorizedAs: 'settings:accounting.settings',
      },
      // Application change: System settings → Audit, one settings item per tab (docs/design/audit.md).
      { name: 'auditEvents', authorizedAs: 'settings:audit.events' },
      { name: 'auditEvent', authorizedAs: 'settings:audit.events' },
      { name: 'auditRetention', authorizedAs: 'settings:audit.retention' },
      // Application change: System settings → Document numbering, its dialogs need update (docs/design/numbering.md).
      { name: 'numberingSettings', authorizedAs: 'settings:numbering.series' },
      { name: 'numberingSeriesNew', authorizedAs: 'settings:numbering.series' },
      {
        name: 'numberingSeriesEdit',
        authorizedAs: 'settings:numbering.series',
      },
      {
        name: 'numberingSeriesNext',
        authorizedAs: 'settings:numbering.series',
      },
      // A pattern opened from its row is a drawer, with both dialogs stacked on it (docs/design/drawer.md).
      { name: 'numberingSeries', authorizedAs: 'settings:numbering.series' },
      {
        name: 'numberingSeriesDrawerEdit',
        authorizedAs: 'settings:numbering.series',
      },
      {
        name: 'numberingSeriesDrawerNext',
        authorizedAs: 'settings:numbering.series',
      },
      // Application change: System settings → Quy trình, one action of settings:process per tab (approval.md).
      { name: 'processDefinitions', authorizedAs: 'settings:process' },
      { name: 'processDefinition', authorizedAs: 'settings:process' },
      { name: 'processParameters', authorizedAs: 'settings:process' },
      { name: 'processFlows', authorizedAs: 'settings:process' },
      { name: 'processFlowNew', authorizedAs: 'settings:process' },
      { name: 'processFlow', authorizedAs: 'settings:process' },
      { name: 'processDelegations', authorizedAs: 'settings:process' },
      { name: 'processRuns', authorizedAs: 'settings:process' },
      { name: 'processRun', authorizedAs: 'settings:process' },
      // Application change: System settings › Thông báo (docs/design/notification-settings.md); the history keeps the
      // plugin's log page grant, the old template address forwards to the matrix.
      {
        name: 'notificationTypes',
        authorizedAs: 'settings:notification.settings',
      },
      {
        name: 'notificationType',
        authorizedAs: 'settings:notification.settings',
      },
      {
        name: 'notificationChannels',
        authorizedAs: 'settings:notification.settings',
      },
      { name: 'notificationHistory', authorizedAs: 'notification.logs' },
      { name: 'notificationLog', authorizedAs: 'notification.logs' },
      {
        name: 'notificationLegacy',
        authorizedAs: 'settings:notification.settings',
      },
      {
        name: 'notificationLegacyTemplate',
        authorizedAs: 'settings:notification.settings',
      },
      // Phase 12: System settings → Nhập và xuất Excel, everyone's history and the row limit.
      { name: 'excelAdminHistory', authorizedAs: 'settings:erp.excel' },
      { name: 'excelAdminTask', authorizedAs: 'settings:erp.excel' },
      { name: 'excelAdminSettings', authorizedAs: 'settings:erp.excel' },
      { name: 'printTemplates', authorizedAs: 'settings:erp.print' },
      { name: 'printTemplate', authorizedAs: 'settings:erp.print' },
      { name: 'printTags', authorizedAs: 'settings:erp.print' },
      { name: 'printSettings', authorizedAs: 'settings:erp.print' },
      { name: 'printLog', authorizedAs: 'settings:audit.events' },
      // System settings → Việc nền, the Redis jobs backend (docs/design/redis-plugins.md).
      { name: 'backgroundJobs', authorizedAs: 'settings:jobs.backend' },
      { name: 'backgroundJobsFailed', authorizedAs: 'settings:jobs.backend' },
      { name: 'databaseExplorer', authorizedAs: 'database-explorer' },
    ]);
    for (const loader of componentLoadersIn(built.routes))
      await expect(loader()).resolves.toMatchObject({
        default: expect.any(Function),
      });
  });

  it('keeps the inbox out of the application navigation', () => {
    // The inbox is reached from the header's inbox button, so it deliberately declares no menu entry.
    expect(
      applicationRoutes[0].routes.find((route) => route.name === 'inbox'),
    ).not.toHaveProperty('navigation');
  });
});

/** Users and Permission management, registered by this application (client/routes.ts). */
const USERS_AND_ROLES = [
  { name: 'settingsUsers', authorizedAs: 'user:*' },
  { name: 'settingsUserCreate', authorizedAs: 'user:*' },
  { name: 'settingsUserInvitations', authorizedAs: 'user:*' },
  { name: 'settingsUser', authorizedAs: 'user:*' },
  { name: 'settingsUserEdit', authorizedAs: 'user:*' },
  {
    name: 'settingsPermissions',
    authorizedAs: 'settings:authorization.permission-sets',
  },
  {
    name: 'settingsRoleNew',
    authorizedAs: 'settings:authorization.permission-sets',
  },
  { name: 'settingsPermissionUser', authorizedAs: 'user:*' },
  // A Nhật ký line's "Chi tiết thao tác" over Vai trò needs the audit's grant.
  {
    name: 'settingsPermissionAuditEvent',
    authorizedAs: 'settings:audit.events',
  },
];

/** This application's own contribution, registered the way the client runtime registers it. */
function resolveRoutes() {
  return resolveAppClientContributions([
    {
      packageName: '@nocobase/app-template-default',
      routes: applicationRoutes,
      source: 'application',
    },
  ]);
}

/**
 * The paths of the pages a route tree registers. A menu group names no component, so it carries no path of its own
 * and inherits its parent's — filtering on `componentLoader` is what keeps that inherited path out of the list.
 */
function pagePaths(routes: readonly AppClientRegisteredRoute[]): string[] {
  return routes.flatMap((route) => [
    ...(route.componentLoader ? [route.path] : []),
    ...pagePaths(route.children ?? []),
  ]);
}

/** Every page loader in a tree, at any depth. */
function componentLoadersIn(
  routes: readonly AppClientRegisteredRoute[],
): AppClientRouteComponentLoader[] {
  return routes.flatMap((route) => [
    ...(route.componentLoader ? [route.componentLoader] : []),
    ...componentLoadersIn(route.children ?? []),
  ]);
}

/** Page authorization comes directly from the registered tree. */
function pageAuthorizations(
  routes: readonly AppClientRegisteredRoute[],
): { name: string; authorizedAs: string | null }[] {
  return routes.flatMap((route) => [
    ...(route.componentLoader && route.auth === 'required'
      ? [
          {
            name: route.name,
            authorizedAs:
              route.authz === 'skip'
                ? null
                : route.authz === 'unrestricted'
                  ? 'unrestricted'
                  : route.authz.resource.type === 'page'
                    ? route.authz.resource.id
                    : `${route.authz.resource.type}:${route.authz.resource.id}`,
          },
        ]
      : []),
    ...pageAuthorizations(route.children ?? []),
  ]);
}
