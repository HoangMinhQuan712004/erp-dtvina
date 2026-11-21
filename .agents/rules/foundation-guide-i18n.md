# Vietnamese wording of the Foundation capability guide

`@nocobase/app-plugin-foundation` translates its interface labels into Vietnamese, but the "Features and extensions" guide's own wording (catalog titles, summaries, scenarios and prompts, the detail pages, and the module overview pairs) ships in English and Chinese only and reads English for every other language. The Home page's capability cards read the same wording through `guideContent()`. The plugin offers no option for it: `guideEntryLoaders` replaces detail bodies only, and a locale `overrides` block reaches only translation keys. So this application patches the plugin, at the owner's request (2026-11-20).

## What is where

- `patches/@nocobase__app-plugin-foundation@<version>.patch`, declared under `patchedDependencies` in `pnpm-workspace.yaml`, adds `dist/shared/capability-guide/locale-dictionary.js` (exported from `@nocobase/app-plugin-foundation/capability-guide`) and sends the English branch of three locale switches through it: `guideContent()` in `shared/capability-guide/index.js`, `useDetailCopy()` in `client/capability-guide/details/use-detail-copy.js`, and `text()` in `client/capability-guide/details/module-overview.js`. Chinese is unchanged; an English string without a translation stays English.
- `client/locales/foundation-guide/vi-VN.json` maps each English string to Vietnamese. Keys are the plugin's exact English text, so a reworded string falls back to English instead of breaking.
- Technical and AI terms stay English in Vietnamese (owner rule, 2026-11-20): agent / AI agent / coding agent, prompt, runner, Skill, plugin, collection, migration, seed, schema, endpoint, route, token, webhook, driver, namespace, locale, repository, transaction, mutex, lock, queue, provider, lifecycle, workflow, realtime, knowledge base, model / model service, middleware. Ordinary business words (quyền, vai trò, bản ghi, phê duyệt, tệp, cơ sở dữ liệu) stay Vietnamese. The test rejects the Vietnamese renderings these replaced, such as "tác tử", "bộ sưu tập" and "di trú".
- `client/locales/foundation-guide/plugin-overrides-vi-VN.json` rewords the plugin's own Vietnamese interface keys that translated those terms, through the `overrides` block in `client/locales/vi-VN.ts`. After an upgrade, recheck the plugin's `dist/client/locales/vi-VN.js` for new keys that need the same treatment.
- `client/locales/vi-VN.ts` registers the dictionary with `registerGuideDictionary('vi', …)`, so it downloads only with the Vietnamese locale, which the i18n runtime loads before rendering.
- `tests/client/foundation-guide-i18n.test.ts` reads the installed plugin's English wording and fails on untranslated strings, stale entries, changed `{{placeholders}}`, added `·` separators, or a missing patch.

## Upgrading the plugin

1. `pnpm install` stops when the patch no longer applies to the new version. Run `pnpm patch @nocobase/app-plugin-foundation@<new>`, reapply the same three edits and the `locale-dictionary` files from the old patch, `pnpm patch-commit`, and delete the old patch file and its `patchedDependencies` line. If the plugin now ships Vietnamese guide wording, remove the patch, the dictionary, its registration, the test and this file instead.
2. Run the test. Translate what it reports missing, remove what it reports stale, and rerun it.
3. Look for new hard-coded English/Chinese switches with `grep -rn "startsWith('zh')" node_modules/@nocobase/app-plugin-foundation/dist`; each needs the same treatment and a case in the test's extraction.
