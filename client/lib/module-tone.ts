import type {
  AppClientRegisteredRoute,
  AppClientRouteNavigation,
} from '@nocobase/app-client/plugins';

import { TONES, type Tone } from '#components/tone';

/**
 * The identity tone of a module (docs/design/visual-language.md, "Gán màu cho từng thứ"): every entry of the rail
 * and every module of System settings declares one next to its route, so the rail, the settings cards, the page header
 * and the command palette show the same colour for the same module.
 *
 * Application change: the framework's `AppClientRouteNavigation` has no tone, but `@nocobase/app-client` keeps every
 * field of a route's `navigation` when it registers the route, so the tone travels with it. `withTone` is how a route
 * declares it: its argument requires `tone`, so a declaration without one does not compile.
 * `tests/client/module-tones.test.ts` checks that every module of the real route tree has one and that neighbours
 * differ.
 */
export interface ToneNavigation extends AppClientRouteNavigation {
  readonly tone: Tone;
}

/** A route's `navigation` with its module tone, for a module or a rail entry. */
export function withTone(navigation: ToneNavigation): AppClientRouteNavigation {
  return navigation;
}

/**
 * Tones of modules that plugins register, by route id (`<package>:<name>`), since a plugin's route is not edited here.
 * App Foundation is slate as the doc decided; the capability guide is the card System settings shows for it.
 */
export const PLUGIN_MODULE_TONES: Readonly<Record<string, Tone>> = {
  '@nocobase/app-plugin-foundation:foundation': 'slate',
  '@nocobase/app-plugin-foundation:capabilityGuide': 'magenta',
  // The Agents plugin's pages, the AI category of System settings.
  '@nocobase/app-plugin-agents:agents': 'violet',
  '@nocobase/app-plugin-agents:models': 'blue',
  '@nocobase/app-plugin-agents:runtimes': 'teal',
  '@nocobase/app-plugin-agents:skills': 'amber',
  '@nocobase/app-plugin-agents:usage': 'magenta',
};

/**
 * Pages that declare no navigation, so their route cannot carry a tone: the inbox (a rail icon of its own), the search
 * results and the browser notifications page. The inbox's rose matches its unread dot; browser notifications belong to
 * the same personal notifications.
 */
export const SHELL_PAGE_TONES = {
  inbox: 'rose',
  search: 'blue',
  pushDevices: 'rose',
  // Phase 12: "Nhập và xuất Excel", the person's own exports and imports.
  excel: 'teal',
  // Assign To: "Việc của tôi", the person's own ToDo list.
  todo: 'amber',
} as const satisfies Readonly<Record<string, Tone>>;

function isTone(value: unknown): value is Tone {
  return TONES.includes(value as Tone);
}

/** The tone a route declares, or a plugin route's tone from `PLUGIN_MODULE_TONES`; `undefined` when it has none. */
export function declaredTone(
  route: Pick<AppClientRegisteredRoute, 'id' | 'navigation'>,
): Tone | undefined {
  const own = (route.navigation as Partial<ToneNavigation> | undefined)?.tone;
  if (isTone(own)) return own;
  return PLUGIN_MODULE_TONES[route.id];
}

/** The tone to draw a module with: its declared tone, else the neutral slate. */
export function routeTone(
  route: Pick<AppClientRegisteredRoute, 'id' | 'navigation'>,
): Tone {
  return declaredTone(route) ?? 'slate';
}
