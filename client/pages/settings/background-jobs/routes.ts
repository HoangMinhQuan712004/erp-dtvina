import { ServerCogIcon } from 'lucide-react';
import {
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

import { withTone } from '#lib/module-tone';

const READ = {
  resource: { type: 'settings', id: 'jobs.backend' },
  action: 'read',
} as const;

/**
 * System settings → Việc nền (docs/design/redis-plugins.md, "Trang Việc nền"): the queues, workers, schedules and
 * failed jobs of the Redis jobs backend, read from `/api/backgroundJobs` (settings item `jobs.backend`). The backend
 * on view is `?backend=` on the page; a queue's failed jobs are a drawer over it (`failed?backend=&queue=`), so Back
 * closes it and a link opens it. Retrying needs `jobs.backend` › retry, which the drawer checks and the server enforces.
 */
const backgroundJobsRoutes: AppClientRouteContribution =
  defineSystemSettingsRoutes([
    {
      parent: SYSTEM_SETTINGS_CATEGORIES.other,
      name: 'backgroundJobs',
      path: '/background-jobs',
      auth: 'required',
      authz: READ,
      // Module tone (docs/design/visual-language.md): violet, unused in System settings and apart from Excel's teal.
      navigation: withTone({
        title: 'backgroundJobs.title',
        description: 'backgroundJobs.description',
        icon: ServerCogIcon,
        tone: 'violet',
      }),
      breadcrumb: { title: 'backgroundJobs.title' },
      componentLoader: () => import('./index.js'),
      children: [
        {
          name: 'backgroundJobsFailed',
          path: 'failed',
          presentation: {
            kind: 'drawer',
            title: 'backgroundJobs.failed.title',
          },
          componentLoader: () => import('./failed-jobs.js'),
        },
      ],
    },
  ]);

export default backgroundJobsRoutes;
