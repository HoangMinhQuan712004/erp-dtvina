import { fileURLToPath } from 'node:url';

import { mergeConfig, type ConfigEnv, type UserConfig } from 'vite';

import appConfig from '../../vite.config.ts';

// A production build of the whole client (.agents/rules/permission-matrix.md, Performance), to measure the permission
// matrix without React's development build. The real Vai trò page is measured; the Playwright test swaps the catalog
// and the role in the browser. Builds into storage/ui-workflow/permission-matrix/dist, which is not committed:
//   APP_BASE_PATH=/main pnpm exec vite build --config tests/fixtures/permission-matrix.vite.mts
// then serve it, proxied to the running server:
//   APP_BASE_PATH=/main PROXY_TARGET_URL=http://127.0.0.1:13100/main \
//     pnpm exec vite preview --config tests/fixtures/permission-matrix.vite.mts --port 5193 --strictPort --host 127.0.0.1
const root = fileURLToPath(new URL('../../', import.meta.url));
export default async (env: ConfigEnv): Promise<UserConfig> => {
  const resolved =
    typeof appConfig === 'function'
      ? await (appConfig as (env: ConfigEnv) => Promise<UserConfig>)(env)
      : appConfig;
  return mergeConfig(resolved, {
    base: '/main/',
    build: {
      outDir: `${root}storage/ui-workflow/permission-matrix/dist`,
      emptyOutDir: true,
      target: 'es2022',
    },
  });
};
