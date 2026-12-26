// Guards for causes of slowness that already happened once (.agents/rules/performance.md, "Forbidden").
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');

function sources(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(path.join(root, dir), {
    withFileTypes: true,
  })) {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) sources(file, out);
    else if (/\.(css|tsx?)$/u.test(file)) out.push(file);
  }
  return out;
}

/** The files with a match outside comments. */
function withMatch(dir: string, pattern: RegExp): string[] {
  return sources(dir).filter((file) =>
    pattern.test(
      readFileSync(path.join(root, file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//gu, '')
        .replace(/^\s*\/\/.*$/gmu, ''),
    ),
  );
}

describe('slow patterns', () => {
  it('has no :not(:has()) without a class or attribute in front', () => {
    expect(withMatch('client', /(^|[\s,>+~_'"])(:not\()+:has\(/mu)).toEqual([]);
  });

  // Reading `document.fonts.ready` lays the page out once the fonts are here: use `#lib/after-fonts`.
  it('reads document.fonts.ready only where it was measured to be harmless', () => {
    expect(withMatch('client', /fonts\??\.ready/u).sort()).toEqual([
      'client/components/data-table/viewport.ts',
      'client/components/flow-diagram.tsx',
      'client/lib/after-fonts.ts',
      'client/pages/settings/organization/grid/diagram.tsx',
      'client/pages/settings/process/flow/sizes.ts',
    ]);
  });

  it('copies no value through JSON on the server', () => {
    expect(withMatch('server', /JSON\.parse\(JSON\.stringify/u)).toEqual([
      'server/agents/approval-provider.ts',
    ]);
  });
});
