// The plugins ship some strings in English even in their vi-VN files; client/locales/plugins-vi.ts words them in Vietnamese
// (.agents/rules/i18n-vi.md, "A plugin's own words"). This keeps each of those words actually Vietnamese: no value equal to the
// plugin's English, and no English word in the plain-prose packages (the authentication guide prompts hold code names and are
// left to the page scan).
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { englishWordsOf } from '../../scripts/i18n/english-words.mjs';
import * as pluginsVi from '../../client/locales/plugins-vi.ts';

const root = join(process.cwd(), 'node_modules/@nocobase');
const PACKAGES: Record<string, Record<string, unknown>> = {
  'app-plugin-api-keys': pluginsVi.apiKeys,
  'app-plugin-authentication': pluginsVi.authentication,
  'app-plugin-authorization': pluginsVi.authorization,
  'app-plugin-notification': pluginsVi.notification,
  'app-plugin-scheduler': pluginsVi.scheduler,
  'app-plugin-file': pluginsVi.file,
  'app-plugin-foundation': pluginsVi.foundation,
  'app-plugin-notification-web-push': pluginsVi.notificationWebPush,
};
/** Names that read the same in Vietnamese. */
const SAME_OK = new Set([
  'API key',
  'Email',
  'SMS',
  'Alibaba Cloud OSS',
  'Plugin',
  'Cookie',
  'Prompt',
  'Backend',
  '{{title}} · {{time}}',
  '{{connection}} · namespace {{namespace}}',
  'namespace {{namespace}}',
  'config.yml',
]);
const PROSE = new Set([
  'app-plugin-api-keys',
  'app-plugin-notification-web-push',
]);

function leaves(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) =>
      leaves(v, path ? `${path}.${k}` : k),
    );
  return [];
}
function at(value: unknown, path: string): unknown {
  // A plugin may keep a flat dotted key (`'push.active'`) beside nested groups.
  const flat = (value as Record<string, unknown> | undefined)?.[path];
  if (typeof flat === 'string') return flat;
  return path
    .split('.')
    .reduce<unknown>(
      (node, key) => (node as Record<string, unknown> | undefined)?.[key],
      value,
    );
}

describe("the plugins' Vietnamese words", () => {
  for (const [name, words] of Object.entries(PACKAGES)) {
    it(`${name}: every word is translated`, async () => {
      const english = (
        await import(
          pathToFileURL(join(root, name, 'dist/client/locales/en-US.js')).href
        )
      ).default;
      const same = leaves(words).filter(
        ([path, text]) =>
          at(english, path) === text &&
          !SAME_OK.has(text) &&
          /\p{L}{3,}/u.test(text.replace(/\{\{[^}]*\}\}/gu, ' ')),
      );
      expect(same.map(([path]) => path)).toEqual([]);
    });
    it(`${name}: exists in the English file`, async () => {
      const english = (
        await import(
          pathToFileURL(join(root, name, 'dist/client/locales/en-US.js')).href
        )
      ).default;
      const missing = leaves(words).filter(
        ([path]) => typeof at(english, path) !== 'string',
      );
      expect(missing.map(([path]) => path)).toEqual([]);
    });
    if (PROSE.has(name))
      it(`${name}: no English word outside the kept terms`, () => {
        const found = leaves(words).flatMap(([path, text]) => {
          const list = englishWordsOf(text) as string[];
          return list.length ? [`${path} <${list.join(',')}>`] : [];
        });
        expect(found).toEqual([]);
      });
  }
});
