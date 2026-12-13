# Settings figures (M1 to M5)

Numbers that System settings shows and only the server can count (design: `storage/ui-workflow/vong-3/cai-dat-5-man-v2/`,
`ghi-chu.md`). Code: `server/settings-figures/figures.ts` (pure functions over a connection, the organisation snapshot and
the Users directory), routes `server/routes/settings-figures.ts` under `/api/erp/settingsFigures`, test
`tests/server/settings-figures.test.ts`. Never put these paths under `/erp/users`: the Users routes own that prefix.

Each route has its own check, the one of the module the number belongs to. A fixed number of statements, whatever the
number of units, people or roles.

| Route (GET)                | Figure | Needs                                         | Reads                                                                                                                                                                                                                     |
| -------------------------- | ------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/stuck`                   | M1     | `settings:org.units` read                     | queued `workItems` of a unit nobody enabled can take; pending `approvalTasks` of disabled approvers, placed by `docRegistry.unitId`; reasons `noReceiver`, `approverDisabled`, `noHead`                                   |
| `/pushCoverage`            | M2     | `settings:notification.settings` read         | enabled people against `subscriptions.enabled()` owners; `configured:false` when Web Push is off                                                                                                                          |
| `/companyLog?cursor&limit` | M3     | `settings:accounting.settings` read           | `accounting.companyUpdate` rows on `accounting.company`/`main`, keyset paged; every company save already writes one (`updateCompany`), so no new audit write                                                              |
| `/lockPreview?userId`      | M4     | `user` `disable`                              | read only; pending approval tasks by document type with where each goes (`delegate` in force, else `head` of the main unit as the overdue escalation picks, else `none`), assigned work and the unit queues it returns to |
| `/roleUsage?role&days`     | M5     | `settings:authorization.permission-sets` read | successful `auditEvents` of the role's holders, grouped by the trail's `module` and `action`, default 30 days, at most 90                                                                                                 |

Notes for the next agent:

- M1 counts a document once. Approval tasks of disabled approvers are read up to `STUCK_TASK_CAP` (2000); past it the
  answer says `capped`.
- M4 describes what the approval engine and the work sweep do today. Locking an account does not move approval tasks by
  itself: only the overdue escalation (`ApprovalService.overdue`) does, and only for levels set to escalate. Work assigned
  to a disabled person goes back to the holder unit's queue within a minute (`work.requeue`). Whoever builds the lock
  action must decide whether tasks move at lock time; the preview must then change with it.
- M5 returns the trail's own module and action names (`doc.<type>`, `record.update`, …). The client maps them to matrix
  columns; a permission with no row in the window was not used. "Everyone signed in" assignments name nobody and are not
  counted as holders. It uses `ix_audit_events_actor`, so no new index.

## Where the settings page shows them (round 3, 2026-12-13)

- The System settings page (`client/pages/settings/settings-home.tsx`) has one block at the top and one sentence plus one
  button on a row, from `settings-attention.ts` (pure: which things, in what order, where each button goes) and
  `use-settings-attention.ts` (the reads). A module not on the page is not asked; a refused read shows nothing for it; any
  other failure shows the "chưa lấy được" line with Thử lại. Only what the server counts is listed: M1 stuck documents,
  people in no unit and expired invitations (Users summary and invitations), M2 people with no push device, the company's
  missing tax ID and address, and "Mới có bạn" on a new installation. Add a thing there only with its own count.
- A row that is fine is its name and a chevron. There is no description line under a name and no "Thay đổi gần đây".
  A row holds one sentence: its second thing is counted in "và N việc khác".
- The push button opens Thông báo › Kênh gửi; sending the reminder from the page is the Kênh gửi round (05).
- Công ty (`accounting/company.tsx`) has the tabs Thông tin and Nhật ký (`?tab=log`). Nhật ký reads M3 (`companyLog`) with
  its own `CompanyLog`, not the audit list, so it needs only the company's read right. The default letter head pickers
  stay on the Công ty form: In ấn has a letter head catalogue but nowhere that chooses the default, so moving them would
  drop a function. The preview marks the line being edited and says which letter head documents print with.
