import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { JobsRedisInspector } from './inspector.js';

/** The read-only view of the Redis jobs backends that an application's administration route uses. */
export const jobsRedisInspectorToken: ServiceToken<JobsRedisInspector> =
  createServiceToken<JobsRedisInspector>(
    '@erp2/app-plugin-jobs-redis/inspector',
  );
