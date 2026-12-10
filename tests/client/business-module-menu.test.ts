// Owner's review of 2026-11-27: Kế toán and Mua hàng drew their groups as collapsible sub-menus with arrows while Kho and
// Bán hàng drew them as headed sections, because a hand-written list of business modules had only two. The list is now
// read from `CATALOG_MODULES`, so a module added there cannot be forgotten; and a catalog still `pending` stays out of the
// menu while the three accounting catalogs of B2 are in it (.agents/rules/components.md, "Menu phân hệ nghiệp vụ").
import { describe, expect, it } from 'vitest';

import { BUSINESS_MODULES } from '../../client/lib/navigation-transform.js';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import {
  CATALOG_MODULES,
  CATALOG_PLACES,
} from '../../client/pages/catalogs/modules.js';
import catalogModuleRoutes from '../../client/pages/catalogs/routes.js';

describe('business module menus', () => {
  it('every catalog module is drawn with headed sections', () => {
    for (const module of CATALOG_MODULES)
      expect(BUSINESS_MODULES).toContain(module.key);
    expect(BUSINESS_MODULES).toEqual(
      expect.arrayContaining(['sales', 'stock', 'accounting', 'purchasing']),
    );
  });

  it('has the chart of accounts, cost centers and fiscal years in the accounting menu', () => {
    for (const key of ['account', 'costCenter', 'fiscalYear'] as const) {
      expect(CATALOG_CONFIGS[key]).toBeDefined();
      expect(CATALOG_CONFIGS[key]?.pending).toBeUndefined();
      expect(
        CATALOG_PLACES.some(
          (place) => place.key === key && place.module === 'accounting',
        ),
      ).toBe(true);
    }
  });

  it('builds a route for each catalog that can be entered, the tax group included', () => {
    const names: string[] = [];
    const walk = (routes: readonly { name?: string; children?: unknown }[]) => {
      for (const route of routes) {
        if (route.name) names.push(route.name);
        walk((route.children as typeof routes | undefined) ?? []);
      }
    };
    walk(catalogModuleRoutes.routes as never);
    expect(names).toContain('accountingAccounts');
    // U2's line editor made the payment terms template, the modes of payment and the tax templates enterable.
    expect(names).toContain('accountingSalesTaxTemplates');
    expect(names).toContain('accountingModeOfPayments');
  });

  // docs/design/accounting-ui.md, "Làm lại 4", "Thanh bên": Chứng từ, Báo cáo (if any) and Danh mục per module with
  // documents; Kho (catalogs only) is a flat list with no heading; no heading ever holds a single entry besides Chứng từ.
  it('groups a module as Chứng từ, Báo cáo and Danh mục, and leaves Kho flat', () => {
    type Node = { name?: string; children?: Node[]; componentLoader?: unknown };
    const modules = catalogModuleRoutes.routes as unknown as Node[];
    const childrenOf = (key: string) =>
      modules.find((route) => route.name === key)?.children ?? [];
    const groupNames = (key: string) =>
      childrenOf(key)
        .filter((child) => !child.componentLoader)
        .map((child) => child.name);
    expect(groupNames('accounting')).toEqual([
      'accountingDocuments',
      'accountingBankWork',
      'accountingTools',
      'accountingAutomation',
      'accountingBudgeting',
      'accountingFixedAssets',
      'accountingBookReports',
      'accountingPartyReports',
      'accountingTaxReports',
      'accountingFinancialReports',
      'accountingTt99Reports',
      'accountingTt99InterimReports',
      'accountingTt133Reports',
      'accountingAnalysisReports',
      'accountingAssetReports',
      'accountingCatalogs',
    ]);
    expect(groupNames('sales')).toEqual(['salesDocuments', 'salesCatalogs']);
    expect(groupNames('purchasing')).toEqual([
      'purchasingDocuments',
      'purchasingCatalogs',
    ]);
    expect(groupNames('stock')).toEqual([]);
    expect(childrenOf('stock').length).toBeGreaterThanOrEqual(4);
    for (const key of ['accounting', 'sales', 'purchasing']) {
      const catalogs = childrenOf(key).find(
        (child) => child.name === `${key}Catalogs`,
      );
      expect(catalogs?.children?.length).toBeGreaterThan(1);
    }
    expect(
      childrenOf('accounting').find((c) => c.name === 'accountingCatalogs')
        ?.children?.length,
    ).toBeGreaterThanOrEqual(8);
  });
});
