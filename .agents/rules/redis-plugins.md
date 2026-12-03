# Redis plugins

Application-owned Redis backends live in `packages/app-plugin-*-redis/`, each a Server-only plugin with its own section here; read only the section for the service you touch. The design and its reasons are in [docs/design/redis-plugins.md](../../docs/design/redis-plugins.md). Tests use their own key prefixes and delete only their own keys; never `FLUSHALL` or `FLUSHDB` a shared Redis.

The integration tests also run against a Redis with `requirepass` and TLS: the password comes from `QUEUE_REDIS_PASSWORD`, `REALTIME_REDIS_PASSWORD`, `CONCURRENCY_REDIS_PASSWORD`, and for jobs `JOBS_REDIS_URL` (`redis://:pw@host:port/db` or `rediss://`); `REDIS_TEST_TLS=1` (queue, realtime) and `CONCURRENCY_REDIS_TEST_TLS=1` turn TLS on, with a private CA in `NODE_EXTRA_CA_CERTS`. `storage/ui-workflow/redis-plugins/auth-tls/run.sh` runs all four against a disposable container. In the application every backend maps a password variable: `JOBS_REDIS_PASSWORD` and `JOBS_NOTIFICATIONS_REDIS_PASSWORD` (`server/config/jobs.ts`), `QUEUE_REDIS_PASSWORD` (`server/config/queue.ts`), `REALTIME_REDIS_PASSWORD` (`server/config/realtime.ts`, through `defineRealtimeRedisConfig`) and `CONCURRENCY_REDIS_PASSWORD` (`server/config/concurrency.ts`). The development `config.yml` selects `redis` for all four services (namespace `erp2-dev`). Sentinel and Cluster are not supported.

## One shared address: `REDIS_URL` (2026-12-03)

A Redis backend of any of the four services that declares no `connection` uses `REDIS_URL` from the process environment, `redis://[user]:password@host:port/db` (`rediss://` for TLS; a password with special characters is percent-encoded). A backend that does declare `connection` keeps it and never reads the variable, so the development `config.yml` (host `127.0.0.1`, port 6479) runs as before. The Docker setup (`deploy/config.example.yml`) declares only `adapter` and `namespace` per backend and puts the address in `.env`; moving Redis to another machine is one new `REDIS_URL`.

- The parsing lives in each plugin (`config/redis-url.ts` in queue and realtime, `server/redis/redis-url.ts` in concurrency; the packages cannot import one another, so the file is the same copy) and for jobs in `resolveRedisJobsConfig` (it reuses the `connection.url` form). An invalid URL fails startup with a message that never repeats the URL.
- The per-backend password variables (`JOBS_REDIS_PASSWORD`, `QUEUE_REDIS_PASSWORD`, …) create a partial `connection` and so switch `REDIS_URL` off for that backend: do not set them together with `REDIS_URL`.
- `server/config/app.ts` maps `REDIS_URL` to `app.redisUrl` only so `pnpm nocobase config env` lists it as a secret; nothing reads that stored value. Test: `tests/server/redis-url.test.ts`.

## Concurrency (`@erp2/app-plugin-concurrency-redis`)

- It adds the `redis` adapter to the original `concurrencyServiceToken` service and declares no Token of its own. It must stay registered in `server/plugins.ts` after `@nocobase/app-plugin-concurrency/server`, because its Provider registers the adapter during `register`. Registration alone selects nothing; config still decides.
- Enable it by adding this to `config.yml` (or setting `CONCURRENCY_DEFAULT=redis` with the entry present), then restart every process. All processes of one application must use the same server, `db` and `namespace`:

  ```yaml
  concurrency:
    default: redis
    backends:
      memory:
        adapter: mutex
      redis:
        adapter: redis
        ttl: 30000
        connection:
          host: 127.0.0.1
          port: 6379
  ```

- Keep a password out of `config.yml`: in `server/config/concurrency.ts`, `defineConcurrencyConfig({ env: { CONCURRENCY_REDIS_PASSWORD: envString('backends.redis.connection.password') } })` (path relative to the section; `envString` from `@nocobase/app-server/config`).
- Redis must run with `maxmemory-policy noeviction` and AOF. A selected Redis that is unreachable stops startup; there is no fallback to local locks.
- Do not move a database invariant onto this lock. Numbering counters and work-item claims stay database row locks (`server/numbering/service.ts`, `server/assignment/service.ts`); nothing in the application calls `concurrencyServiceToken` today. Use the lock for work outside one transaction, and pair it with a transaction, unique constraint or idempotency key when running twice would be harmful: a lease can be lost if renewals miss a whole TTL (`lease-lost` in the `concurrency` log).
- Checks: `pnpm --filter @erp2/app-plugin-concurrency-redis exec vitest run --maxWorkers=1` (needs Redis; `CONCURRENCY_REDIS_TEST_HOST`/`_PORT`), `CONCURRENCY_REDIS_TEST=1 pnpm exec vitest run tests/server/concurrency-redis.test.ts --project node`, and `pnpm exec vitest run --config tests/fixtures/concurrency-redis/vitest.config.ts --maxWorkers=1` (numbering and assignment suites on Redis). Without `CONCURRENCY_REDIS_TEST=1` the app test reports as skipped.

## Jobs (`@erp2/app-plugin-jobs-redis`)

