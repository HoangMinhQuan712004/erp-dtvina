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

## Not built yet

The email "Gửi thử" (no self-send route), the new-user "Mở trợ lý" button.
