import { useTranslation } from '@nocobase/i18n/client';

import type { AttachmentLabels } from '#components/attachment-list';

/** The words of a list of files that takes none away: those of removing are never read. */
export function useFileLabels(): AttachmentLabels {
  const { t } = useTranslation();
  const word = (key: string): string => t(`dtvFiles.${key}`);
  const title = word('title');
  return {
    title,
    images: title,
    files: title,
    pending: title,
    upload: word('add'),
    preview: word('open'),
    download: word('download'),
    remove: title,
    uploading: word('sending'),
    removeTitle: title,
    removeDescription: title,
    removeConfirm: title,
    cancel: t('actions.close'),
    previous: word('previous'),
    next: word('next'),
  };
}
