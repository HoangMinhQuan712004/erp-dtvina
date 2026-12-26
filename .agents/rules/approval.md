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
- A document type needs nothing to have approvals. Without an active flow, or when the path the document takes has no
  step (a branch with none, or steps left out by their conditions), Gửi duyệt approves at once, and `submitLabel` is
  `confirm` while no active flow of the type has a level.
- A flow that is on never lets a paper through unread (owner's rules, 2026-12-25):
  - The **maker** (`createdById`) is the root of the run (`submitterId`), whoever sends it; `state.sentBy` keeps a
    different sender. Approvers are found as the maker's. Neither of the two ever approves, is added, or receives a
    transfer or a delegation.
  - A step that only names the maker or the sender goes to the first head above them (`sources.ts`), it is not skipped.
    A step naming several only drops them.
  - "Cấp trên" climbs to the head of the company: the only top unit, or the board among several (`companyTopUnit`,
    `isBoardTitle`, the organisation chart's own source). A department head's "Cấp trên" is the company's head.
  - Every step of the path finding nobody (not by condition) refuses the send (`NOBODY_APPROVES`); only the head of the
    company passes, logged as `approval.selfConfirm`.
  - A `returned` document is edited and sent again by its maker only; the type's Huỷ right stands in while the maker is
    away (account off, or approvals delegated), never the one who returned it (`standsIn`, `RETURNED_TO_MAKER`).
  - The flow editor warns, per step, which departments find nobody (`noOneInUnit`).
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

Since 2026-12-12 (docs/design/lam-lai-chung-tu.md, mục 2) the module has three tabs: Theo loại chứng từ, Uỷ quyền, Lượt chạy (route ids unchanged; the shown name was "Lịch sử chạy" until 2026-12-14).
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

## Flow as a branching diagram (docs/design/luong-duyet-dag.md, since 2026-12-14)

A type has ONE flow, and its current version is a diagram (`schema: 2`) in `approvalFlowVersions.definition`: nodes `start`,
`step`, `condition` (Điều kiện: by ranges of one field, or by rules, first match wins, the last branch "Còn lại" has no
condition), `parallel` (Song song), `join` and `end`. Every fork has exactly one join; there is no cycle. The first shape
(`{conditions, levels}`, schema 1) still reads and still runs: a version stays as it was saved and a run keeps its version.
Migration `202612141000_approval_flow_graph` turned every type's flows into one diagram with the same results (case → branch of
one Điều kiện node in the old `sort` order, default → "Còn lại", a level with a skip condition → a Điều kiện node around its
step, a level of several groups → Song song with a step per group); the old rows are archived (`approvalFlows.archivedAt`), and
`approvalFlowsBeforeGraph` lets `down` put them back.

- The pure part is the package `packages/approval-graph` (`@erp2/approval-graph`): `types.ts`, `normalizeGraph` (shape and
  defaults), `routeOf` (the path of one document: steps in order with `after`, the values read, `refused`/`early`),
  `checkFlow` (errors R1…R15 and warnings, as codes with `node`/`branch`/`params`; the client writes the sentence), `layoutFlow`,
  and `steps.ts` (`isReady`, `ancestors`, `descendants`, `nearestDone`). The engine and the AI tools both call these; never copy
  their rules. Server side: `server/approval/graph.ts` (`parseStored`, `normalizeDiagram`, `diagramIssues`, `levelsOfGraph`).
- At Gửi duyệt `planGraph` walks the diagram with the document's values and the run keeps only a flat list of levels: each has
  its `node` id, `after` (the levels that must be done before it) and `returnStep`. `state.route` records the path taken (choices,
  values read, `restartReason: 'pathChanged'`); the run never reads the diagram again. A step on the path with nobody to ask is
  `skipped` (`whenEmpty: skip`) or refuses Gửi duyệt (`APPROVERS_NOT_FOUND`).
- Several steps wait at once: `approvalRuns.active` (JSON, the indexes) and `level` (the lowest). A level opens when everything in
  its `after` is passed, carried or skipped (`isReady`); the last one to pass lets the run end (`progress` runs under the run's
  lock, so two people deciding together open the next step once). A person approved earlier is not asked again only along their
  own ancestors (`approvedBefore`).
- Rejecting (`returnTo` of the step): `end` ends the run; `submitter` returns it (every open task becomes `notNeeded`);
  `previous` is the nearest passed ancestor; `step` is `returnStep` (R15: it lies on every path to the rejecting step); `choose`
  is a passed ancestor the rejecter picks. A target skipped at run time gives way to the nearest passed ancestor before it, and
  to the submitter when there is none. The target and every step after it start again (`waiting`), even a parallel branch beside
  them when the target lies before the fork; their open tasks are closed. There is no flow-wide default: each step carries
  its own `returnTo` and `resubmit`.
- Resubmission with `resume` (6.4): the route is made again on the version the run took; steps that are not the rejected step
  or after it and were passed, carried or skipped stay `carried`; if the rejected step is no longer on the path, everything
  starts from the top and `route.restartReason` says `pathChanged`.
- API: `GET /approvals/types/:type/flow` (`read`) answers `{flowId, version, active, legacy, graph, issues, refs}`;
  `PUT /approvals/types/:type/flow` (`approvalFlows`, `Idempotency-Key`) saves the whole diagram as the next version with
  `expectedVersion` (0 when there is no flow): 409 `FLOW_CONFLICT`, 400 `FLOW_INVALID` with `metadata.node`, `metadata.branch`,
  `metadata.code` and `metadata.issues`. `POST /process/types/:type/resolve` takes a diagram in `definition` (or reads the saved
  one) and answers `route`, `steps` (approvers and delegates), `refused` and, for `rejectAt` (a step id), `rejected
{target, resubmit, reset}`; it is the function the AI tools reuse (`ApprovalService.resolve`, `getTypeFlow`, and
  `checkFlow` from the package). `GET /process/types/:type/roleHolders` counts who holds each role the diagram names.
  `progress` levels carry `node` and `after` and the run `active`; `tasks?view=submitted` rows carry `active: [{index, title}]`
  beside `level`. `valueCounts` and `impact` are gone from the configuration area.
- Done since: `GET /process/types` flow summary, the four-template `suggestions`, `lockedApprovers` (đợt 2); `/process/runs` and `replaceApprover` (đợt 3, below). Still not done: `draft` for
  diagrams, and the screens (the old editor cannot read a diagram). The old routes
  (`POST/PATCH/DELETE /approvals/flows`, `flowOrder`, `defaultFlow`, the first-shape planner) stay until the new screen
  replaces them; they work on first-shape versions only and refuse a diagram (`FLOW_INVALID`). There is no database
  constraint of one live flow per type (old tests insert several): `putTypeFlow` and the migration keep it.
- Tests: `packages/approval-graph/tests` (pure), `tests/database/approval-flow-graph-migration.test.ts` (up/down and the same
  steps as the old planner for 90 days of documents), `tests/server/approval-graph.test.ts` (flow API, parallel, returns,
  resume, resolve), and the unchanged `tests/server/approval.test.ts` for first-shape runs.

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
- Tin cho người lập (#294, 2026-12-26): mỗi bước duyệt xong mà chứng từ còn chờ bước khác gửi `stepApproved` ("<người duyệt> đã duyệt…, đang chờ …"), khoá `approval:run:<id>:step:<level>:<pass>`, không gắn `runId` (cột `notifiedAt` là của tin kết thúc) nên sweep không gửi lại. `stepApproved` và `approved` vào Hộp thư và push, không email. Không gửi khi người duyệt là người lập hoặc duyệt tự động. Tiêu đề không được mở đầu bằng "Đã duyệt"/"Approved": Hộp thư đọc kết quả của tin không có `result` từ mấy chữ đầu.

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

## Sent back, sent again, and reading the road (D-1, 2026-12-23)

- `POST /approvals/tasks/:taskId/reject` takes `lineIds`. When a run is returned, its state keeps
  `returned { byId, at, reason, lineIds, snapshot }`; the next Gửi duyệt stores `message` (the submit's `reason`) and
  `changes` (`server/approval/changes.ts`). A document save gives its lines new ids, so lines are paired by id, else by
  the n-th line of the same item and unit; `changes.matched` maps the marked old id to the new one.
- `TASK_DECIDED` / `ITEM_TAKEN` name who was first. Never drop `decidedById`/`decidedByName` from a new refusal.
- The road before and after sending is `server/process/path.ts` (`POST /work/route/preview`,
  `GET /work/route/:type/:id`). It calls `prepareSubmit` itself with a `report`, so missing approvers are listed
  instead of thrown. Never write a second approver or condition calculation for a screen.

## Flow screen: the branch diagram (đợt 2, 2026-12-13; docs/design/luong-duyet-dag.md)

This replaces the old Luồng duyệt screens (`design-*.tsx`, `flow-editor.tsx`, `flows.tsx` and the redirects are deleted; git history has them). Mock: `storage/ui-workflow/vong-3/luong-duyet-ux/mock-v2/`; mock-vs-build table: `doi-chieu.md` beside it.

- **Routes.** `/settings/process/definitions` is the table (`definitions.tsx`, DataTable `settings.process.flows`); `/settings/process/definitions/:type` (route `processDefinition`) is a full page, `client/pages/settings/process/flow/page.tsx`. `processFlows`, `processFlowNew`, `processFlow` are gone. The page is a **workspace page** (see `shell.md`, "Workspace pages"). `processDiagram` and `processParameters` stay as child drawer routes for old links and the grants that name them, but nothing on the page opens them.
- **Page shape (mock 06).** Header: type tile, name, "Cần duyệt" switch, "Bản N, dùng từ dd/mm"; on the right plain-text status ("Không có lỗi", "N lỗi" red, "N lưu ý") and "Thử với chứng từ"; no undo/redo, "Sơ đồ trạng thái" or "Tham số" there. Tabs `?tab=` (none = flow, `states`, `log`): **Luồng duyệt** (diagram or the start page), **Trạng thái** (`flow/states-tab.tsx`, đợt 4 below), **Nhật ký** (`flow/log-tab.tsx`, đợt 4 below). The save bar (`data-flow-savebar`) shows **only after the first change** (or while a redo is possible), full width at the bottom, with undo and redo; no framed floating bar.
- **Files** in `flow/`: `model.ts` (history of 50 steps, issues), `data.ts` (hooks + `PUT /approvals/types/:type/flow` with an Idempotency-Key), `canvas.tsx` (plain DOM cards + one SVG sized by `layoutFlow`; zoom is a CSS scale, not `@xyflow/react`; the reason is in the design doc, section 11), `sizes.ts` (card sizes and `stepHeight`: a card grows with its lines of text, nothing is cut with "…"; measured with a canvas 2D context), `panel.tsx` (tabs "Ai duyệt" / "Từ chối và hạn", underline tabs; "Hôm nay: …" from `roleHolders`; "Chuyển vào nhánh…" in the ⋯ menu), `add-menu.tsx` ("+"), `reject-menu.tsx` (menu of the "Từ chối →" line on a card, mock 26/27), `start-page.tsx` (a type with no flow: three templates, "Chép từ loại khác", "Vẽ từ đầu"), `try-panel.tsx` + `try-model.ts`, `phone.tsx` (vertical list below 640px), `cx.ts`. **`cx` instead of `cn` in these files:** `cn` treats `text-12` / `text-14` as colours and drops one of two, so a class list with a size and a colour must be joined with `cx`.
- **Diagram rules.** Plain text for the ends ("Đã duyệt → Ghi sổ" and "Bị từ chối / Chứng từ huỷ" side by side) and for branch names (on the line, cut with the page colour). A card with a finding that blocks saving has a red border and the finding in place of the "who" line (warnings only in the list and the panel). A changed card has a primary border. The rejection path is dashed from the card's left edge along a lane no card is within 12px of (`rejectPath`) and ends with an arrow at the target (the start, a step, or from below into "Bị từ chối"). On a touch screen the "Từ chối →" line is plain text (too small to press; the menu is in the panel).
- **API removed:** `POST /approvals/flows`, `PATCH`/`DELETE /approvals/flows/:id`, `POST /approvals/types/:type/defaultFlow`, `PUT /approvals/types/:type/flowOrder`, `GET /process/types/:type/stepStats`. Legacy (schema-1) flows still run for old runs and are created only through `approval.createFlow` (tests do that). **New:** `GET /approvals/types/:type/flowVersions`, `GET /approvals/admin/lockedApprovers`; `GET /process/types` returns `flow` = `FlowSummary | null` per type; `GET /process/suggestions` returns four templates (`one`, `two`, `ranges` with `field`+`bound`, `copy` with `types`). Package: `layoutFlow(heightFor)`, `moveStepInto`.
- **Not built yet:** the AI door (đợt 2b; every entrance is hidden) and, in "Hôm nay", the delegation half of the sentence (no API gives it). `POST /process/types/:type/draft` still answers schema-1 lanes.
- **Checks.** `tests/client/process-flow-page.test.tsx`; `scripts/ui-audit/flow-shots.mjs` (screenshots at 4 widths, `TIMING=1` times 40 interactions inside the page, `EMPTY_TYPE=` also shoots the start page); ui-audit screen `list:settings-process-definitions-purchaseinvoice` must stay at 0 errors (card heights: the card's own `leading-4` keeps it out of the single-line control rule).

## Lượt chạy, Kẹt, Thay hẳn một người (đợt 3, 2026-12-14; docs/design/luong-duyet-dag.md 5.8, 6.6, 7, 8)

- **Runs API** (`server/approval/runs.ts`, routes in `server/routes/process.ts`, all `allowed('read')`): `GET /process/runs` (`view=waiting|stuck|failed|done|all`, `type`, `search`, keyset `cursor` of `{submittedAt, id}`, `limit`), `GET /process/runs/counts` (`waiting`, `stuck`, `failed`, and `hint`: the one reason shared by most stuck runs), `GET /process/runs/:id` (the diagram the run took, its `route`, every level with its people, the amount). A row is shown only when `documents().viewable` lets the caller read the document; the counts are numbers only and are not scoped. The old `GET /process/types/:type/runs` stays (the drawer's Việc làm tiếp and Nhật ký tabs use the per-document view).
- **Kẹt** is read from `approvalTasks` and `active`, never by walking the diagram: (a) an open task has `dueAt` and `overdueHandledAt` (the sweep marks it even when the step does nothing on overdue); (b) a waiting step has no open task, or all its holders are locked (`locked`) or sit in no active unit (`noUnit`: not a member, head or deputy of any effective unit; only judged once the organisation has one effective unit, `runsContext` in `server/routes/process.ts`); (c) no `dueAt` and a wait over max(3 days, 3 x the average). Deviations: the average (c) is per type, not per step (a task row does not name its diagram step); the history of who left a unit is not kept, so `noUnit` means "in none now". At most 1000 running runs are scanned for the `stuck` view and count (`stuckCapped`).
- **Thay hẳn một người:** `GET /approvals/admin/replaceApprover/preview?fromUserId=` and `POST /approvals/admin/replaceApprover {fromUserId,toUserId,moveOpen}`, both need `approvalFlows` and `delegations`. One transaction saves a new version of every current flow naming the person (author = the actor, audit `approval.flowUpdate` with `details.replacedApprover`), then each pending task is moved like a transfer (`approval.transfer`, reason "Thay hẳn người duyệt"); a task whose new holder submitted the document stays (`kept`). A run already open keeps its own snapshot: its steps not started yet are not changed. No receipt: running it twice finds nothing left to move.
- **Parallel on screens:** `progress` rounds carry `active`; `ApprovalProgress` groups levels with the same `after` into one "Song song" row of lanes (`progressRows` in `components/approval/model.ts`), and the Inbox's sent rows say "Đang chờ A và B" (`waitingTitles`, more than two: "N bước song song"). "Hôm nay" in the step panel now ends with "Đang uỷ quyền cho X đến dd/MM" (`roleHoldersOf` returns `delegate`).
- **Client:** `client/pages/settings/process/{runs,run-detail,run-diagram,runs-model,hint-bar,replace-approver}`; the run's diagram is the flow `Canvas` read-only with `path` dimming and a `tone` per card (done, waiting, stuck). The Uỷ quyền tab shows the locked-person hint and opens the drawer at `delegations/replace?from=`.
- **Not built:** the "Hỏi AI" button on a stuck run (AI đợt 2b); `run-detail.tsx` leaves an empty `data-ask-ai-slot` span beside the stuck strip's button. Locale: `client/locales/luot-chay/`.
- **Checks:** `tests/server/approval-runs.test.ts` (access, a parallel run with two waiting steps, the Kẹt cases locked, noUnit and overdue, replace and its `peers`; the two org-dependent tests stay last in the file because creating a unit changes who counts as out of every unit), `tests/client/approval-parallel.test.ts`; `scripts/ui-audit/runs-shots.mjs` (screenshots at 4 widths from `scripts/ui-audit/fixtures/runs.mjs`, waits for real content; `TIMING=1` times open drawer / change tab / change filter inside the page). `run.mjs --paths id=/route,… --fixture runs` audits just these routes without building the screen list.
- **Run diagram:** a Điều kiện whose taken branch is known folds the other branches into one dimmed label "N nhánh khác: không khớp" (`foldGraph` in `run-diagram.tsx`, `Canvas` prop `dimBranches`). `replacePreview` also returns `peers` (people who approve the same types now, most pending tasks first); the picker of the new person lists them first (`UserPicker` prop `suggested`).

## AI in the flow page (đợt 2b, 2026-12-14; docs/design/luong-duyet-dag.md 5b)

`server/agents/approval-provider.ts` (`ApprovalAiProvider`) gives the chat panel four tools in the scope `approval-flows`: `approval_flow_read`, `approval_route`, `approval_run_status` (all need `settings:process` read; the last two by document number also need the document in the person's own view scope, else "không có quyền xem chứng từ này", the same as for a number that does not exist) and `approval_flow_propose` (needs `approvalFlows` AND `erp.assistant` use). There is **no save tool**: the model proposes, the person presses "Lưu luồng". A proposal is `normalizeGraph` + `checkFlow` (`ApprovalService.checkProposal`) and an unknown role is refused so the model asks. The plugin keeps ONE action source, so the action `approval.flows` is added to `extraAgentActions` (`reports-provider.ts`), never provided a second time (that dropped the report actions). The scope is added to every native chat (`nativeChatScopes`); the Vietnamese guide is told only when the page context holds an `approvalFlow` item (context kind registered in the provider, resolved for people who may read the process settings).

The flow page publishes itself to the cards through `client/agents/approval-bridge.ts` (the cards live in the agent panel, outside the page tree): `visit`, `revision` (counts every edit/undo/redo), the graph, `place`, `undo`, `tryWith`. `client/agents/approval-cards.tsx`: "Đường đi" (`approval_route`) and "Đề xuất" (`approval_flow_propose`). A proposal goes on the diagram by itself only if the card was first seen live (not history, not a shared reader), asked of this page (`visit` from the saved browser snapshot `approval-flow-draft`) and `asked.revision === page.revision`; otherwise the button "Đặt lên sơ đồ" / "(thay các sửa chưa lưu)". "Bỏ đề xuất" is exactly one undo, offered only while the diagram is still the proposal. The doors ("Hỏi AI", "Tả bằng lời…" in the "+" menu, the box of an empty page) are absent, never disabled, without `erp.assistant` use or a chat model (`GET agents/models` lists at least one service with a model; the plugin has no `agents/defaultModels` route in beta.26); the two that build also need `approvalFlows` (`client/pages/settings/process/flow/ai.tsx`, `useFlowAiDoor`). `POST /process/types/:type/draft` takes `{ text, at?, graph? }` and answers `{ graph?, issues, changes, question? }` of schema 2 (`server/approval/ai-flow.ts`, two tries, the problem fed back); the old lanes draft `designs().draftFromWords` is no longer called. Tests: `tests/server/approval-ai.test.ts`, `tests/client/flow-ai.test.tsx`.

**Through an agent on a runner (2026-12-14).** A runner takes no tools by scope, only the commands of the application's CLI, so the same four questions are `erp2 approval types | flow <type> | route --file | status <type> <no> | propose --file` (`server/routes/ai-approval.ts`, routes `/api/ai/approval/*`, `x-cli.action` = `approval.flows`, `CLI_ACTIONS['approval.flows']` = `settings:process` read; `propose` checks `approvalFlows` AND `erp.assistant` use itself). Chat tools and commands both call `ApprovalAiService` (`server/approval/ai-service.ts`), so rights, "không có quyền xem chứng từ này" and the refusal of an unknown role are one code. A command accepts the type key or its Vietnamese title (folded, unique match, else it lists the matches). `approval propose` saves no flow: it checks the diagram as a save does and keeps it in the table `aiFlowProposals` (migration `202612141200`, row id unguessable, `userId`, `type`, JSON body, `expiresAt` = 2 hours; expired rows go with the next proposal; any process serves it) and answers `path` = `/settings/process/definitions/<type>?proposal=<id>`. `GET /api/ai/approval/proposals/:id?type=` is the page's own read: session only (a run's scoped key gets 403), only the person it was made for, only for its type, else the same 404 `PROPOSAL_NOT_FOUND` for missing, expired or someone else's. The flow page (`flow/proposal.tsx`, `useProposalOnPage`) reads `?proposal=` once the right `approvalFlows` is known, puts the diagram on as ONE edit (`history.edit`, so Hoàn tác drops it) and draws a strip: AI's proposal, number of changes, "Bỏ đề xuất" (one undo, only while the diagram is still the proposal; later it says "Đóng"). A person without `approvalFlows` or with an expired link gets the strip with a sentence and nothing on the diagram. `proposal` is removed from the address after "Lưu luồng", "Bỏ đề xuất" and "Đóng", or the new version's page would place it again. It reuses `history.edit` and the placement of the cards' `placeProposal`; there is no second mechanism for the diagram.

The guide of a runner agent is `server/agents/approval-guide.ts` (Vietnamese, with `flowSpec()`): commands, ask when unclear (an amount, a role), never "đã lưu", and the answer must carry the `path` as a Markdown link. It reaches agents through `extraRunnerInstructions` and `extraAgentActions` (`reports-provider.ts` composes `agents.setDefaults`; `ApprovalAiProvider.boot` adds its words and action then calls `applyDefaults()` again, because the reports provider boots first). **Page context on a runner turn: yes.** The plugin renders the message's page context into the run input (`renderPageContext`: `route`, `objects` such as `{kind:'approvalFlow', id:<type key>}`, and `ui` items such as the `approval-flow-draft` snapshot with the graph being edited), so the guide tells the agent to read the type from that object and to start a proposal from that graph. It exists only while a door is open (`useAgentContext` is registered when `door.ask`).

Doors (`useFlowAiDoor` in `flow/ai.tsx`): "Hỏi AI", "Tả bằng lời…", the box of an empty page and "Hỏi AI" of a stuck run open for who holds `erp.assistant` use AND the panel AND (a model service OR an online agent on a runner). The second is read from the plugin's `GET agents/chatAgents` (agents this person may chat with, `availability.online`, `id` other than `online`), which already applies each agent's `chatRoles`. Only a runner: "Tả bằng lời" does not call `POST /process/types/:type/draft`; it opens the chat (`openChat({ draft, uiSources:[approval-flow-draft], agentId })`) with the sentence in the composer, and the person sends it (the plugin cannot send for them). With a model service the old way stays. Tests: `tests/server/approval-ai-cli.test.ts`, `tests/client/flow-ai.test.tsx`.

## Trạng thái and Nhật ký tabs (đợt 4, 2026-12-14; docs/design/luong-duyet-dag.md 5.10)

- **Trạng thái** (`flow/states-tab.tsx`): the state diagram on the left, a "Theo trạng thái" column on the right with one block per state (`stateInfo` order): "Đi tiếp", the parts, the parameters bound to it (a transition's parameter sits in its `from[0]` state, an unbound one in the first block), and the follow-ups read only. Parameters are edited in place with the tab's own `SaveBar`, Ctrl/Cmd+S and `DiscardScope`; no "Sửa" gate. `PUT /process/types/:type/parameters` needs `Idempotency-Key` (400 `OPERATION_KEY_REQUIRED`). A stale `expectedVersion` answers 409 `CONFLICT` with `error.metadata = { version, savedByName, savedAt, values }` (the API field is `metadata`, not `details`): the tab takes it as the new base, keeps the typed values and says "X vừa đặt …" under a field both changed. `GET /process/types/:type` no longer carries `stats`/`statusCounts` (the page shows no document figures); each parameter has `binding` (`{state}` or `{transition}`, `null`) and each follow-up `on` as an array plus `retry`.
- **Nhật ký** (`flow/log-tab.tsx`, `version-pane.tsx`, `log-words.ts`, `log-data.ts`): `GET /process/types/:type/log` (`server/approval/log.ts`) merges three sources by `(at, id)` with a cursor: flow versions (`f:`), Cần duyệt switched (`a:`, audit rows with `fields.active`) and parameter versions (`p:`); filters `kinds` (comma list), `actorId`, `from`, `to`, `limit` ≤ 100. It sends codes, not sentences: the browser words each `FlowChange` (`changeSentence`, `luongDuyet.log.change.*`). A version line carries at most 3 changes and `more`. The address is `?tab=log&version=5&compare=6`; a line that is not a version opens the shared audit drawer at the child route `log/:eventId` (page id `processLogEvent`, needs `settings:audit.events` read; without it the line is plain text). Needs no new index: the three sources are read by the indexes they already have.
- **Diff** (`packages/approval-graph/src/diff.ts`): `diffFlows(before, after)` lists changes by node id in reading order (a fork or branch added with steps is ONE change listing their titles); `mergeFlows` draws both as one diagram, removed nodes left where they stood. The package `dist` must be rebuilt (`npx tsc -p tsconfig.json` in the package) after editing it, because consumers read `dist/index.d.ts`. `GET /approvals/types/:type/flowVersions/:version/changes?against=` gives the same list; `GET /approvals/flows/:flowId/versions/:version` is `Cache-Control: immutable` and adds `savedByName`, `usedFrom`, `usedTo`; the browser also keeps each version for the session (`loadVersion`).
- **Compare marks** are the optional `marks` prop of `canvas.tsx` (node id or `fork:branch` → add/remove/change; green frame, dashed red frame with strike-through, amber frame); the phone list takes them as a `<style>` by `data-node-id` because `phone.tsx` has no such prop. A version saved before diagrams (schema 1) shows its levels as a numbered list: no diagram, no comparison. There is no "restore this version" button (owner decision Đ4-3).

## The road on the document and in the forms (2026-12-23)

- Saved document: `road-model.ts` + `road-view.tsx` (strip, returned or changed notice, "Quy trình" tab) from `GET /work/route/:type/:id`, drawn by `record-page.tsx`. No strip when the flow asks nobody (`asksApproval`).
- Entry form: `send-strip.tsx` + `send-preview.ts`, or `pages/work/work-form-bar.tsx` when opened from a work item, put under the lines through `AboveBarContext` (`short-form/above-bar.ts`).
- The note of a resending is the submit step's `reason` (`resend-note.ts`); the run keeps it as its message and `rounds[].changes` holds what was changed.
- A sent-back order is edited like a draft (`live` in the sales and purchase order fields).

## The strip under an entry form (#206, 2026-12-25)

- Whoever approves and whoever receives the work must be told apart at a glance: two differently drawn lines ("Cần duyệt" with faces, then "Duyệt xong, **Thủ kho** giao hàng"), never one chain of names with arrows.
- Only departments that really get work are named: the form sends the goods on its lines (`items`, `goodsOf` in `send-preview.ts`) and each work step answers for them (`applies` in `assignment/steps.ts`, the rule of its `measure` without quantities). No goods chosen: nobody is named. A new work step whose work depends on the kind of goods declares `applies`.
- Nobody approves: "Không cần duyệt" with the condition met, then the receivers, and NO button that opens a box.
- "Xem mức duyệt" opens the steps as numbered cards and, for a flow that splits on a condition, every road (`send-levels.ts`) with this paper's marked. The trailing "duyệt" of an automatic step name is dropped there. The flow diagram (`road-diagram.tsx`) stays with the sent document only.
