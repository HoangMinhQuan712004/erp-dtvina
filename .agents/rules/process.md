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
