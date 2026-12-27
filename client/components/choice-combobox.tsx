import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDownIcon, XIcon } from 'lucide-react';
import {
  useMemo,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  useLayoutEffect,
  useRef,
} from 'react';

import { Button } from '#components/ui/button';
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxTrigger,
} from '#components/ui/combobox';
import { matchesSearch } from '#lib/search-text';
import { cn } from '#lib/utils';

/** One choice: its stored value and the words the person reads. */
export interface ChoiceOption {
  readonly value: string;
  readonly label: string;
  /** A second line under the label (quantity of a lot, a code, a date); searched too. */
  readonly note?: ReactNode;
  /** More words the search finds the choice by, when `note` is not plain text. */
  readonly keywords?: string;
  /** Right-aligned beside the label (a lot's unit cost). */
  readonly side?: ReactNode;
  /** A small mark before the label, in the list and in the box. */
  readonly icon?: ReactNode;
  /** Indent of a tree shown flat. */
  readonly depth?: number;
  readonly disabled?: boolean;
}

/** A heading with the choices below it. */
export interface ChoiceGroup {
  readonly value: string;
  readonly label: string;
  readonly items: readonly ChoiceOption[];
}

export type ChoiceTriggerProps = Omit<ComponentProps<'button'>, 'value'> & {
  readonly [data: `data-${string}`]: string | undefined;
};

/**
 * The one box for picking from a loaded list with a search (components.md, "Ô chọn cố định"): every list that comes from
 * records, and fixed lists of more than 8. It looks like a select, opens below the box, lined up with its left edge, and
 * is typed into at once, in any accent. Catalogs that search on the server use `CatalogPicker` instead.
 */
