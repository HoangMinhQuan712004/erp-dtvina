import { useTranslation } from '@nocobase/i18n/client';
import {
  BookOpenText,
  Building2,
  Lock,
  Percent,
  SlidersHorizontal,
} from 'lucide-react';
import { useMemo } from 'react';

import type { SettingSearchEntry } from '#components/settings-form';

/** The tabs of Kế toán by route name and the path each opens at (the id of a setting is its `#hash`). */
export const ACCOUNTING_TABS = {
  accountingCompany: '/settings/accounting/company',
  accountingAccountsSettings: '/settings/accounting/settings',
  accountingChartLoader: '/settings/accounting/chart',
  accountingClosing: '/settings/accounting/closing',
} as const;

type TabName = keyof typeof ACCOUNTING_TABS;

/** The path of the tab a setting lives in. */
export const tabPath = (tab: string): string =>
  ACCOUNTING_TABS[tab as TabName] ?? ACCOUNTING_TABS.accountingCompany;

const COMPANY_FIELDS = [
  'companyName',
  'taxId',
  'defaultCurrency',
  'costCenter',
  'defaultReceivableAccount',
  'defaultPayableAccount',
  'creditLimit',
  'paymentTerms',
  'defaultIncomeAccount',
  'defaultExpenseAccount',
  'defaultDiscountAccount',
  'writeOffAccount',
  'bankChargesAccount',
  'roundOffAccount',
  'roundOffCostCenter',
  'roundOffForOpening',
  'defaultCashAccount',
  'defaultBankAccount',
  'bookAdvancePaymentsInSeparatePartyAccount',
  'defaultAdvanceReceivedAccount',
  'defaultAdvancePaidAccount',
  'reconcileOnAdvancePaymentDate',
  'reconciliationTakesEffectOn',
] as const;

/**
 * The catalogue of what the settings search finds. Until the Công ty and Thiết lập tabs are rebuilt on the settings rows
 * it is made of the names of their fields and the labels they already have; the id of an entry is the field's name, which
 * the row of that field carries as `data-setting-id`. The rebuilt tabs replace this with their own groups, hints and
 * synonyms (docs/design/accounting-ui.md, "Phiên C").
 */
export function useAccountingSearchIndex(): readonly SettingSearchEntry[] {
  const { t } = useTranslation();
  return useMemo(() => {
    const company = t('accounting.company.tab');
    const settings = t('accounting.settings.tab');
    const closing = t('accounting.closing.tab');
    const entries: SettingSearchEntry[] = [
      ...COMPANY_FIELDS.map((name): SettingSearchEntry => ({
        id: name,
        tab: 'accountingCompany',
        tabLabel: company,
        groupId: 'company',
        groupTitle: company,
        tone: name.endsWith('Account') ? 'green' : 'blue',
        icon: name.endsWith('Account') ? BookOpenText : Building2,
        label: t(`accounting.company.fields.${name}`),
      })),
      ...[
        'checkSupplierInvoiceUniqueness',
        'unlinkPaymentOnCancellationOfInvoice',
        'confirmBeforeResettingPostingDate',
        'enableDiscountsAndMargin',
        'previewMode',
        'addTaxesFromItemTaxTemplate',
        'addTaxesFromTaxesAndChargesTemplate',
        'roundRowWiseTax',
        'bookTaxDiscountLoss',
        'creditController',
        'enableOverdueBillingThreshold',
        'roleAllowedToBypassOverdueBilling',
        'showBalanceInCoa',
        'mergeSimilarAccountHeads',
        'ignoreIsOpeningCheckForReporting',
        'enableImmutableLedger',
        'defaultAgeingRange',
        'generalLedgerRemarksLength',
        'receivablePayableRemarksLength',
      ].map((name): SettingSearchEntry => ({
        id: name,
        tab: 'accountingAccountsSettings',
        tabLabel: settings,
        groupId: 'settings',
        groupTitle: settings,
        tone: 'violet',
        icon: name.startsWith('addTaxes') ? Percent : SlidersHorizontal,
        label: t(`accounting.settings.fields.${name}`),
      })),
      {
        id: 'accountsFrozenTillDate',
        tab: 'accountingClosing',
        tabLabel: closing,
        groupId: 'closing',
        groupTitle: closing,
        tone: 'violet',
        icon: Lock,
        label: t('accounting.company.fields.accountsFrozenTillDate'),
        keywords: t('accounting.closing.keywords'),
      },
      {
        id: 'roleAllowedForFrozenEntries',
        tab: 'accountingClosing',
        tabLabel: closing,
        groupId: 'closing',
        groupTitle: closing,
        tone: 'violet',
        icon: Lock,
        label: t('accounting.company.fields.roleAllowedForFrozenEntries'),
        keywords: t('accounting.closing.keywords'),
      },
    ];
    return entries;
  }, [t]);
}
