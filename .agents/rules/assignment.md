# Work assignment ("Phân việc")

The design is [docs/design/assignment.md](../../docs/design/assignment.md); what was built and why it differs is in
[build-decisions.md](../../docs/design/build-decisions.md), phase 10. The code is `server/assignment/` (`service.ts` the
`AssignmentService`, `notify.ts` the notices and their template scenarios), the provider
`server/providers/assignment.ts`, the API `server/routes/assignment.ts` and the migration
`202611212200_create_assignment`. `tests/server/assignment.test.ts` covers every scenario of the plan and the
performance budgets; it is the example to copy.

## How it plugs in

- `AssignmentService` is the process's `WorkGate` (`server/process/work.ts`), registered under both
  `assignmentServiceToken` and `workGateToken`. The engine calls `afterStep` inside every step's transaction and
  `settled` after it; `DocumentService.create` calls `prepareCreate` before its transaction and `created` inside it (a
  queued item is taken by the maker); deleting a document below calls `removed`; "Tạo ▾" asks `creatable`; the draft of
  "Lập B" for a split item asks `itemLines`. Never write `workItems` from feature code.
- The hand-overs between modules are declared in `server/assignment/steps.ts`, each with a `measure` giving
  `{done, left, lines}` from the module's own remaining-quantity calculation. **Work is done when `left` is 0 by
  confirmed documents**, or the source is closed; a draft never finishes it, and cancelling, returning goods or
  reopening the source brings it back. A new hand-over is a new entry there; never compute a remaining quantity twice.
- A module may still opt a step in on its execution part: `process.execution.parts: [{ key, type, title, work: { on?,
splitLines? } }]` (`on` defaults to `approved`). Nothing is made until an administrator turns the step on in
  System settings › Quy trình › Phân việc (`workSteps`); every save is a new `workStepVersions` row and an item keeps
  the version it was made under (its deadlines).
- A document that names its source in a field instead of the chain (sales invoice and work order from an order,
  purchase invoice) is shown beside the chain by `documents.useRelated` (`server/providers/assignment.ts`); it takes no
  part in Huỷ or data scope.
- A step off, or a source naming no unit (rule `sourceUnit` or `field` with the field empty), makes no work: whoever may
  create from the source does, as before phase 10.
- Every change of an item runs in one short transaction that locks the source's `doc_registry` row (`engine.lock`), then
  the item row (`work_items … FOR UPDATE`, skipped on SQLite), in that order everywhere, and writes back only if `seq`
  is still the one read (`ITEM_TAKEN` otherwise, "đã có người nhận"). Keep that order in new code.
- The source's `viewerUsers` (assignees of open items) and `workUnits` (every unit an open item went through) are
  rebuilt from its open items at the end of each change (`syncSource`): that is what lets an assignee open the source
  without Xem, and a dispatcher see the sources of the work their unit holds or gave down. `DocumentService` reads
  `workUnits` against `dispatchedUnits()` (head, deputies and named dispatchers).
- Round robin's position is `orgUnits.intakeCursor`, written by `OrganizationService.nextInTurn` under the unit row's
  lock inside the item's transaction; it never raises the organisation version. "Ít việc nhất" counts the assigned items
  of every candidate in one GROUP BY; a tie goes to the first in the unit's order (`orgUnitAutoAssignees.sortOrder`,
  else members in the snapshot's order).
- A system administrator passes the create gate (`prepareCreate`, `creatable`) without taking the item: it stays with its
  holder and finishes by confirmed quantities.
- Giao thẳng to a person with an active approval delegation (`approvalDelegations`, matching the source or target type
  when the delegation names types) goes to the delegate, one step only. A disabled person or delegate sends the item
  to the unit's dispatch queue.
- Intake reads only through the organisation snapshot (`intakeOf`, `dispatchersOf`, `dispatchedUnits`,
  `directMembers` in `server/organization/tree.ts`); writes go through `OrganizationService.setIntake` (audited
  `org.intake`).

## Endpoints (all under `/api/work`, signed in)

Someone else's item is 404 whatever the role; who may act is the person's place in the unit, never a role grant.

- `GET /work/count` → `{ assigned, queue }` (one indexed statement, no transaction).
- `GET /work/badge` → `{ mine, approvals, unclaimed, total }` for the "Công việc" entry (`mine` is assigned work and ToDo); the counts are one statement.
- `POST /work/route/preview {type, id?, values}` and `GET /work/route/:type/:id`: the whole road of a document
  ([approval.md](approval.md), "Sent back, sent again, and reading the road").
- Items carry `summary` (party, goods, done, left, uom, drafts, amount only when the price group is visible), `title`
  and `assignedBy`. `view=unit` is the dispatcher's whole-unit list.
