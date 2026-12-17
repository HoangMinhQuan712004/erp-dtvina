import { resolveAppRuntime } from '@nocobase/app-client/runtime';
import { describe, expect, it } from 'vitest';

import appRuntime from '../../client/runtime.js';
import {
  buildPersonalSettingsNavigation,
  buildSettingsCatalog,
  routeKey,
} from '../../client/routing/route-navigation.js';

// The plugin's routes as the application registers them (client/plugins.ts): its settings page under Kỹ thuật, and its
// personal "Account and security" page dropped for the application's own (342f4212).
async function resolve() {
  return (await resolveAppRuntime(appRuntime)).routes;
}

describe('the authentication plugin’s settings pages in the application', () => {
  it('lists Authentication under Technical, and hides it when denied', async () => {
    const routes = await resolve();
    const technical = (denied: Set<string>) =>
      buildSettingsCatalog(routes, denied)
        .find(({ route }) => route.name === 'systemSettings.other')
        ?.modules.map(({ target }) => target.path) ?? [];
    expect(technical(new Set())).toContain('/settings/authentication');
    const page = buildSettingsCatalog(routes, new Set())
      .flatMap(({ modules }) => modules)
      .find(({ target }) => target.path === '/settings/authentication')!;
    expect(technical(new Set([routeKey(page.route)]))).not.toContain(
      '/settings/authentication',
    );
  });

  it('leaves /me/security to the application’s security check, not the plugin’s page', async () => {
    const rows = buildPersonalSettingsNavigation(
      await resolve(),
      new Set(),
    ).flatMap(({ children }) => children.map((child) => child.route));
    const security = rows.filter((route) => route.path === '/me/security');
    expect(security.map((route) => route.source)).toEqual(['application']);
    expect(rows.map((route) => route.name)).not.toContain('accountSecurity');
  });
});
