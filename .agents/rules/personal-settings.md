# Personal settings (/me)

Screens redrawn 2026-12-25 to the mocks `storage/ui-workflow/qt-bo-o/mau-ca-nhan/cn-1..8.png` (Hồ sơ: `mau-ho-so/`). Server figures: `server/routes/me-figures.ts`, `server/me/`, tests `tests/server/me-figures.test.ts`.

## Menu and order

One group without headings: Hồ sơ (`/me/profile`), Giao diện và ngôn ngữ (`/me/preferences`), Thông báo (plugin route `notificationPreferences`), Bảo mật (`/me/security`), Agent (`agentPreferences`), API key (`apiKeysPersonal`). `client/plugins.ts` re-orders and re-parents the plugins' pages with `placePersonalPages`; `personal-settings-menu.tsx` flattens the framework's category groups. `/me/devices`, `/me/push-devices` and `client/pages/account/push-devices.tsx` only redirect.

Agent is listed only while the person has an agent to talk to; API key only while they may create a key or hold one (`use-absent-pages.ts`, asked when the menu is drawn, never at app open).

`/me` is not a page: `personal-settings-home.tsx` opens the first page with work (`use-personal-work.ts`: Bảo mật, API key, Thông báo), else Hồ sơ. A source that cannot be read counts as "no work".

## Rules every page follows

- No page title under the breadcrumb (keep an `sr-only` h1), no intro sentence, no "Của riêng bạn" chip, no suggestion box. What needs doing is said where it is.
- A change applies at once, no Save button (Hồ sơ has its save bar); a refused change leaves the control where it was and says so.
- One solid button per screen. Touch targets 44px on a phone. A figure that fails is `null`, never a zero (`useFigure`).
- Nothing of a switched-off subsystem is shown.
- Tables are `DataTable`; strings live in `client/locales/personal/me-*.ts` under `personal.me.*`. Plural keys need `_one` and `_other` in every language, zh included.

## Menu warning icons

A page with work shows a 14px warning icon at the end of its menu row, never a number. Only `personal-settings-menu.tsx` passes `badges` to `NavigationMenu`; the route names are in `work-flags.ts` (`WORK_ROUTE`). A page that has just dealt with something calls `personalWorkChanged()` so the icon goes at once. Tests: `tests/client/navigation-menu.test.tsx`, `tests/client/personal-work-flags.test.ts`.

## Giao diện và ngôn ngữ

`appearance.tsx` and `appearance-parts/`: background and row density as pictures (this machine), language (the account), "Bảng bạn đã chỉnh cột" with a reset per table. A table is named by `appearance-parts/table-names.ts` (by `tableId`), else by the type title `GET /api/me/tableSettings` returns; a new `DataTable` needs its name there.

## Thông báo

`notifications.tsx` and `notification-parts/`. Banner for this machine (turn on, pause, how to unblock, the two iPhone steps) with a QR code of the page's address drawn here (`uqr`), no QR on a phone. Eight groups gathered from `GET /api/notificationSettings/mine` by id (`groupOf`, `notification-model.ts`); a group, and a kind inside it, shows only when it has a push or email channel. Excel, Tài khoản and Hệ thống are push only (no email): Excel starts off (`optIn`), the other two on; Hệ thống is listed only for someone who receives those messages (`administratorsOnly`). Their push goes to the same person as the Inbox message, through `gateOf` and `pushMessage` (`server/notification-settings/push-message.ts`). The customer quotation letter and the push reminder are hidden (`isHidden`). A group switch has a third, mixed look; a required kind is locked. An email column appears only when some kind may be emailed. Plain names of kinds: `personal.me.notify.kind.*`, else the server's. Until the company turns push on, only the Inbox block and one sentence. Tapping a push notice reports "opened" to `POST /me/notificationOpens` from the service worker (`patches/@nocobase__app-plugin-notification-web-push@*.patch`, `tests/server/push-worker.test.ts`).

## Bảo mật

`security.tsx` and `security-parts/`: a banner of what needs the person now (a new machine, the first password, wrong passwords), the last five sign-ins with the full history in a sheet, and the signed-in machines. Devices come with `sessionIds` so one row signs out every session of the browser (`server/me/device-figures.ts`). Versions are not shown, only the address block is shown (no address is sent to another service, never invent a place).

## Agent

`agent.tsx` and `agent-parts/`: sample questions that send themselves as a new conversation and open the panel (through the chat controller; a refusal puts the question in the composer), the agents as cards (the system default is saved as `null`), "Để agent tự chọn" plus the four-level scale (an older level outside them is one more stop), "30 ngày của bạn" only when used (money only when some run had a price), then the person's own machines. No agent: one sentence, plus a button to the agent page for who manages agents. The application's own agent only reads accounting reports, so the samples about approvals, orders and stock need an agent that can.

## API key

`api-keys/list.tsx`: banner with "Tạo khoá", then the keys: what each may do in words (titles from `apiKeys/grantable`), last used, expiry (orange under 14 days, `EXPIRES_SOON_DAYS`, red once expired). A key refused in the last 7 days says so on its row; pressing it adds exactly the missing permission (`GET me/apiKeyDenials`, `POST me/apiKeys/:id/addPermission`).

