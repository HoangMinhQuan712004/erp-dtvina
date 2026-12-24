import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { XIcon } from 'lucide-react';
import {
  useEffect,
  useId,
  useReducer,
  useState,
  type ComponentType,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import { ChoiceCombobox } from '#components/choice-combobox';
import { CatalogPicker, type CatalogOption } from '#components/catalog-picker';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { SELECT_UP_TO } from '#lib/choice-limit';
import { TouchSwitch } from '#components/touch-switch';

import { FilterChip } from './filter-bar.js';

/**
 * The pieces a report's filter bar is made of (docs/design/accounting-ui.md section 8): a choice of several records
 * (accounts, parties, cost centres) shown as chips with a picker that adds one, a one-of choice, a text, a switch.
 */

/** Names already read, so a chip shows its record's name at once after it is picked or the page is reopened. */
const known = new Map<string, CatalogOption>();

/**
 * Lookups on their way, by source and ids: a ledger of 100 lines whose rows share one project asked for it once per row
 * (4 requests in the same 50 ms on the general ledger); the rows now share one request, and a row that goes away does not
 * cancel what another still waits for.
 */
const lookups = new Map<string, Promise<readonly CatalogOption[]>>();

/** The records `ids` name, looked up from the options endpoint when a chip has no name yet. */
// eslint-disable-next-line react-refresh/only-export-components -- a hook shared with the cells that show a chosen record's name
export function useOptionNames(
  source: string,
  ids: readonly string[],
): ReadonlyMap<string, CatalogOption> {
  const api = useApiClient();
  const [, bump] = useReducer((count: number) => count + 1, 0);
  const missing = ids.filter((id) => !known.has(`${source}|${id}`));
  const missingKey = missing.join(',');
  useEffect(() => {
    if (!missingKey) return;
    let live = true;
    const key = `${source}?${missingKey}`;
    let lookup = lookups.get(key);
    if (!lookup) {
      lookup = api
        .request<{ data: CatalogOption[] }>({
          path: source,
          query: { ids: missingKey },
        })
        .then(({ data }) => {
          for (const option of data)
            known.set(`${source}|${option.id}`, option);
          return data;
        })
        .finally(() => lookups.delete(key));
      lookups.set(key, lookup);
    }
    lookup.then(
      () => {
        if (live) bump();
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api, source, missingKey]);
  return new Map(
    ids.flatMap((id) => {
      const option = known.get(`${source}|${id}`);
      return option ? [[id, option] as const] : [];
    }),
  );
}

export interface ChipListProps {
  /** The field's accessible name, "Tài khoản". */
  readonly label: string;
  /** Names the filter in each chip, "Trung tâm chi phí: 100 Chung": the chip stands on the line away from its picker. */
  readonly named?: boolean;
  readonly source: string;
  readonly ids: readonly string[];
  readonly onChange: (ids: readonly string[]) => void;
  readonly className?: string;
}

/** The chosen records as chips that each have a × (a 44px target under a finger). Nothing when none is chosen. */
export function ChipList({
  label,
  named,
  source,
  ids,
  onChange,
  className,
}: ChipListProps): ReactElement | null {
  const { t } = useTranslation();
  const names = useOptionNames(source, ids);
  if (!ids.length) return null;
  return (
    <span
      role='group'
      aria-label={label}
      data-slot='report-chip-list'
      className={cn('flex min-w-0 flex-wrap items-center gap-2', className)}
    >
      {ids.map((id) => {
        const option = names.get(id);
        const text = option
          ? [option.number, option.name].filter(Boolean).join(' ')
          : '…';
        const full = named ? `${label}: ${text}` : text;
        // One line, never narrower than its own text: when the row has no room the whole chip goes to the next line,
        // and a name longer than 20rem is cut with "…" (its full name is the tooltip and the accessible name).
        return (
          <span
            key={id}
            data-slot='report-chip'
            title={full}
            className='inline-flex h-8 max-w-80 shrink-0 items-center gap-1 rounded-md bg-accent pr-1 pl-2 text-[13px] pointer-coarse:h-11'
          >
            <span className='min-w-0 truncate'>
              {named ? (
                <span className='text-muted-foreground'>{label}: </span>
              ) : null}
              {text}
            </span>
            <button
              type='button'
              aria-label={t('accountingReports.filters.remove', { name: full })}
              className='relative inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:size-8 pointer-coarse:after:absolute pointer-coarse:after:-inset-2 pointer-coarse:after:content-[""]'
              onClick={() => onChange(ids.filter((other) => other !== id))}
            >
              <XIcon className='size-3.5' aria-hidden />
            </button>
          </span>
        );
      })}
    </span>
  );
}

export interface ChipPickerProps {
  /** The field's accessible name, "Tài khoản". */
  readonly label: string;
  /** The record's name inside a sentence, "tài khoản". */
  readonly noun: string;
  readonly source: string;
  readonly query?: Readonly<Record<string, string>>;
  readonly ids: readonly string[];
  readonly onChange: (ids: readonly string[]) => void;
  readonly icon: ComponentType<{ readonly className?: string }>;
  /** What the closed picker says: "Thêm tài khoản…". */
  readonly addText: string;
  /** Names the filter in each chip (a chip that stands on the line away from its picker). */
  readonly named?: boolean;
  /** In the filter panel: the chips on their own lines and the picker as wide as the panel, boxed like a form field. */
  readonly fill?: boolean;
  readonly className?: string;
}

/**
 * Several records of one catalog: the chosen ones as chips that each have a × (a 44px target under a finger), and a
 * picker that adds one more. The picker is remade after each pick so it reads empty again.
 */
export function ChipPicker({
  label,
  noun,
  source,
  query,
  ids,
  onChange,
  icon,
  addText,
  named,
  fill,
  className,
}: ChipPickerProps): ReactElement {
  return (
    <div
      role='group'
      aria-label={label}
      data-slot='report-chip-picker'
      // On the line it is only a name for the group: the chips and the picker are items of the line itself, each
      // whole, so a long chip wraps to the next line instead of being squeezed (owner, 2026-11-28).
      className={cn(
        fill ? 'flex w-full min-w-0 flex-col gap-2' : 'contents',
        className,
      )}
    >
      <ChipList
        label={label}
        source={source}
        ids={ids}
        named={Boolean(named)}
        onChange={onChange}
        className={fill ? undefined : 'contents'}
      />
      <CatalogPicker
        // Remade after each pick: the picker holds no value, it only adds.
        key={ids.length}
        label={label}
        noun={noun}
        source={source}
        {...(query ? { query } : {})}
        value={null}
        emptyText={addText}
        icon={icon}
        tone='green'
        triggerClassName={fill ? 'w-full' : 'w-full sm:w-auto sm:min-w-44'}
        onChange={(id, option) => {
          if (!id) return;
          if (option) known.set(`${source}|${id}`, option);
          if (!ids.includes(id)) onChange([...ids, id]);
        }}
      />
    </div>
  );
}

export interface PickFieldProps {
  /** The field's accessible name, "Nhóm khách hàng". */
  readonly label: string;
  /** The record's name inside a sentence, "nhóm khách hàng". */
  readonly noun: string;
  readonly source: string;
  readonly query?: Readonly<Record<string, string>>;
  /** The chosen record's id, or `''`. */
  readonly value: string;
  readonly onChange: (id: string) => void;
  readonly icon: ComponentType<{ readonly className?: string }>;
  /** What the empty field says: "Mọi nhóm". */
  readonly emptyText: string;
  readonly className?: string;
  /** The chosen record on at most this many lines, the whole text in the tooltip (a cell of a compact table). */
  readonly clamp?: 1 | 2;
}

/** One record of a catalog, as a filter: empty means "any", and a × lets go of the choice. */
export function PickField({
  label,
  noun,
  source,
  query,
  value,
  onChange,
  icon,
  emptyText,
  className,
  clamp,
}: PickFieldProps): ReactElement {
  return (
    <CatalogPicker
      label={label}
      noun={noun}
      source={source}
      {...(query ? { query } : {})}
      value={value || null}
      emptyText={emptyText}
      icon={icon}
      tone='green'
      clearable
      clamp={clamp}
      triggerClassName={cn('w-full sm:w-auto sm:min-w-44', className)}
      onChange={(id, option) => {
        if (id && option) known.set(`${source}|${id}`, option);
        onChange(id ?? '');
      }}
    />
  );
}

/** The chip of one chosen record on the line, "Nhóm: Đại lý cấp 1 ×"; the name is read from the options endpoint. */
export function PickChip({
  label,
  source,
  id,
  onRemove,
}: {
  readonly label: string;
  readonly source: string;
  readonly id: string;
  readonly onRemove: () => void;
}): ReactElement {
  const names = useOptionNames(source, [id]);
  const option = names.get(id);
  const text = option
    ? [option.number, option.name].filter(Boolean).join(' ')
    : '…';
  return <FilterChip label={label} text={text} onRemove={onRemove} />;
}

export interface ChoiceOption {
  readonly value: string;
  readonly label: string;
}

/** One of a few choices, as a select. */
export function SelectField({
  label,
  value,
  options,
  onChange,
  className,
  named = false,
  search = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly ChoiceOption[];
  readonly onChange: (value: string) => void;
  readonly className?: string;
  /** The name stands in the box before the value ("Từ năm  2026"), for a row of selects whose values alone do not say which is which. */
  readonly named?: boolean;
  /** The choices come from records (years, currencies, books): a search box, however few. */
  readonly search?: boolean;
}): ReactElement {
  if (search || options.length > SELECT_UP_TO)
    return (
      <ChoiceCombobox
        label={label}
        value={value}
        options={options}
        onChange={onChange}
        prefix={
          named ? (
            <span className='shrink-0 text-muted-foreground'>{label}</span>
          ) : undefined
        }
        className={cn(
          'data-[size=default]:pointer-coarse:h-11 sm:w-auto sm:min-w-40',
          className,
        )}
        triggerProps={{ 'data-slot': 'report-select' }}
      />
    );
  return (
    <Select
      items={options}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger
        aria-label={label}
        className={cn(
          'w-full data-[size=default]:pointer-coarse:h-11 sm:w-auto sm:min-w-40',
          className,
        )}
        data-slot='report-select'
      >
        {named ? (
          <span className='me-1.5 shrink-0 text-muted-foreground'>{label}</span>
        ) : null}
        <SelectValue />
      </SelectTrigger>
      <SelectContent className='w-auto min-w-(--anchor-width)'>
        <SelectGroup>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

/** A text filter that applies on Enter and when the box is left, so a half-typed number never runs the report. */
export function TextFilter({
  label,
  value,
  onCommit,
  placeholder,
  className,
  inputMode,
}: {
  readonly label: string;
  readonly value: string;
  readonly onCommit: (value: string) => void;
  readonly placeholder?: string;
  readonly className?: string;
  readonly inputMode?: 'decimal' | 'numeric' | 'text';
}): ReactElement {
  const [draft, setDraft] = useState(value);
  // The URL changed from elsewhere (Xoá bộ lọc, back): the box follows.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
  }
  const commit = () => {
    const next = draft.trim();
    if (next !== value) onCommit(next);
  };
  return (
    <Input
      aria-label={label}
      value={draft}
      {...(inputMode ? { inputMode } : {})}
      placeholder={placeholder ?? label}
      className={cn('w-full sm:w-44', className)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit();
      }}
    />
  );
}

/** A yes/no filter: the whole row is the target. */
export function SwitchFilter({
  label,
  checked,
  onChange,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}): ReactElement {
  const id = useId();
  return (
    <TouchSwitch
      id={id}
      checked={checked}
      onCheckedChange={onChange}
      label={label}
    />
  );
}

/** A few exclusive choices side by side, each at least 44px under a finger: "Phải thu | Phải trả". */
export function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly ChoiceOption[];
  readonly onChange: (value: string) => void;
}): ReactElement {
  return (
    <div
      role='radiogroup'
      aria-label={label}
      data-slot='report-segmented'
      className='inline-flex w-full rounded-lg bg-muted p-0.5 sm:w-auto'
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type='button'
            role='radio'
            aria-checked={on}
            className={cn(
              'min-h-8 flex-1 rounded-[calc(var(--radius-control)-3px)] px-3 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11 sm:flex-none',
              on
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
            onClick={() => {
              if (!on) onChange(option.value);
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
