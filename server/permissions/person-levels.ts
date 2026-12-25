/**
 * The level one person has in each subsystem, added up from the levels of the roles they hold: the highest one wins.
 * Người dùng › "Làm được gì" (client) and Hồ sơ › "Bạn làm được gì" (server) both read it, so the two never disagree.
 * No imports: the client bundles this file.
 */
export const PERSON_SUBSYSTEMS = [
  'sales',
  'purchasing',
  'stock',
  'manufacturing',
  'assets',
  'collect',
  'pay',
] as const;
export type PersonSubsystem = (typeof PERSON_SUBSYSTEMS)[number];

const LEVELS = ['none', 'view', 'work', 'manage'] as const;
export type PersonLevel = (typeof LEVELS)[number];

/** A role's level in one subsystem, as `levels.subsystems` of a role says it. */
export interface HeldLevel {
  readonly level: PersonLevel | 'custom';
  readonly base: PersonLevel;
  /** Money: which of collecting and paying, and each level when they differ. */
  readonly sides?: readonly string[];
  readonly sideLevels?: Partial<Record<string, PersonLevel>>;
}

export interface PersonRow {
  readonly subsystem: PersonSubsystem;
  readonly level: PersonLevel;
  /** A role that gives it was set type by type. */
  readonly own: boolean;
  /** The keys of the roles that give this level. */
  readonly from: readonly string[];
}

export function personLevels(
  roles: Iterable<
    readonly [string, Partial<Record<string, HeldLevel | undefined>>]
  >,
  unrestricted: boolean,
): PersonRow[] {
  const held = [...roles];
  return PERSON_SUBSYSTEMS.map((subsystem) => {
    let level: PersonLevel = unrestricted ? 'manage' : 'none';
    let own = false;
    let from: string[] = [];
    // Collecting and paying are two sides of one entry, the money.
    const side = subsystem === 'collect' || subsystem === 'pay';
    for (const [key, subsystems] of held) {
      const one = subsystems[side ? 'money' : subsystem];
      if (!one) continue;
      const at = side
        ? one.sides?.includes(subsystem)
          ? (one.sideLevels?.[subsystem] ?? one.base)
          : 'none'
        : one.level === 'custom'
          ? one.base
          : one.level;
      const rank = LEVELS.indexOf(at);
      if (rank < 1 || rank < LEVELS.indexOf(level)) continue;
      if (at !== level) from = [];
      level = at;
      own = own || one.level === 'custom';
      from.push(key);
    }
    return { subsystem, level, own, from };
  });
}
