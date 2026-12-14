import { describeLocale, I18nRuntime } from '@nocobase/i18n';

/**
 * Application change (perf-load round 2, 2026-12-14): the dictionaries are handed to i18next without a copy.
 *
 * `I18nRuntime.addResourceBundle` calls `i18n.addResourceBundle(locale, namespace, resource, true, true)`, and i18next
 * answers that with `JSON.parse(JSON.stringify(resource))` of the whole bundle: about 940 KB of vi-VN text and as much
 * again of the fallback language, about 50 ms of the first second after a reload. The modules the runtime loads are
 * ours, loaded once and never read again by anything else, so i18next may keep the objects themselves
 * (`skipCopy`, the option i18next's own backend loading uses). The deep merge still runs, so an override that arrives
 * after a bundle lands on the same keys as before.
 *
 * Why here and not in the plugin: the method is private in `@nocobase/i18n` and `node_modules` is not edited. On an
 * upgrade of `@nocobase/i18n`, check that `loadLocaleResources` still goes through `addResourceBundle` (the guard
 * `tests/project/startup-load.test.ts` fails when the method is gone) and drop this file when the runtime passes
 * `skipCopy` itself.
 */
type Prototype = {
  addResourceBundle?: (
    this: I18nRuntime,
    locale: string,
    namespace: string,
    resource: object,
  ) => void;
};

/**
 * `getLocaleDefinitions()` builds one `Intl.DisplayNames` per language on every call, 10 ms each on a cold ICU: 30 ms of the
 * reload for three languages, plus the same again in every render of `useLocale`. The three names the application ships
 * are the ones `Intl.DisplayNames` answers (checked in Chrome and Node: English, Tiếng Việt, 中文), so they are written
 * here, and the answer is kept per list of languages. A language that is not in the table, or one that shares its language
 * with another (where the label carries the region), is still described by the runtime.
 */
const OWN_NAMES: Readonly<Record<string, string>> = {
  'en-US': 'English',
  'vi-VN': 'Tiếng Việt',
  'zh-CN': '中文',
};

type Definitions = {
  getLocaleDefinitions?: (this: I18nRuntime) => unknown;
  locales?: unknown;
};

export function shareDictionaries(): void {
  const prototype = I18nRuntime.prototype as unknown as Prototype & Definitions;
  if (typeof prototype.getLocaleDefinitions === 'function') {
    const kept = new WeakMap<object, unknown>();
    prototype.getLocaleDefinitions = function memoizedDefinitions(
      this: I18nRuntime,
    ) {
      const list = (this as unknown as { locales: object }).locales;
      if (!kept.has(list)) {
        const locales = list as unknown as readonly string[];
        const sharesLanguage = (locale: string) =>
          locales.some(
            (other) =>
              other !== locale && other.split('-')[0] === locale.split('-')[0],
          );
        kept.set(
          list,
          locales.map((locale) =>
            describeLocale(
              locale,
              !sharesLanguage(locale) ? OWN_NAMES[locale] : undefined,
              locales,
            ),
          ),
        );
      }
      return kept.get(list);
    };
  }
  if (typeof prototype.addResourceBundle !== 'function') return;
  prototype.addResourceBundle = function addSharedResourceBundle(
    this: I18nRuntime,
    locale,
    namespace,
    resource,
  ) {
    this.i18n.addResourceBundle(locale, namespace, resource, true, true, {
      silent: false,
      skipCopy: true,
    });
  };
}
