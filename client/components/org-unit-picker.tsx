import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Building2Icon, XIcon } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import type { IdentityTone } from '#components/tone';
import { unitToneOf } from '#components/unit-tone';
import { Button } from '#components/ui/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '#components/ui/combobox';

/** One unit as `GET /api/org/unitOptions` returns it: in tree order, with the titles above it. */
export interface OrgUnitOption {
  readonly id: string;
  readonly title: string;
  readonly parentId: string | null;
  /** "Công ty / Khối KD / Phòng KD1". */
  readonly path: string;
  readonly active: boolean;
  readonly effective: boolean;
}

/** The choice that stands for "no parent" in a parent picker. */
const ROOT = '__root__';
const SEARCH_DELAY_MS = 250;

export interface OrgUnitPickerProps {
  /** The field's accessible name. */
  readonly label: string;
  /** The chosen unit's id, or null for none (or the top level when `rootLabel` is given). */
  readonly value: string | null;
  /** The chosen unit's path or title, so the trigger reads before any search. */
  readonly valueLabel?: string;
  /** Muted after `valueLabel` on the same line, cut short first: the units above a chosen unit shown by its title. */
  readonly valueHint?: string;
  readonly onChange: (id: string | null, option?: OrgUnitOption) => void;
  /** Offers "(Top level)" as the first choice, standing for null: a parent picker. */
  readonly rootLabel?: string;
  /** Leaves out this unit and every unit below it: the choices for a new parent. */
  readonly excludeSubtreeOf?: string;
  /** Archived units, hidden by default (UX review F10). */
  readonly includeArchived?: boolean;
  readonly placeholder?: string;
  /** Shows a × that clears the value; not with `rootLabel`, whose top level is the cleared value. */
  readonly clearable?: boolean;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
  readonly id?: string;
  readonly className?: string;
  /**
   * The unit's tone when the caller knows the whole tree (the Organization page). Without it the tone is worked out
   * from the units loaded here, which a search result may not reach up to its top-level unit.
   */
  readonly toneOf?: (id: string) => IdentityTone;
}

/**
 * Picks one organisation unit (Organization redo 2026-11-21, UX review F10): a searchable list in tree order, each unit
 * indented under its parent with its block's colour tile, the path shown for search results. The search runs on the
 * server and ignores accents and case ("ky thuat" finds "Kỹ thuật"); archived units stay out unless asked. Shared: the
 * Organization page uses it for "Belongs to", and the Users page may use it to put a person in a unit. Needs
 * `settings:org.units` read.
 */
