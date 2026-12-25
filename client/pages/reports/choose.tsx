/** One filter box of a report: "all of them", or one picked from a list with a search when the list is long. */
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { Check, ChevronDown } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '#components/ui/popover';

import { fold } from './model.js';

export interface Option {
  readonly id: string;
  readonly name: string;
}

export function Choose({
  value,
  options,
  all,
  prefix,
  onChange,
}: {
  readonly value: string;
  readonly options: readonly Option[];
  /** The words of "nothing picked"; without them one option is always picked (the grouping). */
  readonly all?: string;
  readonly prefix?: string;
  readonly onChange: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const list = all === undefined ? options : [{ id: '', name: all }, ...options];
  const shown = list.filter((option) => !search || fold(option.name).includes(fold(search))).slice(0, 200);
  const current = list.find((option) => option.id === value)?.name ?? all ?? '';
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setSearch('');
      }}
    >
      {/* Plain until it narrows the table: blue is kept for a filter that is on. */}
      <PopoverTrigger
        render={
          <Button
            variant='outline'
            className={cn('max-w-64 shrink-0 justify-between gap-2 font-normal pointer-coarse:min-h-11', !(value && all !== undefined) && 'report-plain')}
          />
        }
      >
        {prefix ? <span className='shrink-0 text-12 text-muted-foreground'>{prefix}</span> : null}
        <span className={cn('min-w-0 truncate', value && all !== undefined && 'font-medium text-primary')}>{current}</span>
        <ChevronDown aria-hidden className='size-4 shrink-0 opacity-60' />
      </PopoverTrigger>
      <PopoverContent align='start' className='w-64 gap-1'>
        {list.length > 8 ? (
          <Input autoFocus value={search} aria-label={t('reportsUi.menu.search')} placeholder={t('reportsUi.menu.search')} onChange={(event) => setSearch(event.target.value)} />
        ) : null}
        <ul className='max-h-72 overflow-y-auto'>
          {shown.map((option) => (
            <li key={option.id}>
              <button
                type='button'
                className='flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-muted pointer-coarse:min-h-11'
                onClick={() => {
                  onChange(option.id);
                  setOpen(false);
                }}
              >
                <span className='min-w-0 flex-1 truncate'>{option.name}</span>
                {option.id === value ? <Check aria-hidden className='size-4 shrink-0' /> : null}
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
