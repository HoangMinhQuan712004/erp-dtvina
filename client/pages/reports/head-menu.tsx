/** The menu of one column heading: sort, filter by this column, pin, hide (mock hd-ban-loc.png). */
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Check, ChevronDown, EyeOff, Filter, Pin, PinOff } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import type { DataTableColumnActions } from '#components/data-table';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { DatePicker } from '#components/date-picker';
import { Input } from '#components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '#components/ui/popover';

import { fold, type Column, type ColumnFilter, type Line } from './model.js';

const NUMBERS = new Set(['number', 'money', 'percent', 'change', 'days']);

/** A figure as a person types it: "10.000.000" and "2,5" in Vietnamese, "10,000,000" elsewhere. */
const parseFigure = (text: string, language: string): number | undefined => {
  const plain = language.startsWith('vi') ? text.replace(/[.\s]/g, '').replace(',', '.') : text.replace(/[,\s]/g, '');
  const value = Number(plain);
  return plain === '' || !Number.isFinite(value) ? undefined : value;
};

export interface HeadMenuProps {
  readonly column: Column;
  readonly title: string;
  readonly rows: readonly Line[];
  readonly words: (line: Line) => string;
  readonly sort: { id: string; desc: boolean } | undefined;
  readonly filter: ColumnFilter | undefined;
  readonly onSort: (desc: boolean) => void;
  readonly onFilter: (filter: ColumnFilter | undefined) => void;
  readonly actions: DataTableColumnActions | undefined;
}

export function HeadMenu(props: HeadMenuProps): ReactElement {
  const [open, setOpen] = useState(false);
  const { column, title, filter, sort } = props;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-slot='report-head'
        data-filtered={filter ? '' : undefined}
        data-sorted={sort?.id === column.id ? '' : undefined}
        className={cn(
          'flex w-full min-w-max items-center justify-between gap-1 rounded-sm text-left',
          NUMBERS.has(column.kind) && 'text-right',
          (filter || open) && 'text-primary',
        )}
      >
        <span className='min-w-0 whitespace-nowrap'>{title}</span>
        {filter ? <Filter aria-hidden className='size-3.5 shrink-0 fill-current' /> : <ChevronDown aria-hidden className='size-3.5 shrink-0 opacity-60' />}
      </PopoverTrigger>
      {/* The menu is a portal, but React still hands its presses to the heading, which would start a column drag. */}
      <PopoverContent align='end' className='w-64 gap-1' onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
        {open ? <Menu {...props} close={() => setOpen(false)} /> : null}
      </PopoverContent>
    </Popover>
  );
}

const ITEM = 'flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-muted pointer-coarse:min-h-11';

