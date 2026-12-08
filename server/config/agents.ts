import {
  defineAppConfig,
  type AppConfigFactory,
} from '@nocobase/app-server/config';
import type { AgentsConfig } from '@nocobase/app-plugin-agents/server/tokens';
import manifest from '../../package.json' with { type: 'json' };

// Runners register with the application by its name, and install its command line from the application itself.
const agents: AppConfigFactory<AgentsConfig> = defineAppConfig((runtime) => ({
  app: { id: runtime.routing.name, name: runtime.routing.name },
  cli: { name: manifest.nocobase.cli.bin, package: { kind: 'served' } },
  // The runner and CLI tarballs the build packed (cli/plugins.ts, `--out dist/runners`). Relative to the deployment root,
  // which is the project in a checkout and `dist/` itself once built (`deploymentRootDir` in server/runtime.ts), so the
  // same directory is `dist/runners` from source and `runners` in the image (/app/dist/runners). Registered 2026-12-09
  // after the first deploy served nothing.
  dist: {
    dir: import.meta.filename.endsWith('.ts') ? 'dist/runners' : 'runners',
    channel: 'stable',
  },
}));

export default agents;
