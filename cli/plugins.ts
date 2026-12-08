import { defineCliPlugins, type AppCliPlugins } from '@nocobase/app-cli';
import scheduler from '@nocobase/app-plugin-scheduler/cli';

// Array order is command registration order. A plugin contributes its commands
// by appearing in this list; removing its entry and its import removes them.
// Template 2.0.0-beta.11 also lists the agents plugin's commands; that plugin is not enabled yet, so its entry waits
// for the session that enables the AI assistant. The Foundation plugin no longer has commands.
const cliPlugins: AppCliPlugins = defineCliPlugins([scheduler]);

export default cliPlugins;