export function OrgUnitPicker({
  label,
  value,
  valueLabel,
  valueHint,
  onChange,
  rootLabel,
  excludeSubtreeOf,
  includeArchived = false,
  placeholder,
  clearable = false,
  disabled,
  invalid,
  id,
  className,
  toneOf,
}: OrgUnitPickerProps): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const fallbackId = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<{
    query: string;
    items: readonly OrgUnitOption[];
    total: number;
  }>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        void api
          .request<{ data: OrgUnitOption[]; meta?: { total?: number } }>({
            path: 'org/unitOptions',
            query: {
              ...(search.trim() ? { search: search.trim() } : {}),
              ...(includeArchived ? { includeArchived: 'true' } : {}),
              ...(excludeSubtreeOf ? { excludeSubtreeOf } : {}),
            },
            signal: controller.signal,
          })
          .then(
            (response) => {
              setFailed(false);
              setResult({
                query: search,
                items: response.data,
                total: response.meta?.total ?? response.data.length,
              });
            },
            () => {
              if (!controller.signal.aborted) setFailed(true);
            },
          );
      },
      search ? SEARCH_DELAY_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, open, search, includeArchived, excludeSubtreeOf]);

  const options = useMemo(
    () => new Map((result?.items ?? []).map((item) => [item.id, item])),
    [result],
  );
  const parentOf = (unit: string) => options.get(unit)?.parentId ?? null;
  const items = [
    ...(rootLabel && !search.trim() ? [ROOT] : []),
    ...(result?.items ?? []).map((item) => item.id),
  ];
  const searching = search.trim().length > 0;
  const loading = open && result?.query !== search && !failed;
  const selected = value ?? (rootLabel ? ROOT : null);
  const triggerText =
    value === null
      ? (rootLabel ?? placeholder ?? t('orgUnitPicker.none'))
      : (valueLabel ?? options.get(value)?.path ?? value);
  const depthOf = (option: OrgUnitOption) =>
    Math.max(0, option.path.split(' / ').length - 1);
  // The units above, without the unit itself: the muted half of a search result's one line.
  const parentPathOf = (option: OrgUnitOption) =>
    option.path.split(' / ').slice(0, -1).join(' / ');

  return (
    <div className={cn('flex min-w-0 items-center gap-1', className)}>
      <Combobox
        items={items}
        filter={null}
        itemToStringLabel={(item: string) =>
          item === ROOT ? (rootLabel ?? '') : (options.get(item)?.path ?? item)
        }
        value={selected}
        disabled={disabled}
        open={open}
        onOpenChange={setOpen}
        onInputValueChange={(next) => setSearch(next)}
        onValueChange={(next: string | null) => {
          if (next === null || next === ROOT) onChange(null);
          else onChange(next, options.get(next));
        }}
      >
        <ComboboxTrigger
          id={id ?? fallbackId}
          aria-label={label}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          render={
            <Button
              variant='outline'
              className='w-full min-w-0 flex-1 justify-between font-normal'
            />
          }
        >
          <span
            className='flex min-w-0 flex-1 items-baseline gap-2 text-left'
            title={
              value !== null && valueHint
                ? `${valueHint} / ${triggerText}`
                : triggerText
            }
          >
            <span
              className={cn(
                'truncate',
                value !== null && valueHint
                  ? 'max-w-[65%] shrink-0'
                  : 'min-w-0',
                value === null && !rootLabel && 'text-muted-foreground',
              )}
            >
              {triggerText}
            </span>
            {value !== null && valueHint ? (
              <span className='min-w-0 truncate text-xs text-muted-foreground'>
                {valueHint}
              </span>
            ) : null}
          </span>
        </ComboboxTrigger>
        {/* About 352px (components.md, owner's review 2026-11-24, rule 1), never wider than the screen. */}
        <ComboboxContent className='max-w-[calc(100vw-2rem)] min-w-(--anchor-width) sm:min-w-[22rem]'>
          <ComboboxInput
            aria-label={t('orgUnitPicker.search')}
            placeholder={t('orgUnitPicker.search')}
            showTrigger={false}
          />
          <ComboboxEmpty>
            {failed
              ? t('orgUnitPicker.failed')
              : loading
                ? t('orgUnitPicker.loading')
                : t('orgUnitPicker.empty')}
          </ComboboxEmpty>
          <ComboboxList className='max-h-80'>
            {(item: string) => {
              if (item === ROOT)
                return (
                  <ComboboxItem key={ROOT} value={ROOT}>
                    <span className='text-muted-foreground'>{rootLabel}</span>
                  </ComboboxItem>
                );
              const option = options.get(item);
              if (!option) return null;
              const above = searching ? parentPathOf(option) : '';
              // One line per unit (rule 1): the name, then in a search the units above it, muted and cut short;
              // the whole path in the tooltip. The tree without a search shows the levels by indent instead.
              return (
                <ComboboxItem key={item} value={item} title={option.path}>
                  <span
                    className='flex w-full min-w-0 items-center gap-2'
                    style={
                      searching
                        ? undefined
                        : { paddingInlineStart: `${depthOf(option) * 14}px` }
                    }
                  >
                    <IconTile
                      icon={Building2Icon}
                      tone={toneOf ? toneOf(item) : unitToneOf(item, parentOf)}
                      size={24}
                    />
                    <span
                      className={cn(
                        'truncate',
                        above ? 'max-w-[65%] shrink-0' : 'min-w-0',
                      )}
                    >
                      {option.title}
                    </span>
                    {above ? (
                      <span className='min-w-0 flex-1 truncate text-xs text-muted-foreground'>
                        {above}
                      </span>
                    ) : null}
                    {!option.effective ? (
                      <span className='ml-auto shrink-0 text-xs text-muted-foreground'>
                        {t('orgUnitPicker.archived')}
                      </span>
                    ) : null}
                  </span>
                </ComboboxItem>
              );
            }}
          </ComboboxList>
          {result && result.total > result.items.length ? (
            <p className='border-t px-3 py-2 text-xs text-muted-foreground'>
              {t('orgUnitPicker.more', {
                shown: result.items.length,
                total: result.total,
              })}
            </p>
          ) : null}
        </ComboboxContent>
      </Combobox>
      {clearable && !rootLabel && value !== null && !disabled ? (
        <Button
          type='button'
          variant='ghost'
          size='icon'
          aria-label={t('orgUnitPicker.clear')}
          title={t('orgUnitPicker.clear')}
          onClick={() => onChange(null)}
        >
          <XIcon />
        </Button>
      ) : null}
    </div>
  );
}
