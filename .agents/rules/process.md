# Document process

The design is [docs/design/process.md](../../docs/design/process.md) (with [approval.md](../../docs/design/approval.md)
for phase 9); what was built and why is in [build-decisions.md](../../docs/design/build-decisions.md), phase 8. The code
is `server/process/`, the provider `server/providers/process.ts` and the settings API `server/routes/process.ts`; a
document's own steps are on `server/routes/documents.ts`. `tests/server/process.test.ts` covers every scenario and is
the example to copy.

The role page shows the settings item `process` (`PROCESS_SETTINGS`) with titles `appText('process.permissions.*')`,
resolved from `client/locales/*.ts` in the `erp2` namespace. A new action on it needs
`process.permissions.actions.<name>` in en-US, vi-VN and zh-CN, or the matrix shows a humanized key;
`tests/server/permission-titles.test.ts` fails until it exists.

## Declaring a type's process

- Every document type gets the approval part (Nháp, Đang duyệt, Bị trả lại, Đã duyệt, Đã huỷ) without declaring
  anything. A catalog cannot have a process.
- Declare `process.execution.parts` only when documents are created from this one: one part per downstream type,
  `{ key, type, title, overrun? }`. `title` is a translation key. A type with an execution part gets the actions
  `pause`, `resume` and `close` on the role page automatically.
- The downstream type declares how it copies from the source in `process.from.<sourceType>`: `fields` (target field ←
  source field) and, to track quantities, `lines: { line, from, fields, quantity: { from, to } }`. The source must be
  in the type's `sources`, the quantity fields must be numeric; the registry refuses the type otherwise.
