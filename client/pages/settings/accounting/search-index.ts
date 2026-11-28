import { useTranslation } from '@nocobase/i18n/client';
import { FileSpreadsheet, LockKeyhole } from 'lucide-react';
import { useMemo } from 'react';

import {
  registerSettingsIndex,
  type SettingSearchEntry,
  type Translate,
} from '#components/settings-form';

import { explanationOf } from './explain.js';
import { COMPANY_GROUPS, SETTINGS_GROUPS, type FieldGroup } from './fields.js';
import {
  keyExists,
  companyHint,
  companyLabel,
  settingsHint,
  settingsLabel,
} from './row-text.js';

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

/**
 * The catalogue of what the settings search finds (docs/design/accounting-ui.md, "Tìm cài đặt"): one entry for each row
 * of the Công ty and Thiết lập tabs, the chart template of the Sơ đồ tab and the two rows of Khoá sổ. The id of an entry
 * is the row's name, which the row carries as `data-setting-id` and the address as `#<id>`. The same list serves the
 * page's search box and the "Cài đặt" group of Ctrl K.
 */
export function buildAccountingIndex(
  t: Translate,
  exists: (key: string) => boolean,
): SettingSearchEntry[] {
  const keywords = (id: string): string | undefined =>
    exists(`accounting.search.keywords.${id}`)
      ? t(`accounting.search.keywords.${id}`)
      : undefined;
  const explain = (id: string): string | undefined => {
    const text = explanationOf(t, exists, id);
    return text ? `${text.use} ${text.change} ${text.example}` : undefined;
  };
  const fromGroups = (
    tab: TabName,
    groups: readonly FieldGroup[],
    title: (group: FieldGroup) => string,
    label: (id: string) => string,
    hint: (id: string) => string,
  ): SettingSearchEntry[] =>
    groups.flatMap((group) =>
      group.rows.map((id): SettingSearchEntry => {
        const words = keywords(id);
        const why = explain(id);
        return {
          id,
          tab,
          tabLabel: t(`accounting.search.tabs.${tab}`),
          groupId: group.id,
          groupTitle: title(group),
          tone: group.tone,
          icon: group.icon,
          label: label(id),
          hint: hint(id),
          ...(words ? { keywords: words } : {}),
          ...(why ? { explain: why } : {}),
        };
      }),
    );
  const closingLabel = t('accounting.search.tabs.accountingClosing');
  const closing = (id: string): SettingSearchEntry => ({
    id,
    tab: 'accountingClosing',
    tabLabel: closingLabel,
    groupId: 'closing',
    groupTitle: t('accounting.search.groups.closing'),
    tone: 'violet',
    icon: LockKeyhole,
    label: t(`accounting.company.fields.${id}`),
    ...(keywords(id) ? { keywords: keywords(id)! } : {}),
  });
  return [
    ...fromGroups(
      'accountingCompany',
      COMPANY_GROUPS,
      (group) => t(`accounting.company.groups.${group.id}.title`),
      (id) => companyLabel(t, exists, id),
      (id) => companyHint(t, id),
    ),
    ...fromGroups(
      'accountingAccountsSettings',
      SETTINGS_GROUPS,
      (group) => t(`accounting.settings.groups.${group.id}`),
      (id) => settingsLabel(t, exists, id),
      (id) => settingsHint(t, id),
    ),
    {
      id: 'chartTemplate',
      tab: 'accountingChartLoader',
      tabLabel: t('accounting.search.tabs.accountingChartLoader'),
      groupId: 'chart',
      groupTitle: t('accounting.search.groups.chart'),
      tone: 'green',
      icon: FileSpreadsheet,
      label: t('accounting.search.chartTemplate'),
      hint: t('accounting.search.chartTemplateHint'),
      ...(keywords('chartTemplate')
        ? { keywords: keywords('chartTemplate')! }
        : {}),
    },
    closing('accountsFrozenTillDate'),
    closing('roleAllowedForFrozenEntries'),
  ];
}

/** Makes the catalogue known to Ctrl K; the module's routes call this at start-up. */
export function registerAccountingSettingsIndex(): void {
  registerSettingsIndex({
    id: 'accounting',
    build: buildAccountingIndex,
    pathOf: (entry) => tabPath(entry.tab),
  });
}

export function useAccountingSearchIndex(): readonly SettingSearchEntry[] {
  const { t } = useTranslation();
  return useMemo(() => buildAccountingIndex(t, keyExists(t)), [t]);
}
