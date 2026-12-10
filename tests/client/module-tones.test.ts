import {
  resolveAppRuntime,
  defineAppRuntime,
} from '@nocobase/app-client/runtime';
import {
  defineAppRoutes,
  resolveAppClientContributions,
} from '@nocobase/app-client/plugins';
import { describe, expect, it } from 'vitest';

import { TONES } from '../../client/components/tone.js';
import { splitShellNavigation } from '../../client/layouts/module-navigation.js';
import {
  declaredTone,
  routeTone,
  SHELL_PAGE_TONES,
  withTone,
} from '../../client/lib/module-tone.js';
import { SETTINGS_MODULE_TONES } from '../../client/pages/settings/module-tones.js';
import appRuntime from '../../client/runtime.js';
import { createApplicationRoutes } from '../../client/routes.js';
import {
  buildRouteNavigation,
  buildSettingsCatalog,
} from '../../client/routing/route-navigation.js';

// Visual redo A1 (docs/design/visual-language.md, bước 3): every rail module and System settings module declares its
// identity tone beside its route, and two neighbours never share one.
const runtime = await resolveAppRuntime(
  defineAppRuntime({
    ...appRuntime,
    // Include the routes the application adds once the built-in invitation is configured.
    routes: () =>
      createApplicationRoutes({
        notificationTemplates: { invitationConfigured: true },
      }),
  }),
);
const navigation = buildRouteNavigation(runtime.routes, new Set());
const catalog = buildSettingsCatalog(runtime.routes, new Set());

describe('module tones', () => {
  it('keeps a typed tone through route resolution', () => {
    const [route] = resolveAppClientContributions([
      {
        packageName: 'tone-check',
        source: 'application',
        routes: [
          defineAppRoutes([
            {
              name: 'orders',
              path: '/orders',
              auth: 'required',
              navigation: withTone({ title: 'Orders', tone: 'orange' }),
              componentLoader: async () => ({ default: () => null }),
            },
          ]),
        ],
      },
    ]).routes;
    expect(declaredTone(route!)).toBe('orange');
    expect(routeTone({ id: 'x', navigation: { title: 'x' } })).toBe('slate');
  });

  it('gives every rail entry a declared tone, and neighbours on the rail differ', () => {
    const { rail, foot } = splitShellNavigation(navigation, undefined);
    const tones = [
      // The System settings entry is the template's frame (`settingsHome`), not a module: slate, as the frame was
      // before template 2.0.0-beta.11.
      ...rail.map((item) => [
        item.route.name,
        declaredTone(item.route) ??
          (item.route.name === 'settingsHome' ? 'slate' : undefined),
      ]),
      ['inbox', SHELL_PAGE_TONES.inbox],
      ...foot.map((item) => [
        item.route.name,
        declaredTone(item.route) ??
          (item.route.name === 'settingsHome' ? 'slate' : undefined),
      ]),
    ] as const;
    expect(tones.length).toBeGreaterThanOrEqual(3);
    for (const [name, tone] of tones)
      expect(TONES, `rail entry ${name}`).toContain(tone);
    // Hairlines set Home, the inbox and System settings apart; the subsystems stand side by side.
    const subsystems = rail
      .filter((item) => item.subsystem)
      .map((item) => [item.subsystem, declaredTone(item.route)] as const);
    for (let index = 1; index < subsystems.length; index += 1)
      expect(
        subsystems[index]![1],
        `${subsystems[index - 1]![0]} and ${subsystems[index]![0]} sit side by side`,
      ).not.toBe(subsystems[index - 1]![1]);
  });

  it('gives every System settings module a declared tone, and neighbours within a category differ', () => {
    const modules = catalog.flatMap((category) => category.modules);
    expect(modules.map((module) => module.route.name)).toEqual(
      expect.arrayContaining([
        'settingsUsers',
        'settingsPermissions',
        'plugins',
      ]),
    );
    // Modules a plugin contributes (template 2.0.0-beta.11 registers them in its categories) carry no tone of their
    // own and show the neutral slate; only these may go without one. Every module of the application declares one.
    const PLUGIN_MODULES = [
      'apiKeysSystem',
      'authenticationSettings',
      'fileStorage',
      'plugins',
      'schedules',
    ];
    const toneOf = (module: (typeof modules)[number]) =>
      declaredTone(module.route) ??
      (PLUGIN_MODULES.includes(module.route.name) ? 'slate' : undefined);
    for (const module of modules)
      expect(TONES, `settings module ${module.route.name}`).toContain(
        toneOf(module),
      );
    for (const category of catalog)
      for (let index = 1; index < category.modules.length; index += 1) {
        const previous = category.modules[index - 1]!;
        const current = category.modules[index]!;
        // Two plugin modules side by side are both neutral by design.
        if (toneOf(previous) === 'slate' && toneOf(current) === 'slate')
          continue;
        expect(
          toneOf(current),
          `${previous.route.name} and ${current.route.name}`,
        ).not.toBe(toneOf(previous));
      }
  });

  it('keeps the tones visual-language.md fixes for the existing modules', () => {
    const tone = (name: string) =>
      declaredTone(
        catalog
          .flatMap((category) => category.modules)
          .find((module) => module.route.name === name)!.route,
      );
    expect({
      users: tone('settingsUsers'),
      permissions: tone('settingsPermissions'),
      inbox: SHELL_PAGE_TONES.inbox,
    }).toEqual({ users: 'blue', permissions: 'violet', inbox: 'rose' });
  });

  it('agrees with the module page headers, which read SETTINGS_MODULE_TONES by route name', () => {
    // A module page's header tile (`SettingsModulePage`) and its card and rail tile must show one tone.
    for (const module of catalog.flatMap((category) => category.modules)) {
      const header = SETTINGS_MODULE_TONES[module.route.name];
      if (header)
        expect(declaredTone(module.route), `${module.route.name}`).toBe(header);
    }
  });
});
