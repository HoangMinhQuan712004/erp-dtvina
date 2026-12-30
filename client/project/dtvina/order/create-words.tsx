import type { ReactElement } from 'react';

import type { RecordCreateItem } from '#components/record-page/record-page';

/** The name of an entry of "Tạo", with what it is for under it where we say so (`use-order-parts.ts`). */
export function CreateWords({
  item,
}: {
  readonly item: RecordCreateItem;
}): ReactElement {
  if (!item.hint) return <>{item.label}</>;
  return (
    <span className='grid'>
      <span>{item.label}</span>
      <small className='text-13 text-muted-foreground'>{item.hint}</small>
    </span>
  );
}
