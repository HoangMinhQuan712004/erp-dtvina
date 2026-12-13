import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Guards the application patch of @nocobase/app-plugin-api-keys (.agents/rules/technical-screens.md, item 6): the owner
// picker of /settings/api-keys/create must read the chosen person by id, or it shows a UUID when they are not among
// the first 10 people listed.
describe('api-keys owner picker patch', () => {
  it('passes resolve to the owner KeyOptionPicker, reading users/:id', () => {
    const require = createRequire(import.meta.url);
    const root = dirname(
      require.resolve('@nocobase/app-plugin-api-keys/package.json'),
    );
    const source = readFileSync(
      join(root, 'dist/client/pages/system-key-create.js'),
      'utf8',
    );
    expect(source).toContain('resolve: resolveUser');
    expect(source).toContain('path: `users/${encodeURIComponent(id)}`');
  });
});
