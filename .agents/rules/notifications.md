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

- The notifiers queue one person after another (about 15 ms of CPU each on PostgreSQL: 36 s for 2,500 people). They
  run in a job of the notice outbox (below), never in the request: the person who acted does not wait for them.
  Queueing several people at once was measured and gained nothing: the work is CPU in this process, shared with the
  Delivery jobs.
- Split by person as the notifiers do, so one failure stays one person's.
- A key the notification log already holds for a different request (`IDEMPOTENCY_KEY_CONFLICT`: a device added or
  words rewritten since the first attempt) counts as sent (`isIdempotencyConflict` in `server/approval/notify.ts`): the
  notice had its effect once, and trying again would conflict again forever (perf-background.md, B1a).

## The outbox

Approval steps and reminders, delegations starting, work changes and comments write their notices to `noticeOutbox`
inside the business transaction (`NoticeOutbox.write` in `server/approval/outbox.ts`, migration
`202611231100_create_notice_outbox`), at most 200 to a row, as plain specs with their idempotency key: a commit always
carries its notices, a rollback (a savepoint of a receipt too) none (perf-background.md, B1). After the commit each row
becomes one `erp2/notice-fanout` job on executor `erp2.notices`; a failure to queue only logs.

The job takes the row under a lease (a conditional update of `attempts`, 2 minutes, renewed after every 50 notices, a
token checked when it finishes), hands its notices to the handler of its source 50 at a time (`approval` →
`ApprovalService.deliverQueued`, `assignment` → `WorkNotifier.deliver`, `comment` → `MentionNotifier.deliver`,
registered by each provider at boot) and marks it `done`. Notices not handed over stay in the row, which waits 1, 2 …
30 minutes before the next attempt and is kept `failed` after 20 attempts. A claim whose process died leaves its token
behind; the next claim counts it in `abandoned`, and after 3 the row is kept `failed` instead of taking process after
process down. The `notice-outbox-sweep` schedule (every minute, one process per tick) queues again pending rows older
than 3 minutes whose lease ran out, and deletes done rows after 7 days and failed ones after 30, 500 to a statement for
at most 10 s. Two processes never send one row at once; a notice handed over twice (a lease that expired mid-batch)
still has effect once through its key.

Backend: `notification.outboxJobs` names it, else `notification.jobs`, else `jobs.default` (`outboxJobsOf` in
`server/providers/approval.ts`). Give it a backend of its own at concurrency 2: a row is database work (about 6
queries per notice, one at a time), so 2 rows plus the 8 Deliveries leave room for requests in a pool of 10, where
sharing the Deliveries' backend at 8 would take 16. `config.yml` declares `noticeOutbox` (password
`JOBS_NOTICE_OUTBOX_REDIS_PASSWORD`); `config.example.yml` shows it.

- The switches of System settings › Thông báo and the rewritten words are read by the notifier when the job builds
  the notice: a channel switched off while a notice still waits in the outbox is not used; a notice already handed to
  the notification service goes. A row's notices keep the order they were written in.
- A new notice to people goes through `outbox.write(tx, source, scope, notices)` in the action's transaction, with a
  handler registered for its source; never a new `afterCommit` loop. Without the outbox (no jobs service), the services
  fall back to sending after the commit.
- Tests wait for the notices with `NoticeOutbox.idle()` (it runs free rows itself and waits for leased ones).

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

`patches/@nocobase__app-plugin-notification-web-push@0.1.0-beta.15.patch` also changes `dist/server/transport.js`,
`service.js` and `providers/web-push.js`, each change marked `ERP patch`:

- The response body is read and dropped (cut off past 16 KiB) instead of destroying the response, so the connection
  returns to Node's keep-alive pool. Destroying it closed the socket: every device paid a new TCP and TLS handshake.
- The VAPID `Authorization` header is signed once per push service origin, contact and key, valid 12 hours, renewed an
  hour before it expires, instead of once per device.
- `sendPushRequest` answers `{ status, retryAfterMs? }`; `sendPush` still answers the status alone. The service passes
  `retryAfterMs` on a 429 or 5xx.
- 404 and 410 delete the device row, as before, and are now reported with category `recipient`, disposition `never`.

