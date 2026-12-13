/**
 * Pure parts of Personal settings › Hồ sơ: the action names shown as chips, and the picture a person picks, scaled
 * down in the browser before it is sent (`PATCH /api/me/profile` keeps only a small picture).
 */

/** The standard actions in the order the permission matrix lists them; a type's own actions follow. */
const STANDARD_ORDER = [
  'view',
  'print',
  'create',
  'update',
  'submit',
  'duplicate',
  'changeOwner',
  'delete',
  'cancel',
  'export',
  'import',
] as const;

export interface ProfileModule {
  readonly subsystem: string;
  readonly types: readonly {
    readonly type: string;
    readonly title: string;
    readonly actions: readonly string[];
    readonly custom?: readonly {
      readonly name: string;
      readonly title: string;
    }[];
  }[];
}

/** Looks a key up: the translation, or null when there is none (the caller falls back). */
export type Lookup = (keys: readonly string[]) => string | null;

/**
 * One chip per distinct action the module's types allow, in the matrix's order, named with the matrix's own short name
 * (`permissionMatrix.columns.short.*`) so an action has one name in the whole application. A type's own action
 * (Duyệt, Ghi sổ…) is named by the title its type declares. Two actions that read the same collapse into one chip.
 */
export function moduleChips(
  module: ProfileModule,
  lookup: Lookup,
): readonly string[] {
  const titles = new Map<string, string>();
  const names = new Set<string>();
  for (const type of module.types) {
    for (const action of type.actions) names.add(action);
    for (const custom of type.custom ?? [])
      titles.set(custom.name, custom.title);
  }
  const standard = STANDARD_ORDER.filter((name) => names.has(name));
  const own = [...names]
    .filter((name) => !(STANDARD_ORDER as readonly string[]).includes(name))
    .sort();
  const out: string[] = [];
  for (const name of [...standard, ...own]) {
    const title = titles.get(name);
    const text =
      (title ? lookup([title]) : null) ??
      lookup([
        `permissionMatrix.columns.short.${name}`,
        `docs.actions.${name}`,
      ]) ??
      name;
    if (!out.includes(text)) out.push(text);
  }
  return out;
}

/** What a picked file may be before it is scaled, and how large it may be (the browser scales it, so this is generous). */
export const PICK_TYPES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
];
export const PICK_MAX_BYTES = 5 * 1024 * 1024;
const SIDE = 256;

/** Why a picked file is refused before anything is read, or null when it may be used. */
export function pickProblem(file: {
  readonly type: string;
  readonly size: number;
}): 'type' | 'size' | null {
  if (!PICK_TYPES.includes(file.type)) return 'type';
  return file.size > PICK_MAX_BYTES ? 'size' : null;
}

/** Scales a picture to a 256 px square (centre crop) and returns it as a JPEG data URL, a few KB. */
export async function shrinkPicture(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = SIDE;
    canvas.height = SIDE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas');
    // A transparent PNG would turn black as a JPEG: paint white first.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, SIDE, SIDE);
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      SIDE,
      SIDE,
    );
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    bitmap.close();
  }
}
