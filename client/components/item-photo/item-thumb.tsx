import { cn } from 'cn';
import { Package } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { useItemImageUrl } from './image-url.js';

/**
 * An item's picture beside its name in a list, a picker or a line: a fixed square, loaded when it scrolls into view, a
 * box icon when there is none. `fileId` is the item's `imageFileId`, which its record and its picker choice carry.
 */
export function ItemThumb({
  itemId,
  fileId,
  size = 36,
  className,
}: {
  readonly itemId: string;
  readonly fileId: string | null | undefined;
  readonly size?: number;
  readonly className?: string;
}): ReactElement {
  const url = useItemImageUrl(itemId, fileId);
  // The address that failed to draw, so a new picture is tried again.
  const [failed, setFailed] = useState<string>();
  return (
    <span
      data-slot='item-thumb'
      aria-hidden
      style={{ width: size, height: size }}
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted text-muted-foreground',
        className,
      )}
    >
      {url && url !== failed ? (
        <img
          src={url}
          alt=''
          width={size}
          height={size}
          loading='lazy'
          decoding='async'
          className='size-full object-cover'
          onError={() => setFailed(url)}
        />
      ) : (
        <Package className='size-1/2' />
      )}
    </span>
  );
}
