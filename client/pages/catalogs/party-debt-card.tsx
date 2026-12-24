/**
 * The money card of a customer's or a supplier's left column (mock `xem-khach-hang`, `xem-nha-cung-cap`): the words, the
 * figure with its unit, and what says more about it, all inside one card that is as tall as what it holds.
 */
import type { ReactElement, ReactNode } from 'react';

export function PartyDebtCard({
  label,
  value,
  unit,
  children,
}: {
  readonly label: ReactNode;
  readonly value: ReactNode;
  readonly unit: ReactNode;
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <div
      data-slot='party-debt'
      className='grid min-w-0 gap-2 rounded-[14px] border border-(--short-frame) bg-card p-4'
    >
      <span className='text-13 font-semibold text-muted-foreground'>
        {label}
      </span>
      <b className='text-28 font-bold break-words tabular-nums'>
        {value}
        <span className='ml-1.5 text-14 font-normal text-muted-foreground'>
          {unit}
        </span>
      </b>
      {children}
    </div>
  );
}
