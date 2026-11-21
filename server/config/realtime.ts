import { defineRealtimeRedisConfig } from '@erp2/app-plugin-realtime-redis/config';

// The host's realtime section plus the Redis broker's validation and REALTIME_REDIS_PASSWORD
// (@erp2/app-plugin-realtime-redis); config.yml selects realtime.broker.adapter: redis.
export default defineRealtimeRedisConfig();
