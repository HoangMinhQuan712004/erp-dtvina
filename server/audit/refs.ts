/**
 * The names behind the ids and keys one audit row holds in `changes` (a head's user id, a unit code, a role key, a
 * document type key), for "Chi tiết thao tác": a person reading the trail sees "Tổ dự án" and "Kế toán trưởng", never
 * "KD.DA" or "3993…" (components.md, "People do not read JSON"). Only strings the row itself holds are looked up, so the
 * answer names nothing the row does not already point to; the audit's read permission, which the caller has checked,
 * already shows people and units by name in its filters.
 */
import { RECORD_ID } from '../documents/record-names.js';

/** A role's title as the permission set stores it: typed text, or a translation key with its namespace. */
export type RefTitle = string | { key: string; ns?: string } | undefined;

export interface AuditRefs {
  readonly people: Record<string, string>;
  readonly units: Record<string, string>;
  readonly roles: Record<string, RefTitle>;
  /** Document type titles (translation keys). */
  readonly types: Record<string, string>;
  /** Documents the row points to by id, as a person knows them: by number. */
  readonly records: Record<string, string>;
}

export interface RefSources {
  readonly people: () => Promise<
    readonly { readonly id: string; readonly name: string }[]
  >;
  readonly units: () => Promise<
    ReadonlyMap<string, { readonly title: string }>
  >;
  readonly roles: () => Promise<
    readonly { readonly key: string; readonly title?: RefTitle }[]
  >;
  readonly types: () => readonly {
    readonly key: string;
    readonly title: string;
  }[];
  readonly records: (
    ids: ReadonlySet<string>,
  ) => Promise<ReadonlyMap<string, string>>;
}

/** A row holds a handful of ids; a malformed one cannot make the lookup walk without end. */
const MAX_STRINGS = 500;
const MAX_LENGTH = 128;
const MAX_DEPTH = 6;

/** Every short string in `value`, nested objects and arrays included. */
export function stringsOf(value: unknown): Set<string> {
  const found = new Set<string>();
  const walk = (item: unknown, depth: number) => {
    if (found.size >= MAX_STRINGS || depth > MAX_DEPTH) return;
    if (typeof item === 'string') {
      if (item && item.length <= MAX_LENGTH) {
        found.add(item);
        // A unit's queue is written "@<unit id>".
        if (item.startsWith('@')) found.add(item.slice(1));
      }
    } else if (typeof item === 'number' && Number.isSafeInteger(item))
      found.add(String(item));
    else if (Array.isArray(item))
      for (const entry of item) walk(entry, depth + 1);
    else if (item && typeof item === 'object')
      for (const entry of Object.values(item)) walk(entry, depth + 1);
  };
  walk(value, 0);
  return found;
}

/** The names of the people, units, roles and document types `changes` points to. */
export async function auditRefs(
  changes: unknown,
  sources: Partial<RefSources>,
): Promise<AuditRefs> {
  const wanted = stringsOf(changes);
  const refs: AuditRefs = {
    people: {},
    units: {},
    roles: {},
    types: {},
    records: {},
  };
  if (!wanted.size) return refs;
  const [people, units, roles] = await Promise.all([
    sources.people?.() ?? [],
    sources.units?.() ?? new Map<string, { title: string }>(),
    sources.roles?.() ?? [],
  ]);
  for (const person of people)
    if (wanted.has(person.id)) refs.people[person.id] = person.name;
  for (const id of wanted) {
    const unit = units.get(id);
    if (unit) refs.units[id] = unit.title;
  }
  for (const role of roles)
    if (wanted.has(role.key)) refs.roles[role.key] = role.title ?? role.key;
  // A type named by its process ("doc.assetMovement.v1") is that type too.
  const processes = new Set(
    [...wanted].map(
      (value) => /^doc\.([A-Za-z]+)(?:\.v\d+)?$/u.exec(value)?.[1],
    ),
  );
  for (const type of sources.types?.() ?? [])
    if (wanted.has(type.key) || processes.has(type.key))
      refs.types[type.key] = type.title;
  const ids = new Set([...wanted].filter((value) => RECORD_ID.test(value)));
  if (ids.size)
    for (const [id, number] of (await sources.records?.(ids)) ?? [])
      if (number) refs.records[id] = number;
  return refs;
}
