/**
 * What a view that reads a record's files watches: announced after a file is added or removed, so a thumbnail drawn
 * elsewhere (a catalog item's picture) follows the block. Apart from `documents/…`, so a record page does not read
 * itself again for it.
 */
export const attachmentsScope = (type: string, recordId: string) =>
  `attachments/${encodeURIComponent(type)}/${encodeURIComponent(recordId)}`;