export function ChoiceCombobox({
  id,
  label,
  value,
  options,
  groups,
  flat,
  placeholder,
  searchLabel,
  empty,
  clearLabel,
  clearable,
  invalid,
  describedBy,
  disabled,
  size = 'default',
  className,
  contentClassName,
  triggerProps,
  prefix,
  display,
  footer,
  defaultOpen,
  onOpenChange,
  onChange,
}: {
  readonly id?: string;
  readonly label: string;
  readonly value: string | null | undefined;
  /** One list with no heading; or `groups`. */
  readonly options?: readonly ChoiceOption[];
  readonly groups?: readonly ChoiceGroup[];
  /** One group with no heading. */
  readonly flat?: boolean;
  readonly placeholder?: string;
  readonly searchLabel?: string;
  readonly empty?: (query: string) => string;
  readonly clearLabel?: string;
  readonly clearable?: boolean;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly disabled?: boolean;
  readonly size?: 'sm' | 'default';
  /** Of the box. */
  readonly className?: string;
  readonly contentClassName?: string;
  readonly triggerProps?: ChoiceTriggerProps;
  /** Inside the box, before the chosen words ("Nhóm", an icon). */
  readonly prefix?: ReactNode;
  /** The words in the box, when they are not the chosen label. */
  readonly display?: ReactNode;
  /** A line under the list. */
  readonly footer?: ReactNode;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly onChange: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  // Until it is first asked for, the box is its button alone: a form holds dozens of these, and building the list's
  // machinery for each was most of the form (.agents/rules/performance.md). A press or an opening key builds it and
  // opens it in the same touch.
  const [built, setBuilt] = useState(defaultOpen ?? false);
  const [open, setOpen] = useState(defaultOpen ?? false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [typed, setTyped] = useState('');
  const wanted = useRef(false);
  const build = (text: string): void => {
    wanted.current = true;
    setTyped(text);
    setQuery(text);
    setBuilt(true);
  };
  useLayoutEffect(() => {
    if (!built || !wanted.current) return;
    wanted.current = false;
    // The button was replaced: focus first, so closing the list comes back here.
    trigger.current?.focus();
    setOpen(true);
    onOpenChange?.(true);
  }, [built, onOpenChange]);
  const [query, setQuery] = useState('');
  const shown = useMemo<readonly ChoiceGroup[]>(
    () => groups ?? [{ value: 'all', label: '', items: options ?? [] }],
    [groups, options],
  );
  const selected =
    shown.flatMap((group) => group.items).find((o) => o.value === value) ??
    null;
  const field = label.charAt(0).toLocaleLowerCase() + label.slice(1);
  const search = searchLabel ?? t('catalogs.common.chooseSearch', { field });
  const nothing = (text: string): string =>
    empty
      ? empty(text)
      : text
        ? t('catalogs.common.chooseNone', { q: text })
        : t('catalogs.common.chooseEmpty');
  const boxClass = cn(
    // The look of `SelectTrigger`, so a box keeps its place and size beside the short selects.
    'flex h-auto w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-1 pr-2 pl-2.5 text-left text-sm transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:hover:bg-input/50 pointer-coarse:min-h-11 [&_svg]:shrink-0',
    size === 'sm' ? 'min-h-7' : 'min-h-8',
    className,
    triggerProps?.className,
  );
  const boxProps = {
    type: 'button' as const,
    id,
    'aria-label': label,
    'aria-invalid': invalid || undefined,
    'aria-describedby': describedBy,
    'data-slot': 'select-trigger',
    'data-size': size,
    'data-choice-combobox': '',
    ...triggerProps,
    className: boxClass,
  };
  const words = (
    <>
      {prefix}
      {selected?.icon}
      <span
        data-slot='select-value'
        className={cn(
          'min-w-0 flex-1 break-words',
          !selected && !display && 'text-muted-foreground',
        )}
      >
        {display ??
          selected?.label ??
          placeholder ??
          t('catalogs.common.choosePlaceholder')}
      </span>
    </>
  );
  const box = !built ? (
    <button
      {...boxProps}
      className={cn("[&_svg:not([class*='size-'])]:size-4", boxClass)}
      ref={trigger}
      role='combobox'
      aria-expanded={false}
      aria-haspopup='listbox'
      tabIndex={0}
      disabled={disabled}
      data-placeholder={selected ? undefined : ''}
      onClick={(event) => {
        triggerProps?.onClick?.(event);
        if (!event.defaultPrevented) build('');
      }}
      onKeyDown={(event) => {
        triggerProps?.onKeyDown?.(event);
        if (event.defaultPrevented) return;
        const letter =
          event.key.length === 1 &&
          event.key !== ' ' &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey;
        if (!letter && event.key !== 'ArrowDown' && event.key !== 'ArrowUp')
          return;
        event.preventDefault();
        build(letter ? event.key : '');
      }}
    >
      {words}
      <ChevronDownIcon className='pointer-events-none size-4 text-muted-foreground' />
    </button>
  ) : (
    <Combobox
      items={shown as ChoiceGroup[]}
      value={selected}
      disabled={disabled}
      autoHighlight
      open={open}
      defaultInputValue={typed}
      onValueChange={(next: ChoiceOption | null) => onChange(next?.value ?? '')}
      itemToStringLabel={(item: ChoiceOption) => item.label}
      isItemEqualToValue={(a: ChoiceOption, b: ChoiceOption) =>
        a.value === b.value
      }
      filter={(item: ChoiceOption, text: string) =>
        matchesSearch(
          [
            item.label,
            typeof item.note === 'string' ? item.note : '',
            item.keywords ?? '',
          ].join(' '),
          text,
        )
      }
      onInputValueChange={(next: string, details: { reason: string }) => {
        if (
          details.reason === 'input-change' ||
          details.reason === 'input-clear'
        )
          setQuery(next);
      }}
      onOpenChange={(next: boolean) => {
        setOpen(next);
        if (!next) setQuery('');
        onOpenChange?.(next);
      }}
    >
      <ComboboxTrigger {...boxProps} ref={trigger}>
        {words}
      </ComboboxTrigger>
      <ComboboxContent
        className={cn(
          'w-[max(var(--anchor-width),min(14rem,calc(100vw-1rem)))] max-w-(--available-width) min-w-(--anchor-width)',
          contentClassName,
        )}
      >
        <ComboboxInput
          aria-label={search}
          placeholder={search}
          showTrigger={false}
          className='pointer-coarse:h-11'
        />
        <ComboboxEmpty className='block p-0 group-data-empty/combobox-content:block'>
          <p className='px-3 py-4 text-center text-sm text-muted-foreground'>
            {nothing(query.trim())}
          </p>
        </ComboboxEmpty>
        <ComboboxList>
          {(group: ChoiceGroup) => (
            <ComboboxGroup
              key={group.value}
              items={group.items as ChoiceOption[]}
            >
              {flat || !group.label ? null : (
                <ComboboxLabel>{group.label}</ComboboxLabel>
              )}
              <ComboboxCollection>
                {(option: ChoiceOption) => (
                  <ComboboxItem
                    key={option.value}
                    value={option}
                    disabled={option.disabled}
                    className='pointer-coarse:min-h-11'
                  >
                    {option.icon}
                    <span
                      className='flex min-w-0 flex-1 flex-col break-words'
                      style={
                        option.depth
                          ? { paddingLeft: option.depth * 16 }
                          : undefined
                      }
                    >
                      <span>{option.label}</span>
                      {option.note ? (
                        <span className='text-xs text-muted-foreground'>
                          {option.note}
                        </span>
                      ) : null}
                    </span>
                    {option.side ? (
                      <span className='shrink-0 tabular-nums'>
                        {option.side}
                      </span>
                    ) : null}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          )}
        </ComboboxList>
        {footer}
      </ComboboxContent>
    </Combobox>
  );
  if (!clearable) return box;
  return (
    <div className='flex min-w-0 items-center gap-1'>
      {box}
      {value && !disabled ? (
        <Button
          type='button'
          variant='ghost'
          size='icon'
          className='shrink-0 pointer-coarse:size-11'
          aria-label={clearLabel}
          title={clearLabel}
          onClick={() => onChange('')}
        >
          <XIcon />
        </Button>
      ) : null}
    </div>
  );
}
