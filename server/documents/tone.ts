/**
 * The identity tones a document type or catalog is drawn in (docs/design/visual-language.md, "Gán màu cho từng thứ":
 * "Loại chứng từ, danh mục: khai báo `tone` trong registry loại; mặc định lấy tông của phân hệ"). The server cannot
 * import client code, so the list and the hash are written out here exactly as in `client/components/tone.ts`;
 * `tests/server/documents-registry.test.ts` holds the two equal, so a type gets the same tone whether the server
 * resolves it or the browser hashes a type it has no answer for.
 */
export const DOCUMENT_IDENTITY_TONES = [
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

/** Every tone a type may declare, the neutral `slate` last. */
export const DOCUMENT_TONES = [...DOCUMENT_IDENTITY_TONES, 'slate'] as const;

export type DocumentTone = (typeof DOCUMENT_TONES)[number];

export function isDocumentTone(value: unknown): value is DocumentTone {
  return DOCUMENT_TONES.includes(value as DocumentTone);
}

/** FNV-1a over the key's UTF-16 code units, as the client's `toneOf`; never `slate`. */
export function hashedTone(key: string): DocumentTone {
  let hash = 0x811c9dc5;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return DOCUMENT_IDENTITY_TONES[(hash >>> 0) % DOCUMENT_IDENTITY_TONES.length];
}
