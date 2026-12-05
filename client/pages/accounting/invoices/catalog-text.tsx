import { useMemo, type ReactNode } from 'react';

import { useRecordTexts } from '../deferred/use-record-texts.js';

/** A catalog record's name, read once; empty until then. */
export function CatalogText({
  type,
  id,
}: {
  readonly type: string;
  readonly id: string;
}): ReactNode {
  const wanted = useMemo(() => [{ type, id }], [type, id]);
  const found = useRecordTexts(wanted);
  return found.get(`${type}:${id}`) ?? '';
}