- `process.parameters` declares the type's tunable values (`percent`, `number`, `integer`, `days`, `boolean`, with
  `default`, `min`, `max`); `overrun` on a part names one of them. `bindings: [{ state } | { transition }]` places a
  parameter on the diagram (a part's overrun parameter defaults to the `active` step); the type detail sends them as
  `diagram.description.parameterConfiguration` (`diagramParameterConfiguration`), and the settings page opens the
  parameters dialog from the diagram. Never read a parameter from anywhere but
  `engine.parameters.valuesFor(connection, type, record.paramVersionId)`: a document runs on the version it was
  created under.
- `process.rules.<transition>` adds a business check; return `false` or `{ code, message }` to refuse.
- `process.followUps` are work a step causes (`{ name, on, title, retry?, timeoutMs?, run(ctx) }`). They run after
  commit, in the background, with retries, and must be idempotent: `ctx` carries the idempotency key, and a run may be
  repeated by "Chạy lại". Resolve services through `ctx.resolve(token)`; never open the step's transaction again.
- Changing the steps of a type that has documents means a new `process.version` with the old one kept in
  `process.previous`: a document stays on the lifecycle named in its `processDefinition`. Versions are only ever added.

## The type's migration

A document table needs, besides the columns of [documents.md](documents.md): `paramVersionId` (`string(64)`,
nullable), `lifecycleVersion` (`integer`, nullable), `statusChangedAt` (`datetimeTz`, nullable), `processDefinition`
(`string(100)`, nullable), and per execution part `progress<Part>` (`decimal(7, 2)`,
nullable, with an index, since the list filters and sorts by it). A line table that is copied or tracked needs
`sort` (`integer`, nullable). The lifecycle tables and `processParameterVersions` come from
`202611211800_create_process`; do not create them again.

## Changing state

- Never write `status`, `statusChangedAt`, `lifecycleVersion` or `processDefinition` yourself, and never call
  `setStatus`-style updates outside tests. Steps go through `DocumentService.transition` (or `cancel`); creation goes
  through `DocumentService.create`, which locks the sources, checks what remains, links lines and starts the record on
  its lifecycle in one transaction.
- Automatic steps (start, revert, complete, reopen) come from `engine.settle` after a downstream document changes
  category; do not fire them from feature code. They are audited as the system with the cause.
- A part by quantity whose source has nothing to measure (no lines, or every quantity 0) is full once one counted
  downstream document exists, like a part by count (docs/design/process.md, "Hoàn tất"): 100%, so the record completes;
  cancelling it brings 0% back. Do not special-case such a record as "never complete".
- Statements inside the save use `tx.client<Knex>()` with physical names (`doc_registry`, `doc_links`), as numbering
  does; a migration renaming those must update `server/process/progress.ts`. Keep `settle` at a constant number of
  statements; the test measures it.

> The type page, step and case drawers, the design drawer and `stepStats` described below are replaced by the branch diagram: see `approval.md`, "Flow screen: the branch diagram". Read what follows as history.

## Work after a step

The engine calls the work gate's `settled` after every transition, so a remaining quantity is measured again
([assignment.md](assignment.md)). A feature never marks work done itself.

## Approval flows (phase 9)

The approval engine is the registered `ApprovalGate` (`server/process/approval.ts`); see
[approval.md](approval.md). `prepareSubmit` decides before the step's transaction whether Gửi duyệt goes to review or
straight to approved, `openRun` writes the run inside it, `guard` refuses Rút lại, and `afterStep` ends the run on Rút
lại and Huỷ. The system fires `approve`, `return` and `reject` with `SYSTEM_ACTOR`. Without a flow on the type, Gửi
duyệt approves at once and is labelled "Xác nhận".

**Huỷ is Frappe's "Permanently Cancel <number>?"** (`form.js:1340`): the question and nothing else. No reason is asked or
required (`cancel` validates with `reasonOptional`; the routes take `reason` as optional and a reason an automatic cancel
sends is still kept in the log), and the dialog carries no per-type notes. A draft has Xoá and no Huỷ, on the server too: Frappe
refuses docstatus 0 to 2 (`document.py:1809`), so `cancel` is not a step from Nháp (`CANCELLABLE_STATUSES`, the `from` of the step
in `lifecycle.ts`) and a call on a draft answers `NOT_CANCELLABLE`. Code that must undo a draft it made deletes it (`remove`). The
reasons kept in old logs stay as they are.

## Quy trình duyệt screens (2026-12-12, docs/design/lam-lai-5-module.md)

`client/pages/settings/process/`: the type page lists the flows as rows ("Mọi chứng từ" first, then the cases in the order they are tried); a row is `+ step + step +` on a desktop and a numbered list with one "Thêm bước" on a phone. A chip shows a few words (`approverShort`) and keeps the sentence as its tooltip; "Duyệt xong thì: Ghi sổ / Đã duyệt" is said once under the rows. The step drawer (`steps/new?flow=&at=`, `steps/:flowId/:index`) and the case drawer (`cases/new`) share `ApproverField`; the summary under them says the approver exactly as the select does (`approverWho`). "Cần duyệt" is derived from the flows (the server has no flag of its own); `GET /process/types` returns `stepCount` for the list's "n bước". The old page `flows/new` redirects to `cases/new`.

### Step options and case editing (2026-12-12)

The rare settings of a step (reminder, deadline and what happens when overdue, "no adding", "no handing over", where a rejection returns to, what a resubmission does, an empty step) live in the step drawer as `LevelExtras` (`level-extras.tsx`): an open row with × for each one the step has, the others as small "+ …" text buttons. No switch, no fold. The whole-flow settings (name, condition, saved versions with a read-only view) are in the "Sửa trường hợp" drawer (`cases/:flowId`, `case-edit-drawer.tsx`); active/paused, order and delete are in the row's ⋮ menu; moving a step up or down is in the step's menu. `/process/flows/:flowId` redirects to the type's page; only `?version=` still opens the read-only editor view. Adding a setting to `FlowLevel` means adding it to `EXTRAS` in `level-extras.tsx`.

## Round 2: off means one line (2026-12-12, docs/design/vong-2-danh-so-quy-trinh.md)

On a type page "Cần duyệt" decides the whole page. Off: only the switch and one line ("Ghi sổ ngay khi lưu" for accounting types, "Duyệt ngay khi gửi" otherwise); no flows, no "Thêm trường hợp", no diagram. First turn-on for a type with no flow creates the default flow with the step "Trưởng đơn vị của người lập" (`turnOn()` in `definition.tsx`) and opens that step's drawer. The state diagram is not on the page: the "Sơ đồ" button (only when on) opens the route drawer `diagram` (`diagram-drawer.tsx`). The type list has the filter Tất cả / Đang cần duyệt and a green "n bước" badge; `definitions.tsx` passes `TypesOutlet.reloadTypes` so a switch refreshes the list. The header wraps (`flex-wrap`, switch `shrink-0 whitespace-nowrap`) so it never clips at 1280 with the sidebar open. The delegation drawer uses presets (3/7/14/30 days, Khác) and "Mọi loại / Chọn loại" instead of two datetime inputs and 25 checkboxes.

## Round 3: the flow as a tree of lanes (2026-12-12, sketches in storage/ui-workflow/vong-3/quy-trinh-danh-so, v2 to v6)

This replaces the type page, the step drawer and the case drawers described above (`definition.tsx`, `flows-panel.tsx`, `step-drawer.tsx`, `case-drawer.tsx`, `case-edit-drawer.tsx` and `case-redirect.tsx` are gone; they are in git history before this change). The old addresses `flows/new` and `flows/:flowId` still redirect (`flow-new-redirect.tsx`, `flow-redirect.tsx`).

**Screens.** `definitions.tsx` is one dense table of every type grouped by subsystem (columns Loại, Duyệt, Luồng, Đang chờ; a type with cases has one sub-row per case). A row opens `design-drawer.tsx`, the drawer route `processDefinition` (`:type`, width `DRAWER_WIDTH.processDefinition`) that still holds the child drawers `diagram` and `parameters` through `design-outlet.ts`. The drawer is: head (name, "Cần duyệt" switch, Sơ đồ, Tham số, Lịch sử chạy), three figures from `stats`, "Thử luồng" (`design-try.tsx`), "Chia theo" (`design-split.tsx`), the lane tree (`design-tree.tsx`) and a footer with the effect of the change and "Lưu luồng". A type with no flow shows `design-templates.tsx` ("Bắt đầu từ một mẫu": Mẫu gợi ý, Chép từ loại khác, Tả bằng lời).

**Model.** `design-model.ts` is pure: a type's saved flows are lanes (cases in `sort` order, the default last); a lane is a saved flow whose conditions are one shape on the field the draft splits by. `splitModeOf` decides the splitter from the field kind: number or date = `scale` (lanes `gte X`, `gt` is read too), choice = `choice` (`eq`/`in`, one chip per value, drag or tap then the lane), boolean = `yesno` (two lanes `eq 'true'/'false'`), unit, person, catalog = `generic` (each lane's condition is edited with `ConditionsEditor`). A draft whose lanes do not fit the field's own shape is shown as `generic` (never lose a condition). Nothing here names a field: the fields come from `GET approvals/types/:type/fields` (now with `options` and `catalog`). `design-issues.ts` finds the chips (empty lane, shadowed lane, two lanes alike, role nobody holds, the submitter approving, one person twice in a row, deadline far above the real time, one person carrying most) and their one-tap fix; only an empty or shadowed lane blocks saving, the ones that come from the sample document do not. `design-save.ts` writes the difference against the saved flows one request after another (PATCH changed, POST new, DELETE or `active:false` removed, `flowOrder`); a refusal stops there and the drawer reloads what was saved.

