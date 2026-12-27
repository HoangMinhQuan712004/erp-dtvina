/** The send button of a new form, by the road its values will take (`sendWording`). */
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState } from 'react';

import {
  createSendStore,
  sendWording,
  useSend,
  useSendPreview,
} from '#components/approval/send-preview';
import type { DocumentTypeDescription } from '#components/document-list';

import { createBody, type CatalogDraft } from '../pages/catalogs/form-model.js';

export function useDraftWording(
  type: string,
  description: DocumentTypeDescription | undefined,
  draft: CatalogDraft | undefined,
): ReturnType<typeof sendWording> {
  const { t } = useTranslation();
  // Only a type some flow asks somebody for has anything to read.
  const values = useMemo(
    () =>
      description?.submitLabel === 'submit' && draft
        ? createBody(description, draft).values
        : undefined,
    [description, draft],
  );
  const [store] = useState(createSendStore);
  // The first question goes at once; values changed after that are typed, and wait for a pause.
  const said = values && JSON.stringify(values);
  const [first, setFirst] = useState<string>();
  if (said && first === undefined) setFirst(said);
  useSendPreview(store, type, values, undefined, said !== first);
  const preview = useSend(store, (from) => from.preview());
  return sendWording(t, description?.submitLabel, preview);
}
