import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useId, useMemo, useState, type ReactElement } from 'react';

import { XIcon } from 'lucide-react';

import { PersonAvatar } from '#components/person-avatar';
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

import type { OrgPerson } from './model.js';

interface UserOption extends OrgPerson {
  readonly email: string;
}

/** Keystrokes inside this window make one request. */
const SEARCH_DELAY_MS = 250;

/**
 * Picks enabled people by name or email. The list is searched on the server twenty at a time
 * (`GET /api/org/userOptions`), so a company of thousands never loads its whole directory into the page.
 */
export function UserPicker({
  label,
  multiple = false,
  value,
  onChange,
  disabled,
  exclude = [],
  placeholder,
  source = 'org/userOptions',
  purpose,
  unitId,
  clearLabel,
  invalid,
  hiddenNote,
  suggested = [],
  id: givenId,
}: {
  readonly label: string;
  readonly multiple?: boolean;
  /** The chosen people with their names, so the trigger reads before any search. */
  readonly value: readonly OrgPerson[];
  readonly onChange: (people: OrgPerson[]) => void;
  readonly disabled?: boolean;
  /** People who cannot be picked here, such as current members. */
  readonly exclude?: readonly string[];
  readonly placeholder?: string;
  /** The search route: the Organisation page's by default; the Phân quyền page passes its own. */
  readonly source?: string;
  /**
   * With `unitId`, the server leaves out who cannot take this place in that unit (UX review F12): the head for a
   * deputy, the deputies for a head, the members for a member. Only for the Organisation route.
   */
  readonly purpose?: 'head' | 'deputy' | 'member';
  readonly unitId?: string;
  /** A single picker with a value shows a × with this name that clears it (F14: an icon, never a clipped word). */
  readonly clearLabel?: string;
  readonly invalid?: boolean;
  /**
   * A route that answers `meta.hiddenMatches` (people left out because they could not use the choice) shows this muted,
   * unselectable line at the end of the list.
   */
  readonly hiddenNote?: string;
  /** People listed first while nothing is typed (the replacement's "người đang duyệt cùng loại"); a search lists the server's answer. */
  readonly suggested?: readonly OrgPerson[];
  readonly id?: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const fallbackId = useId();
  const id = givenId ?? fallbackId;
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<{
    query: string;
    items: readonly UserOption[];
    hidden: boolean;
  }>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void api
        .request<{
          data: UserOption[];
          meta?: { hiddenMatches?: boolean };
        }>({
          path: source,
          query: {
            ...(search.trim() ? { search: search.trim() } : {}),
            ...(purpose && unitId ? { purpose, unitId } : {}),
          },
          signal: controller.signal,
        })
        .then(
          (response) => {
            setFailed(false);
            setResult({
              query: search,
              items: response.data,
              hidden: response.meta?.hiddenMatches === true,
            });
          },
          () => {
            if (!controller.signal.aborted) setFailed(true);
          },
        );
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, open, search, source, purpose, unitId]);

  const known = useMemo(() => {
    const map = new Map<string, OrgPerson & { email?: string }>();
    for (const person of suggested) map.set(person.id, person);
    for (const person of value) map.set(person.id, person);
    for (const option of result?.items ?? []) map.set(option.id, option);
    return map;
  }, [result, value, suggested]);
  const excluded = new Set(exclude);
  const selected = value.map((person) => person.id);
  const items = [
    ...new Set([
      ...selected,
      ...(search.trim()
        ? []
        : suggested
            .map((person) => person.id)
            .filter((option) => !excluded.has(option))),
      ...(result?.items ?? [])
        .map((option) => option.id)
        .filter((option) => !excluded.has(option)),
    ]),
  ];
  const nameOf = (person: string) => known.get(person)?.name ?? person;
  const summary = value.length
    ? value.map((person) => person.name).join(', ')
    : (placeholder ?? t('org.picker.none'));
  const loading = open && result?.query !== search && !failed;

  const picker = (
    <Combobox
      items={items}
      // The server already filtered by the search.
      filter={null}
      itemToStringLabel={nameOf}
      multiple={multiple}
      value={multiple ? selected : (selected[0] ?? null)}
      disabled={disabled}
      open={open}
      onOpenChange={setOpen}
      onInputValueChange={(next) => setSearch(next)}
      onValueChange={(next) => {
        const ids =
          next === null ? [] : typeof next === 'string' ? [next] : next;
        onChange(ids.map((person) => ({ id: person, name: nameOf(person) })));
      }}
    >
      <ComboboxTrigger
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        render={
          <Button
            variant='outline'
            className='w-full justify-between font-normal'
          />
        }
      >
        <span
          className={
            value.length
              ? 'min-w-0 truncate'
              : 'min-w-0 truncate text-muted-foreground'
          }
          title={summary}
        >
          {summary}
        </span>
      </ComboboxTrigger>
      <ComboboxContent>
        <ComboboxInput
          aria-label={t('org.picker.search')}
          placeholder={t('org.picker.search')}
          showTrigger={false}
        />
        <ComboboxEmpty>
          {failed
            ? t('org.picker.failed')
            : loading
              ? t('org.picker.loading')
              : t('org.picker.empty')}
        </ComboboxEmpty>
        <ComboboxList>
          {(person: string) => {
            const option = known.get(person);
            return (
              <ComboboxItem key={person} value={person}>
                <PersonAvatar
                  id={person}
                  name={option?.name ?? person}
                  size={24}
                  decorative
                />
                <span className='flex min-w-0 flex-col'>
                  <span className='truncate'>{option?.name ?? person}</span>
                  {option?.email ? (
                    <span className='truncate text-xs text-muted-foreground'>
                      {option.email}
                    </span>
                  ) : null}
                </span>
              </ComboboxItem>
            );
          }}
        </ComboboxList>
        {hiddenNote && result?.hidden && !loading ? (
          <p className='px-2 py-2 text-sm text-muted-foreground'>
            {hiddenNote}
          </p>
        ) : null}
      </ComboboxContent>
    </Combobox>
  );
  if (!clearLabel || multiple || !value.length || disabled) return picker;
  return (
    <div className='flex min-w-0 items-center gap-1'>
      <div className='min-w-0 flex-1'>{picker}</div>
      <Button
        type='button'
        variant='ghost'
        size='icon'
        aria-label={clearLabel}
        title={clearLabel}
        onClick={() => onChange([])}
      >
        <XIcon />
      </Button>
    </div>
  );
}
