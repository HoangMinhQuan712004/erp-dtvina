# Approval engine

The design is [docs/design/approval.md](../../docs/design/approval.md); what was built and why is in
[build-decisions.md](../../docs/design/build-decisions.md), phase 9. The code is `server/approval/` (`flow.ts` the
flow definition and its checks, `sources.ts` the approver sources, `state.ts` a run's snapshot and the group rules,
`notify.ts` the notices, `service.ts` the `ApprovalService`), the provider `server/providers/approval.ts`, the API
`server/routes/approval.ts` and the migration `202611211900_create_approval`. `tests/server/approval.test.ts` covers
every scenario of the plan and is the example to copy.

## How it plugs in

- `ApprovalService` is the process's `ApprovalGate` (`server/process/approval.ts`), registered under both
  `approvalServiceToken` and `approvalGateToken`. Gửi duyệt calls `prepareSubmit` before its transaction (flow, levels,
  approvers: the snapshot) and `openRun` inside it; Rút lại is refused by `guard` once anybody decided or for anybody
  but the submitter; Rút lại and Huỷ during review end the run in `afterStep`. The engine fires `approve`, `return` and
  `reject` itself with `SYSTEM_ACTOR`; never fire them from feature code.
- A document type needs nothing to have approvals. Without a flow, or with flows whose levels are all empty or skipped,
  Gửi duyệt approves at once, and `submitLabel` is `confirm` while no active flow of the type has a level.
- Every change to a run locks the document's `doc_registry` row (`engine.lock`), then the run row
  (`approval_runs`, `SELECT … FOR UPDATE`, skipped on SQLite), in that order everywhere. Keep that order in new code;
  the reverse deadlocks with a step on the document.
- Never write `approvalRuns`, `approvalTasks` or a document's `approverUsers` yourself. Approvers join `approverUsers`
  (the list only grows), which is what lets them open the document and every information group.
- A condition and the `field` source read the document as submitted: its fields plus `unitId`, `ownerId`,
  `createdById` and `referenceNo`. A user field is a source when it declares `ref: 'user'`.
- Notices name the document type by its title key, translated with the server locales in the application namespace.
  A type whose title key is not in `server/locales/*.ts` is named by its key in notices: add the key there as well as
  in the client locales.

## The Inbox (for the Inbox page and the record page)

All under `/api/approvals`, signed in; someone else's task is 404 whatever the role. See the API document for the
exact shapes.

- `GET /approvals/tasks/count` → `{ pending }`: the Inbox icon's approval count (one indexed query).
- `GET /approvals/tasks?view=pending|handled|submitted&type=&overdue=true&limit=&cursor=` → `{ items, nextCursor }`.
  `pending` and `handled` items are tasks (`taskId`, `kind` such as `consult`, `status`, `type`, `typeTitle` (a
  translation key), `recordId`, `number`, `round`, `level { index, title }`, `submitter { id, name }`,
  `delegatedFrom`, `addedBy`, `dueAt`, `overdue`, `createdAt`, `decidedAt`); `submitted` items are rounds (`runId`,
  `status`, `level`, `flowTitle`, `submittedAt`, `endedAt`). Pass `nextCursor` back as `cursor`.
- `GET /approvals/tasks/:taskId` → the task, `actions` (which of approve, reject, answer, consult, addAfter, addWith,
  transfer it allows now), `returnTargets` (the levels a rejection may choose), and `document` as the caller reads it.
- `POST /approvals/tasks/:taskId/approve|reject|consult|answer|addAfter|addWith|transfer`. Reject and transfer need a
  `reason`; a task already decided answers 409 `TASK_NOT_PENDING` (show "đã có người quyết", reload).
- `GET /approvals/documents/:type/:id/progress`: the "Tiến trình duyệt" block, every round with its levels, groups,
  members and tasks; needs the right to view the document. `POST …/comments` is "Cho ý kiến" (audit trail only).
- `GET|POST /approvals/delegations`, `POST /approvals/delegations/:id/cancel`: the person's own "Uỷ quyền". The
  administrator's are `/approvals/admin/delegations` with `settings:process` `delegations`.
- `GET /approvals/documents/:type/:id/summary` → `{ hasRuns, taskId }`: whether the document was ever sent, and the
  caller's pending task on its running round (the record page's header decides from it).
- `GET /approvals/types/:type/fields` (settings `read`): the fields a condition or a field source may name, with kind and
  `ref` (`user`/`unit`). `GET /approvals/userOptions?search=`: people for add, transfer and delegate, for anyone signed in.
