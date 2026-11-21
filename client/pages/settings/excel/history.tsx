import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Outlet } from 'react-router';

import { ExcelHistory } from '../../excel/history.js';
import { SettingsModulePage } from '../settings-module-page.js';

/**
 * System settings → Nhập và xuất Excel → Lịch sử: everyone's exports and imports (`GET /api/excel/tasks?scope=all`,
 * settings item `erp.excel` › read). A row opens the same drawer as the personal page; its undo needs `erp.excel` ›
 * undo, which the server checks.
 */
export default function ExcelAdminHistory(): ReactElement {
  const { t } = useTranslation();
  return (
    <SettingsModulePage
      title={t('excel.admin.title')}
      description={t('excel.admin.historyDescription')}
    >
      <ExcelHistory scope='all' />
      <Outlet />
    </SettingsModulePage>
  );
}