**New read-only API** (all `auth.required()` plus the process permission; logic in `server/approval/design.ts`, `ProcessDesignService`): `GET /process/types/:type/valueCounts?field=` (30-day counts per value; 20 buckets for a number or date, from at most 20,000 newest rows), `GET /process/types/:type/stepStats` (average time per step and per person, at most 5,000 tasks), `POST /process/types/:type/impact` (needs `approvalFlows`: the 500 newest documents of 30 days through the saved flows and through the draft; counts per lane, changes, the first 20 affected), `GET /process/roleSuggestions?type=&after=` (roles that follow a role in other types of the subsystem), `GET /process/suggestions?type=` (templates `chain`, `split`, `head` with reasons; `lowEffect` when one value holds 90% or more). `POST /process/types/:type/resolve` takes `flows` (the lanes being designed) beside `values`/`documentId`, and answers the lane it chose in `flow.key`. `GET /process/types` returns `flows` per type (cases first, default last) and `GET /process/types/:type` returns `stats`. Migration `202612121600_approval_tasks_type_created` adds the index `(type, createdAt)` on `approvalTasks` that the 30-day reads use.

**Tả bằng lời.** `POST /process/types/:type/draft {text, roles}` (needs `approvalFlows` and `erp.assistant` `use`) gives the sentence and the role list to the AI area as a background job (`agentsToken.onlineAgent.background(actor).run(messages, DRAFT_SCHEMA)`, Draft-07, validated by the plugin), builds the answer into lanes, runs `normalizeFlow` on each, and returns `{ flows }`; nothing is saved. A role not in `roles` is dropped, a field the type lacks is refused (400 `FLOW_INVALID`). With no chat model the plugin throws and the route answers 503 `AI_FAILED`. The tab shows only when `GET agents/models` lists a service with at least one model (the plugin's effectiveChat rule: the set default, else the first chat model offered). The real model call has not been run in this application yet (no model is configured here): the server test drives `draftFromWords` with a fake answer.

**Traps.** A saved lane's title is the old machine sentence ("… trên 500 triệu"): in `scale` mode a name that repeats the field's title counts as no name and the chip says "Làn n". The first "Thử luồng" answer uses the caller as submitter, so an account with no unit sees "bước chưa có ai đảm nhận" until a submitter is picked. `useFollowing` sends a read-only POST after 450 ms and keeps the last answer on screen.

### Round 3, second pass (owner review against the approved sketches, 2026-12-12)

- "Chia theo" is one framed block. A number field draws `ThresholdBar` (design-split.tsx): a handle and an amount box per threshold, each range named with its approvers, the 30-day spread faint under the bar, axis from 0. A date field keeps `Distribution`; a choice field shows the touch hint and "Tách các giá trị nhiều nhất thành làn".
- Changing only the field the lanes split by is a change: `dirty` also compares `draft.field` with the saved one.
- "Thử luồng" starts from the newest document: `GET /process/types/:type/sampleDocuments` answers `createdById` and `values` (plain fields); `trial` is derived (sample + the person's edits), never copied by an effect.
- The last lane is "Còn lại"; the name the server gives a default flow ("Luồng mặc định") is not a name the person chose.
- The template screen draws its buttons into the drawer footer through `footerHost` (a portal), shows "Tả bằng lời" dimmed with a reason and a link to Cài đặt AI when no chat model is on (`GET agents/models` lists at least one model), and hides a peer reason that counts fewer than two types.
- The header's buttons collapse to a "⋯" menu below 1280 px (the drawer is narrower than the window).
- The list shows `Ghi sổ ngay N`, the type's icon, "N loại" per subsystem, and the "Đang chờ" column only when something waits.

### Open items (Round 3)

- The list shows the role chain of a type ("Trưởng đơn vị › Kế toán trưởng"), not the real people with avatars. Showing them needs an endpoint that tells who holds each role today; not built.
- Not yet shot or tried with real data: the three-lane, config-error and "tap to move lane" scenes (v3-01/02/04–07, v4-06/07/09, v5-02/05, v6-03–05), and "Tả bằng lời" against a real chat model.
