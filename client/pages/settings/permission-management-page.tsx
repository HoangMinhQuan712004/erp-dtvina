import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from '@nocobase/i18n/client';

import { SettingsModulePage } from './settings-module-page.js';

/** Permission management. Default data scopes were removed with their plugin (docs/design/platform.md). */
export function PermissionManagementPage({
  tab,
  actions,
  children,
}: {
  tab: 'roles';
  actions?: ReactNode;
  children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <SettingsModulePage
      title={t('settings.permissionManagement')}
      description={t(tab === 'roles' ? 'settings.rolesDescription' : '')}
      actions={actions}
    >
      {children}
    </SettingsModulePage>
  );
}