function Menu({ column, title, rows, words, sort, filter, onSort, onFilter, actions, close }: HeadMenuProps & { close: () => void }): ReactElement {
  const { t, i18n } = useTranslation();
  const numeric = NUMBERS.has(column.kind);
  const day = column.kind === 'date';
  const percent = column.kind === 'percent' || column.kind === 'change';
  const shown = (value: number | undefined) =>
    value === undefined ? '' : new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(percent ? value * 100 : value);
  const range = filter && !('words' in filter) ? filter : undefined;
  const [from, setFrom] = useState(() => (day ? String(range?.from ?? '') : shown(range?.from as number | undefined)));
  const [to, setTo] = useState(() => (day ? String(range?.to ?? '') : shown(range?.to as number | undefined)));
  const [search, setSearch] = useState(filter && 'words' in filter ? filter.words : '');
  const [chosen, setChosen] = useState<readonly string[]>(filter && 'words' in filter ? (filter.chosen ?? []) : []);
  const choices = new Map<string, string>();
  if (!numeric && !day)
    for (const line of rows) {
      const value = String(line.v[column.id] ?? '');
      if (value) choices.set(value, words(line) || value);
    }
  const listed = [...choices].filter(([, label]) => fold(label).includes(fold(search))).sort((a, b) => a[1].localeCompare(b[1], 'vi'));

  const apply = () => {
    if (day) onFilter(from || to ? { day: true, from: from || undefined, to: to || undefined } : undefined);
    else if (numeric) {
      const read = (text: string) => {
        const value = parseFigure(text, i18n.language);
        return value === undefined ? undefined : percent ? value / 100 : value;
      };
      const low = read(from);
      const high = read(to);
      onFilter(low === undefined && high === undefined ? undefined : { from: low, to: high });
    } else onFilter(search.trim() || chosen.length ? { words: search.trim(), chosen } : undefined);
    close();
  };
  const sortItem = (desc: boolean, Icon: typeof Pin) => {
    const on = sort?.id === column.id && sort.desc === desc;
    const key = day ? (desc ? 'newest' : 'oldest') : numeric ? (desc ? 'largest' : 'smallest') : desc ? 'za' : 'az';
    return (
      <button
        type='button'
        className={cn(ITEM, on && 'bg-primary/10 text-primary')}
        onClick={() => {
          onSort(desc);
          close();
        }}
      >
        <Icon aria-hidden className='size-4' />
        <span className='flex-1'>{t(`reportsUi.menu.${key}`)}</span>
        {on ? <Check aria-hidden className='size-4' /> : null}
      </button>
    );
  };
  const pinned = actions?.isPinned(column.id) ?? false;
  return (
    <form
      className='flex flex-col gap-1 text-sm font-normal normal-case text-foreground'
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      {sortItem(true, ArrowDownWideNarrow)}
      {sortItem(false, ArrowUpNarrowWide)}
      <div className='my-1 border-t' />
      <p className='px-2 text-12 text-muted-foreground'>{t('reportsUi.menu.only', { name: title.toLocaleLowerCase(i18n.language) })}</p>
      {day ? (
        <div className='flex flex-col gap-2 px-2'>
          <DatePicker value={from} onChange={setFrom} label={t('reportsUi.menu.from')} />
          <DatePicker value={to} onChange={setTo} label={t('reportsUi.menu.to')} />
        </div>
      ) : numeric ? (
        <div className='grid grid-cols-2 gap-2 px-2'>
          {(
            [
              ['from', from, setFrom],
              ['to', to, setTo],
            ] as const
          ).map(([name, value, set]) => (
            <label key={name} className='flex flex-col gap-1 text-12 text-muted-foreground'>
              {t(`reportsUi.menu.${name}`)}
              <Input inputMode='decimal' value={value} placeholder={t('reportsUi.menu.noLimit')} onChange={(event) => set(event.target.value)} />
            </label>
          ))}
        </div>
      ) : (
        <div className='flex flex-col gap-1 px-2'>
          <Input value={search} aria-label={t('reportsUi.menu.search')} placeholder={t('reportsUi.menu.search')} onChange={(event) => setSearch(event.target.value)} />
          <ul className='max-h-48 overflow-y-auto'>
            {listed.slice(0, 100).map(([value, label]) => (
              <li key={value}>
                <label className='flex min-h-8 items-center gap-2 pointer-coarse:min-h-11'>
                  <Checkbox
                    checked={chosen.includes(value)}
                    onCheckedChange={(checked) => setChosen(checked ? [...chosen, value] : chosen.filter((v) => v !== value))}
                  />
                  <span className='min-w-0 truncate'>{label}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
      {actions ? (
        <>
          <div className='my-1 border-t' />
          <button
            type='button'
            className={ITEM}
            onClick={() => {
              actions.togglePin(column.id);
              close();
            }}
          >
            {pinned ? <PinOff aria-hidden className='size-4' /> : <Pin aria-hidden className='size-4' />}
            {t(pinned ? 'reportsUi.menu.unpin' : 'reportsUi.menu.pin')}
          </button>
          <button
            type='button'
            className={ITEM}
            onClick={() => {
              actions.hideColumn(column.id);
              close();
            }}
          >
            <EyeOff aria-hidden className='size-4' />
            {t('reportsUi.menu.hide')}
          </button>
        </>
      ) : null}
      <div className='my-1 border-t' />
      <div className='flex justify-end gap-2'>
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => {
            onFilter(undefined);
            close();
          }}
        >
          {t('reportsUi.menu.clear')}
        </Button>
        <Button type='submit' size='sm'>
          {t('reportsUi.menu.apply')}
        </Button>
      </div>
    </form>
  );
}
