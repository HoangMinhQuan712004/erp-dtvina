# Notification delivery at volume

Read this before sending a notice to many people at once, changing the notification jobs backend, its concurrency or
retry, or touching the Web Push transport. Why it is built this way, with the numbers before and after, is in
[build-decisions.md](../../docs/design/build-decisions.md), "Gửi thông báo đẩy hàng loạt". Templates and scenarios are
in [notification-templates.md](notification-templates.md); the push device page and worker in
[shell.md](shell.md#web-push-in-the-account-menu).

## The path of one notice

A notifier (`server/approval/notify.ts`, `server/assignment/notify.ts`, `server/record-page/notify.ts`) calls
`notificationService.send` once per person, with an Inbox message and one Web Push recipient per enabled device. The
notification plugin stores one Delivery per recipient and enqueues one job per Delivery on its jobs executor. Each job
claims the Delivery, prepares, sends and records the attempt: about 25 statements and 3 transactions per Delivery, and
about 20 ms of this process's CPU on PostgreSQL, almost all of it in the plugin's bookkeeping and the query layer, not
in Web Push encryption (about 1 ms per device). That bookkeeping is the plugin's; it is not patched here.

- The notifiers queue one person after another (about 15 ms of CPU each on PostgreSQL: 36 s for 2,500 people). The
  approval notifier runs in the approval transaction's `afterCommit`, and `transaction()` resolves only after it, so
  the approver's request waits for the whole batch. Queueing several people at once was measured and gained nothing:
  the work is CPU in this process, shared with the Delivery jobs. For a group of thousands, move the batch off the
  request (a job of its own) rather than parallelising it.
- Split by person as the notifiers do, so one failure stays one person's.

## Jobs backend and concurrency

Deliveries run on `notification.jobs` when it names a jobs backend, otherwise on `jobs.default`, at that backend's
`concurrency` per process, which defaults to 1: every Inbox item, email and push of the whole application one after
another, and an Inbox item queued behind every push of the people before it. Give notifications a backend of their own
on the same adapter as the default, so their concurrency does not raise that of Excel exports and imports (which hold
memory):

```yaml
notification:
  jobs: notifications
jobs:
  default: redis
  backends:
    redis:
      adapter: redis
      connection:
        host: 127.0.0.1
        port: 6379
    notifications:
      adapter: redis
      connection:
        host: 127.0.0.1
        port: 6379
      concurrency: 8
```

On memory jobs, give the second backend its own `namespace` (two memory backends on one state file must agree on
concurrency). `notification.jobs` naming a backend that does not exist stops the application at startup. 8 keeps the
Delivery jobs inside the PostgreSQL pool (10) with room for requests; raise the pool with it. With Redis jobs the bound
is per process, so N processes send N x 8 at once. This configuration is the deployment's, in `config.yml`;
`config.example.yml` shows it.

## Retry

`server/config/notification.ts` sets `notification.retry` to 3 attempts, 15 s apart (the plugin's default is one). A
provider result with disposition `same_provider` is retried: Web Push 429 and 5xx, a mail provider's temporary error.
A `retryAfterMs` from the provider replaces the interval; the patched Web Push transport reports the push service's
`Retry-After` (seconds or HTTP date), clamped to 1 hour. A result of unknown outcome (network error, the 20 s provider
timeout) is not retried, so a message is never sent twice for that reason.

## Web Push transport (patched)

`patches/@nocobase__app-plugin-notification-web-push@0.1.0-beta.9.patch` also changes `dist/server/transport.js`,
`service.js` and `providers/web-push.js`, each change marked `ERP patch`:

- The response body is read and dropped (cut off past 16 KiB) instead of destroying the response, so the connection
  returns to Node's keep-alive pool. Destroying it closed the socket: every device paid a new TCP and TLS handshake.
- The VAPID `Authorization` header is signed once per push service origin, contact and key, valid 12 hours, renewed an
  hour before it expires, instead of once per device.
- `sendPushRequest` answers `{ status, retryAfterMs? }`; `sendPush` still answers the status alone. The service passes
  `retryAfterMs` on a 429 or 5xx.
- 404 and 410 delete the device row, as before, and are now reported with category `recipient`, disposition `never`.

Requests use the default global https agent (keep-alive, no socket limit), so the number of requests to a push
service at once is bounded by the notification jobs' concurrency. Re-create these changes on a plugin upgrade unless
the upstream release has them.

## Tests

- `tests/server/push-transport.test.ts`: connection and signature reuse, Retry-After, the delivery result for
  404/410/429/5xx. It needs the patched plugin.
- `tests/server/web-push-performance.test.ts`: 200, 1,000 and 5,000 devices through the approval notifier, on a local
  stand-in push service (`push-fake-service.mjs`, `push-stand-in.ts`) with fake subscription keys. Slow: run it alone
  under the heavy lock with `--maxWorkers=1`; its header lists the environment variables (sizes, simulated round trip,
  jobs backend, baseline).
