# Application shell

Read this before changing the layouts, header, sidebar, breadcrumbs, account menu or loading indicators under `client/layouts/`, `client/routing/` and `client/components/`.

## Breadcrumbs and layouts

Both automatic and explicit parents pass through `client/routing/navigation-destination.ts`, using the shell's existing route/access context. Keep permission loading fail-closed, check every target ancestor, and remove denied parent names. Desktop breadcrumbs and the mobile parent arrow use the same resolved levels; mobile keeps the current title and omits the duplicate brand. Follow the [detail/edit generation contract](../skills/nocobase-app-development/references/frontend/references/navigation.md), including stable parents during record failures, source-tab state and direct-entry defaults. Do not add a second page BackButton under the shell.

Layouts own breadcrumb route context and render the current page's trail in the header after the sidebar toggle (`client/components/breadcrumbs.tsx`): the route trail by default, or the trail a page declares with `usePageBreadcrumb` from `@nocobase/app-client` when it names records. Pages do not render breadcrumbs themselves. `AppRouter` selects routes and layouts. See [pages and routes](../skills/nocobase-app-development/references/frontend/references/page.md) for each layout's scope.

The route-tree provider remembers each visited ancestor's query while its descendants are open. Default breadcrumbs and back links restore that query, including an empty one, instead of applying detail-only parameters to the list. Keep this provider mounted above page navigation. Explicit breadcrumb/back destinations remain application-owned. See the linked pages-and-routes reference for deep-link and reload fallbacks.

## Header and sidebar

`client/layouts/components/layout-header.tsx` is a presentation container accepting children. The sidebar is shadcn's Sidebar: `components/app-sidebar.tsx` wraps its provider, desktop icon mode and phone sheet, and `components/navigation-menu.tsx` draws the permission-filtered route tree with `SidebarMenu*`: a top-level group with no page of its own is a section, its entries always shown under a `SidebarGroupLabel` heading, while clickable parents and nested groups are controlled `Collapsible` sub-menus, and an item `client/lib/navigation-transform.ts` marks `section` deeper in the tree is a heading over its direct links inside that menu; a count beside an entry, such as unread items, is passed by the App layout in `NavigationMenu`'s `badges`, keyed by route name. Keep `client/components/ui/sidebar.tsx` as the shadcn CLI writes it except for removing its unused origin-wide `sidebar_state` cookie write; persistence belongs to the application-scoped preference. Customize from outside: widths go through the provider's `style` in spacing units, the phone sheet is rendered in `app-sidebar.tsx` with a translated title, and the provider's Ctrl/Cmd+B shortcut is stopped at `document`. The App layout owns menus, branding, permissions and redirects. Desktop icon mode hides top-level section headings and keeps their entries' icons, shows leaf labels as zero-delay tooltips and opens groups in hover and keyboard-focus popovers, preserving filtered navigation, parent-page links, nested groups and the selected group's highlight. Keep this behavior aligned across layouts. Desktop collapse state is shared through `useSidebarPreference` at `nocobase:sidebar:collapsed:app:<basename>` across layouts and tabs of the same application. `createApp(runtime)` provides a stable store using `runtime.basename`, with only empty/root and boundary slashes normalized; paths and case remain intact. Missing new keys default to expanded without migrating the old shared preference; whether the phone sheet is open stays local to each layout.

The header carries no Settings entry, and the Inbox page's entry is a rail icon (see [Two-tier navigation](#two-tier-navigation)); since 2026-11-22 the header also has the notification bell (`components/notification-bell.tsx`, left of the avatar, through `HeaderActions`' `inbox` prop: unread badge capped at 9+, a popover of the 8 latest messages loaded only while open, "mark all read", a message opens as `/inbox?item=`), and there is no separate settings layout. A page that configures something is an ordinary route in `client/routes.ts` registered into System settings: the `settings` group (`client/pages/settings/shell-routes.ts`) with its `settingsHome` page and category groups. `client/lib/navigation-transform.ts` folds that group into one navigation entry opening the home, which stays selected on every page below it; the home (`client/pages/settings/settings-home.tsx`) lists the pages a viewer may open by group, and `SettingsModulePage` turns the pages of a module group into URL-backed tabs. Both read the shell's single page permission check through `RouteTreeProvider`'s `access`. See [System settings navigation](../skills/nocobase-app-development/references/settings-navigation.md). The `/inbox` page declares no navigation; the module rail gives it an icon.

`client/lib/navigation-transform.ts` is the application-owned hook for customizing the permission-filtered navigation tree. The shared sidebar supports static section labels with direct links as well as collapsible groups.

A subsystem's column and System settings have no folding groups (see [A group is one row with a panel](#a-group-is-one-row-with-a-panel-owner-2026-12-11)). Where a nested group or a parent with a page does fold, it retains its state while the navigation tree stays mounted. Selecting a new page expands its ancestor groups without collapsing other groups; users can still collapse the active group manually.

## Toasts

