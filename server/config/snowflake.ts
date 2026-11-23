import {
  defineAppConfig,
  envInteger,
  type AppConfigFactory,
} from '@nocobase/app-server/config';
import type { SnowflakeIdGeneratorConfig } from '@nocobase/snowflake';
import {
  SNOWFLAKE_EPOCH_SECONDS,
  SNOWFLAKE_MAX_WORKER_ID,
} from '@nocobase/snowflake';

const snowflake: AppConfigFactory<SnowflakeIdGeneratorConfig> = defineAppConfig(
  {
    defaults: { workerId: 0, epoch: SNOWFLAKE_EPOCH_SECONDS },
    env: {
      // `@nocobase/snowflake` keeps 5 bits for the worker, so 0 to 31; `envInteger` takes no bounds, and the generator
      // itself refuses a value outside them when it is created.
      SNOWFLAKE_WORKER_ID: envInteger('workerId', {
        description: `A worker ID unique to each concurrently running instance, 0 to ${SNOWFLAKE_MAX_WORKER_ID}.`,
      }),
    },
  },
);

export default snowflake;
