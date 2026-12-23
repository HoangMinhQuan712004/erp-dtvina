/** The longest side of an item picture: enough for a screen, a fraction of a phone photograph. */
export const PHOTO_MAX_SIDE = 1280;

export type PhotoProblem = 'type' | 'heic' | 'unreadable';

export class PhotoError extends Error {
  constructor(readonly problem: PhotoProblem) {
    super(problem);
    this.name = 'PhotoError';
  }
}

const isHeic = (file: File): boolean =>
  /^image\/hei[cf]/u.test(file.type) || /\.hei[cf]$/iu.test(file.name);

/**
 * The picture as it is sent: at most 1280 px on the long side, turned the way it was taken. A PNG stays a PNG (its
 * transparency), everything else becomes a JPEG. iPhone's HEIC works where the browser can read it (Safari).
 */
export async function shrinkImage(file: File): Promise<File> {
  const known =
    /^image\/(png|jpeg|webp)$/u.test(file.type) ||
    isHeic(file) ||
    (!file.type && /\.(png|jpe?g|webp)$/iu.test(file.name));
  if (!known) throw new PhotoError('type');
  // A browser with no way to redraw (a test document): the file goes as it is, unless the server could not show it.
  if (typeof createImageBitmap !== 'function') {
    if (isHeic(file)) throw new PhotoError('heic');
    return file;
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoError(isHeic(file) ? 'heic' : 'unreadable');
  }
  const scale = Math.min(
    1,
    PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height),
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  const png = file.type === 'image/png';
  if (context) {
    if (!png) {
      context.fillStyle = 'white';
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  }
  bitmap.close();
  const type = png ? 'image/png' : 'image/jpeg';
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, 0.85),
  );
  if (!blob) throw new PhotoError('unreadable');
  return new File([blob], png ? 'anh.png' : 'anh.jpg', { type });
}
