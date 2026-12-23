import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState, type ReactElement } from 'react';

import { PhotoBox } from './photo-box.js';
import { previewUrl, sendPhoto } from './uploads.js';

/** The picture of an item not saved yet: held here, sent by the form after the item is made (`useSendAfterCreate`). */
export function useDraftPhoto(): {
  readonly file: File | undefined;
  readonly clear: () => void;
  readonly box: (className?: string) => ReactElement;
} {
  const [held, setHeld] = useState<{ file: File; url: string }>();
  useEffect(
    () => () => {
      if (held?.url) URL.revokeObjectURL?.(held.url);
    },
    [held],
  );
  return {
    file: held?.file,
    clear: () => setHeld(undefined),
    box: (className) => (
      <PhotoBox
        src={held?.url}
        className={className}
        onPick={(file) => setHeld({ file, url: previewUrl(file) })}
        onRemove={() => setHeld(undefined)}
      />
    ),
  };
}

/** Sends the chosen picture of a new item; a failure says so and offers the same picture again, never a second item. */
export function useSendAfterCreate(): (
  itemId: string,
  name: string,
  file: File | undefined,
) => void {
  const api = useApiClient();
  const toaster = useToaster();
  const { t } = useTranslation();
  return function send(itemId, name, file) {
    if (!file) return;
    void sendPhoto(api, itemId, file).then((arrived) => {
      if (arrived) return;
      toaster.show({
        type: 'error',
        title: t('itemPhoto.savedWithoutPhoto', { name }),
        action: {
          label: t('itemPhoto.retry'),
          onClick: () => send(itemId, name, file),
        },
      });
    });
  };
}
