import { restrictionRules } from '@nocobase/app-plugin-authz-restriction-rules/server';
import {
  defineAppConfig,
  type AppConfigFactory,
} from '@nocobase/app-server/config';
import { type AuthorizationConfig } from '@nocobase/app-plugin-authorization/server';

// Permission sets, database, pages, settings, composites and workspace placement are built in.
const authorization: AppConfigFactory<AuthorizationConfig> = defineAppConfig(
  (_runtime) => ({
    permissionSets: { rootSet: 'root', defaultSet: 'member' },
    // Application change (docs/design/platform.md, "Plugin gỡ ra"): sharing rules contradict the decision to have no
    // sharing, and default access widens data for everyone without showing on the Roles page. Restriction rules stay.
    plugins: [restrictionRules()],
  }),
);

export default authorization;
