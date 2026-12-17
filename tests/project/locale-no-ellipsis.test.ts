import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// "Làm lại 4", đợt R4-4 (.agents/rules/components.md, "Placeholders and labels carry no ellipsis"): a placeholder or the label
// of a button or menu item never ends with "…" or "...". Only a message of work in progress ("Đang lưu…", "Loading…")
// keeps it, and a sentence that has one inside ("Hạn …"). The three locales are read as text so no key hides behind a loader.

const ROOT = join(
  fileURLToPath(new URL('.', import.meta.url)),
  '../../client/locales',
);
const LOCALE_FILE = /(vi-VN|en-US|zh-CN)\.ts$/u;
const PROGRESS =
  /^(saving|saved|loading|opening|searching|adding|creating|working|busy|reading|readingFile|readingTemplate|previewing|previewChecking|sending|checking|waiting|pending|running|importing|exporting|processing|uploading|applying|deleting|moving|connecting|generating|downloading|calculating|drawing|drafting|undoing|sync|counting|resolving|making|due|moveWorking)/iu;
const LINE = /^\s*(['"]?[\w-]+['"]?):\s*(['"`])(.*?)(?:…|\.\.\.)\2,?\s*$/u;

function localeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name: string) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === 'system' ? [] : localeFiles(path);
    return LOCALE_FILE.test(name) ? [path] : [];
  });
}

describe('locales', () => {
  it('end no placeholder and no label with an ellipsis', () => {
    const found: string[] = [];
    for (const file of localeFiles(ROOT)) {
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line: string, index: number) => {
          const match = LINE.exec(line);
          if (!match) return;
          const [, key = '', , value = ''] = match;
          const bare = key.replace(/['"]/gu, '');
          if (PROGRESS.test(bare)) return;
          if (
            /^(Đang |正在|Loading|Saving|Opening|Searching|Adding|Creating|Reading|Sending|Working)/u.test(
              value,
            )
          )
            return;
          if (/…|\.\.\./u.test(value)) return;
          found.push(
            `${file.slice(ROOT.length + 1)}:${index + 1} ${line.trim()}`,
          );
        });
    }
    expect(found).toEqual([]);
  });
});
