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
  // The runner and CLI tarballs the build packed (cli/plugins.ts); relative to the deployment root, which is /app in the
  // image, where dist/ sits. Without them "Thêm runtime" has nothing to install.
  dist: { dir: 'dist/runners', channel: 'stable' },
}));

export default agents;
