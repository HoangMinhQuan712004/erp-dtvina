import {
  defineCliPlugin,
  defineCliPlugins,
  type AppCliPlugins,
} from '@nocobase/app-cli';
import scheduler from '@nocobase/app-plugin-scheduler/cli';
import agents from '@nocobase/app-plugin-agents/cli';

/**
 * Application change (.agents/rules/agents.md, "Runner"): the build packs the application's own command line (`erp2`,
 * `nocobase.cli` in package.json) and the runner (`nocobase-runner`) as universal tarballs, which carry no Node.js and run
 * on the machine's own Node.js 24. They land in `dist/runners`, so every build, archive and image serves the runner and CLI
 * it was built with; `agents.dist.dir` in `server/config/agents.ts` points there. Never commit them. `--skip-build`:
 * the server is already compiled by now. `cli build` needs the npm registry for the packages' dependencies.
 */
const runnerTarballs = defineCliPlugin({
  packageName: '@erp2/runner-tarballs',
  description: 'Packs the erp2 command line and the runner for download.',
  buildHooks: {
    afterServerBuild: [
      {
        label: 'Pack the erp2 command line',
        command: [
          'pnpm',
          'nocobase',
          'cli',
          'build',
          '--universal',
          '--skip-build',
          '--out',
          'dist/runners',
        ],
      },
      {
        label: 'Pack the runner',
        command: [
          'pnpm',
          'nocobase',
          'cli',
          'build',
          '--runner',
          '--universal',
          '--skip-build',
          '--out',
          'dist/runners',
        ],
      },
    ],
  },
});

// Array order is command registration order. A plugin contributes its commands
// by appearing in this list; removing its entry and its import removes them.
// The agents plugin adds `pnpm nocobase agents runner-token`. The Foundation plugin no longer has commands.
const cliPlugins: AppCliPlugins = defineCliPlugins([
  scheduler,
  agents,
  runnerTarballs,
]);

export default cliPlugins;
