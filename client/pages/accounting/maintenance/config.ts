import { ClipboardCheck } from 'lucide-react';

import type { ScreenStatic } from '../doc-screen/routes.js';
import { LOG_KEY, LOG_PATH } from './model.js';

export const LOG_STATIC: ScreenStatic = {
  key: LOG_KEY,
  icon: ClipboardCheck,
  path: LOG_PATH,
  routeName: 'accountingMaintenanceLogs',
  titleKey: 'accounting.assetMaintenanceLog.title',
  text: {
    new: 'accounting.assetMaintenanceLogScreen.new',
    newTitle: 'accounting.assetMaintenanceLogScreen.newTitle',
    created: 'accounting.assetMaintenanceLogScreen.created',
    createFailed: 'accounting.assetMaintenanceLogScreen.createFailed',
    infoTab: 'accounting.assetMaintenanceLogScreen.infoTab',
  },
};
