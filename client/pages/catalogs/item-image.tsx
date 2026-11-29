import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import type { RecordAttachment } from '#components/record-attachments';
import { attachmentsScope } from '#components/record-attachments-scope';
import { useListData } from '#hooks/use-list-data';

/** The types a browser draws in an `<img>`; the server also takes TIFF and HEIC files, which only get a place in the files. */
const DRAWN = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp']);

/**
 * The picture of an item (docs/design/catalogs.md, "Đợt 2"): the framework has no file field, so the picture is the first
 * image among the record's files, the newest one, which is the one "Tệp đính kèm" lists first. Adding or removing a file
 * there changes it here; with none, a tile with the way to add one.
 */
export function ItemImage({
  recordId,
  name,
}: {
  readonly recordId: string;
  readonly name: string;
}): ReactElement {
  const { t } = useTranslation();
  const list = useListData<{ data: { items: readonly RecordAttachment[] } }>(
    `documents/item/records/${encodeURIComponent(recordId)}/attachments`,
    { keepPreviousData: true, scopes: [attachmentsScope('item', recordId)] },
  );
  const image = list.data?.data.items.find(
    (file) =>
      file.mimeType.startsWith('image/') && DRAWN.has(file.ext.toLowerCase()),
  );
  // The address that failed to draw, so another file is tried again.
  const [failed, setFailed] = useState<string>();
  const shown = image && image.contentUrl !== failed ? image : undefined;
  // No picture, no block: the row of a blank tile and a sentence pushed the fields down by 100px (docs/design/accounting-ui.md,
  // "Làm lại 4": "hết khối ảnh 80px kèm câu dẫn"). A file is added in "Tệp đính kèm", as the line there says.
  if (!shown) return <></>;
  return (
    <div data-slot='item-image' className='flex items-center gap-3'>
      <span className='flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted text-muted-foreground'>
        <img
          src={shown.contentUrl}
          alt={name}
          className='size-full object-cover'
          onError={() => setFailed(shown.contentUrl)}
        />
      </span>
      <span className='min-w-0 text-[13px] leading-5 text-muted-foreground'>
        {t('catalogs.item.imageSet')}
      </span>
    </div>
  );
}