## New API key (ca-nhan-v4, 04-tao-khoa)

`client/pages/me/api-keys/create.tsx` (a page, not the drawer of the sketch) starts at "Chỉ xem": the `view` action on every document type of the modules the person ticks (`me/access` modules matched with `apiKeys/grantable` entries `doc.<type>`, `create-model.ts`), the first module ticked. "Chọn quyền" opens the authorization plugin's table starting from that choice; "Giống tôi" only when `allowSameAsMe`. Expiry is a `SegmentedButtons` that starts on the longest day count the company allows (`maxScopedKeyDays`, else `defaultExpiresInDays`); choices over the limit, and Never, are drawn dimmed and cannot be picked. The right column (under the form below 1024px) is drawn again on every choice: what the key can and cannot do (counts of objects by kind of action, from the grants chosen), the end date, and a `curl` command with `x-api-key: <API_KEY>` against `/swagger` (never a real key). It states nothing the choices do not decide. Tests: `tests/client/api-key-create-model.test.ts`, `tests/client/me-api-key-create.test.tsx`.

Known gap: non-document grants (settings pages, database collections) are not in any module, so "Chỉ xem" never includes them; the person adds those in "Chọn quyền". The server does not say which module an object belongs to outside `me/access`.

## Hồ sơ (redrawn 2026-12-25, mock `storage/ui-workflow/qt-bo-o/mau-ho-so/`)

`client/pages/me/profile.tsx` and `profile-parts/`: head card (mould-drawing cover, picture with camera button, "Đổi mật khẩu" and "Báo vắng mặt" opening the same dialog and Uỷ quyền sheet as elsewhere), "Thông tin của bạn", "Chữ ký cuối thư gửi khách", "Trong công ty", "Bạn làm được gì". No page intro, preview card, suggestion or "Của riêng bạn" chip. No "Sửa" button: a sticky save bar ("Đã sửa N ô", Ctrl+S) appears after the first change and `DiscardScope` asks before leaving.

- `GET /api/me/profile` (`server/routes/me-profile.ts`) takes no user id and the server decides what may change (`canEditEmail`, `units`). `PATCH` (`me-profile-edit.ts`, `{ version, name?, email?, unitId?, image? }`, strict) writes all or nothing. Email needs the same right as changing it under Người dùng (`server/me/own-email.ts`), otherwise 403 `EMAIL_NOT_ALLOWED`; `unitId` only for a person in no unit who may change the organisation, otherwise 403 `UNIT_NOT_ALLOWED`. An email refusal carries `fieldViolations` for `email` and is written under that box. An email change writes the same audit action as Người dùng.
- The signature is the last three lines of the real quotation letter (`renderQuotationMail`, the person's name marked by `\uE000`), only for people who can send a quotation.
- "Trong công ty": the boss is the nearest head up the unit tree who is not the person; nobody, then "Bạn" alone. A job title is written "Chức danh, Phòng", the unit left off when the title already names it.
- "Bạn làm được gì": levels come from `personLevels` (`server/permissions/person-levels.ts`, shared with Người dùng). A subsystem the menu shows with no level gets a "Xem" row naming only the pages that open (`useMenuPages` in `rights-card.tsx`), so the page and the sidebar never disagree.
- Initials everywhere come from `#components/person-initials`.
- Version lock: `version` is the user's `updatedAt` as `self.version`; a stale one, or a save that changed what was read, answers 409 `VERSION_CONFLICT` and the page reloads. The `UPDATE` condition holds the old values, not `updatedAt`: the stored text of a datetime and the value read back do not always compare equal.
- Picture: the browser scales a chosen PNG, JPEG or WebP (at most 5 MB) to a 256 px square JPEG (`shrinkPicture`, `profile-model.ts`), a few KB, and sends it as a data URL in the PATCH body only. The server checks the type by its signature (not the declared one), refuses over 96 KB (`AVATAR_MAX_BYTES`: 415 `IMAGE_TYPE_NOT_ALLOWED`, 413 `IMAGE_TOO_LARGE`) and writes the bytes to the Drive's default disk as `avatars/<user>/<sha256-16>.<ext>` (the old object is deleted after the save). `user.image` holds only the short address `<base>/api/me/avatars/<user>?v=<hash>.<ext>`, never the picture: the session and every user list carry `user.image`, so a data URL there would travel with every call. `GET /api/me/avatars/:id` (any signed-in person) answers the bytes with `ETag` (the hash), `Cache-Control: private, max-age=86400` and `nosniff`, 304 on a matching `If-None-Match`, 404 when the person has none; the address changes with the picture, so a day of caching is safe. Test: `tests/server/me-profile-edit.test.ts` (no `data:` in get-session or the user list). A change writes `user.profileUpdate` (category `admin`, `changes.fields`, an image is only "set" or null) to the trail, listed in System settings › Người dùng.
