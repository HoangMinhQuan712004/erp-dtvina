/**
 * The identity tones (docs/design/visual-language.md, "Bảng màu nhận diện"): ten hues of the same lightness that tell
 * which group a thing belongs to — a module, a unit, a role, a person, a document or action type — and carry no good
 * or bad meaning. Each has `--tone-<name>`, `-surface`, `-foreground` and `-border` in `client/theme/themes/*.css`,
 * exposed to Tailwind as `bg-tone-<name>-surface text-tone-<name>-foreground` and so on. `slate` is the neutral tone
 * for what belongs to no group, such as "System" in the audit trail; it is never handed out by `toneOf`.
 *
 * Tones are the identity layer only: buttons and links stay on `--primary`, a document's status on `--status-*`.
 */
export const IDENTITY_TONES = [
  'blue',
  'cyan',
  'teal',
  'green',
  'lime',
  'amber',
  'orange',
  'rose',
  'magenta',
  'violet',
] as const;

/** Every tone the theme defines, the neutral `slate` last. */
export const TONES = [...IDENTITY_TONES, 'slate'] as const;

export type IdentityTone = (typeof IDENTITY_TONES)[number];
export type Tone = (typeof TONES)[number];

/**
 * The tone of a thing that has no declared tone, hashed from its stable id (a user id, a unit code, a role id): the
 * same id gets the same tone on every page and in every session, and the result is never `slate`. FNV-1a over the
 * id's UTF-16 code units, so it needs no dependency and gives the same answer in the browser, in Node and in tests.
 */
export function toneOf(id: string | number): IdentityTone {
  const text = String(id);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return IDENTITY_TONES[(hash >>> 0) % IDENTITY_TONES.length];
}

/**
 * A tone as CSS custom properties, `--tone-current`, `-surface`, `-foreground` and `-border`, for a rule in
 * `client/styles.css` that cannot list a class per tone, such as the rail's open module (`.app-rail-item[data-tone]`).
 * Only variable names are built here, never a class name, so Tailwind's scanner is not involved.
 */
export function toneVariables(tone: Tone): Readonly<Record<string, string>> {
  return {
    '--tone-current': `var(--tone-${tone})`,
    '--tone-current-surface': `var(--tone-${tone}-surface)`,
    '--tone-current-foreground': `var(--tone-${tone}-foreground)`,
    '--tone-current-border': `var(--tone-${tone}-border)`,
  };
}

/**
 * The class names that draw a tone. Spelled out in full so Tailwind's scanner finds every one; never build a tone
 * class from a template string.
 */
export const TONE_CLASSES: Record<
  Tone,
  {
    /** The light surface with its text or icon: tiles, avatars, chips. */
    readonly soft: string;
    /** The strong tile: the darker foreground as ground under a card-coloured icon. */
    readonly strong: string;
    /** The bright tile, for a screen where the tiles tell units apart (the organisation chart). */
    readonly vivid: string;
    /** A chip's frame on a tinted ground. */
    readonly border: string;
  }
> = {
  blue: {
    soft: 'bg-tone-blue-surface text-tone-blue-foreground',
    strong: 'bg-tone-blue-foreground text-card',
    vivid:
      'bg-[color-mix(in_srgb,var(--tone-blue),var(--tone-blue-foreground)_35%)] text-card',
    border: 'border-tone-blue-border',
  },
  cyan: {
    soft: 'bg-tone-cyan-surface text-tone-cyan-foreground',
    strong: 'bg-tone-cyan-foreground text-card',
    vivid:
      'bg-[color-mix(in_srgb,var(--tone-cyan),var(--tone-cyan-foreground)_35%)] text-card',
    border: 'border-tone-cyan-border',
  },
  teal: {
    soft: 'bg-tone-teal-surface text-tone-teal-foreground',
    strong: 'bg-tone-teal-foreground text-card',
    vivid:
      'bg-[color-mix(in_srgb,var(--tone-teal),var(--tone-teal-foreground)_35%)] text-card',
    border: 'border-tone-teal-border',
  },
  green: {
    soft: 'bg-tone-green-surface text-tone-green-foreground',
    strong: 'bg-tone-green-foreground text-card',
    vivid:
      'bg-[color-mix(in_srgb,var(--tone-green),var(--tone-green-foreground)_35%)] text-card',
    border: 'border-tone-green-border',
  },
  lime: {
    soft: 'bg-tone-lime-surface text-tone-lime-foreground',
    strong: 'bg-tone-lime-foreground text-card',
    vivid:
      'bg-[color-mix(in_srgb,var(--tone-lime),var(--tone-lime-foreground)_35%)] text-card',
    border: 'border-tone-lime-border',
  },
  amber: {
    soft: 'bg-tone-amber-surface text-tone-amber-foreground',
    strong: 'bg-tone-amber-foreground text-card',
    vivid:
      'bg-[color-mix(in_srgb,var(--tone-amber),var(--tone-amber-foreground)_35%)] text-card',
    border: 'border-tone-amber-border',
  },
  orange: {
    soft: 'bg-tone-orange-surface text-tone-orange-foreground',
    strong: 'bg-tone-orange-foreground text-card',
    vivid:
      'bg-[color-mix(in_srgb,var(--tone-orange),var(--tone-orange-foreground)_35%)] text-card',
    border: 'border-tone-orange-border',
  },
  rose: {
    soft: 'bg-tone-rose-surface text-tone-rose-foreground',
    strong: 'bg-tone-rose-foreground text-card',
    vivid:
      'bg-[color-mix(in_srgb,var(--tone-rose),var(--tone-rose-foreground)_35%)] text-card',
    border: 'border-tone-rose-border',
  },
  magenta: {
    soft: 'bg-tone-magenta-surface text-tone-magenta-foreground',
    strong: 'bg-tone-magenta-foreground text-card',
    vivid:
      'bg-[color-mix(in_srgb,var(--tone-magenta),var(--tone-magenta-foreground)_35%)] text-card',
    border: 'border-tone-magenta-border',
  },
  violet: {
    soft: 'bg-tone-violet-surface text-tone-violet-foreground',
    strong: 'bg-tone-violet-foreground text-card',
    vivid:
      'bg-[color-mix(in_srgb,var(--tone-violet),var(--tone-violet-foreground)_35%)] text-card',
    border: 'border-tone-violet-border',
  },
  slate: {
    soft: 'bg-tone-slate-surface text-tone-slate-foreground',
    strong: 'bg-tone-slate-foreground text-card',
    vivid:
      'bg-[color-mix(in_srgb,var(--tone-slate),var(--tone-slate-foreground)_35%)] text-card',
    border: 'border-tone-slate-border',
  },
};
