import type { ReactElement } from 'react';

import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';

/** The filter chips with counts above the comments and the log (mocks xem-binh-luan, xem-nhat-ky). */
export function FeedChips<K extends string>({
  label,
  value,
  chips,
  onChange,
}: {
  readonly label: string;
  readonly value: K;
  readonly chips: readonly {
    readonly key: K;
    readonly label: string;
    readonly count?: number;
  }[];
  readonly onChange: (key: K) => void;
}): ReactElement {
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      onValueChange={(next) => {
        const picked = next[0] as K | undefined;
        if (picked) onChange(picked);
      }}
      spacing={0}
      className='w-full max-w-full gap-1! overflow-x-auto rounded-[11px] bg-muted p-1 sm:w-fit'
    >
      {chips.map((chip) => (
        <ToggleGroupItem
          key={chip.key}
          value={chip.key}
          className='min-h-9 shrink-0 flex-1 gap-1.5 rounded-[8px]! px-2.5! text-muted-foreground sm:px-4! pointer-coarse:min-h-11 data-pressed:bg-background data-pressed:text-foreground data-pressed:shadow-xs sm:flex-none'
        >
          {chip.label}
          {chip.count !== undefined ? (
            <span className='tabular-nums max-md:hidden'>{chip.count}</span>
          ) : null}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
