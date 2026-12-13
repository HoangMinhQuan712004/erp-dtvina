# Personal settings (/me)

Design: `storage/ui-workflow/vong-3/ca-nhan-v4/` (`brief-dung.md`, `ghi-chu.md`, the sketches). Server figures: `server/routes/me-figures.ts`, `server/me/`, tests `tests/server/me-figures.test.ts`.

## Menu and order

Tài khoản: Hồ sơ (`/me/profile`), Giao diện và ngôn ngữ (`/me/preferences`), Thông báo (plugin route `notificationPreferences`), Agent (`agentPreferences`). Bảo mật (the framework's `integrations` category): Kiểm tra bảo mật (`/me/security`), Thiết bị đăng nhập (`/me/devices`), API key (`apiKeysPersonal`). `client/plugins.ts` re-orders and re-parents the plugins' pages with `placePersonalPages`; the old "Account and security" route is dropped there and `/me/security` is the application's own page. `/me/push-devices` and `client/pages/account/push-devices.tsx` only redirect to `/me/notifications`.

`/me` is not a page: `personal-settings-home.tsx` opens the first page with work (`use-personal-work.ts`: Kiểm tra bảo mật, Thiết bị, API key, Thông báo), else Hồ sơ. A source that cannot be read counts as "no work".

## Rules every page follows

- A page header carries the "Của riêng bạn" chip (`ScopeChip` in `parts.tsx`) and at most one `Suggestion` (the page's one main button; "Khoá mới" and the like step back to an outline button while a suggestion shows). A figure that fails is `null` and shows no suggestion, never a zero (`useFigure`).
- Channel names are Hộp thư, Thông báo đẩy, Email in every language.
- Tables are `DataTable`; strings live in `client/locales/personal/me-*.ts` under `personal.me.*` (append sections at `// @@next`). Plural keys need `_one` and `_other` in every language, zh included, because the type is shared.
- Place column of Thiết bị shows only the address block: there is no address-to-province table, and no address is sent to another service. Never invent a province.
- Tapping a push notice reports "opened" to `POST /me/notificationOpens` from the service worker (`patches/@nocobase__app-plugin-notification-web-push@*.patch`, tested in `tests/server/push-worker.test.ts`); it applies after `pnpm install`.
- Devices come with `sessionIds` so one row can sign out every session of the browser (`server/me/device-figures.ts`).

## Menu warning icons (ca-nhan-v4)

A page with work shows a 14px `CircleAlert` in the warning tone (`text-tone-amber-foreground`) at the end of its menu row, never a number: the number is shown once, on the page itself. `NavigationMenu` takes `badges` of `{ flag: 'warn', hint }` beside the usual counts (`navigation-menu.tsx`, `EntryFlag`, the row's `data-has-badge` keeps the room, the icon is absolute, so nothing moves). Only `client/layouts/components/personal-settings-menu.tsx` passes flags; the System settings menu uses `NavigationMenu` without them and is unchanged. The flags come from `usePersonalWork()` (the same figures `/me` uses to choose its first page, no extra request) through `workFlags()` in `pages/me/work-flags.ts`, which also holds the route names (`WORK_ROUTE`). While the figures load there is no icon. The words screen readers hear are `personal.me.menuFlag.<page>`. The flags are read when the menu mounts; they do not refresh after a page fixes its work (a reload does). Tests: `tests/client/navigation-menu.test.tsx` ("entry flags"), `tests/client/personal-work-flags.test.ts`.

## New API key (ca-nhan-v4, 04-tao-khoa)

`client/pages/me/api-keys/create.tsx` (a page, not the drawer of the sketch) starts at "Chỉ xem": the `view` action on every document type of the modules the person ticks (`me/access` modules matched with `apiKeys/grantable` entries `doc.<type>`, `create-model.ts`), the first module ticked. "Chọn quyền" opens the authorization plugin's table starting from that choice; "Giống tôi" only when `allowSameAsMe`. Expiry is a `SegmentedButtons` that starts on the longest day count the company allows (`maxScopedKeyDays`, else `defaultExpiresInDays`); choices over the limit, and Never, are drawn dimmed and cannot be picked. The right column (under the form below 1024px) is drawn again on every choice: what the key can and cannot do (counts of objects by kind of action, from the grants chosen), the end date, and a `curl` command with `x-api-key: <API_KEY>` against `/swagger` (never a real key). It states nothing the choices do not decide. The empty screen of API key adds "Với vai trò …, khoá làm được tối đa: …" from `me/profile` and `me/access` (`CeilingLine` in `list.tsx`). Tests: `tests/client/api-key-create-model.test.ts`, `tests/client/me-api-key-create.test.tsx`.

Known gap: non-document grants (settings pages, database collections) are not in any module, so "Chỉ xem" never includes them; the person adds those in "Chọn quyền". The server does not say which module an object belongs to outside `me/access`.

## Hồ sơ edits itself (2026-12-13, owner approved B.md 18 and 19)

`client/pages/me/profile.tsx`: the "Thông tin của bạn" card is live: avatar ("Đổi ảnh", "Bỏ ảnh"), "Họ tên" and "Vắng mặt". There is no "Sửa" button (owner rule); the `SaveBar` ("Lưu", "Bỏ thay đổi") appears after the first change and the preview card under it follows what is typed. Saving is `PATCH /api/me/profile` (`server/routes/me-profile-edit.ts`, `{ version, name?, image? }`, strict: email, username, roles and units are refused with 400, no route takes a user id), then `useAuthentication().refresh()` so the account corner and the Hộp thư read the new name. The Users plugin offers no self-edit, so the route is the application's own.

- Version lock: `version` is the user's `updatedAt` as `GET /api/me/profile` returns it in `self.version`; a stale one, or a save that changed `name` or `image` since it was read, answers 409 `VERSION_CONFLICT` and the page reloads. The `UPDATE` condition holds `name` and `image`, not `updatedAt`: the stored text of a datetime and the value read back do not always compare equal.
- Picture: the browser scales a chosen PNG, JPEG or WebP (at most 5 MB) to a 256 px square JPEG (`shrinkPicture`, `profile-model.ts`), a few KB, and sends it as a data URL in the PATCH body only. The server checks the type by its signature (not the declared one), refuses over 96 KB (`AVATAR_MAX_BYTES`: 415 `IMAGE_TYPE_NOT_ALLOWED`, 413 `IMAGE_TOO_LARGE`) and writes the bytes to the Drive's default disk as `avatars/<user>/<sha256-16>.<ext>` (the old object is deleted after the save). `user.image` holds only the short address `<base>/api/me/avatars/<user>?v=<hash>.<ext>`, never the picture: the session and every user list carry `user.image`, so a data URL there would travel with every call. `GET /api/me/avatars/:id` (any signed-in person) answers the bytes with `ETag` (the hash), `Cache-Control: private, max-age=86400` and `nosniff`, 304 on a matching `If-None-Match`, 404 when the person has none; the address changes with the picture, so a day of caching is safe. Test: `tests/server/me-profile-edit.test.ts` (no `data:` in get-session or the user list). A change writes `user.profileUpdate` (category `admin`, `changes.fields`, an image is only "set" or null) to the trail, listed in System settings › Người dùng.
- "Vắng mặt" is not a second place to set an absence: it reads the person's running approval delegation (`absence` in `GET /me/profile`) and links to `/inbox?delegations=1`, which opens the "Uỷ quyền" sheet of Hộp thư (`inbox-page.tsx`, `delegationsFromAddress`).
- "Bạn làm được gì": one chip per distinct action of the module, never a number (`moduleChips`). Names come from `permissionMatrix.columns.short.*` (the matrix's own short names, so one action has one name: Xem, Tạo, Sửa, Gửi, Xoá…) and, for an action a document type declares (Ghi sổ, Duyệt…), from the title the type gives (`me/access` returns `custom: [{ name, title }]` per type). Tests: `tests/server/me-profile-edit.test.ts`, `tests/client/me-profile-page.test.tsx`, `tests/client/profile-model.test.ts`.

## Agent page (2026-12-13, ca-nhan-v4 07-agent)

`client/pages/me/agent.tsx`, two columns from 768px, one below. Left "Cài đặt": the plugin's `DefaultAgentPreference` (not rewritten), "Mức suy luận" as `SegmentedButtons` (Theo từng agent, Thấp, Vừa, Cao, Rất cao; a level saved earlier outside these, such as Tối đa, is added as a fifth segment so it is not lost) writing `PATCH /api/agents/chatPreferences`, then one row per machine the person connected ("Máy của tôi", status, `lastSeenAt`). Right "30 ngày của bạn": runs, cost and a bar a day from `GET /api/me/agentUsage` (M13), the same read that feeds the one suggestion (`to=medium`). With no run in 30 days the right column is not drawn (no zeros); the cost is drawn only when some run had a price.

## Not built yet

The email "Gửi thử" (no self-send route), the new-user "Mở trợ lý" button.
