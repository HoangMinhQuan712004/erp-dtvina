/** The blocks of the left column the short forms of Sản xuất share: the picture and the thing made. */
import type { ReactElement, ReactNode } from 'react';

import { ItemThumb } from '#components/item-photo';

import { useCatalogRows } from '../../stock/catalog-rows.js';

import './short.css';

/** The item's picture across the column; a box icon while there is none. */
export function ItemPicture({
  itemId,
}: {
  readonly itemId: string;
}): ReactElement {
  const picture = useCatalogRows('item').byId.get(itemId)?.imageFileId;
  return (
    <div data-mfg-picture>
      <ItemThumb
        itemId={itemId}
        fileId={typeof picture === 'string' ? picture : null}
        size={132}
        className='border-0 bg-transparent'
      />
    </div>
  );
}

/** The picture and what is made as one block: stacked at a wide desk, a small picture beside the name below it. */
export function MadeHead({
  itemId,
  children,
}: {
  readonly itemId: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div data-mfg-head>
      <ItemPicture itemId={itemId} />
      <div data-mfg-head-body>{children}</div>
    </div>
  );
}

/** "Làm ra": a label over the big name of what is made (a picker while it can change). */
export function Made({
  label,
  required = false,
  field,
  error,
  children,
}: {
  readonly label: ReactNode;
  readonly required?: boolean;
  readonly field?: string;
  readonly error?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div
      data-mfg-made
      data-doc-field={field}
      data-invalid={error ? true : undefined}
    >
      <span data-short-label>
        {label}
        {required ? <span data-short-star>{'\u00a0*'}</span> : null}
      </span>
      {children}
      {error ? <p data-short-error>{error}</p> : null}
    </div>
  );
}
