import type { ReactElement } from 'react';

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { cn } from '#lib/utils';

export interface Choice {
  readonly value: string;
  readonly label: string;
  /** Options with the same group sit under one heading, in the order they come (a list of one hundred fields). */
  readonly group?: string;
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
        {options.some((option) => option.group)
          ? [...new Set(options.map((option) => option.group ?? ''))].map(
              (group) => (
                <SelectGroup key={group}>
                  {group ? <SelectLabel>{group}</SelectLabel> : null}
                  {options
                    .filter((option) => (option.group ?? '') === group)
                    .map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                </SelectGroup>
              ),
            )
          : options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
      </SelectContent>
    </Select>
  );
}
