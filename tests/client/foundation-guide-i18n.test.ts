// The Vietnamese wording of Foundation's "Features and extensions" guide. The plugin ships English and Chinese only;
// the patch in patches/@nocobase__app-plugin-foundation@*.patch looks English text up in the dictionary the
// application registers from client/locales/foundation-guide/vi-VN.json. The plugin's own interface keys that used
// Vietnamised jargon are reworded through client/locales/foundation-guide/plugin-overrides-vi-VN.json.
// See .agents/rules/foundation-guide-i18n.md.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  guideContent,
  guideDictionary,
  translateGuideText,
} from '@nocobase/app-plugin-foundation/capability-guide';
import { describe, expect, it } from 'vitest';

import pluginOverrides from '../../client/locales/foundation-guide/plugin-overrides-vi-VN.json' with { type: 'json' };
import dictionary from '../../client/locales/foundation-guide/vi-VN.json' with { type: 'json' };
// Importing the Vietnamese locale is what registers the dictionary, as loading the locale does in the browser.
import '../../client/locales/vi-VN.js';

/** The installed plugin's dist/ directory; its wording files are not exports, so they are read by path. */
const dist = fs.realpathSync(
  path.resolve(
    import.meta.dirname,
    '../../node_modules/@nocobase/app-plugin-foundation/dist',
  ),
);
const load = async (file: string): Promise<Record<string, unknown>> =>
  (await import(pathToFileURL(path.join(dist, file)).href)) as Record<
    string,
    unknown
  >;

const cjk = /[㐀-鿿]/u;

/** Every English string the guide can show: catalog wording, detail copy, and the English half of overview pairs. */
async function guideEnglish(): Promise<Set<string>> {
  const strings = new Set<string>();
  const walk = (value: unknown): void => {
    if (typeof value === 'string') strings.add(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object')
      Object.values(value).forEach(walk);
  };
  const pairs = (value: unknown): void => {
    if (Array.isArray(value)) {
      const [english, chinese] = value as unknown[];
      if (
        value.length === 2 &&
        typeof english === 'string' &&
        typeof chinese === 'string' &&
        cjk.test(chinese)
      )
        strings.add(english);
      else value.forEach(pairs);
    } else if (value && typeof value === 'object')
      Object.values(value).forEach(pairs);
  };
  walk((await load('shared/capability-guide/content/en-US.js')).default);
  walk((await load('client/capability-guide/details/copy-en-US.js')).default);
  pairs(
    (await load('client/capability-guide/details/module-overviews.js'))
      .moduleOverviews,
  );
  pairs(
    (await load('client/capability-guide/details/example-overviews.js'))
      .exampleOverviews,
  );
  const overview = fs.readFileSync(
    path.join(dist, 'client/capability-guide/details/module-overview.js'),
    'utf8',
  );
  for (const match of overview.matchAll(
    /text\(\[\s*'([^']+)',\s*'[^']*'\s*,?\s*\]\)/gu,
  ))
    strings.add(match[1]!);
  return new Set([...strings].filter((text) => /[A-Za-z]/u.test(text)));
}

const placeholders = (text: string): string =>
  [...text.matchAll(/\{\{\w+\}\}/gu)]
    .map(([placeholder]) => placeholder)
    .sort()
    .join(',');

/** Nested locale keys as the dot-separated paths `t()` reads. */
function flatten(
  resource: Record<string, unknown>,
  prefix = '',
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(resource).flatMap(([key, value]) => {
      const keyPath = prefix ? `${prefix}.${key}` : key;
      return value && typeof value === 'object'
        ? Object.entries(flatten(value as Record<string, unknown>, keyPath))
        : [[keyPath, String(value)]];
    }),
  );
}

const VIETNAMESE_JARGON = [
  'tác tử',
  'trình chạy',
  'lời nhắc',
  'bộ sưu tập',
  'di trú',
  'lược đồ',
  'điểm cuối',
  'hàng đợi',
  'vòng đời',
  'bên cung cấp',
  'nhà cung cấp',
  'dịch vụ mô hình',
  'dữ liệu khởi tạo',
  'mã thông báo',
];

describe('Foundation guide Vietnamese wording', () => {
  const entries = Object.entries(dictionary as Record<string, string>);

  it('translates every English string the installed guide shows', async () => {
    // After a plugin upgrade this lists the new or reworded strings: add them to vi-VN.json.
    const missing = [...(await guideEnglish())].filter(
      (text) => !Object.hasOwn(dictionary, text),
    );
    expect(missing).toEqual([]);
  });

  it('keeps no entry for wording the guide no longer shows', async () => {
    const english = await guideEnglish();
    expect(
      entries.map(([text]) => text).filter((text) => !english.has(text)),
    ).toEqual([]);
  });

  it('keeps every placeholder and adds no dot separators', () => {
    expect(
      entries
        .filter(
          ([english, vietnamese]) =>
            !vietnamese.trim() ||
            placeholders(english) !== placeholders(vietnamese) ||
            (/ · /u.test(vietnamese) && !/ · /u.test(english)),
        )
        .map(([english]) => english),
    ).toEqual([]);
  });

  it('keeps technical terms such as agent, prompt and collection in English', () => {
    // Owner rule (2026-11-20): jargon stays English. These are the Vietnamese renderings it replaced.
    // Namespace and knowledge base left the kept list on 2026-12-02 (.agents/rules/i18n-vi.md): Vietnamese is right for them now.
    const translated = [
      ...entries.map(([, vietnamese]) => vietnamese),
      ...Object.values(flatten(pluginOverrides)),
    ];
    expect(
      translated.filter((text) =>
        VIETNAMESE_JARGON.some((rendering) =>
          text.toLowerCase().includes(rendering),
        ),
      ),
    ).toEqual([]);
  });

  it('overrides only interface keys the plugin has, keeping their placeholders', async () => {
    const english = flatten(
      (await load('client/locales/en-US.js')).default as Record<
        string,
        unknown
      >,
    );
    expect(
      Object.entries(flatten(pluginOverrides))
        .filter(
          ([key, vietnamese]) =>
            typeof english[key] !== 'string' ||
            placeholders(english[key]) !== placeholders(vietnamese),
        )
        .map(([key]) => key),
    ).toEqual([]);
  });

  it('serves Vietnamese through the patched plugin and leaves English and Chinese alone', () => {
    expect(guideDictionary('vi-VN')).toBe(dictionary);
    const english = guideContent('en-US');
    const vietnamese = guideContent('vi-VN');
    expect(vietnamese.page.title).toBe(
      (dictionary as Record<string, string>)[english.page.title],
    );
    expect(vietnamese.page.title).not.toBe(english.page.title);
    expect(guideContent('vi-VN')).toBe(vietnamese);
    expect(guideContent('en-US')).toBe(english);
    expect(cjk.test(guideContent('zh-CN').page.title)).toBe(true);
    expect(translateGuideText('en-US', english.page.title)).toBe(
      english.page.title,
    );
    expect(translateGuideText('vi-VN', 'not in the guide')).toBe(
      'not in the guide',
    );
  });
});
