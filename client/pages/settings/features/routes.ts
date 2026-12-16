import {
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';
import { Blocks } from 'lucide-react';

import { withTone } from '#lib/module-tone';

/**
 * System settings → Phân hệ và tính năng (docs/design/tat-phan-he.md; .agents/rules/features.md): switches the parts of
 * the application off and on. No switch can remove this page.
 */
const featuresRoutes: AppClientRouteContribution = defineSystemSettingsRoutes([
  {
    parent: SYSTEM_SETTINGS_CATEGORIES.account,
    name: 'settingsFeatures',
    path: '/features',
    auth: 'required',
    authz: {
      resource: { type: 'settings', id: 'erp.features' },
      action: 'read',
    },
    navigation: withTone({
      title: 'features.page.title',
      description: 'features.page.description',
      icon: Blocks,
      tone: 'blue',
    }),
    breadcrumb: { title: 'features.page.title' },
    componentLoader: () => import('./page.js'),
  },
]);

export default featuresRoutes;
