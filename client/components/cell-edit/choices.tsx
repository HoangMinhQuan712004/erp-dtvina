import { CheckIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { Checkbox } from '#components/ui/checkbox';

export interface Choice {
  readonly value: string;
  readonly title: ReactNode;
  /** A second, grey line. */
  readonly hint?: ReactNode;
  readonly icon?: ReactNode;
  /** Grey words at the right end, such as who holds it now. */
  readonly note?: ReactNode;
  readonly disabled?: boolean;
}

function Words({ choice }: { readonly choice: Choice }): ReactElement {
  return (
    <>
      {choice.icon}
      <span className='min-w-0 flex-1'>
        <span className='block truncate font-medium'>{choice.title}</span>
        {choice.hint ? (
          <span className='block text-xs text-muted-foreground'>
            {choice.hint}
          </span>
        ) : null}
      </span>
      {choice.note ? (
        <span className='shrink-0 text-xs text-muted-foreground'>
          {choice.note}
        </span>
      ) : null}
    </>
  );
}

const ROW =
  'flex min-h-11 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';

/** One of many: the picked one is tinted and ticked. */
export function ChoiceList({
  options,
  value,
  onPick,
}: {
  readonly options: readonly Choice[];
  readonly value: string | null;
  readonly onPick: (value: string) => void;
}): ReactElement {
  return (
    <ul className='grid gap-0.5'>
      {options.map((choice) => (
        <li key={choice.value}>
          <button
            type='button'
            disabled={choice.disabled}
            aria-pressed={choice.value === value}
            className={cn(ROW, choice.value === value && 'bg-primary/10')}
            onClick={() => onPick(choice.value)}
          >
            <Words choice={choice} />
            {choice.value === value ? (
              <CheckIcon aria-hidden className='size-4 shrink-0 text-primary' />
            ) : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Any number of many, in groups parted by a line. */
export function CheckList({
  groups,
  values,
  onToggle,
}: {
  readonly groups: readonly (readonly Choice[])[];
  readonly values: ReadonlySet<string>;
  readonly onToggle: (value: string, on: boolean) => void;
}): ReactElement {
  return (
    <div className='grid divide-y'>
      {groups
        .filter((group) => group.length > 0)
        .map((group) => (
          <ul key={group[0].value} className='grid gap-0.5 py-1'>
            {group.map((choice) => (
              <li key={choice.value}>
                <label
                  className={cn(ROW, 'cursor-pointer hover:bg-muted')}
                >
                  <Checkbox
                    checked={values.has(choice.value)}
                    disabled={choice.disabled}
                    onCheckedChange={(on) =>
                      onToggle(choice.value, on === true)
                    }
                  />
                  <Words choice={choice} />
                </label>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
