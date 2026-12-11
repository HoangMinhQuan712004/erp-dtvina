import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { SettingsModulePage } from '../settings-module-page.js';

/** The tabs of Thiết lập kế toán (docs/design/cai-dat-gon.md, "Kế toán"). */
const TABS = [
  'accountingDefaultAccounts',
  'accountingAccountsSettings',
] as const;

/**
 * The frame of the two tabs of Thiết lập kế toán (docs/design/accounting-ui.md, "Khung trang"): the form layout of
 * `SettingsModulePage` with the module's own name and sentence at the head. ERPNext has no settings search box.
 */
export function AccountingSettingsPage({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <SettingsModulePage
      layout='form'
      title={t('moduleMap.entries.accountingSettings')}
      description={t('accounting.module.description')}
      moduleTabs={TABS}
    >
      {children}
    </SettingsModulePage>
  );
}
