import { HeartPulse } from 'lucide-react';
import {
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

import { withTone } from '#lib/module-tone';

/**
 * System settings → Tình trạng hệ thống (docs/design/cai-dat-gon.md, mục 5; .agents/rules/system-status.md): whether
 * backups, email, background work, file storage, AI and the disk are working. Read with the permission of Việc nền.
 */
const systemStatusRoutes: AppClientRouteContribution =
  defineSystemSettingsRoutes([
    {
      parent: SYSTEM_SETTINGS_CATEGORIES.other,
      name: 'systemStatus',
      path: '/system-status',
      auth: 'required',
      authz: {
        resource: { type: 'settings', id: 'jobs.backend' },
        action: 'read',
      },
      navigation: withTone({
        title: 'systemStatus.title',
        description: 'systemStatus.description',
        icon: HeartPulse,
        tone: 'green',
      }),
      breadcrumb: { title: 'systemStatus.title' },
      componentLoader: () => import('./index.js'),
    },
  ]);

export default systemStatusRoutes;
