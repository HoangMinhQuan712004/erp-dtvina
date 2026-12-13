import type { usePlugins } from '@nocobase/app-plugin-foundation/client';

/** One plugin as `GET /api/foundation/plugins` answers it (the package does not export the type itself). */
export type FoundationPluginView = NonNullable<
  ReturnType<typeof usePlugins>['data']
>['data'][number];

/**
 * Plugin screen, v3 sketch (vong-3/tinh-trang-ai/v3/plugin): the pure part. What a row says, which of the application's
 * pages a plugin lives in, what the commands to enable, update or disable it are. No React here;
 * tests/client/plugins-model.test.ts pins it. The data is the Foundation plugin's `GET /api/foundation/plugins`
 * (`usePlugins()`); the Vietnamese names and the "Mở ở" column are the application's own (technical.plugins.v3.names).
 */

export type PluginState = 'enabled' | 'attention' | 'disabled' | 'unknown';

export interface PluginRow {
  readonly view: FoundationPluginView;
  /** `users`, `jobs-redis`: the package without its scope and `app-plugin-` prefix; the key of the names in the locale. */
  readonly slug: string;
  readonly state: PluginState;
}

/** The short key of a plugin package: `@nocobase/app-plugin-api-keys` and `@erp2/app-plugin-jobs-redis` → `api-keys`, `jobs-redis`. */
export function slugOf(packageName: string): string {
  return packageName.replace(
    /^(?:@[^/]+\/)?(?:erp2-)?app-(?:plugin|portal)-/,
    '',
  );
}

export function stateOf(view: FoundationPluginView): PluginState {
  const attention =
    view.issues.length > 0 || (view.enabled && view.missingRequires.length > 0);
  if (view.enabled) return attention ? 'attention' : 'enabled';
  if (attention) return 'attention';
  return view.registrationUnknown ? 'unknown' : 'disabled';
}

const RANK: Readonly<Record<PluginState, number>> = {
  attention: 0,
  enabled: 1,
  unknown: 2,
  disabled: 3,
};

/** Rows with what needs a person first, then the plugins in use, then the others; the plugin's own order inside each. */
export function pluginRows(
  views: readonly FoundationPluginView[],
): PluginRow[] {
  return views
    .map((view, index) => ({
      row: { view, slug: slugOf(view.packageName), state: stateOf(view) },
      index,
    }))
    .sort((a, b) => RANK[a.row.state] - RANK[b.row.state] || a.index - b.index)
    .map(({ row }) => row);
}

export type PluginFilter = 'all' | 'enabled' | 'disabled';

export function inFilter(row: PluginRow, filter: PluginFilter): boolean {
  if (filter === 'all') return true;
  return filter === 'enabled' ? row.view.enabled : !row.view.enabled;
}

export function counts(rows: readonly PluginRow[]): {
  readonly enabled: number;
  readonly disabled: number;
  readonly attention: number;
} {
  return {
    enabled: rows.filter((row) => row.view.enabled).length,
    disabled: rows.filter((row) => !row.view.enabled).length,
    attention: rows.filter((row) => row.state === 'attention').length,
  };
}

/** The two halves the sketch lays side by side: the first gets the odd row. */
export function halves<T>(rows: readonly T[]): [T[], T[]] {
  const cut = Math.ceil(rows.length / 2);
  return [rows.slice(0, cut), rows.slice(cut)];
}

/**
 * Where a plugin's own screen is: the name of the application route that opens it (the first page the viewer may
 * open when the route is a module), `background` for a plugin that works without a screen, or nothing. A plugin
 * not listed here shows "-": nobody has said where it lives, and a guess would be a made-up link.
 */
export const PLUGIN_WHERE: Readonly<
  Record<string, { readonly route: string } | 'background' | 'personal'>
