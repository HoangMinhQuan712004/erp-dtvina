import { useTranslation } from '@nocobase/i18n/client';
import {
  EllipsisVertical,
  ListPlus,
  Package,
  Plus,
  Search,
  Tags,
  Trash2,
  XIcon,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import type { CatalogOption } from '#components/catalog-picker';
import { IconTile } from '#components/icon-tile';
import { FieldError } from '#components/overlay';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { usePageSearch } from '#hooks/use-page-search';
import { matchesSearch } from '#lib/search-text';

import { formatAmount, isBlankLine, type LineDraft } from './form-model.js';
import { LinkPicker } from './link-picker.js';
import { useCatalogLinks } from './links.js';
import { catalogModule } from './modules.js';
import { MoneyInput } from './money-input.js';
import { useCatalogNoun } from './noun.js';
import type { CatalogLinesProps } from './parts.js';
import { PriceItemsDialog } from './price-items-dialog.js';

/** The search box over the lines appears from this many. */
const SEARCH_FROM = 10;

let made = 0;
/** A new line, named on screen only. */
function newLine(item = ''): LineDraft {
  made += 1;
  return { key: `new-line-${made}`, values: { item, price: '' } };
}

type Label = Omit<CatalogOption, 'id'>;
type Part = 'item' | 'price' | 'remove';

/** Columns of the wide table: the line number, the item, the price and the × button. */
const COLUMNS = '@[40rem]/lines:grid-cols-[2.5rem_minmax(0,1fr)_10rem_2.75rem]';
const READ_COLUMNS = '@[40rem]/lines:grid-cols-[2.5rem_minmax(0,1fr)_10rem]';

/**
 * The price lines of a price list (docs/design/catalogs.md, "Bảng dòng giá"): a table typed in like a spreadsheet from
 * 40rem of its own width, one block per line below that. Left without `onChange` it reads only.
 */
export function PriceLinesEditor({
  place,
  line,
  rows,
  onChange,
  problems,
  refs,
}: CatalogLinesProps): ReactElement {
  const { t, i18n } = useTranslation();
  const noun = useCatalogNoun()('item');
  const links = useCatalogLinks(place.module);
  const pageSearch = usePageSearch();
  const rootRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  // The line whose item picker opens as it appears.
  const [opening, setOpening] = useState<string>();
  // The items taken here, which the record's own names do not hold yet.
  const [taken, setTaken] = useState<Readonly<Record<string, Label>>>({});
  const focusRef = useRef<{ key?: string; part: Part | 'add' }>(undefined);

  const labelOf = (id: string): Label | undefined => {
    const held = refs?.item?.[id];
    return held
      ? { code: held.code, name: held.name, active: held.active }
      : taken[id];
  };
  const filled = rows.filter((row) => !isBlankLine(row)).length;
  // Each item's first line: a later line with the same item says which.
  const firstLine = new Map<string, number>();
  rows.forEach((row, index) => {
    const item = row.values.item;
    if (item && !firstLine.has(item)) firstLine.set(item, index);
  });
  const problemAt = (index: number, field: string) =>
    problems[`lines.${line.key}.${index}.${field}`];

  const searching = rows.length >= SEARCH_FROM && query.trim() !== '';
  const shown = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row, index }) => {
      if (!searching) return true;
      const label = labelOf(row.values.item);
      // A line still being filled in, or with a problem, is never hidden.
      return (
        !label ||
        Boolean(problemAt(index, 'item') ?? problemAt(index, 'price')) ||
        matchesSearch(`${label.code} ${label.name}`, query)
      );
    });

  const element = (key: string | undefined, part: Part | 'add') => {
    const scope = key
      ? rootRef.current?.querySelector(`[data-line-key="${key}"]`)
      : rootRef.current;
    const found = scope?.querySelectorAll<HTMLElement>(
      `[data-part="${part}"] :is(button, input), :is(button, input)[data-part="${part}"]`,
    );
    // The × and the ⋯ of a line share their part; the one on screen takes the focus.
    return [...(found ?? [])].find((node) => node.checkVisibility?.() ?? true);
  };
  useEffect(() => {
    const next = focusRef.current;
    if (!next) return;
    focusRef.current = undefined;
    element(next.key, next.part)?.focus();
  });

  const change = (next: readonly LineDraft[]) => onChange?.(next);
  const set = (key: string, field: string, value: string) =>
    change(
      rows.map((row) =>
        row.key === key
          ? { ...row, values: { ...row.values, [field]: value } }
          : row,
      ),
    );
  const addLine = () => {
    const next = newLine();
    setQuery('');
    setOpening(next.key);
    change([...rows, next]);
  };
  const remove = (index: number) => {
    const after = rows[index + 1] ?? rows[index - 1];
    focusRef.current = after
      ? { key: after.key, part: 'remove' }
      : { part: 'add' };
    change(rows.filter((_, at) => at !== index));
  };
  const addMany = (options: readonly CatalogOption[]) => {
    setAdding(false);
    setQuery('');
    setTaken((held) => ({
      ...held,
      ...Object.fromEntries(options.map((option) => [option.id, option])),
    }));
    const added = options.map((option) => newLine(option.id));
    // Lines nothing was typed in would stand between the old lines and the new ones.
    change([...rows.filter((row) => !isBlankLine(row)), ...added]);
    const first = added[0]?.key;
    // After the dialog has handed the focus back to the button that opened it.
    if (first) setTimeout(() => element(first, 'price')?.focus(), 80);
  };

  const onPriceKey = (index: number, event: KeyboardEvent) => {
    if (
      event.key !== 'Enter' ||
      event.ctrlKey ||
      event.metaKey ||
      event.nativeEvent.isComposing
    )
      return;
    event.preventDefault();
    // The form around the table must not take this Enter as "save".
    event.stopPropagation();
    const at = shown.findIndex((entry) => entry.index === index);
    const next = shown[at + (event.shiftKey ? -1 : 1)];
    if (next) element(next.row.key, 'price')?.focus();
    else if (!event.shiftKey) addLine();
  };

  const showLine = (index: number) => {
    setQuery('');
    const key = rows[index]?.key;
    if (!key) return;
    requestAnimationFrame(() => {
      const target = element(key, 'item');
      target?.scrollIntoView?.({ block: 'center' });
      target?.focus();
    });
  };

  const heading = (
    <h3 className='flex items-baseline gap-2 text-[13px] leading-5 font-semibold'>
      {t(line.title)}
      <span
        data-slot='price-line-count'
        className='font-normal text-muted-foreground tabular-nums'
      >
        {filled}
      </span>
    </h3>
  );

  const addButtons = (
    <Button
      type='button'
      variant='outline'
      className='pointer-coarse:min-h-11'
      onClick={() => setAdding(true)}
    >
      <ListPlus aria-hidden />
      {t('catalogs.priceLines.addMany')}
    </Button>
  );

  const body = !rows.length ? (
    <div
      data-slot='price-lines-empty'
      className='flex flex-col items-center gap-2 rounded-lg bg-muted/50 px-4 py-8 text-center'
    >
      <IconTile icon={Tags} tone={catalogModule('sales').tone} size={32} />
      <p className='text-sm font-medium'>
        {t('catalogs.priceLines.emptyTitle')}
      </p>
      {onChange ? (
        <>
          <p className='max-w-sm text-sm text-muted-foreground'>
            {t('catalogs.priceLines.emptyText')}
          </p>
          <div className='mt-1 flex flex-wrap justify-center gap-2'>
            <Button
              type='button'
              variant='outline'
              data-part='add'
              className='pointer-coarse:min-h-11'
              onClick={addLine}
            >
              <Plus aria-hidden />
              {t('catalogs.priceLines.add')}
            </Button>
            {addButtons}
          </div>
        </>
      ) : null}
    </div>
  ) : (
    <>
      <div className='min-w-0 @[40rem]/lines:rounded-lg @[40rem]/lines:border'>
        <div
          aria-hidden
          className={cn(
            'hidden h-[30px] items-center gap-2 rounded-t-lg bg-muted pr-1 text-sm text-muted-foreground @[40rem]/lines:grid',
            onChange ? COLUMNS : cn(READ_COLUMNS, 'pr-3'),
          )}
        >
          <span className='text-center'>#</span>
          <span className={cn(onChange && 'pl-2.5')}>
            {t('catalogs.fields.item')}
          </span>
          <span className={cn('text-right', onChange && 'pr-2.5')}>
            {t('catalogs.priceLines.priceColumn')}
          </span>
        </div>
        <ul className='flex min-w-0 flex-col divide-y'>
          {shown.map(({ row, index }) => {
            const number = index + 1;
            const item = row.values.item ?? '';
            const price = row.values.price ?? '';
            const label = item ? labelOf(item) : undefined;
            const first = item ? firstLine.get(item) : undefined;
            const duplicate =
              first !== undefined && first < index ? first : undefined;
            const itemProblem = problemAt(index, 'item');
            const priceProblem = problemAt(index, 'price');
            const id = `price-line-${row.key}`;
            const numberCell = (
              <span className='text-sm text-muted-foreground tabular-nums @[40rem]/lines:text-center'>
                <span className='@[40rem]/lines:sr-only'>
                  {t('catalogs.priceLines.line', { line: number })}
                </span>
                <span aria-hidden className='hidden @[40rem]/lines:inline'>
                  {number}
                </span>
              </span>
            );
            if (!onChange) {
              const path = item ? links.recordPath('item', item) : undefined;
              const text = label ? label.name : item;
              return (
                <li
                  key={row.key}
                  data-slot='price-line'
                  data-line-key={row.key}
                  className={cn(
                    'grid min-w-0 grid-cols-1 gap-1 py-2 text-sm @[40rem]/lines:min-h-10 @[40rem]/lines:items-center @[40rem]/lines:gap-2 @[40rem]/lines:py-1.5 @[40rem]/lines:pr-3',
                    READ_COLUMNS,
                  )}
                >
                  {numberCell}
                  <span className='flex min-w-0 flex-wrap items-center gap-2 break-words'>
                    {path ? (
                      <RecordLink
                        to={{ pathname: path, search: pageSearch }}
                        className='min-w-0 break-words'
                      >
                        {text}
                      </RecordLink>
                    ) : (
                      text
                    )}
                    {label && !label.active ? (
                      <StatusBadge tone='neutral' size='sm'>
                        {t('catalogs.common.inactive')}
                      </StatusBadge>
                    ) : null}
                  </span>
                  <span className='tabular-nums @[40rem]/lines:text-right'>
                    {formatAmount(price, i18n.language)}
                    <span className='@[40rem]/lines:hidden'>
                      {' '}
                      {t('catalogs.common.currency')}
                    </span>
                  </span>
                </li>
              );
            }
            return (
              <li
                key={row.key}
                data-slot='price-line'
                data-line-key={row.key}
                className={cn(
                  'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 py-2 @[40rem]/lines:py-1 @[40rem]/lines:pr-1',
                  COLUMNS,
                )}
              >
                <div className='flex min-h-11 items-center @[40rem]/lines:min-h-8 @[40rem]/lines:justify-center pointer-coarse:@[40rem]/lines:min-h-11'>
                  {numberCell}
                </div>
                <div
                  data-part='item'
                  className='col-span-2 row-start-2 min-w-0 @[40rem]/lines:col-span-1 @[40rem]/lines:row-start-auto'
                >
                  <LinkPicker
                    target='item'
                    id={`${id}-item`}
                    label={t('catalogs.priceLines.itemOf', { line: number })}
                    noun={noun}
                    source={`documents/priceList/options/${line.key}.item`}
                    value={item || null}
                    selected={item ? labelOf(item) : undefined}
                    onChange={(next, option) => {
                      if (option)
                        setTaken((held) => ({ ...held, [option.id]: option }));
                      set(row.key, 'item', next ?? '');
                    }}
                    unavailable={(other) => {
                      const at = rows.findIndex(
                        (entry) =>
                          entry.key !== row.key && entry.values.item === other,
                      );
                      return at < 0
                        ? undefined
                        : t('catalogs.priceLines.taken', { line: at + 1 });
                    }}
                    icon={Package}
                    tone={catalogModule('stock').tone}
                    invalid={duplicate !== undefined || Boolean(itemProblem)}
                    describedBy={
                      duplicate !== undefined || itemProblem
                        ? `${id}-item-error`
                        : undefined
                    }
                    defaultOpen={opening === row.key}
                    triggerClassName='@[40rem]/lines:border-transparent @[40rem]/lines:bg-transparent @[40rem]/lines:hover:border-input @[40rem]/lines:focus-visible:border-ring @[40rem]/lines:aria-invalid:border-destructive'
                  />
                  {duplicate !== undefined ? (
                    <FieldError id={`${id}-item-error`} className='mt-1'>
                      {t('catalogs.priceLines.duplicate')}{' '}
                      <button
                        type='button'
                        className='cursor-pointer font-medium underline underline-offset-4 pointer-coarse:min-h-11'
                        onClick={() => showLine(duplicate)}
                      >
                        {t('catalogs.priceLines.duplicateLine', {
                          line: duplicate + 1,
                        })}
                      </button>
                      {t('catalogs.priceLines.duplicateEnd')}
                    </FieldError>
                  ) : itemProblem ? (
                    <FieldError id={`${id}-item-error`} className='mt-1'>
                      {itemProblem}
                    </FieldError>
                  ) : null}
                </div>
                <div
                  data-part='price'
                  className='col-span-2 row-start-3 min-w-0 @[40rem]/lines:col-span-1 @[40rem]/lines:row-start-auto'
                >
                  <MoneyInput
                    id={`${id}-price`}
                    label={t('catalogs.priceLines.priceOf', { line: number })}
                    placeholder={t('catalogs.fields.price')}
                    value={price}
                    invalid={Boolean(priceProblem)}
                    describedBy={priceProblem ? `${id}-price-error` : undefined}
                    onChange={(next) => set(row.key, 'price', next)}
                    onKeyDown={(event) => onPriceKey(index, event)}
                    suffixClassName='@[40rem]/lines:hidden'
                  />
                  {priceProblem ? (
                    <FieldError id={`${id}-price-error`} className='mt-1'>
                      {priceProblem}
                    </FieldError>
                  ) : null}
                </div>
                <div className='col-start-2 row-start-1 flex justify-end @[40rem]/lines:col-start-auto @[40rem]/lines:row-start-auto @[40rem]/lines:justify-center'>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon'
                    data-part='remove'
                    className='hidden @[40rem]/lines:inline-flex pointer-coarse:size-11'
                    aria-label={t('catalogs.priceLines.remove', {
                      line: number,
                    })}
                    title={t('catalogs.priceLines.remove', { line: number })}
                    onClick={() => remove(index)}
                  >
                    <XIcon />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          type='button'
                          variant='ghost'
                          size='icon'
                          data-part='remove'
                          className='size-11 @[40rem]/lines:hidden'
                        />
                      }
                      aria-label={t('catalogs.priceLines.menu', {
                        line: number,
                      })}
                    >
                      <EllipsisVertical />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align='end' className='w-44'>
                      <DropdownMenuItem
                        variant='destructive'
                        className='pointer-coarse:min-h-11'
                        onClick={() => remove(index)}
                      >
                        <Trash2 aria-hidden />
                        {t('catalogs.priceLines.removeShort')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </li>
            );
          })}
        </ul>
        {searching && !shown.length ? (
          <p className='px-3 py-4 text-center text-sm break-words text-muted-foreground'>
            {t('catalogs.priceLines.noMatch', { q: query.trim() })}
          </p>
        ) : null}
      </div>
      {onChange ? (
        <Button
          type='button'
          variant='ghost'
          data-part='add'
          className='self-start @max-[40rem]/lines:self-stretch @max-[40rem]/lines:border-border pointer-coarse:min-h-11'
          onClick={addLine}
        >
          <Plus aria-hidden />
          {t('catalogs.priceLines.add')}
        </Button>
      ) : null}
    </>
  );

  return (
    <section
      ref={rootRef}
      data-slot='price-lines'
      aria-label={t(line.title)}
      className='@container/lines flex min-w-0 flex-col gap-3 border-t pt-5'
    >
      <div className='flex min-w-0 flex-wrap items-center justify-between gap-2'>
        {heading}
        {rows.length ? (
          <div className='flex min-w-0 flex-wrap items-center gap-2 @max-[40rem]/lines:w-full'>
            {rows.length >= SEARCH_FROM ? (
              <InputGroup className='w-60 @max-[40rem]/lines:w-full pointer-coarse:h-11'>
                <InputGroupAddon>
                  <Search aria-hidden />
                </InputGroupAddon>
                <InputGroupInput
                  type='search'
                  aria-label={t('catalogs.priceLines.search')}
                  placeholder={t('catalogs.priceLines.search')}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    // Enter in the search box must not save the form around it.
                    if (event.key === 'Enter') event.stopPropagation();
                  }}
                />
              </InputGroup>
            ) : null}
            {onChange ? (
              <div className='flex @max-[40rem]/lines:w-full @max-[40rem]/lines:[&>button]:w-full'>
                {addButtons}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {body}
      {adding ? (
        // Keys typed in the dialog stay in it: the form around the table would take Enter as "save".
        <div
          className='contents'
          onKeyDown={(event) => event.stopPropagation()}
        >
          <PriceItemsDialog
            source={`documents/priceList/options/${line.key}.item`}
            held={new Set(firstLine.keys())}
            onClose={() => setAdding(false)}
            onAdd={addMany}
          />
        </div>
      ) : null}
    </section>
  );
}