- `GET /work/items?view=mine|queue|done&unitId=&limit=&cursor=` → `{ items, nextCursor, units }`; `units` are the
  queues the caller works (`role` `dispatch` or `pool`) for the unit filter. Items carry `source`/`target` (type, title
  key, tone), `unit`, `assignee`, `lineIds`, `splitLines`, `dueAt`, `overdue`, `note` (the reason it was given back).
- `GET /work/items/:id` → the item plus `sourceStatus`, `lines` (`{ id, position }`) and `actions` (create, giveBack,
  dispatch, selfAssign, split, claim, takeBack).
- `POST /work/items/dispatch {itemIds, userId|unitId}`, `/work/items/selfAssign {itemIds}`, `/work/items/:id/claim`,
  `/:id/return {reason}`, `/:id/takeBack`, `/:id/split {lineIds}`. Refusals: `ITEM_TAKEN` 409, `ITEM_NOT_OPEN`,
  `NOT_ALLOWED` 403, `TARGET_INVALID`, `LINES_INVALID`, `REASON_REQUIRED`.
- `GET /work/units/:unitId/candidates`: "Chia cho…" (members and dispatchers with `open`, sub-units with `mode`).
- `GET /work/documents/:type/:id`: the work of one source for the record page (needs the right to view it).
- `GET /work/steps?type=` (`settings:process` read), `PUT /work/steps/:stepId` (`settings:process` `assignment`,
  `expectedVersion` → 409 `STEP_CONFLICT`).
- `GET|PUT /work/units/:unitId/intake` (`settings:org.units` read / update). `GET` lists in `autoAssignees` members
  only. A person who leaves a unit (moved, removed, their units replaced on the Users page) leaves its Chia tự động
  list in the same transaction (`OrganizationService.dropAutoSeats`, one `org.intake` row); when that empties the list
  of a unit in `auto` mode the unit goes to `dispatch`, since an empty list deals to every member while the router had
  already sent the work to the dispatchers. The undo of a move puts the place back, and `auto` when it was left and the
  intake is untouched since. Migration `202611241000_drop_left_auto_assignees` (irreversible) removed the names left
  before 2026-11-24 by the same rule, with no trail row.
- `GET /work/units/:unitId/steps` (`settings:org.units` read): the enabled steps whose receiver is fixed to this unit
  (`targetRule: 'fixed'`, `targetUnitId`), each a `WorkStepView` with `targetUnitIntake` (the unit's intake mode), for
  the unit's "Nhận việc" tab; 404 `ITEM_NOT_FOUND` for an unknown unit. Steps choosing the unit by rule are not listed.
  Tests: `tests/server/role-units.test.ts`.
- Notices open `/inbox?workItem=<id>`; their key is `work:<item>:<seq>:<kind>:<user>`. Channels follow the table of
  assignment.md (`CHANNELS` in `notify.ts`); push goes through the `erp2.assignment` `beforeSend` hook, which drops a
  notice once the item no longer concerns its recipient. Every change writes its notices to the notice outbox inside
  its transaction (`finish`, source `assignment`, scope `work:<item>` or `work:many`), with their words already built
  (titles, unit, deadline, actor), and a job hands them to `WorkNotifier.deliver` after the commit, so a crash after
  the commit no longer loses them ([notifications.md](notifications.md), "The outbox").
- A change inside a step's transaction reads the tree with `snapshotFor(tx)`: one version query, the tree from memory
  while that version is current ([organization.md](organization.md), "Reading the tree").

## The sweep

`AssignmentService.sweep`, every minute on the `erp2.assignment` schedule: at most 500 items per pass and kind, each in
its own transaction. Past `dueAt` it reminds the dispatchers (queued) or the assignee (assigned); past `escalateAt`
(one more deadline) it tells the head of the unit above (queued) or the dispatchers (assigned). It also moves assigned
work whose person left the unit that gave it or was disabled back to that unit's dispatch queue (`work.requeue`), so a
departure takes effect within a minute, not in the organisation's write.

## Audit

Moves are `data` rows on the source (`work.create`, `dispatch`, `selfAssign`, `claim`, `return`, `takeBack`, `split`,
`done`, `cancel`, `reopen`, `overdue`, `escalate`, `requeue`) with `details.workItemId`; a step save is an `admin` row
`work.stepUpdate` (object `work.step`, module `process`); a unit's intake is `org.intake`. A new action needs its place
in `client/pages/settings/audit/model.ts` and a name in the three client locales (`audit.actions.work.*`).

## The screens

- Inbox ([inbox.md](inbox.md)): the work assigned to me and my queue are rows of the one Inbox list (`?workItem=` opens the
  drawer with `WorkPanel`); a pool item has "Nhận việc" on the row (desktop) and in the drawer. The old bulk dispatch table
  of the queue is gone; "Chia cho…" is in the drawer of one item.
- Shared components in `client/components/assignment/`: `WorkPanel` (an item with its action bar: Lập B, Trả lại,
  Nhận, Chia cho…, Tự làm, Tách dòng, Chia lại), `DispatchDialog`, `SplitDialog`, `model.ts` (shapes, query keys,
  `useRefreshWork`, `workRefusal`). A work item's status is a grey `StatusBadge tone='neutral'`, never the document
  palette.
- Quy trình: section "Phân việc" on a type's page (`client/pages/settings/process/work-steps.tsx`, shown only when the
  type has a work step).
