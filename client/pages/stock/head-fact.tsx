import type { ReactElement, ReactNode } from 'react';

/** One fact of the head row of an item or a warehouse: a muted label, then the value in bold ("Loại kho  Cửa hàng"). */
export function HeadFact({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <span className='inline-flex items-baseline gap-2'>
      <span className='text-muted-foreground'>{label}</span>
      <span className='font-semibold text-foreground'>{children}</span>
    </span>
  );
}
