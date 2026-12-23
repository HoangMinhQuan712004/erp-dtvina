import type { ReactElement } from 'react';

import { ItemPhoto } from '#components/item-photo';

/**
 * The picture at the head of an item's fields: the file the item names (`imageFileId`), never "the newest image among its
 * files". Whoever may edit the item changes it in place; without the right and without a picture, no block.
 */
export function ItemImage({
  recordId,
  record,
  editable,
}: {
  readonly recordId: string;
  readonly name: string;
  readonly record?: Readonly<Record<string, unknown>>;
  readonly editable?: boolean;
}): ReactElement | null {
  const fileId =
    typeof record?.imageFileId === 'string' ? record.imageFileId : null;
  if (!editable && !fileId) return null;
  return (
    <div data-slot='item-image'>
      <ItemPhoto
        key={recordId}
        itemId={recordId}
        imageFileId={fileId}
        locked={!editable}
      />
    </div>
  );
}
