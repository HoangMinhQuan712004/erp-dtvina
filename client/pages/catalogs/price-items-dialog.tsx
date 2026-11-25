import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Package, Search } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import type { CatalogOption } from '#components/catalog-picker';
import {
  FormDialog,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { Spinner } from '#components/ui/spinner';

import { catalogModule } from './modules.js';

/** The options endpoint answers this many at a time. */
const PAGE = 20;
const SEARCH_DELAY_MS = 200;

interface Found {
  readonly query: string;
  readonly attempt: number;
  readonly items?: readonly CatalogOption[];
}

/**
 * "Thêm nhiều mặt hàng…" (docs/design/catalogs.md, "Bảng dòng giá"): tick the items first, price them in the table
 * afterwards. What is ticked stays ticked across searches; an item the table already has cannot be ticked.
 */
export function PriceItemsDialog({
  source,
  held,
  onClose,
  onAdd,
}: {
  /** The options endpoint of the line's item. */
  readonly source: string;
  /** The items the table already has. */
  readonly held: ReadonlySet<string>;
  readonly onClose: () => void;
  readonly onAdd: (items: readonly CatalogOption[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [search, setSearch] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [found, setFound] = useState<Found>();
  const [chosen, setChosen] = useState(
    () =>
      new Map<string, CatalogOption>() as ReadonlyMap<string, CatalogOption>,
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        void api
          .request<{ data: CatalogOption[] }>({
            path: source,
            query: search.trim() ? { search: search.trim() } : {},
            signal: controller.signal,
          })
          .then(
            ({ data }) => setFound({ query: search, attempt, items: data }),
            () => {
              if (!controller.signal.aborted)
                setFound({ query: search, attempt });
            },
          );
      },
      search ? SEARCH_DELAY_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, search, attempt, source]);

  const loading = !found || found.query !== search || found.attempt !== attempt;
  const failed = !loading && !found.items;
  const items = loading ? [] : (found.items ?? []);

  const toggle = (option: CatalogOption, on: boolean) =>
    setChosen((current) => {
      const next = new Map(current);
      if (on) next.set(option.id, option);
      else next.delete(option.id);
      return next;
    });
  const add = () =>
    onAdd(
      [...chosen.values()].sort((a, b) =>
        a.code.localeCompare(b.code, undefined, { numeric: true }),
      ),
    );

  return (
    <FormDialog
      open
      onClose={onClose}
      dirty={chosen.size > 0}
      size='md'
      header={
        <OverlayHeader
          lead={<TileLead icon={Package} tone={catalogModule('sales').tone} />}
          eyebrow={t('catalogs.types.priceList')}
          title={t('catalogs.priceLines.dialogTitle')}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: chosen.size
              ? t('catalogs.priceLines.submit', { count: chosen.size })
              : t('catalogs.priceLines.submitNone'),
            disabled: !chosen.size,
            onClick: add,
          }}
          note={
            chosen.size
              ? t('catalogs.priceLines.chosen', { count: chosen.size })
              : undefined
          }
          cleanText={t('catalogs.priceLines.nothingChosen')}
        />
      }
    >
      <div data-slot='price-items' className='flex min-w-0 flex-col gap-3'>
        <InputGroup className='pointer-coarse:h-11'>
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type='search'
            aria-label={t('catalogs.picker.search')}
            placeholder={t('catalogs.picker.search')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </InputGroup>
        {loading ? (
          <p className='flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground'>
            <Spinner />
            {t('catalogs.picker.searching')}
          </p>
        ) : failed ? (
          <div
            role='alert'
            className='flex flex-wrap items-center justify-center gap-1 py-5 text-sm text-muted-foreground'
          >
            {t('catalogs.picker.failed')}
            <Button
              type='button'
              variant='link'
              className='pointer-coarse:min-h-11'
              onClick={() => setAttempt((count) => count + 1)}
            >
              {t('catalogs.common.retry')}
            </Button>
          </div>
        ) : !items.length ? (
          <p className='py-6 text-center text-sm break-words text-muted-foreground'>
            {search.trim()
              ? t('catalogs.priceLines.noItemMatch', { q: search.trim() })
              : t('catalogs.priceLines.noItems')}
          </p>
        ) : (
          <ul className='flex min-w-0 flex-col divide-y'>
            {items.map((option) => {
              const taken = held.has(option.id);
              const text = `${option.code} ${option.name}`;
              return (
                <li key={option.id}>
                  <label
                    className={cn(
                      'flex min-h-10 min-w-0 cursor-pointer items-center gap-3 px-1 py-1.5 text-sm pointer-coarse:min-h-11',
                      taken ? 'cursor-default' : 'hover:bg-accent',
                    )}
                    title={text}
                  >
                    <Checkbox
                      aria-label={text}
                      className={cn(taken && 'opacity-50')}
                      checked={taken || chosen.has(option.id)}
                      disabled={taken}
                      onCheckedChange={(on) => toggle(option, on === true)}
                    />
                    <span
                      className={cn(
                        'flex min-w-0 flex-1 items-baseline gap-2',
                        taken && 'text-muted-foreground',
                      )}
                    >
                      <span className='shrink-0 text-muted-foreground tabular-nums'>
                        {option.code}
                      </span>
                      <span className='min-w-0 break-words'>{option.name}</span>
                    </span>
                    {taken ? (
                      <span className='shrink-0 text-xs text-muted-foreground'>
                        {t('catalogs.priceLines.held')}
                      </span>
                    ) : null}
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {items.length >= PAGE ? (
          <p className='text-xs text-muted-foreground'>
            {t('catalogs.priceLines.more', { count: PAGE })}
          </p>
        ) : null}
      </div>
    </FormDialog>
  );
}
