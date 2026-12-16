import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Info, Percent, Plus, Search, Trash2 } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import {
  FormDialog,
  FormField,
  FormSection,
  OverlayFooter,
  OverlayHeader,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';
import { foldSearchText } from '#lib/search-text';

import { useCatalogRows } from './catalog-rows.js';
import {
  isRefusal,
  numberText,
  useStockWrite,
  type RetailMargin,
} from './data.js';
import { useFeatureOff } from '#lib/features';

/**
 * Tỷ lệ lợi nhuận biên (docs/design/kho-ui.md, mục 6; mock thiet-lap.html ?s=ban-le): the margin the retail method takes off the selling
 * price, per warehouse and item group from a day. The law says nothing on how to find the rate, so the box explains what the software
 * does; the example card is read from the data by the very rules a posting uses (`GET stock/valuation/retail-margins/example`).
 * A row's rate and note edit in place; the warehouse, group, price list and day are fixed once written (delete and add again).
 */
const SCOPES = ['stock/retail-margins'] as const;
const ALL = '__all';
const STANDARD = '__standard';

interface Example {
  readonly itemCode: string;
  readonly itemName: string | null;
  readonly warehouse: string;
  readonly warehouseName: string | null;
  readonly day: string;
  readonly marginId: string;
  readonly marginPercent: number;
  readonly price: number;
  readonly priceSource: 'priceList' | 'standardPrice';
  readonly priceListName: string | null;
  readonly rate: number;
}

interface Draft {
  warehouse: string;
  itemGroup: string;
  percent: string;
  priceList: string;
  day: string;
  note: string;
}
const EMPTY: Draft = {
  warehouse: '',
  itemGroup: ALL,
  percent: '',
  priceList: STANDARD,
  day: '',
  note: '',
};

export function RetailMarginsPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const write = useStockWrite();
  const rightTo = (
    action: 'create' | 'update' | 'delete',
  ): { resource: { type: 'settings'; id: string }; action: string } => ({
    resource: { type: 'settings', id: 'stock.retailMargins' },
    action,
  });
  const mayCreate = useCan(rightTo('create')).can;
  const mayUpdate = useCan(rightTo('update')).can;
  const mayDelete = useCan(rightTo('delete')).can;
  const margins = useListData<{ data: readonly RetailMargin[] }>(
    'stock/valuation/retail-margins',
    { scopes: [...SCOPES] },
  );
  const example = useListData<{
    data: { retailItems: number; example?: Example };
  }>('stock/valuation/retail-margins/example', { scopes: [...SCOPES] });
  const warehouses = useCatalogRows('warehouse');
  const groups = useCatalogRows('itemGroup');
  // Nhóm hàng off: a new margin stands for every group; the column stays only while a saved row still names one.
  const noGroups = useFeatureOff('itemGroup');
  const showGroup =
    !noGroups || (margins.data?.data ?? []).some((row) => row.itemGroup);
  const lists = useCatalogRows('priceList');
  const retailItems = example.data?.data.retailItems ?? 0;

  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    const all = [...(margins.data?.data ?? [])];
    all.sort(
      (a, b) =>
        warehouses
          .name(a.warehouse)
          .localeCompare(warehouses.name(b.warehouse)) ||
        a.itemGroup.localeCompare(b.itemGroup) ||
        a.effectiveFrom.localeCompare(b.effectiveFrom),
    );
    const words = foldSearchText(search).split(/\s+/u).filter(Boolean);
    if (words.length === 0) return all;
    return all.filter((row) => {
      const text = foldSearchText(
        `${warehouses.name(row.warehouse)} ${row.itemGroup ? groups.name(row.itemGroup) : t('stockUi.margins.allGroups')}`,
      );
      return words.every((word) => text.includes(word));
    });
  }, [margins.data, search, warehouses, groups, t]);

  const failure = (error: unknown): string =>
    isRefusal(error) &&
    error.reason &&
    t(`accounting.errors.${error.reason}`, { defaultValue: '' })
      ? t(`accounting.errors.${error.reason}`)
      : t('stockUi.margins.failed');
  const percentValue = Number(draft.percent.replace(',', '.'));
  const valid =
    draft.warehouse !== '' &&
    draft.day !== '' &&
    draft.percent !== '' &&
    percentValue >= 0 &&
    percentValue < 100;
  const add = async (): Promise<void> => {
    if (!valid) return;
    setBusy(true);
    setProblem(undefined);
    try {
      await write(
        'POST',
        'stock/valuation/retail-margins',
        {
          warehouse: draft.warehouse,
          itemGroup: draft.itemGroup === ALL ? null : draft.itemGroup,
          marginPercent: percentValue,
          priceList: draft.priceList === STANDARD ? null : draft.priceList,
          effectiveFrom: draft.day,
          note: draft.note.trim() || null,
        },
        [...SCOPES],
      );
      setDraft(EMPTY);
      setAdding(false);
    } catch (error) {
      setProblem(failure(error));
    } finally {
      setBusy(false);
    }
  };
  const patch = async (
    row: RetailMargin,
    body: Record<string, unknown>,
  ): Promise<void> => {
    setProblem(undefined);
    try {
      await write('PATCH', `stock/valuation/retail-margins/${row.id}`, body, [
        ...SCOPES,
      ]);
    } catch (error) {
      setProblem(failure(error));
      margins.reload();
    }
  };
  const remove = async (row: RetailMargin): Promise<void> => {
    setProblem(undefined);
    try {
      await write(
        'DELETE',
        `stock/valuation/retail-margins/${row.id}`,
        undefined,
        [...SCOPES],
      );
    } catch (error) {
      setProblem(failure(error));
    }
  };

  const warehouseLabel = (id: string): ReactElement => (
    <span className='flex flex-col'>
      <span className='font-medium'>{warehouses.name(id)}</span>
      {warehouses.byId.get(id)?.isGroup === true ? (
        <span className='text-xs text-muted-foreground'>
          {t('stockUi.margins.groupWarehouse')}
        </span>
      ) : null}
    </span>
  );
  const groupText = (id: string): ReactElement =>
    id ? (
      <span>{groups.name(id)}</span>
    ) : (
      <span className='text-muted-foreground'>
        {t('stockUi.margins.allGroups')}
      </span>
    );
  const listText = (id: string | null): ReactElement =>
    id ? (
      <span>{lists.name(id)}</span>
    ) : (
      <span className='text-muted-foreground'>
        {t('stockUi.margins.standardPrice')}
      </span>
    );

  const pick = (
    id: string,
    label: string,
    value: string,
    options: readonly { readonly value: string; readonly label: string }[],
    onChange: (next: string) => void,
    placeholder?: string,
  ): ReactElement => (
    <Select
      value={value || null}
      onValueChange={(next) => onChange(String(next))}
      items={options as { value: string; label: string }[]}
    >
      <SelectTrigger id={id} aria-label={label} className='w-full'>
        <SelectValue placeholder={placeholder ?? label} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  const warehouseOptions = warehouses.rows.map((row) => ({
    value: row.id,
    label: warehouses.name(row.id),
  }));
  const groupOptions = [
    { value: ALL, label: t('stockUi.margins.allGroups') },
    ...groups.rows.map((row) => ({
      value: row.id,
      label: groups.name(row.id),
    })),
  ];
  const listOptions = [
    { value: STANDARD, label: t('stockUi.margins.standardPrice') },
    ...lists.rows
      .filter((row) => row.selling === true)
      .map((row) => ({ value: row.id, label: lists.name(row.id) })),
  ];

  const sample = example.data?.data.example;
  const sampleNumber = sample
    ? rows.findIndex((row) => row.id === sample.marginId) + 1
    : 0;

  return (
    <PageContainer>
      <PageHeader
        icon={Percent}
        tone='amber'
        title={t('stockUi.margins.title')}
        description={t('stockUi.margins.description', { count: retailItems })}
      />
      <div className='flex gap-3 rounded-xl border p-4 text-sm'>
        <Info className='mt-0.5 size-4 shrink-0 text-primary' aria-hidden />
        <p>
          {t('stockUi.margins.formula')}{' '}
          <strong className='font-semibold'>
            {t('stockUi.margins.lawLead')}
          </strong>{' '}
          {t('stockUi.margins.rule')}
        </p>
      </div>

      <div className='relative max-w-sm'>
        <Search
          className='pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground'
          aria-hidden
        />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t('stockUi.margins.search')}
          aria-label={t('stockUi.margins.search')}
          className='pl-9'
        />
      </div>

      {problem ? (
        <p role='alert' className='text-sm text-destructive'>
          {problem}
        </p>
      ) : null}

      <div className='hidden rounded-xl border xl:block'>
        <Table
          data-column-lines
          className='[&_tbody_tr]:h-8! [&_td]:py-0! [&_th]:h-[30px] [&_th]:leading-4! pointer-coarse:[&_tbody_tr]:h-11! pointer-coarse:[&_th]:h-11'
        >
          <TableHeader>
            <TableRow>
              <TableHead>{t('stockUi.margins.columns.warehouse')}</TableHead>
              {showGroup ? (
                <TableHead>{t('stockUi.margins.columns.group')}</TableHead>
              ) : null}
              <TableHead className='w-24 text-right'>
                {t('stockUi.margins.columns.percent')}
              </TableHead>
              <TableHead>{t('stockUi.margins.columns.priceList')}</TableHead>
              <TableHead>{t('stockUi.margins.columns.from')}</TableHead>
              <TableHead>{t('stockUi.margins.columns.note')}</TableHead>
              <TableHead className='w-10' />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>{warehouseLabel(row.warehouse)}</TableCell>
                {showGroup ? (
                  <TableCell>{groupText(row.itemGroup)}</TableCell>
                ) : null}
                <TableCell className='text-right'>
                  <div className='flex items-center justify-end gap-1'>
                    <Input
                      defaultValue={numberText(row.marginPercent, language, 2)}
                      aria-label={t('stockUi.margins.columns.percent')}
                      inputMode='decimal'
                      disabled={!mayUpdate}
                      className='h-8 w-16 border-transparent bg-transparent px-2 text-right tabular-nums shadow-none hover:border-input focus:border-input'
                      onBlur={(event) => {
                        const next = Number(
                          event.target.value.replace(',', '.'),
                        );
                        if (
                          !Number.isFinite(next) ||
                          next < 0 ||
                          next >= 100 ||
                          next === row.marginPercent
                        ) {
                          event.target.value = numberText(
                            row.marginPercent,
                            language,
                            2,
                          );
                          return;
                        }
                        void patch(row, { marginPercent: next });
                      }}
                    />
                    <span className='text-muted-foreground'>%</span>
                  </div>
                </TableCell>
                <TableCell>{listText(row.priceList)}</TableCell>
                <TableCell className='tabular-nums'>
                  {dayText(row.effectiveFrom)}
                </TableCell>
                <TableCell>
                  <Input
                    defaultValue={row.note ?? ''}
                    aria-label={t('stockUi.margins.columns.note')}
                    disabled={!mayUpdate}
                    className='-mx-2 h-8 w-[calc(100%+1rem)] max-w-none border-transparent bg-transparent px-2 shadow-none hover:border-input focus:border-input'
                    onBlur={(event) => {
                      const next = event.target.value.trim();
                      if (next === (row.note ?? '')) return;
                      void patch(row, { note: next || null });
                    }}
                  />
                </TableCell>
                <TableCell>
                  {mayDelete ? (
                    <Button
                      variant='ghost'
                      size='icon'
                      className='size-8'
                      aria-label={t('stockUi.margins.delete')}
                      onClick={() => void remove(row)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
            {mayCreate ? (
              <TableRow className='hover:bg-transparent'>
                <TableCell>
                  {pick(
                    'margin-warehouse',
                    t('stockUi.margins.pickWarehouse'),
                    draft.warehouse,
                    warehouseOptions,
                    (next) => setDraft((old) => ({ ...old, warehouse: next })),
                  )}
                </TableCell>
                {noGroups ? (
                  showGroup ? (
                    <TableCell />
                  ) : null
                ) : (
                  <TableCell>
                    {pick(
                      'margin-group',
                      t('stockUi.margins.columns.group'),
                      draft.itemGroup,
                      groupOptions,
                      (next) =>
                        setDraft((old) => ({ ...old, itemGroup: next })),
                    )}
                  </TableCell>
                )}
                <TableCell>
                  <div className='flex items-center gap-1'>
                    <Input
                      value={draft.percent}
                      onChange={(event) =>
                        setDraft((old) => ({
                          ...old,
                          percent: event.target.value,
                        }))
                      }
                      inputMode='decimal'
                      aria-label={t('stockUi.margins.columns.percent')}
                      className='text-right tabular-nums'
                    />
                    <span className='text-muted-foreground'>%</span>
                  </div>
                </TableCell>
                <TableCell>
                  {pick(
                    'margin-list',
                    t('stockUi.margins.columns.priceList'),
                    draft.priceList,
                    listOptions,
                    (next) => setDraft((old) => ({ ...old, priceList: next })),
                  )}
                </TableCell>
                <TableCell>
                  <DatePicker
                    id='margin-day'
                    label={t('stockUi.margins.columns.from')}
                    value={draft.day}
                    onChange={(next) =>
                      setDraft((old) => ({ ...old, day: next }))
                    }
                  />
                </TableCell>
                <TableCell>
                  <Input
                    value={draft.note}
                    onChange={(event) =>
                      setDraft((old) => ({ ...old, note: event.target.value }))
                    }
                    placeholder={t('stockUi.margins.columns.note')}
                    aria-label={t('stockUi.margins.columns.note')}
                  />
                </TableCell>
                <TableCell />
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        {mayCreate ? (
          <div className='flex items-center gap-4 border-t px-4 py-3'>
            <Button
              variant='ghost'
              className='text-primary'
              disabled={busy}
              onClick={() =>
                valid ? void add() : setProblem(t('stockUi.margins.fill'))
              }
            >
              <Plus aria-hidden />
              {t('stockUi.margins.add')}
            </Button>
            <span className='text-xs text-muted-foreground'>
              {t('stockUi.margins.range')}
            </span>
          </div>
        ) : null}
      </div>

      <div className='flex flex-col gap-3 xl:hidden'>
        {rows.map((row) => (
          <div
            key={row.id}
            className='flex flex-col gap-1 rounded-xl border p-3 text-sm'
          >
            <div className='flex items-baseline justify-between gap-3'>
              {warehouseLabel(row.warehouse)}
              <strong className='tabular-nums'>
                {numberText(row.marginPercent, language, 2)}%
              </strong>
            </div>
            <div className='flex items-baseline justify-between gap-3 text-muted-foreground'>
              {showGroup ? groupText(row.itemGroup) : <span />}
              <span>
                {t('stockUi.margins.fromDay', {
                  day: dayText(row.effectiveFrom),
                })}
              </span>
            </div>
            <div className='flex items-center justify-between gap-3 text-xs text-muted-foreground'>
              {listText(row.priceList)}
              {mayDelete ? (
                <Button
                  variant='ghost'
                  size='icon'
                  aria-label={t('stockUi.margins.delete')}
                  onClick={() => void remove(row)}
                >
                  <Trash2 aria-hidden />
                </Button>
              ) : null}
            </div>
            {row.note ? (
              <p className='text-xs text-muted-foreground'>{row.note}</p>
            ) : null}
          </div>
        ))}
        {mayCreate ? (
          <Button
            variant='outline'
            className='pointer-coarse:h-11'
            onClick={() => setAdding(true)}
          >
            <Plus aria-hidden />
            {t('stockUi.margins.add')}
          </Button>
        ) : null}
      </div>

      {sample ? (
        <section className='flex flex-col gap-2 rounded-xl border p-4 text-sm sm:p-5'>
          <h2 className='font-semibold'>
            {t('stockUi.margins.example.title')}
          </h2>
          <div className='flex flex-wrap items-baseline justify-between gap-x-6 text-muted-foreground'>
            <span>
              {t('stockUi.margins.example.line', {
                item: sample.itemName ?? sample.itemCode,
                warehouse: sample.warehouseName ?? sample.warehouse,
                day: dayText(sample.day),
              })}
            </span>
            <span className='text-foreground'>
              {sampleNumber > 0
                ? t('stockUi.margins.example.row', {
                    number: sampleNumber,
                    percent: numberText(sample.marginPercent, language, 2),
                  })
                : t('stockUi.margins.example.percent', {
                    percent: numberText(sample.marginPercent, language, 2),
                  })}
            </span>
          </div>
          <div className='flex justify-between gap-6 text-muted-foreground'>
            <span>
              {sample.priceListName
                ? t('stockUi.margins.example.priceInList', {
                    list: sample.priceListName,
                  })
                : t('stockUi.margins.example.priceStandard')}
            </span>
            <span className='tabular-nums text-foreground'>
              {numberText(sample.price, language)}
            </span>
          </div>
          <div className='flex justify-between gap-6 text-base font-semibold'>
            <span>{t('stockUi.margins.example.rate')}</span>
            <span className='tabular-nums'>
              {numberText(sample.rate, language, 2)}
            </span>
          </div>
        </section>
      ) : null}

      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        size='md'
        busy={busy}
        header={
          <OverlayHeader
            eyebrow={t('stockUi.margins.title')}
            title={t('stockUi.margins.add')}
          />
        }
        footer={
          <OverlayFooter
            primary={{
              label: t('stockUi.margins.add'),
              onClick: () => void add(),
              disabled: !valid,
              busy,
            }}
            cancelLabel={t('actions.cancel')}
            onCancel={() => setAdding(false)}
          />
        }
      >
        <FormSection columns={1}>
          <FormField
            label={t('stockUi.margins.columns.warehouse')}
            id='margin-m-warehouse'
            required
          >
            {pick(
              'margin-m-warehouse',
              t('stockUi.margins.pickWarehouse'),
              draft.warehouse,
              warehouseOptions,
              (next) => setDraft((old) => ({ ...old, warehouse: next })),
            )}
          </FormField>
          {noGroups ? null : (
            <FormField
              label={t('stockUi.margins.columns.group')}
              id='margin-m-group'
            >
              {pick(
                'margin-m-group',
                t('stockUi.margins.columns.group'),
                draft.itemGroup,
                groupOptions,
                (next) => setDraft((old) => ({ ...old, itemGroup: next })),
              )}
            </FormField>
          )}
          <FormField
            label={t('stockUi.margins.columns.percent')}
            id='margin-m-percent'
            required
          >
            <Input
              id='margin-m-percent'
              value={draft.percent}
              inputMode='decimal'
              onChange={(event) =>
                setDraft((old) => ({ ...old, percent: event.target.value }))
              }
            />
          </FormField>
          <FormField
            label={t('stockUi.margins.columns.priceList')}
            id='margin-m-list'
          >
            {pick(
              'margin-m-list',
              t('stockUi.margins.columns.priceList'),
              draft.priceList,
              listOptions,
              (next) => setDraft((old) => ({ ...old, priceList: next })),
            )}
          </FormField>
          <FormField
            label={t('stockUi.margins.columns.from')}
            id='margin-m-day'
            required
          >
            <DatePicker
              id='margin-m-day'
              label={t('stockUi.margins.columns.from')}
              value={draft.day}
              onChange={(next) => setDraft((old) => ({ ...old, day: next }))}
            />
          </FormField>
          <FormField
            label={t('stockUi.margins.columns.note')}
            id='margin-m-note'
          >
            <Input
              id='margin-m-note'
              value={draft.note}
              onChange={(event) =>
                setDraft((old) => ({ ...old, note: event.target.value }))
              }
            />
          </FormField>
          {problem ? (
            <p role='alert' className='text-sm text-destructive'>
              {problem}
            </p>
          ) : null}
        </FormSection>
      </FormDialog>
    </PageContainer>
  );
}

export default RetailMarginsPage;
