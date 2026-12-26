/** What is off, worked out from the keys switched off (the project's ceiling and the administrator's toggles). */
import {
  ACCOUNTING_OPEN_PATHS,
  FEATURE_KEYS,
  FEATURES,
  SHARED_TYPES,
  STARTS_OFF,
  TYPE_PATHS,
  type FeatureKey,
  type HiddenFields,
} from './manifest.js';

export interface Closed {
  /** The keys off, with those a requirement switched off. In the order of `FEATURE_KEYS`. */
  readonly keys: readonly FeatureKey[];
  readonly has: (key: FeatureKey) => boolean;
  readonly types: ReadonlySet<string>;
  readonly permissions: ReadonlySet<string>;
  readonly settingsGroups: ReadonlySet<string>;
  readonly jobs: ReadonlySet<string>;
  /** By type, for types that stay open; see `FeatureDefinition.hiddenFields`. */
  readonly hiddenFields: Readonly<Record<string, HiddenFields>>;
  /** The hidden fields that are currencies and rates: a write of their resting value is taken (features/currency.ts). */
  readonly currencyFields: Readonly<Record<string, HiddenFields>>;
  /** Client route names closed by name. */
  readonly routes: ReadonlySet<string>;
  /** By settings group. */
  readonly hiddenSettings: Readonly<Record<string, readonly string[]>>;
}

export function isFeatureKey(value: string): value is FeatureKey {
  return (FEATURE_KEYS as readonly string[]).includes(value);
}

/**
 * What the table says is off: `disabled` and every key that starts off and is not in `enabled` (`FeatureDefinition.startsOff`).
 * No row at all is `([], [])`, which leaves every key that starts off closed. The ceiling and the requirements come after
 * (`withRequirements`).
 */
export function storedOff(
  disabled: readonly FeatureKey[],
  enabled: readonly FeatureKey[],
  startsOff: readonly FeatureKey[] = STARTS_OFF,
): FeatureKey[] {
  const off = new Set(disabled);
  for (const key of startsOff) if (!enabled.includes(key)) off.add(key);
  // In the order of the manifest; a key it does not declare (a test's) follows.
  return [
    ...FEATURE_KEYS.filter((key) => off.has(key)),
    ...[...off].filter((key) => !FEATURE_KEYS.includes(key)),
  ];
}

/** `disabled` and everything that needs one of them, however far. */
export function withRequirements(
  disabled: Iterable<FeatureKey>,
  features: readonly Pick<
    (typeof FEATURES)[number],
    'key' | 'needs'
  >[] = FEATURES,
): FeatureKey[] {
  const off = new Set(disabled);
  for (let grown = true; grown;) {
    grown = false;
    for (const feature of features)
      if (!off.has(feature.key) && feature.needs.some((key) => off.has(key))) {
        off.add(feature.key);
        grown = true;
      }
  }
  return [...new Set([...FEATURE_KEYS, ...features.map((f) => f.key)])].filter(
    (key) => off.has(key),
  );
}

function hiddenBy(
  features: readonly (typeof FEATURES)[number][],
  closedTypes: ReadonlySet<string>,
): Record<string, HiddenFields> {
  const merged: Record<
    string,
    { fields: string[]; lines: Record<string, string[] | '*'> }
  > = {};
  for (const feature of features)
    for (const [type, hidden] of Object.entries(feature.hiddenFields ?? {})) {
      if (closedTypes.has(type)) continue;
      const into = (merged[type] ??= { fields: [], lines: {} });
      into.fields = [...new Set([...into.fields, ...(hidden.fields ?? [])])];
      for (const [line, fields] of Object.entries(hidden.lines ?? {})) {
        const have = into.lines[line];
        into.lines[line] =
          fields === '*' || have === '*'
            ? '*'
            : [...new Set([...(have ?? []), ...fields])];
      }
    }
  return merged;
}

/**
 * The answer for each set of switches, worked out once: it walks every feature and was asked by every cell that hides a
 * field and by every API request (3.5 ms a request, 20 ms of a record opened again; .agents/rules/performance.md). The
 * manifest does not change while the process runs, so the switched-off keys are the whole key. Callers only read it.
 */
const answers = new Map<string, Closed>();

export function closedBy(disabled: Iterable<FeatureKey>): Closed {
  const given = [...disabled];
  const asked = given.join(',');
  let answer = answers.get(asked);
  if (!answer) {
    if (answers.size > 50) answers.clear();
    answer = workOut(given);
    answers.set(asked, answer);
  }
  return answer;
}

function workOut(disabled: readonly FeatureKey[]): Closed {
  const keys = withRequirements(disabled);
  const off = new Set(keys);
  const features = FEATURES.filter((feature) => off.has(feature.key));
  const union = (pick: (f: (typeof features)[number]) => readonly string[]) =>
    new Set(features.flatMap((feature) => [...pick(feature)]));
  const types = union((feature) => feature.types);
  for (const [type, users] of Object.entries(SHARED_TYPES))
    if (users.every((key) => off.has(key))) types.add(type);
  for (const feature of FEATURES)
    for (const [type, needed] of Object.entries(feature.typesNeeding ?? {}))
      if (needed.some((key) => off.has(key))) types.add(type);
  return {
    keys,
    has: (key) => off.has(key),
    types,
    permissions: union((feature) => feature.permissions),
    settingsGroups: union((feature) => feature.settingsGroups),
    jobs: union((feature) => feature.jobs),
    hiddenFields: hiddenBy(features, types),
    currencyFields: hiddenBy(
      features.filter((feature) => feature.baseCurrencyWrites),
      types,
    ),
    routes: union((feature) => feature.routes ?? []),
    hiddenSettings: Object.fromEntries(
      [
        ...new Set(
          features.flatMap((f) => Object.keys(f.hiddenSettings ?? {})),
        ),
      ].map((group) => [
        group,
        [...new Set(features.flatMap((f) => f.hiddenSettings?.[group] ?? []))],
      ]),
    ),
  };
}

const under = (path: string, prefix: string) =>
  path === prefix || path.startsWith(`${prefix}/`);

/** Whether the path after `/api/` belongs to something off. */
export function isPathClosed(closed: Closed, path: string): boolean {
  if (!closed.keys.length) return false;
  // `path` is the router's own, already percent-decoded: `%61ccount` arrives as `account` (features.test.ts).
  const segments = path.split('/').filter(Boolean);
  const clean = segments.join('/');
  for (const pattern of TYPE_PATHS) {
    const parts = pattern.split('/');
    const at = parts.indexOf(':type');
    if (
      segments.length > at &&
      parts.slice(0, at).every((part, index) => segments[index] === part) &&
      closed.types.has(segments[at])
    )
      return true;
  }
  for (const feature of FEATURES) {
    if (!closed.has(feature.key)) continue;
    for (const prefix of feature.apiPaths)
      if (
        under(clean, prefix) &&
        !(prefix === 'accounting' && ACCOUNTING_OPEN_PATHS.includes(clean))
      )
        return true;
  }
  return false;
}
