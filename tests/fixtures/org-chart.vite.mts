import { fileURLToPath } from 'node:url';

import { mergeConfig, type ConfigEnv, type UserConfig } from 'vite';

import appConfig from '../../vite.config.ts';

// A production build of the chart fixture alone (.agents/rules/org-chart.md), to measure the chart without React's
// development build. Builds into storage/ui-workflow/org-chart/dist, which is not committed:
//   APP_BASE_PATH=/main pnpm exec vite build --config tests/fixtures/org-chart.vite.mts
const root = fileURLToPath(new URL('../../', import.meta.url));
export default async (env: ConfigEnv): Promise<UserConfig> => {
  const resolved =
    typeof appConfig === 'function'
      ? await (appConfig as (env: ConfigEnv) => Promise<UserConfig>)(env)
      : appConfig;
  return mergeConfig(resolved, {
    base: '/main/',
    build: {
      outDir: `${root}storage/ui-workflow/org-chart/dist`,
      emptyOutDir: true,
      target: 'es2022',
      rollupOptions: {
        input: { chart: `${root}tests/fixtures/org-chart.html` },
      },
    },
  });
};
