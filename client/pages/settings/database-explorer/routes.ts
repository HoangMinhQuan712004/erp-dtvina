import {
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
} from '@nocobase/app-client/plugins';
import { DATABASE_EXPLORER_ACCESS } from '@nocobase/app-plugin-database-explorer/client';
import { Database } from 'lucide-react';

import { withTone } from '#lib/module-tone';

export default defineSystemSettingsRoutes([
  {
    parent: SYSTEM_SETTINGS_CATEGORIES.other,
    name: 'databaseExplorer',
    path: '/database-explorer',
    auth: 'required',
    authz: DATABASE_EXPLORER_ACCESS,
    // Module tone (docs/design/visual-language.md).
    navigation: withTone({
      title: 'databaseExplorer.title',
      description: 'databaseExplorer.description',
      icon: Database,
      order: 10,
      tone: 'cyan',
    }),
    breadcrumb: { title: 'databaseExplorer.title' },
    componentLoader: () => import('./index.js'),
  },
]);
