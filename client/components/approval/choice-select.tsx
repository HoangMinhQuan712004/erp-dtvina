import { useState, type ReactElement, type ReactNode } from 'react';

import { ChoiceCombobox } from '#components/choice-combobox';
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

import { SELECT_UP_TO } from '#lib/choice-limit';

export interface Choice {
  readonly value: string;
  readonly label: string;
  /** Options with the same group sit under one heading, in the order they come (a list of one hundred fields). */
  readonly group?: string;
  /** A small icon before the label in the list and in the trigger (docs/design/lam-lai-5-module.md, principle 8). */
  readonly icon?: ReactNode;
}

const labelOf = (option: Choice): ReactNode =>
  option.icon ? (
    <span className='flex min-w-0 items-center gap-2'>
      {option.icon}
      <span className='min-w-0 truncate'>{option.label}</span>
    </span>
  ) : (
    option.label
  );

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
  searchable,
  searchLabel,
  onOpenChange,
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
  /** A search box above the list: a list of records, however short. More than 8 values have it anyway; groups stay in their order. */
  readonly searchable?: boolean;
  /** What the search box says when the list is not of fields. */
  readonly searchLabel?: string;
  /** Told when the list opens or closes, so a caller can hold its error back while the person is choosing. */
  readonly onOpenChange?: (open: boolean) => void;
}): ReactElement {
  // An error never shows while the list is open: it comes after the person leaves the field or presses Save.
  const [open, setOpen] = useState(false);
  if (searchable || options.length > SELECT_UP_TO) {
    const groups = [...new Set(options.map((o) => o.group ?? ''))].map(
      (group) => ({
        value: group,
        label: group,
        items: options.filter((o) => (o.group ?? '') === group),
      }),
    );
    return (
      <ChoiceCombobox
        id={id}
        label={ariaLabel ?? placeholder ?? ''}
        value={value}
        groups={groups}
        placeholder={placeholder}
        searchLabel={searchLabel}
        invalid={invalid && !open}
        disabled={disabled}
        className={cn('pointer-coarse:min-h-11', className)}
        triggerProps={{ 'data-flow-path': path }}
        onOpenChange={(next) => {
          setOpen(next);
          onOpenChange?.(next);
        }}
        onChange={(next) => {
          if (next) onChange(next);
        }}
      />
    );
  }
  return (
    <Select
      items={options.map((option) => ({
        value: option.value,
        label: labelOf(option),
      }))}
      value={value}
      disabled={disabled}
      onOpenChange={(next) => {
        setOpen(next);
        onOpenChange?.(next);
      }}
      onValueChange={(next) => {
        if (next !== null && next !== undefined) onChange(String(next));
      }}
    >
      <SelectTrigger
        id={id}
        aria-label={ariaLabel}
        aria-invalid={(invalid && !open) || undefined}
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
                        {labelOf(option)}
                      </SelectItem>
                    ))}
                </SelectGroup>
              ),
            )
          : options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {labelOf(option)}
              </SelectItem>
            ))}
      </SelectContent>
    </Select>
  );
}
