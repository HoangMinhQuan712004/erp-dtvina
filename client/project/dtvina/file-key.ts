/** Tells one chosen file from another: the same file chosen twice goes once. */
export const fileKey = (file: File): string =>
  `${file.name}-${file.size}-${file.lastModified}`;
