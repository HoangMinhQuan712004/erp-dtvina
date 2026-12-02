import { createApplicationConfig } from '@nocobase/dev-config/eslint';

const application = createApplicationConfig({
  tsconfigRootDir: import.meta.dirname,
  ignores: [
    '.extension-state/**',
    'client-old/**',
    'public/r/**',
    'storage/**',
    // Internal workspace packages own their lint and TypeScript configurations.
    'packages/**',
  ],
});

// The measuring scripts in scripts/perf and scripts/i18n run page functions inside the browser (`page.evaluate`), so they name
// the browser's own globals. Application change (2026-12-03): without this every one of them is an error.
const browserGlobals = Object.fromEntries(
  [
    'window',
    'document',
    'requestAnimationFrame',
    'NodeFilter',
    'MutationObserver',
    'getComputedStyle',
    'OffscreenCanvas',
    'CSSStyleDeclaration',
    'createImageBitmap',
  ].map((name) => [name, 'readonly']),
);

export default [
  ...(Array.isArray(application) ? application : [application]),
  {
    files: ['scripts/perf/**/*.mjs', 'scripts/i18n/**/*.mjs'],
    languageOptions: { globals: browserGlobals },
  },
];
