import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FileText } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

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
import { dayText } from '#lib/day-text';

import { useRecordTexts } from '../deferred/use-record-texts.js';

const SEARCH_DELAY_MS = 250;

interface Found {
  readonly id: string;
  readonly number: string;
  readonly day: string;
}

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/**
 * Picks one approved document of a type by its number (the purchase invoice of a repair row: asset_repair.js `get_purchase_invoice`).
 * The search runs on the type's list (`GET /api/documents/<type>/records`), twenty at a time; the chosen record reads as its number,
 * never its id.
 */
export function RecordPicker({
  id,
  type,
  label,
  placeholder,
  emptyText,
  searchLabel,
  value,
  invalid,
  disabled,
  onPick,
}: {
  readonly id: string;
  readonly type: string;
  readonly label: string;
  readonly placeholder: string;
  readonly emptyText: string;
  readonly searchLabel: string;
  readonly value: string;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  readonly onPick: (picked: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<{
    query: string;
    items: readonly Found[];
  }>();
  const [failed, setFailed] = useState(false);
  const wanted = useMemo(
    () => (value ? [{ type, id: value }] : []),
    [type, value],
  );
  const number = useRecordTexts(wanted).get(`${type}:${value}`) ?? '';

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void api
        .request<{ data: { items: readonly Record<string, unknown>[] } }>({
          path: `documents/${type}/records`,
          query: {
            filter: JSON.stringify([
              { field: 'status', op: 'eq', value: 'approved' },
            ]),
            limit: '20',
            sort: '-postingDate',
            ...(search.trim() ? { q: search.trim() } : {}),
          },
          signal: controller.signal,
        })
        .then(
          ({ data }) => {
            setFailed(false);
            setResult({
              query: search,
              items: data.items.map((row) => ({
                id: text(row.id),
                number: text(row.number),
                day: text(row.postingDate),
              })),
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
  }, [api, open, search, type]);

  const known = useMemo(
    () => new Map((result?.items ?? []).map((item) => [item.id, item])),
    [result],
  );
  const items = [
    ...new Set([
      ...(value ? [value] : []),
      ...(result?.items ?? []).map((item) => item.id),
    ]),
  ];
  const nameOf = (record: string): string =>
    known.get(record)?.number || (record === value ? number : '');
  const loading = open && result?.query !== search && !failed;

  return (
    <Combobox
      items={items}
      filter={null}
      itemToStringLabel={nameOf}
      value={value || null}
      disabled={disabled}
      open={open}
      onOpenChange={setOpen}
      onInputValueChange={(next) => setSearch(next)}
      onValueChange={(next) => {
        if (typeof next === 'string') onPick(next);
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
            className='w-full justify-between font-normal pointer-coarse:min-h-11'
          />
        }
      >
        <span
          className={
            value
              ? 'min-w-0 truncate'
              : 'min-w-0 truncate text-muted-foreground'
          }
        >
          {value ? number : placeholder}
        </span>
      </ComboboxTrigger>
      <ComboboxContent>
        <ComboboxInput
          aria-label={searchLabel}
          placeholder={searchLabel}
          showTrigger={false}
        />
        <ComboboxEmpty>
          {failed
            ? t('org.picker.failed')
            : loading
              ? t('org.picker.loading')
              : emptyText}
        </ComboboxEmpty>
        <ComboboxList>
          {(record: string) => {
            const option = known.get(record);
            return (
              <ComboboxItem key={record} value={record}>
                <FileText
                  aria-hidden
                  className='size-4 text-muted-foreground'
                />
                <span className='flex min-w-0 flex-col'>
                  <span className='truncate'>{option?.number ?? number}</span>
                  {option?.day ? (
                    <span className='truncate text-xs text-muted-foreground'>
                      {dayText(option.day)}
                    </span>
                  ) : null}
                </span>
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