The one toast host is `Toaster` from `client/components/ui/toast.tsx`, mounted by `client/react-providers.ts`; the primitive stays as the shadcn CLI writes it. Its placement is adjusted in `client/styles.css` beside the z-index lift: below 1024px, while a dialog, an alert dialog or a bottom sheet is open, the toasts stand 5.5rem above the screen's foot so they never cover that overlay's buttons (a toast's own "Hoàn tác" stays reachable too). While an editing session's `SaveBar` is on screen the toasts also stand above it (5.5rem, 9rem on a phone where the bar has two lines), so a toast never covers Lưu; the dialog rule comes later in the file and wins while a dialog covers the bar. A toast never stands on a list being chosen from: while a picker, select, menu or popover is open its positioner is raised above them (`body[data-open-list]`), so the toast's own buttons stay pressable beside it, and while the list is a bottom sheet they stand at the top of the screen (`body[data-list-sheet]`). Keep these rules when upgrading the primitive, and check a toast over an open dialog, over a save bar and over an account picker at 390px.

## Account menu and session

Theme lives in the account menu as a submenu beside Language, rather than a separate header action. `client/theme/theme-settings.tsx` renders menu radio groups for color mode and theme preset; the existing theme providers own selection, persistence and restoration. Keep it inside `DropdownMenuContent` for pointer, touch and keyboard navigation.

The account menu checks Better Auth sign-out results before refreshing the session and shows a localized error toast for API or network failures. Preserve this behavior when upgrading the shell; navigation alone does not revoke a session.

The authorization provider clears the permission snapshot before rendering a new session. Route navigation and page guards subscribe to the authorization revision; preserve these checks when customizing the shell so account changes and permission updates take effect without a reload. Keep `RouteLeaveBoundary` in `AppLayout`, outside all page Activities including nested routes, so `useSettingsLeave` navigation guards, confirmation UI and `beforeunload` survive permission checks. Clear retained guards on denial and session changes. Restored Activity Effects re-run existing data requests. Keep each resolved route module for the same loader and retry attempt when Activity reconnects; namespace-wrapping loaders may return a new component type on every invocation and discard form state if invoked again. Pending checks hide protected content with React Activity while retaining drafts; failed checks unmount it and deny access. Body portals must detach in an Effect cleanup so they also disappear while the page is hidden; use `BodyPortal` from `#components/body-portal` for application-owned content mounted on `document.body`.

### Navigation guard patch

`patches/@nocobase__app-client@4.0.0-beta.17.patch`, declared under `patchedDependencies` in `pnpm-workspace.yaml` with the exact version, changes one file: `dist/navigation-guard-provider.js` (`NavigationGuardProvider`, mounted by `AppClientProviders`). Its hooks are marked `PATCH`.

- **The bug.** Upstream remembered approved navigations in one slot (`approvedRef`). When a guarded PUSH or REPLACE was allowed, the slot was written; when a location arrived, the decision read and cleared the slot. A second allowed change sent before the first location was decided overwrote the slot, and the first decision consumed it. The second location then counted as an unapproved POP and went through the guards again. By then `RouteLeaveBoundary` had reset its one-time `allow()`, so a page with a draft asked "Bỏ các thay đổi?" for a change that keeps the draft. Seen on Vai trò: the search written 300ms after typing, then a click on a module. Any page that calls `allow()` twice in quick succession hits it, for example two record-page tab switches.
- **The fix.** Every approval is kept in a list with the key of the history entry it produced, read from `navigator.location` right after `push()` or `replace()`. A location takes the approval with its own key, plus the older approvals it superseded. Several changes rendered at once arrive as their last location. A later POP, such as the back button, never finds an approval and still asks. An approval without a key, from a navigator that does not expose its location, matches the next location the way the single slot did. The list keeps at most 64 approvals. The history-index bookkeeping is unchanged, now checked across all the approvals a location consumed.
- **Re-made 2026-12-08 for 4.0.0-beta.17 (template 2.0.0-beta.11).** Kept because the new `NavigationGuardProvider` still keeps one `approvedRef` slot and still lets a second allowed change overwrite it; the hooks were re-applied on the new file by hand, the same list-of-approvals fix.
- **Tests.** `tests/client/navigation-guard-approvals.test.tsx` covers two allowed changes in a row over a draft, and the back button after them. `tests/client/record-page.test.tsx` covers "switches tabs twice in a row". Both fail without the patch.
- **Upgrading `@nocobase/app-client`.**
  1. Check whether the new version still keeps a single `approvedRef` in `NavigationGuardProvider`. If it doesn't, delete the patch file and its `patchedDependencies` line, keep the tests, and run them.
  2. Otherwise run `pnpm patch @nocobase/app-client@<new>`, redo the `PATCH` hooks, run `pnpm patch-commit <dir>`, and delete the old patch file and its line.
  3. Keep the exact version in `patchedDependencies`, so `pnpm install` stops when the patch no longer applies.
  4. A dev server started before the install keeps its pre-bundled copy (`node_modules/.vite/deps`). Restart it after installing.

The account menu language control in `client/layouts/components/language-switcher.tsx` uses a shadcn submenu with radio items. Render it inside `DropdownMenuContent` to preserve menu keyboard navigation and selection semantics.

## Opening a page: preloads (changed shell, 2026-12-04)

Three places outside the usual mechanisms exist only to shorten the chain of waits when a page opens (numbers in
`docs/design/perf-server.md`, "Đợt 4"). A template upgrade must keep them or the page gains rounds back:
`index.html` (a classic inline script that preloads `auth/get-session` with credentials), `client/routing/route-modules.ts`
with `client-route.tsx` and `app-router.tsx` (the page's chunk and its parents' load while the permission snapshot is on its way; the
chunk is only drawn after access is allowed), and `vite.config.ts` (`preloadStartupLocales`). Each has a comment saying why the built-in
path did not fit.

## Branded loading

Follow [pending feedback](../skills/nocobase-app-development/references/pending-feedback.md) for shared 300ms display and 10s long-wait guidance. Use `PendingButton` with real `submitting` for native form actions; preserve the shared submission lock. Use `Loading` for page or panel waits and `Spinner` (the shadcn-compatible adapter to `BrandSpinner`) for inline pending actions, uploads, and refresh indicators. Both share the Superb logo mark (the bolt tile, see "Logo" below) and the orbit animation; do not introduce independent Lucide spinners for application loading. Keep skeletons for content placeholders and progress bars for determinate progress. `index.html` has the matching pre-JavaScript mark and must stay visually consistent. All animations respect reduced motion.

The shared list of shell behaviors to keep when customizing is in [customizing the shell](../skills/nocobase-app-development/references/frontend/references/shell.md).

The signed-in region waits in `client/routing/session-preparation.tsx` before mounting `AppLayout`: the authentication provider first reconnects active realtime subscriptions as the current session and waits for the open notification, including permission invalidation. A ten-second timeout shows a localized retry/sign-out screen. Keep this boundary inside `RequiredAuthentication`; guest login must remain reachable without realtime. Readiness is only for initial session preparation. Subsequent permission notifications and reconnects still use normal fail-closed route unmounting, including portal and effect cleanup.

## List context

Keep the identity-keyed `SessionPreparation` boundary: mounted private list conditions and ancestor query memory must be discarded when the signed-in user changes. Public list state uses `useTableUrlState`; tabbed datasets use `useListTabs`, with complete owned parameter keys and permission-filtered tabs. Follow the synchronized [list navigation rules](../skills/nocobase-app-development/references/frontend/references/child-routes.md#list-tab-breadcrumbs-and-private-conditions). Default back links use an empty ancestor query when no source visit exists; explicit return destinations remain application-owned.

## Page data freshness

Follow the synchronized [page data freshness rules](../skills/nocobase-app-development/references/frontend/references/page-freshness.md): ordinary pages have no persistent Refresh action. Preserve contextual read retries, write invalidation and live progress updates. Dependency upgrades do not rewrite application-owned pages or installed Registry source; reconcile them through the template upgrade workflow.

## Features and extensions

Features and extensions belongs in System settings under the System category, alongside Database Explorer. Use the permission-filtered settings catalog rather than a separate sidebar footer entry. Its detail breadcrumb includes System settings and returns to the filtered catalog. The homepage retains its discovery link.

## Web Push in the account menu

`@nocobase/app-plugin-notification-web-push` is registered. `client/layouts/components/user-menu.tsx` was changed, marked `Application change (Web Push)`:

- Browser notifications is a page of Personal settings, `/me/push-devices` (`client/pages/me/push-devices.tsx`, which mounts the plugin's `PushPreferences`). The old `/account/push-devices` only forwards there. Since 2026-12-12 (docs/design/cai-dat-gon.md) the account menu lists only Personal settings, Change password (owner 2026-12-22: it opens `/me/security?change=password`, which shows Kiểm tra bảo mật with its password dialog up), Language, Theme and Sign out; Browser notifications, My tasks and Excel are no longer rows of it (My tasks is a tab of the Inbox, Excel history is the last row of every Excel button, `client/components/excel/export-menu.tsx`);
- sign-out first calls the plugin's `unsubscribeDevice` and stops with a localized toast if it fails, as the plugin requires, so a shared computer stops receiving the previous person's notifications. A 404 (device already removed elsewhere) is treated as already removed.

The person's own Excel exports and imports (`/excel`, [import-export.md](import-export.md)) are reached from the last row of the Excel button.

Keep both when upgrading the shell. Server side: `server/config/push.ts` is wired into `server/config/index.ts`, `push.privateKey` in `config.yml` is the persistent VAPID key (changing it makes every browser subscribe again), and `notification.channels.webPush` has `type: web-push`. Push only subscribes over HTTPS or on localhost. `@nocobase/app-plugin-notification-web-push@0.1.0-beta.9` is patched (`patches/`, `pnpm-workspace.yaml` `patchedDependencies`): its strict subscription schema rejected the `expirationTime` every browser's `PushSubscription.toJSON()` sends, so no browser could subscribe (400 "invalid fields"). The patch accepts the field and stores only endpoint and keys. Drop the patch when an upstream release accepts it; re-create it on a plugin upgrade otherwise. The same patch also adds worker options `badge`, `openLabel` and `laterLabel` (Open/Later actions), a `timestamp`, a body on the test notification, and (until beta.9) fixed the notification click: the original awaited `navigate()` on a tab the worker does not control (opened before subscribing), which rejects, so the click did nothing. Plugin 0.1.0-beta.15 fixes this itself (focus, `navigate()`, else `webPush.navigate`, which its own client follows with a page load), so that part of the patch is dropped (2026-12-08, template 2.0.0-beta.11 upgrade); one difference remains: a tab that cannot be focused is navigated, the earlier patch opened a window. The application's own `client/lib/push-open.ts` (`webPush.open` listener) was removed with it, since nothing sends that message any more (the plugin's client follows `webPush.navigate`). It also changes the server transport for sends to many devices (kept-alive connections, one VAPID signature per push service, `Retry-After` for retries; [notifications.md](notifications.md)). `server/plugins.ts` registers the plugin through `defineWebPushPlugin({...})` with the app icon and `public/assets/badge-96.png` (built by `scripts/make-app-icons.mjs`). Test: `tests/server/push-worker.test.ts`.

## Customer logo: one placement for every logo (owner, 2026-12-13)

A company may upload its own logo (System settings › Kế toán › Công ty); the sign-in page, the task pages' mark (`AuthPage`), the rail's `RailBrand` and `AppBrand` show it through one component, `client/components/brand-logo.tsx`. The image is served by `GET /api/public/brandLogo?v=<version>` (binary, strong ETag, `Cache-Control: public, no-cache`, 304 on a match, 404 with none); never put the data URL in JSON or in the page.

- **Always on a neutral tile:** `bg-logo-surface` (`--logo-surface`, white in both schemes, set in the theme files), a thin `border-border`, `p-1`, `overflow-hidden`; the image is `object-contain` and keeps its proportion. Never put a logo on a coloured ground, so dark, light and many-coloured logos all read, in dark mode too.
- **Fixed height per place:** rail 32px (square cell, mark only), task pages 48px (mark only), sign-in 48px (with the name), `AppBrand` 32px. A wide wordmark (width at least 2.2 times its height, measured once on load and remembered in the brand cache so the layout does not jump) takes the tile's place of the name: the tile widens to a fixed maximum and the company name is not repeated beside it. A squarer logo keeps the name.
- **No logo:** the application's mark (`BrandMark`, see "Logo" below), with the application name.
- **Accent:** the accent is the theme's `--primary`; there is no per-company brand colour (removed 2026-12-15, see [components.md](components.md#brand-colour-removed-owner-2026-12-15)). In `index.html` the mark keeps its own colours (see "Logo"), the bar uses `var(--primary, #1d4ed8)` so the accent shows at once, and the ground is the slate `--muted` `#f1f5f9`. The loading screen shows the logo too, see "Loading screen logo" below.
- **Check** a change here with the six sample logos (red, orange, green, purple, black and white, many-coloured), each square and wide: sign-in, Trang chủ and rail at 1440, 1024, 768 and 390.

### Loading screen logo (owner, 2026-12-13)

The loading screen in `index.html` is drawn before React runs, so it cannot call `useBrand`. `client/lib/brand-theme.ts` writes the logo's address (with the version, `/api/public/brandLogo?v=<version>`) into the `logo` field of the `localStorage` key `erp2.brand.v1`, `brandCachePayload`), and `index.html` reads it in an inline script placed under the loading markup. Rules: with a logo the screen shows the same neutral tile as `BrandLogo` (white `--logo-surface` literal as fallback, thin border, image kept in proportion in a 3rem box; a remembered wide wordmark widens it to 10rem); with none, or a first visit, the default mark stays. The tile stays hidden and the default mark stays until the image has **loaded**: the screen never waits for the image and a broken image leaves no empty frame. The version in the address is the server's ETag, so a changed logo is fetched once and a same one answers 304. Test: `tests/client/brand-logo-cache.test.ts`.

## Logo

DT Vina (this repository only, 2026-12-28): a dark rounded square (`#2c2c2e` at the top to `#000` at the foot) with a white DT is the application's mark everywhere. It is drawn in code: the paths are in `client/components/brand-bolt-geometry.ts` (`BrandMark`, and `BrandLoadingMark` through it), in the page loader of `index.html` and in `scripts/make-dtv-logo.mjs`, which writes `public/assets/` (`SHARP_PATH=<folder of sharp> node scripts/make-dtv-logo.mjs`); keep the three in step. A company's uploaded logo still replaces the mark. `tests/project/superb-logo.test.ts` covers it (file and export names kept from the core repository).

Size: the mark is a square cut to its own edges (`0 0 64 64`). Sign-in and password pages 48px, rail and `AppBrand` 32px, `index.html` loader 72px, no border or shadow; `BrandLoadingMark` draws it 32 of 64 units wide inside the orbit. On the sign-in page a long company name wraps to two lines.

The product name a person reads is "DT Vina ERP" (this repository only; `loginPage.brand`, `client/config/app.ts`, `client/service-provider.ts`, `client/locales/rebrand.ts`, `index.html`, the manifest, `auth.appName`, the web push title in `server/plugins.ts`, the assistant's rules in `server/agents/report-guide.ts`); technical names keep theirs. `tests/client/project-dtv-brand.test.ts` keeps the previous customer's name out.

## Brand watermark

The template draws a faint NocoBase logomark (`client/components/brand-watermark.tsx`) behind every page in `AppLayout`. This application removed it from `client/layouts/app-layout.tsx` at the owner's request; keep it removed when upgrading the shell. The component file stays unused so a template upgrade can still reconcile it. The soft primary-tinted gradient of `.app-brand-surface` in `client/styles.css` is separate and still applies.

## Sidebar footer

The template passes `AppSidebarFooter` (`client/layouts/components/sidebar-footer.tsx`: "AI + NocoBase", "Build reliable business systems" and the `vX.Y.Z` version) as the `footer` of `AppSidebar`. This application removed it from `client/layouts/app-layout.tsx` at the owner's request; keep it removed when upgrading the shell. The component and its `shell.*` strings stay unused so a template upgrade can still reconcile them.

## Sign-in brand panel

**Decision of the owner, 2026-12-12 (replaces "the brand panel is removed"):** the sign-in page (`client/pages/auth/login.tsx`) is one card holding the form on the left and a picture panel on the right (three unDraw pictures, each with one line on what the application does; design `storage/ui-workflow/vong-3/dang-nhap/v3/huong-2/`, brief `brief-dung-v3.md`). The reason: the owner judged the bare centered form too empty and approved this design on 2026-12-12. This is not the template's NocoBase panel (`AuthSplitLayout`'s `aside`, "AI + NocoBase"): that one stays removed, as do its `auth.marketing*`, `auth.frontend*`, `auth.foundation*`, `auth.platform` and `auth.about` strings, the `--auth-brand-*` tokens and `.auth-brand-panel` in `auth-page.css`, so an upgrade can still reconcile them. The sign-up, forgot-password, reset-password and device pages still use `AuthPage` (`shared.tsx`): the centered form with the application's mark, no panel.

What the sign-in page does, and why:

- **Scenes** (`data-scene` on `.login-page`): first sign-in, returning person, refused password, rate limit (429), entering. The refused password is the plugin's localized message under the password field, and the password is emptied; there is no "N tries left" because the server counts nothing per account.
- **Rate limit.** The server limits by IP only (the application's `api.rateLimit`, 600 requests a minute, answers 429 with `Retry-After`; Better Auth's `auth.rateLimit` with `X-Retry-After`, off in dev), it does not lock accounts. The scene reads either header and counts down; without the header it says to wait a few minutes. Never write "account locked". `usePasswordLogin` drops the status and the headers, so `use-login-flow.ts` repeats its two Better Auth calls with an `onError` that reads them; the sign-in itself is the same.
- **Remembered person.** Only the typed username or email is stored, in `localStorage` key `erp2.login.identifier` (`remembered-user.ts`); never a token, a password or a name. "Use another account" removes it. It is written only after a successful sign-in.
- **No "keep me signed in 30 days" box.** Better Auth's sign-in accepts `rememberMe`, but the session length is `auth.session.expiresIn` (default 7 days) and `usePasswordLogin` never sends the flag, so a box would promise something the server does not do. Add it only together with a server setting.
- **Google** shows only when `SIGN_IN_PROVIDERS` in `login-providers.ts` names it. It is empty: no provider is configured, and the server's provider list needs a session, so a signed-out page cannot ask.
- **Company name.** No public route returns it, so the page shows the product name (`loginPage.brand`). Add a public route (server change) before showing the company.
- **Entering.** On success `useLoginFlow` holds the guest redirect (it calls `refresh()` only after the home page's chunk is loaded, `preloadHome()`), so the tick shows during the wait and is never waited for; it runs at most 0.6 seconds.

Performance rules for this page (owner, 2026-12-12; they extend performance.md section 8, whose session preload in `index.html` stays as it is):

- The loading screen in `index.html` is light in every colour scheme (`#f6f8fd`, the sign-in ground: `--primary` 4% on white) and has no `prefers-color-scheme: dark` rule, so loading screen and sign-in page do not flash against each other. A dark-theme user still sees the light loading screen once before the dark page.
- The pictures are static files imported with `?url`, never inlined into JavaScript. The first loads with the page, the other two when the browser is idle and only at 600px or wider; below that one small strip, one picture. The panel's size is fixed by CSS, so a picture arriving moves nothing.
- Only `transform` and `opacity` animate. The pictures stop turning while the tab is hidden, the pointer rests on the panel, the person has focus in the form, a refusal is shown, or `prefers-reduced-motion` is on, and then no interval runs. The rate-limit countdown stops its timer while the tab is hidden.
- No new library, no web font, no Lottie. The picture panel's colours are the one exception to the token rule (`--login-art-surface` and a few literals in `login-page.css`): the unDraw files are drawn for a light ground, so the panel stays light in dark mode.

The template's dark-mode palette override for `.auth-page` in `client/pages/auth/auth-page.css` (its own `--primary`, `--background`, `--card` and related colors) is removed as well, so sign-in pages follow the theme presets' dark tokens in both color modes. Keep it removed when upgrading.

`AuthPage` also no longer passes `logo` (the `logo-mark` images) or `name` (`app.title`) to `AuthSplitLayout`, at the owner's request, so the top-left NocoBase mark and name are gone from those pages. Keep them removed when upgrading.

## Two-tier navigation

Application change, designed in `docs/design/sidebar.md` after Frappe's desk. `AppLayout` splits the permission-filtered navigation with `client/layouts/module-navigation.ts`: a top-level entry with children is a module, the `settingsHome` entry is System settings, and anything else is a top-level page. Tier 1 is `components/module-rail.tsx`: a 56px rail with the app's mark (home), search, the inbox (`useInboxUnreadCount`, dot plus "Inbox, N unread"), the top-level pages, a hairline, the five subsystems, and System settings at the bottom, each a 34px icon cell; a subsystem's cell is 52 by 44px or more and writes its name under the icon (`.app-rail-label`, 10px, two lines at most, 2026-12-10, mockup màn 2). The other cells stay icon only, and the rail stays 56px wide: widening it moves the 1280px at which the module sidebar docks. A cell with pages inside, other than the one on screen, opens [the module flyout](#the-module-flyout-2026-12-10); the others have a right-hand tooltip. Tier 2 is the open module's 224px sidebar (title plus `NavigationMenu`, a subsystem's own page listed first as "Tổng quan"; System settings has no such row); it shows only while the current page belongs to a module or to System settings, so Home and the inbox show the rail alone. `AppSidebar` renders both tiers inside shadcn's `Sidebar` (`collapsible='icon'`, nested-sidebar `flex-row`); icon mode keeps the rail and hides tier 2, and the header toggle and edge handle exist only while a second tier is shown (below 1280px the tier opens in a drawer instead, see [Tablet layout](#tablet-layout)). The header is 48px: toggle and breadcrumb on the left, `HeaderActions` (the 32px account avatar) on the right. On a phone the sheet has the same two tiers with labels, see [Phone navigation](#phone-navigation). Row sizes live in the `.app-rail*`, `.app-module-header` and `.app-navigation` rules of `client/styles.css`; sidebar colors are the `--sidebar-*` tokens in both theme presets: since the UI redesign of 2026-11-21 the rail and tier 2 are parchment (`#f5f5f7`, dark `#1d1d1f`) beside the white working canvas, with the selected entry a white cell (dark `#2a2a2c`); they no longer take `var(--background)`. `app-brand.tsx` and `sidebar-footer.tsx` are no longer rendered but are kept for template reconciliation. Command search (Ctrl+K) is described under [Global search](#global-search).

System settings has a second tier too, a deliberate departure from [settings-navigation](../skills/nocobase-app-development/references/settings-navigation.md), which forbids a resident settings sidebar: the owner asked for it on 2026-11-21. What it lists, and the page it opens, are under [System settings: the column and the page](#system-settings-the-column-and-the-page-owner-2026-12-11).

### System settings: the column and the page (owner, 2026-12-12; docs/design/cai-dat-gon.md, mục 1)

Replaces the five groups of 2026-12-11. System settings is **eleven flat rows in three blocks, no panel row, no group name**: a line before the second and the third block. The column, the rail's gear panel (one column of the same rows, `packColumns` reads loose rows as one column, a separator at each `startGroup`), the tablet drawer, the phone sheet and `/settings` all show them. They come from `SETTINGS_ROWS` in `client/lib/settings-arrangement.ts` through `settingsGroups`, a view over the permission-filtered `buildSettingsCatalog` (Ctrl+K and the role editor still read the catalog itself).

| Block | Row (key)                            | Pages that light the row                                                               |
| ----- | ------------------------------------ | -------------------------------------------------------------------------------------- |
| 1     | Công ty (`accountingCompany`)        | company, its old number-settings address `generalSystemSettings`, Quốc gia (hidden)    |
| 1     | Tổ chức, Người dùng, Vai trò         | one page each                                                                          |
| 2     | Quy trình duyệt, Đánh số chứng từ    | one page each                                                                          |
| 2     | In ấn (`printAdmin`)                 | strip `print`: Mẫu in, Đầu thư, Điều khoản, Thẻ dữ liệu, Nhật ký; Ngôn ngữ in (hidden) |
| 2     | Thông báo                            | one page                                                                               |
| 2     | Nhật ký (`auditManagement`)          | strip `audit`: Hoạt động, Nhập và xuất Excel, Thời hạn lưu (Giới hạn là hộp thoại)     |
| 3     | AI (`agents`)                        | strip `ai`: Agent, Mô hình, Runner, Skill, Mức sử dụng                                 |
| 3     | Tình trạng hệ thống (`systemStatus`) | the status page and the seven technical screens it opens (Xác thực … Plugin); no strip |

- **The law (12 rows, no more):** the column holds at most `MAX_SETTINGS_ROWS` (12) rows and there are 11. A settings page no row lists fails `tests/client/settings-rows.test.ts` ("thiết lập của phân hệ thuộc cột phân hệ"); it is not shown in the column. **To add a settings page:** if it is a setting of one subsystem, declare it in that subsystem's column (`client/lib/module-map.ts`); if it is a setting of the whole company, add its route name to `pages` (or `hidden`, when it is no menu entry) of the row it belongs to in `SETTINGS_ROWS`, add it as a tab of that row's strip in `PAGE_TABS` when the row has one, and add its description to `settingsHome.descriptions.<row key>` if the row's wording needs it. Never add a 13th row: put the page in a row, or take a row away first.
- A row of several pages has an own `title` and `icon` (`settingsHome.rows.*`), keeps the first page's address as where it leads, and lights for any page of `pages` or `hidden` (the match walks the whole route subtree, so a drawer of a tab counts). The first listed page the viewer may open is where the row leads.
- **Breadcrumb** of a screen of such a row: System settings › row › screen (`settingsRowOfNames` in `client/components/breadcrumbs.tsx`), for the technical screens System settings › Tình trạng hệ thống › Việc nền. A page opened from a subsystem keeps the subsystem's trail.
- Quốc gia and Ngôn ngữ in are no menu entry (`hidden`); their paths work, Ctrl+K finds them. The language box of a dunning letter offers three languages (migration `202612121100_languages_three`: vi, en, zh on; the rest off unless a record uses one).
- One tone per row (`SETTINGS_ROWS[].tone`): the page's icon on `/settings` and, through `SubsystemToneContext`, the title tile of its pages. A module's own tone (`withTone`) still shows in Ctrl+K.
- A subsystem's own settings pages (accounting, selling, buying, stock, assets) are not listed here; each is in its subsystem's column. Ctrl+K and the search box of `/settings` still find them.
- No "Tổng quan" row: the column's title is the link to `/settings`. The selected row is the one whose route subtree the URL matches, else the one whose path the URL lies under.
- The page (`pages/settings/settings-home.tsx`): the search box ("/" focuses it), then, only when something needs a look, one line "N chỗ cần xem" with "Xem" to the status page (`useSystemStatusSummary`, asked only when the viewer may open that page), then three blocks of cards with no heading on screen (four to a line at 1440, five for a block of five, two from 576px, one on a phone). Every card has a description (30 characters at most). The search also finds the tabs of a row of several pages by name.

Tests: `tests/client/settings-home.test.tsx`, `settings-groups.test.ts`, `settings-rows.test.ts` (the law), `module-rail.test.tsx`, `tests/database/languages-three-migration.test.ts`. Browser check: `storage/ui-workflow/cai-dat-gon-2/`.

### No sidebar motion

Application change of 2026-11-22 (owner: opening a module must show its menu at once). shadcn's `Sidebar` animates the gap and the panel's width over 200ms (`transition-[width]` on `sidebar-gap`, `transition-[left,right,width]` on `sidebar-container`) and slides group labels by their margin; measured on the site at 1440 the module sidebar grew from 57px to 282px across 12 frames. `AppSidebarProvider` switches these off from the outside with `**:data-[slot=sidebar-gap]:transition-none`, `**:data-[slot=sidebar-container]:transition-none` and `**:data-[sidebar=group-label]:transition-none`, so `components/ui/sidebar.tsx` stays as shadcn ships it. The tablet `ModuleDrawer` sheet opens and closes without its slide (`data-open:animate-none data-closed:animate-none`), and the phone sheet's module tier no longer slides in from the right. Hover colours and the chevrons' rotation keep their transitions. `storage/ui-workflow/shell/module-menu-probe.mjs` records the sidebar's width and the running animations frame by frame after a module click; `tests/client/client-shell.test.tsx` checks the classes.

### Subsystems: the menu is not the route tree (2026-12-10, rearranged)

Application change (`docs/design/quy-hoach-erp.md`, plan `quy-hoach-erp-dung.md`). Business pages are still declared
under four route groups (`sales`, `stock`, `accounting`, `purchasing`), but the menu shows five subsystems: Kế toán,
Mua hàng, Bán hàng, Kho, Tài sản. Paths, route names, route ids and permissions did not change.

- `client/lib/module-map.ts` is the one place that says what each column lists. A column is flat daily rows, then
  one row per group, whose pages show in its panel with captions inside ("Danh mục", "Cuối kỳ", "Công cụ sửa sổ"). A
  group of one row stands flat. Every page has exactly one owner; another subsystem may list it as a guest (`also`), or open it narrowed
  under its own name (`view`: Thu nợ, Trả lại hàng bán/mua, a party's ledger). Reports with no row are in
  `reportPages` and show on "Tất cả báo cáo" only. A new business page gets a line here;
  `tests/client/module-map.test.ts` fails when a menu page has no owner or two.
- `organizeNavigation` builds the display menu (rail, column, drawer, flyout, phone sheet). `organizeCatalog`
  (`buildPageNavigation`) lists each page once, for Ctrl+K and the role editor. Never feed those two from the display
  menu: guests would list a page twice.
- **The subsystem on screen is where the page was opened from** (`client/lib/subsystem.ts`). A menu link carries
  `openState(subsystem)` in the history state, never in the URL; the palette sends `openState(null)`. A reload, a
  notice or a link inside a record shows the owner; a filter or a drawer on the same page keeps the subsystem. A new
  link inside a column, an overview or a flyout passes `openState`. The rail, the column, the selected row
  (`selectedRow`: the narrowed row the address matches, else the plain one), the title tile and the breadcrumb all read
  that one value (`ActiveSubsystemContext`).
- **Exception: settings that belong to a subsystem live in it.** The accounting settings, closing the books, the
  approval queue and the selling, buying and stock settings are under `/settings/...` but show the subsystem's rail
  cell, column and breadcrumb, not System settings' (the owner's plan; ERPNext and MISA keep them with the module).
  The reverse for `SETTINGS_REGION` (letter heads, terms, languages, countries): business pages listed
  in System settings' groups Chứng từ và in ấn and Dùng chung, so only someone who may open System settings sees them in a menu.
  Công ty is in both: it shows where it was opened from.
- A person who may open one subsystem only goes from `/` straight to its overview (L8, `pages/home/index.tsx`); the
  page waits for the permission check before it shows either. "Tất cả báo cáo" asks for no grant of its own, so
  `navigation-transform.ts` leaves it out of the menu and Ctrl+K when the viewer may open no report.
- Sales' "Mặt hàng" and "Nhóm hàng" use the same grant as Stock's, and each "Thiết lập …" page of a subsystem the
  accounting settings' grant: a role holding one of them sees the other subsystem too.
- A page's, record's or add form's title tile is a `HeadTile`, which takes the subsystem's tone over the one passed.
  A new head uses `HeadTile`, not `IconTile`. Test: `tests/client/head-tile.test.tsx`.
- A menu label, page title and page-permission name is the short Vietnamese name; the English name lives in the en-US
  locale only, never in brackets in vi-VN.

### A group is one row with a panel (owner, 2026-12-11)

The owner rejected folding rows with a count ("Ngân hàng 13 mục ›": "tôi không thích làm kiểu số xuống ấy"), then the
column that listed every page (66 rows), and asked that pointing at a group's name ("Thiết lập") show the rail flyout's
look. So a subsystem's column is "Tổng quan", the flat pages, a line, then one row per group (icon, name, a small ›; no
count, nothing unfolds). System settings' column (since 2026-12-12) is eleven flat rows with no panel row at all. The data says which: `panel: true` on the item (`arrangeModules` for every group of a column,
`settingsSidebar` for System settings). A new subsystem group needs an icon in `GROUP_ICONS`.

- **Docked column**: `GroupRow` in `navigation-menu.tsx` is a button. The pointer resting on it, a click, a tap or Enter
  opens `ModuleFlyout` with `single`: the group's name as the title, its captions, one to three columns of about ten rows
  (`splitGroup`), left of nothing but the column, top level with the row and pushed up to fit. Timing, aiming, Escape
  and the press outside are the rail flyout's (`useModuleFlyout` with `GROUP_ROW_CELLS`). A click opens and keeps it
  open; Enter and ArrowRight move focus to its first row; ArrowUp and ArrowDown move along the column. One panel at a
  time, the rail's included.
- **Tablet drawer and phone sheet**: nothing hovers. A tap slides the menu over to the group's list (`DrillBack`,
  "‹ Kế toán", stays on top; the captions as in the panel). No panel and no unfolding in place. This 150ms slide is the
  one motion of the menu (`motion-reduce` turns it off).
- **Where you are**: the group holding the page on screen is marked like a selected row (`aria-current="true"`), and the
  page is marked in its panel or list.
- The column scrolls inside itself under its title (`useSelectedInView`, `navigation-menu.tsx`).
- Rows mount a tooltip only in the icon mode.

Tests: `tests/client/group-panel.test.tsx`. Browser check and timing: `storage/ui-workflow/nhom-bang-con/check.mjs`.

### Subsystem overviews, process diagrams and "Tất cả báo cáo"

Each of the five has an overview, the column's first row. Four are their route group's page; Tài sản's is
`pages/subsystem-home/home.tsx`. An overview holds the process diagram, "Cần chú ý" and "Mới cập nhật", and nothing
else: the owner (2026-12-11) had the page lists, the figure tiles, the quick-create buttons and the reports column taken
off, the column and its group panels being the way to a page. All five draw their body with
`pages/subsystem-home/overview.tsx`: the flows on the left and the other two blocks in a 340px column from 920px of
content; below that the flows, then the two side by side from 600px; on a phone attention, flows, changes. Kho and Tài
sản have no "Cần chú ý" figure, so no block. "Mới cập nhật" of Kế toán and Tài sản is `recent-documents.tsx`.
Someone who may open reports but no step of the flow and no document of "Mới cập nhật" gets, on the Kế toán overview, an
empty state that says the reports are in the column's "Báo cáo" group, with one button to `/reports`; never a list.
Tài sản's flow is two cards (changes of an asset; monthly work and maintenance), because six arrows out of one step made
the page twice as high as the column beside it. The arrows from the asset card to the shift allocation and the register
are not drawn: those two stand dashed in the second card.
`/reports` is "Tất cả báo cáo" (`all-reports.tsx`): `?category=` shows one kind, `?module=` says which subsystem it was
opened from and narrows the party reports to its side. `/funds`, `/tax`, `/budgeting` and `/catalogs` redirect to
`/accounting`.

The diagram is data in `client/lib/module-process.ts`: one card per flow, each step on a grid cell (`col`, `row`) with
its arrows listed. Add an arrow only after finding the code that hands one record or figure to the next, and write that
down in the file's comment. A page appears once in a subsystem's diagram, except where a second flow needs it: a step that
opens the same list narrowed (`search`, with its own `label`: Nhập kho, Xuất kho, Chuyển kho; the invoices for returns) or
the page where a set-up flow ends. `tests/client/subsystem-home.test.tsx` lists each such page; arrows go left to right; a step with no arrow
in the definition is drawn dashed. A step the viewer may not open is dropped and its neighbours join; a lane left with
one connected step goes, and fewer than two steps means no diagram. A step may have a shorter `label`, while
`aria-label` and the tooltip stay the page's own name. `process-diagram.tsx` places the arrows with `calc()` from the
grid alone (equal columns, `--row`, `--tile`): never measure the DOM for them. Guard:
`tests/client/subsystem-home.test.tsx`.

### The module flyout (2026-12-10)

A rail cell of a subsystem, and of System settings, other than the one on screen, opens a panel of all its pages in up to four columns
(`components/module-flyout.tsx` draws, `hooks/use-module-flyout.ts` decides when, `lib/module-flyout-model.ts` lays
out). A group's row in the module sidebar opens the same panel for its own pages
([above](#a-group-is-one-row-with-a-panel-owner-2026-12-11)). Keep these when changing it:

- Mouse: opens 150ms after the pointer reaches a cell, switches at once between cells, waits 300ms while the pointer
  heads for the panel, closes 300ms after it leaves both. It opens only on real pointer movement, never because
  something appeared under a resting pointer. A click on the cell goes to the subsystem.
- Touch (by the event's `pointerType`, not the screen width): where the module sidebar is docked, the first tap opens
  and the second tap on the same cell navigates; below 1280px a tap opens that cell's column in the drawer
  (`useModuleDrawer().openFor`), and so does a click on the cell on screen. The phone has no flyout; its sheet has a row
  for each of the same groups.
- Keyboard: focus opens nothing and shows the tooltip; ArrowRight opens and focuses the first row; arrows move; Escape
  or ArrowLeft in the first column returns to the cell; Tab past the last row closes.
- Escape, a press outside, a chosen row, a route change and the window losing focus close it at once.
- No animation, no dimming, rows 32px (44px under a finger). It must paint within 100ms of its delay.
- It is a plain `fixed` box portalled to `body`, not a popover, and is drawn hidden while the pointer waits
  ([performance.md](performance.md), browser item 13). Keep both: opening went from 122ms to under 50ms at CPU x4.

### Document view access

Application change of 2026-11-25 (`docs/design/catalogs.md`, owner decision). `client.can()` reads the session's
permission snapshot, which leaves out an action granted only with a condition, so a role that views only its own
records (`erp.personal`) was refused a catalog page it may use. `client/routing/document-view-access.ts` answers a
`composite` requirement whose `id` starts with `doc.` and whose action is `view` from `GET /api/documents` (the server's
own decision, one request per permission revision shared by every route and the menu); `client.can` still settles
administrators and unconditional grants first, and a requirement that is not a `doc.*` composite uses it alone. `useRouteNavigation` (menu)
and `ClientRoute` (page) both go through it. A network error counts as no access. When upgrading the template, keep
these two call sites. Every other `doc.*` action (create, update, delete, duplicate...) goes through the same list with
`useDocumentCan(key, action)` (same file), which `useCatalogPermissions` uses, so a conditional Sửa/Xoá/Nhân bản shows
for the people who hold it; never ask `useCan` about a `doc.*` resource. That answer is for the type (lists, row menus,
Thêm): the server still refuses a record outside the scope. A record's own drawer or page follows its bundle's
`permissions` (the server's `canAct` on that record), so with the "Cá nhân" scope the buttons show on the person's own
records only. Test: `tests/client/document-view-access.test.tsx`.

## Tablet layout

Application change of 2026-11-21, after the owner rejected the shell on an iPad: at 810px portrait the rail and the module sidebar took a third of the screen and the breadcrumb folded to "…". What holds now, in `components/app-sidebar.tsx`, `components/breadcrumbs.tsx` and the `@media (pointer: coarse)` block of `client/styles.css`:

- The phone layout (the two-tier sheet, [Phone navigation](#phone-navigation)) still starts below 768px (`useIsMobile`). From 768px the module sidebar is docked only while the page keeps at least `MIN_CONTENT_WIDTH` (998px) beside it, measured against the expanded width (17.5rem plus two hairlines), so from a 1280px window up. Every iPad, in either orientation, and a 1024px window get the rail and the drawer: an independent audit found that docking at 1080/1180 left pages 798/898px and pushed Permissions, Users and Organization into their narrow layouts, narrower than at 1024. `useModuleSidebarDocked` reads `window.innerWidth` through `useSyncExternalStore`.
- Undocked, the shell shows the rail only, whatever the collapse preference says, and the header button ("Open navigation", `aria-expanded`) opens the module's list in a left sheet (`ModuleDrawer`, 20rem, the module title, a 44px close button, the same `NavigationMenu`). Choosing a link closes it, and so does any route change. The 16px edge handle is not rendered there.
- The drawer wraps its menu in `ExpandedNavigation` (`navigation-menu.tsx`), because the provider reports `collapsed` there and `NavigationItem` would otherwise draw its rows as the icon mode does, with hover tooltips, dots and popovers (U11-P1, 2026-11-29).
- The collapse preference (`useSidebarPreference`) is read and written only while docked; opening or closing the drawer never touches it, so widening the window restores the person's choice. A drawer left open closes when the window becomes wide enough to dock.
- Sidebar labels (docked sidebar, drawer and phone sheet) wrap to a second line rather than truncating: `.app-navigation` rows have a minimum height (28px, 40px in the phone sheet, 44px under a finger) and grow with the label, the icon top-aligned to the first line, and a label is cut only past two lines. The Inbox route declares `breadcrumb: { title: 'navigation.inbox' }` so its header is not empty.
- The phone sheet's System settings shortcut shows `settingsSidebar` under a "Cài đặt hệ thống" row that opens `/settings`; on a settings page the sheet opens on that column, with the page's row or its group's row marked.
- On a phone the account menu drills in: Language and Theme are rows that replace the menu's rows with their choices and a back row (`onOpen` and `inline` on `LanguageSwitcher` and `ThemeSettings`), instead of a flyout over Browser notifications and Sign out. From 768px they stay submenus.
- A control that only appears on hover also shows under a coarse pointer (`pointer-coarse:opacity-100`), as the inbox item's actions button does.
- From 768px the breadcrumb shows every level while it fits and folds the middle levels into "…" only when it overflows, measured with a `ResizeObserver` (`FoldingTrail`); it no longer folds by breakpoint. Earlier levels never truncate; only the current page's title can, after the middle levels have folded. When it folds, `FoldingTrail` remembers the width the trail needs as the header's width plus the larger overflow (the list's, or the cut-off page title's), never the list's width alone: on a phone a long page title overflows while the list itself fits, and remembering the list's width unfolded it at once, looping until React stopped the page (fixed 2026-11-22, seen on Database Explorer tables like `scheduleDefinitions` at 390px). The header's left part is `flex-1`, so the trail has the header's free width to measure.
- Under a coarse pointer (a finger) every target is at least 44px: the header toggle and avatar (`pointer-coarse:size-11`), rail cells (2.75rem) and the rail's top, sidebar rows in the sheet, drawer and docked sidebar, and through `data-slot` the shadcn buttons, inputs, input groups, select triggers, tabs, menu, select and command items and breadcrumb links; square icon buttons are also 44px wide; checkboxes, radios and switches keep their drawn size and widen their `::after` hit area. A mouse sees the dense sizes unchanged. A new control that is not a shadcn primitive takes `pointer-coarse:min-h-11` (or `size-11`) itself, as the home page's "view all" link and the shared `BackButton` do; a list row that opens a record makes the whole row its link (`after:absolute after:inset-0` on the link, `relative min-h-11` on the row), as the search page does.
- `storage/ui-workflow/visual-redo-a1/touch-check.mjs` checks the shell and the home, settings home, inbox, search, palette and push devices pages at iPhone 13 and iPad (gen 7) portrait and landscape, with touch: an element beyond the viewport or cut by its clipping container, text wrapped one word per line, an ellipsized header text and a touch target under 44px each fail. Run it after a shell change and look at the screenshots it writes. `tests/client/client-shell.test.tsx` covers the drawer at 810px and that the preference stays untouched.

## Module tones on the rail

Application change, visual redo A1 (`docs/design/visual-language.md`, bước 3). Every rail entry and System settings module declares an identity tone beside its route: `navigation: withTone({ ..., tone })` from `client/lib/module-tone.ts` (the framework's navigation type has no `tone`; the field survives route resolution because `navigation` keeps extra fields). Plugin routes, which the application does not edit, get theirs from `PLUGIN_MODULE_TONES` by route id; the inbox, search and push-devices pages, which have no navigation, from `SHELL_PAGE_TONES`. `components/module-rail.tsx` passes the tone to each `RailLink` as `data-tone` plus the `--tone-current*` variables (`toneVariables`), and one rule in `client/styles.css` (`.app-rail-item[data-active][data-tone]`) tints only the active cell; the others stay grey. A new module without a tone falls back to slate at runtime, and `tests/client/module-tones.test.ts` fails until it declares one different from its neighbours.

## Global search

Application change, phase 6l (`docs/design/sidebar.md` "Tìm kiếm chung"). `AppLayout` mounts `CommandPaletteProvider` (`client/components/command-palette.tsx`) inside `RouteTreeProvider` and around the sidebar, header and page outlet. It owns Ctrl+K / Cmd+K for the whole signed-in shell (a document listener, toggling), the palette dialog (shadcn `command` primitive, i.e. cmdk, inside the shared `Dialog`; full screen below `sm`), and the "recent" lists (`useRecentItems`, `client/hooks/use-recent-items.ts`: localStorage key `nocobase:search:recent:app:<basename>:<userId>`, every access in try/catch, memory fallback). Two shell files changed for it, each commented:

- `components/module-rail.tsx`: a search button under the brand (`RailSearch`), rendered when `useCommandPalette()` finds the provider. The rail had no slot for a non-page action. Its tooltip shows the shortcut.
- `app-layout.tsx`: the provider, and `CommandPaletteButton` (`md:hidden`, 44px) before `HeaderActions` in the header, because a phone has no rail. `layout-header.tsx` itself is unchanged. The phone's navigation sheet has a search shortcut too.

The palette's pages come from the shell's own permission result: `palettePages` (`command-palette-model.ts`) walks `buildPageNavigation(routes, denied)` and `buildSettingsCatalog(routes, denied)` from `useRouteTree()`/`useRouteAccess()`, plus the navigation-less inbox. Never re-check page permissions there. Since visual redo A1 the context value also carries `pages` (each with its module tone) and `recent` (the signed-in person's recent pages and documents), which the home page reads; outside the provider `useCommandPalette()` is `null` and the home page leaves those blocks out. The provider also records the page on screen as a recent page. Focus returns to the element that had it when the palette was dismissed; after the palette opens another page, focus stays with that page.

Document links (record, list, create) go through `#lib/document-links` only. Its `DOCUMENT_TYPE_ROUTES` is empty until a phase registers real document routes; add one entry per type there (route names, not paths) and the palette's "Mở chứng từ", "Tạo …", results and the search page's "Mở trong danh sách" pick them up. Until then a document opens the search page's tab of its type. A list page offers "Tìm '…' trong <danh sách>" by calling `useRegisterListSearch({ title, search })`; `DocumentListPage` does. The results page is `/search` (`client/pages/search/`, `authz: 'skip'`, breadcrumb `search.page.title`, no navigation). Tests: `tests/client/command-palette.test.tsx`.

## Phone navigation

Application change (`docs/design/quy-hoach-erp.md`, màn 10; replaces the two-tier list of 2026-11-21). Below 768px
(`useIsMobile`) only.

- `module-navigation.ts` `phoneNavigation()` is pure: from `splitShellNavigation`'s `rail`/`foot`, the selected key and
  `settingsSidebar`'s result it returns the top-level pages, the modules (System settings first, then rail modules in
  order, each with its `entries`, `selectedKey` and `sections`) and `current`. It reads only the shell's
  permission-filtered navigation; never re-check permissions here.
- `components/phone-navigation.tsx`: a sheet from the bottom (85dvh). A row of the subsystems as 56px tiles, one tap
  changes the column below without navigating; a row with search, the inbox, Home and System settings; then the same
  `NavigationMenu` the desktop draws, where a group's row slides over to the group's list. The sheet unmounts while closed, so it always opens on `current` (the first
  subsystem outside every module). Escape, a tap outside, the close button or choosing a link closes it.
- `PhoneNavigationButton` replaces the panel icon in the phone header (`AppSidebarToggle`'s `phone` prop): the place on screen as an `IconTile` (module icon and tone, or a slate menu icon outside every module) plus a chevron, `aria-expanded`, a dot when the inbox has unread messages. `Breadcrumbs` takes `caption`, the module's name shown over the current title below `md` only; the parent arrow stays its own 44px column, so the header stays 48px.
- Phone header title (owner, 2026-12-12; replaces the two-line title of 2026-11-22): the current title (`CurrentTitle` in `components/breadcrumbs.tsx`) keeps one line at every width, cut with "…" and saying the whole text on hover and long press (`CutText`); below 768px the module caption stays over it, so the header is 48px (caption 16px + 20px line). The gaps below 768px are tight: none between the header's groups' 44px targets (`HeaderActions`, the search button, the navigation button and the parent arrow carry their own padding), `gap-1` between the two halves, and the navigation button's chevron `gap-0.5 pr-1`. From 768px the gaps are as before. `storage/ui-workflow/main-check/trail-sweep.mjs` counts a title cut on either axis and a header over 48px; `phone-header-check.mjs` next to it screenshots the header of a few pages at 1440/1024/768/390. Test: "phone title" in `tests/client/navigation-parent.test.tsx`.
- No tooltips in the sheet or on the button. The old "Go to the home page" tooltip came from the brand mark the old sheet placed under the finger (a mouse-emulated click left the pointer hovering it); the sheet no longer contains the brand mark.
- Tests: `tests/client/phone-navigation.test.tsx` (pure model and the sheet at 390px with a synthetic tree of 10 modules × 5 pages, one page denied). Browser check: `storage/ui-workflow/phone-nav/phone-nav-check.mjs`.

## Development server behind the HTTPS proxy

The dev site is served through Caddy at `https://erpc.superbai.io/main`. Vite's reload channel (WebSocket, protocols
`vite-hmr` and `vite-ping`) cannot use Vite's own port 5173 from a browser, so `vite.config.ts` reads
`APP_VITE_HMR_CLIENT_PORT` (443 in `.env.local`) for `server.hmr.clientPort`, and the Caddy site routes those WebSockets
to `127.0.0.1:5173` with `Host: 127.0.0.1:5173` (Vite rejects other hosts). Without it, a tab opened before a dev
restart keeps old module URLs and every page shows "could not load" until the person reloads; with it the tab reloads
itself.
The same site is also opened at the local address `http://127.0.0.1:13100/main` (browser checks), where 443 is the
proxy's TLS port and the app server does not pass WebSockets on to Vite; there the fixed port logged a failed
`ws://127.0.0.1:443/main/?token=…` on every page load. The `erp2:hmr-port-by-protocol` plugin in `vite.config.ts`
rewrites the port line of Vite's browser client (`const hmrPort = __HMR_PORT__;`) to use `APP_VITE_HMR_CLIENT_PORT` for
an `https:` page and Vite's own port otherwise. After a Vite upgrade, check `/main/@vite/client` still shows the
rewritten line; if not, update the matched text. That console error is not the app's realtime channel (`/main/ws`). Changing `.env` or `.env.local` restarts the whole dev stack, Vite included; batch such edits.

## Dev server speed (perf-client4b, 2026-12-02)

Three dev-only settings in `vite.config.ts`, none of which touch a build:

- **Folders that hold no browser code are not watched** (`NO_BROWSER_CODE`: `docs`, `scripts`, `tests`, `server`, `database`, `cli`, `ops`, `patches`, `.agents`, `.claude`, `graphify-out`, `test-results`). Vite answered a change of any file it watched with a full page reload, so every agent save under `docs/` or `scripts/perf/` reloaded the owner's open tab. Client code, `packages/` and `public/` stay watched; if client code ever imports from one of the listed folders, take that folder out of the list.
- **Fast JSX runtime** (`client/lib/dev-fast-jsx-runtime.js`, on unless `APP_DEV_FAST_JSX=0`): React's development JSX runtime captures a stack and a console task for every element, 25 to 30% of a heavy interaction on dev. The alias swaps in the production element factory; react-dom stays the development build, so its warnings stay. What is lost is the JSX runtime's own element-type messages with a component stack: set `APP_DEV_FAST_JSX=0` and restart when debugging one. Measured: Nhật ký next page 123 to 96 ms, page size 1075 to 744 ms, ledger load long tasks 1.9 to 1.4 s.
- **`server.warmup`** transforms the entry and its static imports at start (first load after a restart 3.3 to 3.1 s).

`optimizeDeps.include` was not added: the dev log shows no late "new dependencies optimized" reloads. Library modules are served `immutable`; source modules revalidate (about 110 small 304s per load, 7 ms each).

### The account menu never opens by itself (2026-12-04)

The avatar opens its menu on hover (`openOnHover`, no delay). A drawer's × sits exactly over the avatar, so after the drawer closes under a still pointer the browser sends `pointerenter` (`movementX/Y` = 0) to the avatar and the menu used to open by itself (seen after closing a record opened from the Inbox; 1440 px: 2 of 3 closes with the × button). `UserMenu` now cancels a `trigger-hover` open unless a real pointer move (non-zero movement) happened in the last 250 ms with no press or key since (`useRealHover` in `client/layouts/components/user-menu.tsx`). Any new hover-opened control that can sit under a close button needs the same guard. `tests/client/user-menu.test.tsx` covers it; `storage/ui-workflow/account-menu/repro.mjs` reproduces it in the browser.

## Menu theo chế độ kế toán (2026-12-09)

`useRouteNavigation` (`client/routing/route-navigation.ts`) gộp tên route báo cáo của chế độ kế toán KHÔNG dùng vào tập `denied` (xem `client/lib/accounting-framework-routes.ts`, `useAccountingFramework`), nên menu và bảng lệnh chỉ hiện bộ Thông tư 99 hoặc Thông tư 133 của công ty. Đây là thay đổi vỏ ứng dụng chứ không phải quyền: server vẫn kiểm riêng. Khi nâng template, giữ đoạn này.

## Trang chủ "Nhà máy hôm nay" (2026-12-24, mẫu `storage/ui-workflow/qt-bo-o/mau-trang-chu/tr5-*` và `tr5b-*`, số đo `ve-5b.mjs`)

Khi Kế toán ẩn (bản của qt) `pages/home/index.tsx` (`ShellHome`) trả `factory/index.tsx` (`FactoryHome`); khi Kế toán hiện, và khi khối "Thiết lập ban đầu" đang mở, vẫn là trang p2 dưới đây (hero, lời chào, "Mở gần đây" chỉ còn ở trang đó).

- **Bản đồ** (`factory/map.tsx`): ảnh `nha-may.webp`/`nha-may-dem.webp` (chỉ nạp ảnh của chế độ đang dùng), nhãn năm khu là nút thật, bấm sàn khu trên ảnh cũng được; toạ độ ở `model.ts` (`PLACES`, lấy từ `nm-sang.png.json`). Khu có nhãn khi người đó có ít nhất một mục trong menu phân hệ (`doors` trong `index.tsx`); khu không có việc nào để đếm thì nhãn không số và bảng liệt kê các mục họ mở được (`bare`).
- **Bảng bên phải** rộng 326px từ 1024 trở lên, cao theo nội dung, tối đa tới sát thanh Tạo nhanh, dài hơn thì cuộn trong bảng; mọi dòng việc 50px (60px dưới 1024px), cỡ chữ theo thang dự án (`text-13`/`text-12`). Ba tab Trễ hẹn, Chờ duyệt, Còn dở; tab nào người đó không bao giờ có thì ẩn (Chờ duyệt: `approvals/tasks/count` có `ever`). Tên đối tác rút "Công ty TNHH…" bằng `shortParty` của Công việc.
- **Bấm khu** đổi bảng sang khu (`zone.tsx`), đọc `<phân hệ>/home/board?step=`; trạng thái ở `?zone=&step=`; Esc, X hoặc bấm lại đóng. Người chỉ có một khu: mở sẵn, không có nút đóng; khu chỉ có một mục thì chân bảng là "Vào <mục>" đi thẳng.
- **Máy chủ**: `GET accounting/homeWork?modules=` (`server/home-board/home-work.ts`) gộp việc trễ của các phân hệ qua `readers.ts`, mỗi việc một lần, chỉ phân hệ có trong menu người đó. Quyền từng bước nằm trong chính board phân hệ: `StepDef.uses` (loại chứng từ phân hệ LÀM việc bằng nó, `canUse` trong `home-board/board.ts`) và các điều kiện thêm ở `stock/board.ts`, `manufacturing/board.ts`; trang chủ và Tổng quan luôn cùng số.
- **Màu**: nền quầng sáng là token `--home-glow-center/mid/edge` (sáng và tối) trong `client/theme/themes/*.css`.

## Trang chủ (dựng lại theo p2, 2026-12-13)

Bản chuẩn: `storage/ui-workflow/vong-3/trang-chu/p2/*.png` và `ghi-chu.md`. Mã ở `client/pages/home/`. Thứ tự từ trên xuống: dải chào (`hero.tsx`: ngày, lời chào theo giờ và tên gọi, thẻ "làm trước" `focus.tsx`, "Tạo nhanh", hình `art.tsx`), khối tiền (`finance.tsx`), "Cần xử lý" (`todo.tsx`, tối đa ba thẻ), "Mở gần đây" (`recent.tsx`, một dải bốn dòng). Đầu trang và khối thiết lập ở `index.tsx`, truyền vào `dashboard.tsx` qua `lead`; `leadOnly` (thiết lập đang mở) thì dải chào mỏng, khối thiết lập, rồi "Mở gần đây". Số học không vẽ gì nằm ở `model.ts` (có test `tests/client/home-model.test.ts`).

- **Mỗi khối tải riêng** và có khung chờ đúng cỡ; khối lỗi thì `BlockError` (`block.tsx`) ghi "Máy chủ không trả lời lúc HH:MM" bằng giờ trình duyệt nhận lỗi (`useFailedAt`, `hooks.ts`) và nút Thử lại; các khối khác vẫn chạy. Người không có quyền nào vẫn thấy trang, "Cần xử lý" trống.
- **Cần xử lý**: `GET accounting/homeSummary?detail=true`. Nhóm, thứ tự và thẻ "làm trước" (`focus`) do máy chủ gán; client chỉ vẽ (`arrange` trong `model.ts`). Số cột bằng số nhóm có việc; thẻ thấp hơn thẻ cao nhất cùng hàng không quá một dòng thì giãn (`useStretch`), từ 1279px trở xuống hai cột và thẻ thứ ba trải hết hàng, từ 760px trở xuống một cột. Số tiền hiện ở `title` của dòng khi rê chuột và cộng thành "Tổng tiền quá hạn". Chưa có nút làm ngay khi rê: chưa có trang tạo nào gắn sẵn dữ liệu, nên không dựng.
- **Luật màu thương hiệu gần đỏ** (`usePrimaryNearBad`, `primaryNearBad`): sắc độ của `--primary` cách `--status-cancelled` tối đa 40 độ thì đoạn "Đang chờ bạn" của thanh tỷ lệ và số tổng của thẻ đó sang xám đậm. Màu nhấn chỉ là `--primary`, ô biểu tượng về nền `--muted` (`Tile`).
- **Tình hình tài chính**: `GET accounting/homeFinance` (cần `accounting.reports`), một dải: tiền đang có (tiền mặt cộng ngân hàng, so với phải trả), tiền mặt và ngân hàng với chênh lệch so với đầu tháng, biểu đồ nhỏ doanh thu và chi phí theo tháng (có danh sách đủ tháng cho trình đọc màn hình), phải thu và phải trả quá hạn kèm đối tượng quá hạn nhiều nhất. Chưa có bút toán thì `data: null` và không vẽ.
- **Người chưa có việc**: `GET accounting/homeWelcome` (chỉ hỏi khi không có việc nào) thay "Cần xử lý" bằng "Phân hệ của bạn"; thẻ làm trước nói đơn vị và trưởng đơn vị. Báo cáo không có trong app thì không liệt kê.
- **Hình minh hoạ**: dùng lại ba hình unDraw của trang đăng nhập (`pages/auth/art/`), tải lười, màu nhấn theo `--primary`; dưới 768px không vẽ và không tải.
- **Bước thiết lập ngân hàng** (`setup-bank.tsx`): bảng "Tài khoản đã thêm" là DataTable của app, chỉ tài khoản công ty (`isCompanyAccount`).
- **Tạo nhanh** ở 390px là thanh dính đáy (`QuickBar`).
- Mở gần đây (`recent-rows.ts`) không có giờ mở, nên không ghi "10 phút trước". Không thêm lại ô đếm người dùng, đơn vị, thư chưa đọc.

## Common tab strips and pages outside every subsystem (2026-12-12, docs/design/cai-dat-gon.md, wave 1)

- **Common tab strip** (`client/lib/page-tabs.ts`, `client/components/page-tabs.tsx`): two or more pages that are views of one thing share one strip drawn by `AppLayout` above the page, so it stays mounted while a tab is switched. `PAGE_TABS` is the only place a strip is declared (today `exchangeRates`: rate table, automatic fetch; `inbox`: Inbox, My tasks; since wave 2 `print`, `audit` and `ai`, the tabs of the System settings rows of the same names; a page of such a strip under `SettingsModulePage` is headed by the strip's name). Each tab is a route with its own address, permission and `authz`; a tab the viewer may not open is not drawn, and with one left there is no strip. A page that is a tab never draws its own strip (`SettingsModulePage` checks `pageTabsOf`). Switching navigates with `openState(null)`. To add a strip: add it to `PAGE_TABS`, add its `pageTabs.*` keys in `client/locales/cai-dat-gon/`, and give each tab page a heading of its own.
- **Công ty is outside every subsystem.** `PlaceKey` `'settings'` and `fromSettings` are gone: the company page is a System settings row (`SETTINGS_ROWS`; it also marks the row for its old number-settings address, `also`), its breadcrumb is System settings › Công ty, and `/settings/general/system` forwards to it for anyone who may open it (the number settings are its "Cách hiện số" group, saved with the company in one bar through `useAccountingForm(..., { also })`).
- **Pages listed under another row** (`unlisted` in `MODULE_MAP`): the chart loader (under Hệ thống tài khoản, button "Nạp bộ tài khoản") and the submission queue (under Phiếu kế toán) have no row of their own but still light the row they belong to and are found by Ctrl K.
- **Own pages inside a settings module** use `SettingsModulePage ownPage` (its own name and icon, no tab bar); `moduleTabs` limits which pages of the module are tabs.

## Menu Cài đặt cá nhân (2026-12-12, docs/design/vong-2-ca-nhan.md)

- Thẻ người dùng đầu menu (`client/layouts/components/personal-settings-identity.tsx`): dòng phụ là email (rồi tên đăng nhập), không còn "Cài đặt cá nhân" vì tiêu đề sidebar ngay trên đã nói vậy. Đổi để người dùng thấy mình đang ở tài khoản nào.
- Thứ tự mục trong nhóm Tài khoản theo `navigation.order`: bảo mật 100/150, Tuỳ chọn 200, Agent 400, Thông báo 410, Thông báo trình duyệt 420 (app đặt, `client/pages/me/routes.ts`). Hai màn thông báo đứng liền nhau; trước đây Thông báo trình duyệt (300) bị Agent chen giữa.
- `/me` vẫn chỉ chuyển sang trang đầu (`personal-settings-home.tsx`): không có gì để vẽ ở đó.

### Workspace pages: no second column (đợt 2 of the approval flow, 2026-12-13)

`WORKSPACE_PAGES` in `client/layouts/app-layout.tsx` lists route names (now only `processDefinition`, the flow diagram) whose page needs the full width: the System settings column is not shown and the module element is not mounted, so the canvas and its side panel get the whole content area. The built-in mechanism (a settings page with the column) cannot give a 1440px canvas plus a 360px panel. The breadcrumb still starts at "Cài đặt hệ thống", so the way back is one click. On a template upgrade, keep this set when reconciling `app-layout.tsx`.

## Entry forms are closed to who may not make the record

`client/routing/create-access.ts` marks the `new` child of every `doc.<type>` list route with `createOf`, and `ClientRoute` refuses it (title `createDenied.*`) unless the person may create that type. The template checks only the parent's `view`, so a typed address showed the whole form. A form opened by either of two rights (returns) is listed in `EITHER` there.

## A subsystem with no papers for the viewer has no overview (#286, 2026-12-26)

Somebody who may open none of a subsystem's lists of papers gets no "Tổng quan" row (`hasPapers` in `client/lib/module-map.ts`): the rail, the flyout, Home and the phone tile lead to the first page inside, and the home's address redirects there (`useHomeAway`). Never show such a person an empty overview.