> = {
  users: { route: 'settingsUsers' },
  authorization: { route: 'settingsPermissions' },
  authentication: { route: 'authentication' },
  'api-keys': { route: 'apiKeysSystem' },
  agents: { route: 'runtimes' },
  notification: { route: 'notificationChannels' },
  'notification-providers': { route: 'notificationChannels' },
  'notification-in-app': { route: 'inbox' },
  'notification-web-push': 'personal',
  file: { route: 'fileStorage' },
  'template-print': { route: 'printTemplates' },
  scheduler: { route: 'schedules' },
  'database-explorer': { route: 'databaseExplorer' },
  foundation: { route: 'plugins' },
  'jobs-redis': { route: 'backgroundJobs' },
  'concurrency-redis': 'background',
  'queue-redis': 'background',
  'realtime-redis': 'background',
  concurrency: 'background',
  'message-broker': 'background',
  'authz-restriction-rules': 'background',
};

/** The package names `plugin register` has to name to enable `row`: what it needs and is not enabled, then itself. */
export function registrationOrder(
  row: PluginRow,
  rows: readonly PluginRow[],
): string[] {
  const byPackage = new Map(rows.map((item) => [item.view.packageName, item]));
  const order: string[] = [];
  const visiting = new Set<string>();
  const visit = (packageName: string): void => {
    if (order.includes(packageName) || visiting.has(packageName)) return;
    visiting.add(packageName);
    for (const required of byPackage.get(packageName)?.view.missingRequires ??
      [])
      visit(required);
    order.push(packageName);
  };
  visit(row.view.packageName);
  return order;
}

/** `pnpm nocobase plugin register …` for the packages, in order, with the short name the command takes. */
export function registerCommand(
  packages: readonly string[],
  rows: readonly PluginRow[],
): string {
  const names = packages.map(
    (packageName) =>
      rows.find((row) => row.view.packageName === packageName)?.view.name ??
      packageName,
  );
  return `pnpm nocobase plugin register ${names.join(' ')}`;
}

/** The commands of one row: enable when it is off, fix and update and disable when it is on. */
export function commandsOf(
  row: PluginRow,
  rows: readonly PluginRow[],
): readonly {
  readonly kind: 'register' | 'update' | 'unregister';
  readonly line: string;
}[] {
  if (!row.view.enabled)
    return row.state === 'unknown'
      ? []
      : [
          {
            kind: 'register',
            line: registerCommand(registrationOrder(row, rows), rows),
          },
        ];
  return [
    ...(row.state === 'attention'
      ? [
          {
            kind: 'register' as const,
            line: registerCommand(registrationOrder(row, rows), rows),
          },
        ]
      : []),
    { kind: 'update', line: `pnpm nocobase plugin update ${row.view.name}` },
    {
      kind: 'unregister',
      line: `pnpm nocobase plugin unregister ${row.view.name}`,
    },
  ];
}

/** The enabled plugins that build on `row`, split into those that cannot start without it and those that only lose features. */
export function dependentsOf(
  row: PluginRow,
  rows: readonly PluginRow[],
): {
  readonly required: readonly PluginRow[];
  readonly optional: readonly PluginRow[];
} {
  const on = rows.filter(
    (item) =>
      item.view.enabled && item.view.requires.includes(row.view.packageName),
  );
  const optional = (item: PluginRow): boolean =>
    item.view.optionalRequires.includes(row.view.packageName);
  return {
    required: on.filter((item) => !optional(item)),
    optional: on.filter(optional),
  };
}

/** What is wrong with a row, as the keys of `technical.plugins.v3.reasons`. */
export function reasonsOf(row: PluginRow): readonly string[] {
  const { issues, missingRequires, enabled, registrationUnknown } = row.view;
  const out: string[] = [];
  if (issues.includes('PARTIALLY_REGISTERED')) out.push('partial');
  if (issues.includes('REGISTERED_DEV_DEPENDENCY')) out.push('devDependency');
  if (
    issues.some(
      (code) =>
        code !== 'PARTIALLY_REGISTERED' && code !== 'REGISTERED_DEV_DEPENDENCY',
    )
  )
    out.push('other');
  // A plugin that is off lists what it needs as the first step of enabling it, not as a problem.
  if (enabled && missingRequires.length > 0) out.push('missingRequires');
  if (!enabled && registrationUnknown) out.push('unknown');
  return out;
}

/** Whether a row matches the search, by its names or its package. */
export function matches(
  row: PluginRow,
  titles: string,
  search: string,
): boolean {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return [titles, row.view.packageName, row.view.name].some((value) =>
    value.toLowerCase().includes(needle),
  );
}