Re-made 2026-12-08 for 0.1.0-beta.15 (template 2.0.0-beta.11). Kept because the release still destroys the response body (closing the socket), still signs the VAPID header per device and still reports the status alone; the plugin now sends through its own dispatcher, so the same changes were written again around it, not applied as a diff.

Requests use the default global https agent (keep-alive, no socket limit), so the number of requests to a push
service at once is bounded by the notification jobs' concurrency. Re-create these changes on a plugin upgrade unless
the upstream release has them.

## Email attachments (patched)

An email of the notification service may carry files, by reference: the stored message and the queue hold where each file is on the application's drive, never its bytes, and the channel reads the file again at every attempt, so a retry sends the same file. Two patches, each change marked `ERP patch`:

- `patches/@nocobase__mailer@1.0.0-beta.3.patch` (unchanged by the 2.0.0-beta.11 upgrade: the package version did not move, so the patch applies as before): `dist/types.d.ts` and `types.js` (`EmailAttachment {filename, content, contentType?}`, `EmailMessage.attachments`, `MAIL_ATTACHMENTS_MAX_BYTES` = 18 MiB, which base64 grows to 24 MiB, under Gmail's 25 MB; Resend allows 40 MB), `smtp.js` (hands `attachments` to nodemailer) and `resend.js` (hands them to the Resend API). A total above the limit answers `failed`, disposition `never`, category `content`, once.
- `patches/@nocobase__app-plugin-notification-providers@1.0.0-beta.23.patch` (re-made 2026-12-08 for beta.23: upstream still has no `attachments` in `validateEmailMessage` or the sender channel, so it was written again on the new files): under `dist/server/email/`, `types.d.ts` (`EmailAttachmentRef {filename, contentType?, size, file: {key, disk?}}`), `channel.js` (`validateEmailMessage` accepts `attachments`: 1 to 10 files, a plain file name, a positive size, a stored file, a total within the mailer's limit; `prepareEmailMessage(input, readFile)` reads each file and refuses one whose size is no longer the stored size), `sender-channel.js` (`driveFileReader` reads through `driveManagerToken` when the message is prepared; `MailSenderChannel` takes the container as a third argument), and `reference.js`, `providers/smtp.js`, `providers/resend.js` (pass `context.container`).

Both also carry `inReplyTo` and `references` (2026-12-25), for an answer that stays in the customer's thread: `channel.js` accepts only `<id>` tokens separated by one space; `smtp.js` hands them to nodemailer, `resend.js` sends them as headers.

`pnpm install` applies both (`patchedDependencies` in `pnpm-workspace.yaml`). The patched files in `node_modules` are not hard links to the store once patched; never patch them by hand in place. On a version upgrade of either package re-create the changes unless the release has attachments.

The only sender today is the Auto Email Report (`server/accounting/auto-email-report.ts`): `AutoEmailReportService.send` builds the file in the saved format (XLSX, CSV, PDF; HTML has no file, as Frappe `auto_email_report.py:287-294`), puts it at `auto-email-report/<row id>/<uuid>` on the default disk and passes the reference to `AccountingMailer.emailReport`. The files are kept `AUTO_EMAIL_FILE_KEEP_DAYS` (7) days, longer than a Delivery is retried; the daily sweep deletes the older ones (`pruneFiles`). A file above 18 MiB, or a PDF above 10,000 lines, is refused with `ACCOUNTING_AER_FILE_TOO_LARGE` before anything is queued. Test: `tests/server/accounting-auto-email-attachments.test.ts` (a mail server of the test process, `tests/server/fake-smtp.ts`; nothing leaves the machine).

## Tests

- `tests/server/push-transport.test.ts`: connection and signature reuse, Retry-After, the delivery result for
  404/410/429/5xx. It needs the patched plugin.
- `tests/server/approval.test.ts` ("perf B1", "perf B1a"), `tests/server/assignment.test.ts` ("perf B1"): a group
  approval answers while every send is held, each notice leaves once, three takers of one row send once, a row whose
  job never came is sent by the outbox sweep and not by the resend sweep, a conflicting key is not resent.
- `tests/server/web-push-performance.test.ts`: 200, 1,000 and 5,000 devices through the approval notifier, on a local
  stand-in push service (`push-fake-service.mjs`, `push-stand-in.ts`) with fake subscription keys. Slow: run it alone
  under the heavy lock with `--maxWorkers=1`; its header lists the environment variables (sizes, simulated round trip,
  jobs backend, baseline).

## The Inbox reads these messages

The Inbox page ([inbox.md](inbox.md)) lists the plugin's in-app messages with the other work of a person, shows one unread number everywhere (`useInboxCounts`, capped "99+", also on the bell) and searches them through `GET /api/inbox/search`, which reads only the viewer's rows. A notice that wants to open an Inbox row links `/inbox?approvalTask=`, `?workItem=` or `?item=`.

## A person's own switches (Personal settings › Thông báo)

The notification plugin's `/api/notifications/preferences` lists only kinds registered with channel policies in its
registry; the application's kinds (`erp2.*`) go through `NotificationSettingsService`, so that list is empty for them.
The personal page therefore uses `GET /api/notificationSettings/mine` and `PUT /api/notificationSettings/mine/:scenarioId/channels/:channel`
(signed-in people only, no settings grant, only for themselves). A person's "off" is a row in `notificationUserChoices`
(migration `202612121400`); no row means on. Kinds that go to an invitee or an address (`users.*`, `erp2.accounting.*`)
are not personal and are left out. A channel the administrator closed or the kind requires is not offered or refused.
Every notifier that has a recipient passes the person to `gate(kind, userId)` / `gateOf(..., userId)`; a new notifier
must do the same, or its notices ignore the person's choice.

## A person's choices

A `ScenarioSpec` decides what a choice means. A channel in `optIn` is off until the person turns it on; the others are on until turned off. `notificationUserChoices` holds only the choices that differ from that default, so changing `optIn` of a live scenario flips what existing rows mean. `administratorsOnly` hides a scenario from the choices of people who never receive it.

## The reminder to turn on push (Thông báo › Kênh gửi)

`POST /api/notificationSettings/channels/push/reminder` (settings item `notification.settings` `update`; `GET` on the same path, `read`, says who is missing, when the last one went and when the next may go). It puts one Inbox message into the Inbox of every enabled person with no enabled Web Push device, for the whole company, never only the caller. The message is the kind `erp2.push.reminder` (`server/notification-settings/push-reminder.ts`): registered with the template registry (`'in-app': 'required'`) and sent with `notify()`, so each person's language and choices apply; it also has a `ScenarioSpec` (Inbox only, required), so it shows in Loại thông báo. It opens `/me/push-devices`.

- It goes through the notice outbox like every notice to many people: the click writes the notices (source `pushReminder`, `push-reminder:<time>:<user>` keys) in the limit's transaction; the handler registered by `server/providers/notification-settings.ts` calls `notify()` one person at a time.
- The limit is one reminder a day for the whole company: the row of `notificationReminders` (migration `202612131400`), taken by a conditional update of `lastSentAt` older than 24 hours or by the first insert, in the same transaction as the notices and the audit row (`notification.pushReminder`, object `notification.settings`). Two processes or two clicks never both send; the loser gets 429 `REMINDER_RATE_LIMITED` with `metadata.retryAfterSeconds`. A refused or failed send leaves the day free. 400 `PUSH_NOT_CONFIGURED` / `NOTHING_TO_REMIND` when there is nothing to send. Read the people before the transaction opens: the user directory reads through the shared connection.
- Two places offer it with the same action (`client/pages/settings/notifications/use-push-reminder.ts`, `push-reminder.tsx`): the suggestion at the top of Kênh gửi, and the Thông báo row of the System settings page (`AttentionItem.action = 'pushReminder'`; a viewer without `update` gets the link to the channels instead).
- `GET /channels` adds `recipients: { reached, total }` for each channel, counted for the whole company (Inbox: everyone enabled; push: with an enabled device; email: with an address). The tab shows those, not "my devices" or "my email"; `devices.mine` and `myAddress` stay in the answer only to decide whether the viewer's own test send can go.
- Tests: `tests/server/notification-push-reminder.test.ts` (401, 403, 200, the daily limit, replay, two clicks at once), `tests/client/notification-settings.test.tsx` ("Channels"), `tests/client/settings-home.test.tsx`.
