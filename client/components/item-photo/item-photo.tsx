import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { useItemImageUrl } from './image-url.js';
import { PhotoBox } from './photo-box.js';
import {
  forgetPhoto,
  removePhoto,
  sendPhoto,
  usePhotoState,
} from './uploads.js';

/** The picture of a saved item: changed and taken off in place, at once, apart from the form's own save. */
export function ItemPhoto({
  itemId,
  imageFileId,
  locked,
  className,
  large,
}: {
  readonly large?: boolean;
  readonly itemId: string;
  readonly imageFileId: string | null | undefined;
  readonly locked?: boolean;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { pending, fileId } = usePhotoState(itemId, imageFileId);
  const url = useItemImageUrl(itemId, fileId);
  return (
    <PhotoBox
      src={pending?.url || url}
      locked={locked}
      className={className}
      large={large}
      uploading={pending?.status === 'sending'}
      failed={pending?.status === 'failed'}
      onPick={(file) => void sendPhoto(api, itemId, file)}
      onRetry={() => {
        if (pending) void sendPhoto(api, itemId, pending.file);
      }}
      onRemove={() => {
        // A picture that never arrived is only forgotten: the stored one stays.
        if (pending) {
          forgetPhoto(itemId);
          return;
        }
        void removePhoto(api, itemId).catch(() =>
          toaster.show({ type: 'error', title: t('itemPhoto.removeFailed') }),
        );
      }}
    />
  );
}