- Notices open `/inbox?approvalTask=<taskId>` (an approver's feed item) or
  `/inbox?kind=approval&approvalItem=run:<type>:<recordId>:<runId>` (the submitter's round), or
  `/inbox?approvalView=pending` (a delegation starting); the Inbox still reads all of these (`readSelection`, `readFilters`). `server/approval/service.ts` (`taskPath`, `runPath`) and
  `client/pages/approval/inbox-model.ts` (`readSelection`) must change together.
- The in-app inbox refreshes itself when a notice arrives; there is no separate realtime topic for task lists.

## Flows (System settings › Quy trình, "Ai duyệt" của từng loại)

Since 2026-12-12 (docs/design/lam-lai-chung-tu.md, mục 2) the module has three tabs: Theo loại chứng từ, Uỷ quyền, Lịch sử chạy.
The first is a list of types on the left (`definitions.tsx`, searchable, grouped by subsystem; under 768 px two screens) and the
chosen type on the right (`definition.tsx`: block "Ai duyệt" = `flows-panel.tsx`, the diagram, what is waiting, parameters,
follow-ups). The old tab Luồng duyệt has no tab: `/process/flows` redirects to the type and keeps the editors `flows/new`,
`flows/:flowId`. "Thêm bước duyệt" is the drawer `definitions/:type/steps/new` (`step-drawer.tsx`): three questions (who, when,
what name), the sentence read back, then every other setting of a step under titled groups; it appends one level to the type's
default flow (made first if absent) with `PATCH` and `expectedVersion`. Nothing in this module is folded: levels in the editor are
always open (owner rule, no collapsed sections). `ChoiceSelect` options may carry a `group`; condition fields list the common ones
(`COMMON_FIELDS` in `flow-parts.tsx`) first.

`/approvals/flows` (read: `settings:process` `read`; write: `approvalFlows`): list by type, create, `PATCH` with
`expectedVersion` (409 `FLOW_CONFLICT`), delete (only unused, never the default), `PUT /approvals/types/:type/flowOrder`
and `/approvals/flows/:id/versions/:version`. `POST /approvals/types/:type/defaultFlow` (`approvalFlows`) creates the
type's default flow, or returns the existing one's id; a default flow without levels approves at once. A save is a
new version; open runs keep theirs. The definition is checked by `normalizeFlow` (400 `FLOW_INVALID` with the field
path under `definition.`); see `server/approval/flow.ts` for its shape and limits.

## Notices and the sweep

- One notice per recipient and event, its key the notification's idempotency key: `approval:task:<id>`,
  `approval:task:<id>:remind`, `approval:run:<id>:returned|approved`, `approval:delegation:<id>`. A step writes its
  notices to the notice outbox inside its transaction (`ApprovalService.queue`, scope `approval:run:<id>`; reminders
  with their `remindedAt` marks, scope `approval:remind`), and a job sends them after the commit
  ([notifications.md](notifications.md), "The outbox"); the person who acted never waits for them. `deliverQueued` is
  the outbox's handler: it builds the names and type title and marks `notifiedAt`. The sweep's resend of unmarked
  tasks and runs is the second net and skips a run whose outbox row is still pending. The delegation notice is
  written with the claim of `startedAt` (scope `approval:delegation:<id>`); the resend goes straight to the notifier
  (already in a job). A notice the notification log already holds
  with other content (`IDEMPOTENCY_KEY_CONFLICT`) counts as sent, so it is not resent forever. Content is the type,
  number, submitter and what to do, never a field value.
- Channels are the first configured `in-app`, `web-push` and email channel of `notification.channels`. Push goes only
  to enabled devices and through the `erp2.approval` `beforeSend` hook, which drops a task notice once the task is no
  longer the recipient's. The seven scenarios are in the template directory (`erp2.approval.<kind>`), whose metadata
  keys are `approval.templates.*` in the client locales.
- The sweep (`ApprovalService.sweep`, every minute on the `erp2.approval` schedule) takes 500 rows per kind and pass:
  reminders, deadlines (none, escalate to the head of the approver's main unit, approve, reject), unsent notices and
  delegations reaching their start.

## Audit

Decisions are `data` rows on the document (`approval.approve`, `reject`, `consult`, `answer`, `addAfter`, `addWith`,
`transfer`, `comment`, `remind`, `escalate`, `overdue`, `delegate`), with `onBehalfOf` for a delegated task and the
system as actor for the sweep. Flows and delegations are `admin` rows (`approval.flow*`, `approval.delegation*`) under
System settings › Quy trình. A new action needs its place in `client/pages/settings/audit/model.ts` and a name in the
three client locales; `tests/client/app-locale-coverage.test.ts` checks both.

## The approval screens

Shared components, for any page that shows a document (`client/components/approval/`; phase 11 embeds them in the
record page, so keep their props stable and tell its owner before changing one):

- `ApprovalProgress { type, recordId, refreshKey?, runId?, className? }`: every round with its levels, groups, members,
  decisions and comments; shows its own empty state. `ApprovalRounds { rounds }` draws given data.
- `ApprovalDecisionBar { task, onDecided, sticky?, variant?: 'block' | 'compact' }`: the comment box and Duyệt/Từ chối
  plus a "Thêm" menu (consult, add after, add alongside, transfer). `sticky` pins it to the bottom on phones;
  `compact` is buttons only (the comment goes in a dialog), for a header from 640px. Từ chối and Không đồng ý use the
  destructive variant: the theme turns every labelled outline button Action Blue, which hides `text-destructive`.
- `ApprovalTaskPanel { taskId, header?, onDecided? }`: a task with its document fields and the bar.
  `ApprovalSubmitActions { type, recordId, onChanged? }`: Gửi duyệt/Xác nhận and Rút lại from the document's
  `process` endpoint, or nothing.
- `ChoiceSelect`: the Base UI Select needs `items` to show labels; use this wrapper for a plain value list.

The Inbox is one list of rows (`client/extensions/nocobase-inbox/`, [inbox.md](inbox.md)): a pending task is a row that
opens `?approvalTask=` in a drawer, with Duyệt deferred 5 seconds and "Duyệt N đơn" for several. Approval registers
nothing there any more; list rows carry `amount` (`server/approval/money.ts`).

System settings › Quy trình (`client/pages/settings/process/`, tone lime, settings item `process`): tabs Quy trình
(type list, then a type's diagram with parameter bindings, follow-ups, parameters dialog, flows and parameter
versions), Luồng duyệt (ordered flows per type, active switch, Lên/Xuống, the flow editor at `flows/:flowId` and
`flows/new` with levels, groups, sources, quorum, conditions, deadlines and read-only old versions via `?version=`),
Uỷ quyền (`delegations` action) and Lịch sử chạy (documents by type, filters, a drawer with the diagram at each step,
follow-ups with Chạy lại and the approval progress). Every move is a button, never drag-only.
`LifecycleDiagram` sizes itself (`autoHeight`): never put it in a fixed-height or `overflow-hidden` box, which cuts
off the lower steps. A history entry's `$create` is the lifecycle's own first step; label it
`process.transitions.create`. A submitted round in the Inbox names its document from the `submitted` list of that
type, since the progress endpoint carries no number.

Tablet and phone are first-class: check every page at Playwright 'iPhone 13', 'iPad (gen 7)', 'iPad (gen 7)
landscape' and 1440 wide, element by element (nothing wider than its viewport or scroll container unless it is a
deliberate scroller with an affordance, no one-word-per-line wrapping, no ellipsized headings, targets at least 44 px),
and look at every screenshot. The dev database has no document type yet, so
`storage/ui-workflow/approval-ui/check/check-mocked.mjs` answers the approval and process endpoints from responses
captured on the test type A (`fixtures.json`) and checks the screens with data. Buttons are rounded rectangles, never
pills.

## Submission keys

These routes require an `Idempotency-Key` and join the submission receipt inside the run's transaction. The receipt helper and its rules are in `server/shared/operation-receipt.ts` and [architecture.md](architecture.md), section 5.

- The seven task actions (`POST /approvals/tasks/:taskId/approve|reject|consult|answer|addAfter|addWith|transfer`):
  the caller's task is checked first, then a retry answers from the receipt instead of "task already decided".
- `POST /approvals/documents/:type/:id/comments`, `POST /approvals/delegations` and
  `POST /approvals/admin/delegations` (the delegation starts only on the first execution),
  `POST /approvals/delegations/:id/cancel`, `POST /approvals/flows` and `PATCH /approvals/flows/:id`
  (the replay comes before the version check, so a retried save is not a stale version).
- Left out, naturally idempotent: `defaultFlow` (returns the existing default), `PUT flowOrder` (sets an order) and
  `DELETE /approvals/flows/:id`.
- Client: the decision bar, the delegation list and dialog (also used by System settings › Quy trình), the flow
  editor and the flow list's on/off switch send the key from `useSubmission`.
- Tests: the last test of `tests/server/approval.test.ts`.
