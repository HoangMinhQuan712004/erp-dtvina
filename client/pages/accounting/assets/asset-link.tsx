import { useMemo, type ReactElement } from 'react';

import { RecordLink } from '#components/record-link';

import { useRecordTexts } from '../deferred/use-record-texts.js';

/** A card by its number, read once for each id (a list never shows an id); nothing while it reads. */
export function AssetLink({
  id,
}: {
  readonly id: string;
}): ReactElement | null {
  const wanted = useMemo(() => [{ type: 'asset', id }], [id]);
  const number = useRecordTexts(wanted).get(`asset:${id}`) ?? '';
  return number ? (
    <RecordLink to={`/fixed-assets/assets/${encodeURIComponent(id)}`}>
      {number}
    </RecordLink>
  ) : null;
}
