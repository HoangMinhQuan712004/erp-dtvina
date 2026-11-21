import type { RedisConcurrencyConnection } from './redis/connection.js';

// Types `connection` for `adapter: redis` entries in AppConcurrencyConfig and ResolvedConcurrencyConfig.
declare module '@nocobase/app-plugin-concurrency/server' {
  interface ConcurrencyAdapterConnections {
    redis: RedisConcurrencyConnection;
  }
}

export type { RedisConcurrencyConnection };
