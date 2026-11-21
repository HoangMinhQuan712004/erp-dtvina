import type { ReactElement } from 'react';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { cn } from '#lib/utils';

export interface Choice {
  readonly value: string;
  readonly label: string;
}

/**
 * A select over a short list of labelled choices: the trigger reads the chosen label (the list is passed as `items`),
 * 44px tall on touch screens. Used by the approval screens for modes, targets, fields and the like.
 */
export function ChoiceSelect({
  value,
  onChange,
  options,
  id,
  ariaLabel,
  placeholder,
  invalid,
  disabled,
  className,
  path,
}: {
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  readonly options: readonly Choice[];
  readonly id?: string;
  readonly ariaLabel?: string;
  readonly placeholder?: string;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  readonly className?: string;
  /** The flow editor's field path, so a server refusal can focus this control. */
  readonly path?: string;
}): ReactElement {
  return (
    <Select
      items={options.map((option) => ({
        value: option.value,
        label: option.label,
      }))}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null && next !== undefined) onChange(String(next));
      }}
    >
      <SelectTrigger
        id={id}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        data-flow-path={path}
        className={cn('w-full min-w-0 pointer-coarse:min-h-11', className)}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
