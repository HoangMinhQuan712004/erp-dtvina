import {
  GUIDE_ENTRIES,
  format,
  guideContent,
  type EntryContent,
} from '@nocobase/app-plugin-foundation/capability-guide';

/**
 * Application change (2026-11-22): plugins this application declares that the installed Foundation guide has no
 * wording for, by guide entry id (the package name without `@nocobase/`, or with `@scope/` as `scope--`). The guide
 * titles such a plugin with its package name, in the "Features and extensions" list, its page and the breadcrumb.
 * See .agents/rules/foundation-guide-i18n.md#plugins-the-guide-does-not-know.
 */
export const UNLISTED_GUIDE_PACKAGES = {
  'app-plugin-notification-web-push':
    '@nocobase/app-plugin-notification-web-push',
  'erp2--app-plugin-concurrency-redis': '@erp2/app-plugin-concurrency-redis',
  'erp2--app-plugin-jobs-redis': '@erp2/app-plugin-jobs-redis',
  'erp2--app-plugin-queue-redis': '@erp2/app-plugin-queue-redis',
  'erp2--app-plugin-realtime-redis': '@erp2/app-plugin-realtime-redis',
} as const;

export type UnlistedGuideId = keyof typeof UNLISTED_GUIDE_PACKAGES;

/** The wording the application writes for one plugin; the prompt and developer notes stay the guide's generic ones. */
export interface UnlistedGuideWording {
  readonly title: string;
  readonly summary: string;
  readonly scenarios: readonly string[];
}

/**
 * Adds the application's wording for those plugins to the guide's wording in one locale. The guide reads an entry's
 * wording from `guideContent(locale).entries[id]` (`entryContent()`), which is the same object for every call in a
 * locale, so adding the entries there names the plugin everywhere the guide and the Home cards show it, without
 * another patch to the plugin. Call it from the locale's file, which the i18n runtime loads before rendering; for
 * Vietnamese, after `registerGuideDictionary`, which makes the translated wording this adds to.
 *
 * An entry the installed guide already knows keeps the guide's own wording, so after an upgrade that describes one of
 * these plugins the plugin wins and `tests/client/foundation-guide-entries.test.ts` reports the stale entry.
 */
export function registerUnlistedGuideEntries(
  locale: string,
  wording: Readonly<Record<UnlistedGuideId, UnlistedGuideWording>>,
): void {
  const content = guideContent(locale);
  const entries = content.entries as unknown as Record<string, EntryContent>;
  const { unlisted } = content;
  for (const [id, packageName] of Object.entries(UNLISTED_GUIDE_PACKAGES)) {
    if (Object.hasOwn(GUIDE_ENTRIES, id)) continue;
    const fill = (text: string) => format(text, { name: packageName });
    entries[id] = {
      ...wording[id as UnlistedGuideId],
      prompts: {
        main: {
          label: unlisted.prompts.main.label,
          template: fill(unlisted.prompts.main.template),
        },
      },
      reference: unlisted.reference.map(fill),
    };
  }
}
