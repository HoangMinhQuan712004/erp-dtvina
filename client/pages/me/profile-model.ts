/**
 * The picture a person picks, scaled down in the browser before it is sent (`PATCH /api/me/profile` keeps only a small
 * picture).
 */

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