- `storage/ui-workflow/assignment/check-mocked.mjs` checks every screen with real-shaped data on phone, both tablets
  and 1440, since the dev database has no document type.

## Work is received by module, on a role (2026-12-23)

- Table `workReceivers` (migration `202612301300_work_receivers`): one row per document type, its role, the way
  (`dispatch` "Trưởng phòng chia", `pool` "Ai rảnh thì nhận", `direct` "Luôn giao một người") and the person. Nobody
  receives a type: no work is made for it. A unit's intake settings no longer route work.
- A role's queue is a unit of the snapshot, `@<role key>` (`server/assignment/receivers.ts`). Members are whoever
  holds the role in effect, dispatchers `headsOver`: the heads and deputies of each holder's unit, else of the nearest
  unit above with one who can still sign in, else the administrators (the screen warns). Read it with
  `AssignmentService.snapshot(tx?)`, never the organisation's own, wherever a queue is involved.
- The API is `GET`/`PUT /api/work/receivers`; the role screen sends `receivers` with `PUT
  /api/erp/permissions/roles/:key/levels` in the same transaction. Test: `tests/server/work-receivers.test.ts`.
- A step's "target unit" under Quy trình › Phân việc is stored but no longer decides anything.

## Work that runs on to the next department (2026-12-23)

- A step may declare `ready` (`server/assignment/steps.ts`): its work is made at the step only when it can be done, else
  at the first later paper below the source that finds it can (`makeWaiting`). `workOrder.produced` waits for the
  materials of the order's first operation; an order without operations, or without a transfer, is ready at once. While
  a job card of the order is unconfirmed the work's button is "Làm" and opens the earliest one (`summary.card`).
- `server/assignment/supply.ts` says whether the goods of `workOrder.issue` and `salesOrder.deliver` are on hand, for a
  whole page at once (`summary.supply`). An approved paper that brings goods in (`BRINGS_GOODS`) tells the holder, or
  whoever may take it, once when an open work turns from waiting to ready (kind `supplied`, key without `seq`). Two
  papers approved at the same instant on PostgreSQL may each see only its own part and both stay silent.
- Creating the document takes a shared-queue item (`takes`), so nobody has to press "Nhận việc" first. A queue the head
  shares out is refused with `context: 'waiting'`; a taken item with `context: 'held'` and the holder's name.

## Submission keys

Every work action requires an `Idempotency-Key` and joins the submission receipt inside its transaction: dispatch,
selfAssign, claim, return, takeBack and split under `/api/work/items`, and `PUT /api/work/steps/:stepId` (the replay
comes before the version check). A retried Trả lại notifies once. The receipt helper and its rules are in `server/shared/operation-receipt.ts` and [architecture.md](architecture.md), section 5.

- Left out, naturally idempotent: `PUT /api/work/units/:unitId/intake` (sets a value).
- Client: the work panel, the Chia cho dialog, the queue actions and the work-step
  editor send the key from `useSubmission`.
- Tests: the last test of `tests/server/assignment.test.ts`.

## The "Công việc" page (2026-12-23)

`/work` (`client/pages/work/`) is the one place for work: mine, approvals, and my unit's queue. `/todos` redirects there. In a short edition (`fullEntry` off) hand ToDos are neither listed nor counted. A claimed pool item has `assignedById` = the claimer ("Tự nhận").

- A work link is the create page of the target with `?source=<type>:<id>&workItem=<id>`
  (`client/components/assignment/use-work-links.ts`). A create page work can lead to must read `source`: the
  purchase receipt page once read only `order` and opened empty from work.
- In a queue's tab, the person who holds an item sees the same make button as in "Việc của tôi"
  (`MakeButton`), so what was just claimed is started from the same row. In a `pool` queue the other holders of the
  role still see the item there with its assignee's name (mockup dv-q13); it is no longer claimable.
- Overdue in a role's queue: the first deadline reminds those who share it out; the second tells the heads above
  their departments (`headsAbove`), else the administrators. `escalatedAt` under the item's lock keeps it to once.
- The queues are cached by a stamp (performance.md); a new input of `withRoleQueues` must enter `queuesStamp`.
- The organisation's own snapshot knows no role queue. Whoever lists queues or decides who may read a source adds
  them: the list route reads `AssignmentService.snapshot()`, and document scope adds `WorkGate.roleQueuesOf` (heads
  and deputies only, so nobody else costs a query).
