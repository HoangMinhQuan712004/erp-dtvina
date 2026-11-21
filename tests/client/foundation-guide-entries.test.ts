// The application's wording for plugins the installed Foundation guide does not know: without it the guide, its
// detail page and the breadcrumb name them by package ("@erp2/app-plugin-jobs-redis"). See
// client/locales/foundation-guide/unlisted-entries.ts and .agents/rules/foundation-guide-i18n.md.
import {
  GUIDE_ENTRIES,
  createCapabilityCatalog,
  entryContent,
  guideContent,
} from '@nocobase/app-plugin-foundation/capability-guide';
import { describe, expect, it } from 'vitest';

import manifest from '../../package.json' with { type: 'json' };
import english from '../../client/locales/foundation-guide/unlisted-entries-en-US.json' with { type: 'json' };
import vietnamese from '../../client/locales/foundation-guide/unlisted-entries-vi-VN.json' with { type: 'json' };
import chinese from '../../client/locales/foundation-guide/unlisted-entries-zh-CN.json' with { type: 'json' };
import { UNLISTED_GUIDE_PACKAGES } from '../../client/locales/foundation-guide/unlisted-entries.js';
// Loading a locale is what adds its wording, as the i18n runtime does in the browser.
import '../../client/locales/en-US.js';
import '../../client/locales/vi-VN.js';
import '../../client/locales/zh-CN.js';

const catalog = createCapabilityCatalog(manifest);
const wording = {
  'en-US': english,
  'vi-VN': vietnamese,
  'zh-CN': chinese,
} as const;

describe('Foundation guide wording for plugins it does not know', () => {
  it('covers exactly the declared plugins the installed guide has no wording for', () => {
    // A new plugin shows up here; so does one a Foundation upgrade now describes (remove ours then).
    expect(
      catalog.entries
        .filter((entry) => !entry.known)
        .map((entry) => [entry.id, entry.packageName]),
    ).toEqual(Object.entries(UNLISTED_GUIDE_PACKAGES));
    expect(
      Object.keys(UNLISTED_GUIDE_PACKAGES).filter((id) =>
        Object.hasOwn(GUIDE_ENTRIES, id),
      ),
    ).toEqual([]);
    for (const resource of Object.values(wording))
      expect(Object.keys(resource).sort()).toEqual(
        Object.keys(UNLISTED_GUIDE_PACKAGES).sort(),
      );
  });

  it.each(Object.keys(wording) as (keyof typeof wording)[])(
    'names them in %s in the list, the page and the breadcrumb',
    (locale) => {
      const content = guideContent(locale);
      for (const [id, packageName] of Object.entries(UNLISTED_GUIDE_PACKAGES)) {
        const entry = catalog.find(id)!;
        const text = entryContent(content, entry);
        const own =
          wording[locale][id as keyof (typeof wording)[typeof locale]];
        expect(text.title).toBe(own.title);
        expect(text.title).not.toContain(packageName);
        expect(text.summary).toBe(own.summary);
        // The prompt and developer notes stay the guide's generic ones, in the locale, naming the package.
        expect(text.prompts.main.label).toBe(
          content.unlisted.prompts.main.label,
        );
        expect(text.reference.join('\n')).toContain(packageName);
      }
    },
  );

  it('keeps technical terms in English and adds no dot separators in Vietnamese', () => {
    const texts = Object.values(vietnamese).flatMap((entry) => [
      entry.title,
      entry.summary,
      ...entry.scenarios,
    ]);
    expect(
      texts.filter((text) =>
        /hàng đợi|tiến trình|khóa đồng bộ|khoá đồng bộ| · /iu.test(text),
      ),
    ).toEqual([]);
  });

  it('leaves the guide’s own entries alone', () => {
    expect(
      entryContent(
        guideContent('vi-VN'),
        catalog.find('app-plugin-notification')!,
      ).title,
    ).toBe('Thông báo hệ thống');
    expect(
      entryContent(
        guideContent('en-US'),
        catalog.find('app-plugin-notification')!,
      ).title,
    ).toBe('System notifications');
  });
});