- It adds the `redis` adapter to the original `jobExecutorServiceToken` service (`registerImplementation` in its Provider's `register`) and provides one Token of its own, `jobsRedisInspectorToken`, a read-only view of queues, workers, schedules and failed jobs plus retry of a failed job. It has no HTTP routes or permissions. It is registered in `server/plugins.ts`; registration alone selects nothing and opens no connection.
- Enable it in `config.yml`, then restart every process (producers and consumers alike; all must share the server, `db` and `namespace`):

  ```yaml
  jobs:
    default: redis
    backends:
      redis:
        adapter: redis
        connection:
          host: 127.0.0.1
          port: 6379
  ```

  Optional per backend: `namespace` (BullMQ prefix, defaults to the application name), `concurrency`, `attempts`, `removeOnComplete` (default `{ count: 1000 }`), `removeOnFail` (default `{ age: 604800 }`), `worker: { lockDuration, stalledInterval, maxStalledCount }`. `connection` also takes `url: redis://…` / `rediss://…`. Unknown options fail when an executor is requested. A consumer that names a backend (`scheduler.jobs`, `notification` …) uses that entry.

- Redis must run with AOF (or RDB) and `maxmemory-policy noeviction`. There is no fallback to memory: a selected but unreachable Redis fails executor setup.
- Consumers never change: they keep `getJobExecutor(scope)` / `getScheduleExecutor(scope)`. Handlers must stay idempotent by `jobId`, because interruption and a crashed process both replay a job.
- Keys: BullMQ under `<namespace>:<queue>:…` (ordinary queue `jobs/<base64url(JSON.stringify([scope]))>`, schedule queue = scope), and the plugin's own hashes `<namespace>:erp2 jobs-redis:queues` and `<namespace>:erp2 jobs-redis:last-run:<scope>`. The inspector lists only queues an executor has opened.
- The administration surface belongs to the application: `/api/backgroundJobs/*` with the settings item `jobs.backend` (`read`, `retry`), the audit module `jobs` (action `jobs.retry`) and the System settings page "Việc nền". Failed-job views never return payloads.
- Checks: `pnpm --filter @erp2/app-plugin-jobs-redis test` (no Redis), `pnpm --filter @erp2/app-plugin-jobs-redis exec vitest run tests/integration --no-file-parallelism --maxWorkers=1` (needs Redis at `REDIS_HOST`/`REDIS_PORT`), and `pnpm exec vitest run tests/server/jobs-redis.test.ts --maxWorkers=1` (the application on `jobs.default: redis`: the approval, assignment and audit sweeps, an Excel export and an Inbox delivery). Test namespaces start with `erp2-jobs-redis-test-`.

## Realtime (`@erp2/app-plugin-realtime-redis`)

- It registers the `redis` factory in the host's `realtimeBrokerRegistryToken` during `register()` and declares no Token; business code keeps `realtimeServiceToken`. Registration selects nothing: `realtime.broker.adapter` does.
- Enable: add its Server plugin to `server/plugins.ts` on every replica, optionally use `defineRealtimeRedisConfig()` from `@erp2/app-plugin-realtime-redis/config` in `server/config/realtime.ts` (validation plus `REALTIME_REDIS_PASSWORD`), then in `config.yml`:

  ```yaml
  realtime:
    namespace: erp2-production
    broker:
      adapter: redis
      connection:
        host: 127.0.0.1
        port: 6379
  ```

- One namespace per deployment (channel `nocobase:realtime:<namespace>`); switch every replica at once. Publish after the business transaction commits; `publish` rejects while Redis is down and must not be retried blindly. After an outage the service sends `resync`, so pages reread.
- Sessions are stored in the database (`auth.session.storeSessionInDatabase: true` in `config.yml`), so a session signed in on one replica works on every replica; sticky routing is optional (fewer WebSocket reconnects), not required. Without that setting sessions live in the memory caching driver and several replicas need sticky routing.
- Checks: `pnpm --filter @erp2/app-plugin-realtime-redis check` and `pnpm --filter @erp2/app-plugin-realtime-redis test:redis` (disposable Docker Redis; `--shared` uses 127.0.0.1:6379 and skips the destructive cases). Test namespaces start with `erp2-test-realtime-`.

## Queue (`@erp2/app-plugin-queue-redis`)

- It calls `registerImplementation('redis', …)` on `queueServiceToken` during `register()` (so `QueueServiceProvider` must be added before the plugins, as `server/app.ts` does) and declares no Token. It is for `@nocobase/queue`; `@nocobase/jobs` executors use `@erp2/app-plugin-jobs-redis`.
- Enable: add its Server plugin to `server/plugins.ts` on every replica; in `server/config/queue.ts` use `validate: [validateAppQueueConfig, validateAppRedisQueueConfig]` and `env: redisQueuePasswordEnvironment('redis')` from `@erp2/app-plugin-queue-redis/config`; then in `config.yml`:

  ```yaml
  queue:
    default: redis
    backends:
      redis:
        adapter: redis
        namespace: erp2-production
        connection:
          host: 127.0.0.1
          port: 6379
  ```

- Keys are `nbq:{sha256([namespace, queue])}:q-<base64url(queue)>:*`; the backend entry's name is not part of them. Jobs waiting in the memory backend are not moved. Redis needs `noeviction` and AOF; no fallback to memory when it is unreachable.
- A job ID deduplicates only while BullMQ keeps the job; a crashed process's job runs again after 30–90 s. Handlers stay idempotent; publish after commit.
- Checks: `pnpm --filter @erp2/app-plugin-queue-redis check` and `pnpm --filter @erp2/app-plugin-queue-redis test:redis` (disposable Docker Redis; `--shared` skips the restart case). Test namespaces start with `erp2-test-queue-`; tests delete only the keys of their own namespaces.
