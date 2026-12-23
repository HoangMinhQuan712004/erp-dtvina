import { useCan } from '@nocobase/app-plugin-authorization/client';
import { VariantSiblings } from './variants/siblings.js';
import { useTranslation } from '@nocobase/i18n/client';
import { Plus, Warehouse } from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { DatePicker } from '#components/date-picker';
import { EmptyState } from '#components/empty-state';
import type { RecordPageContextValue } from '#components/record-page/context';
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
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useListData } from '#hooks/use-list-data';
import { companyToday } from '#lib/company-day';
import { dayText } from '#lib/day-text';

import { Qty } from './qty.js';
import {
  isRefusal,
  monthText,
  numberText,
  useStockWrite,
  type ItemPanel,
  type Layer,
  type StandardCost,
} from './data.js';
import { useItemPanel } from './item-panel.js';
import { COUNT_PATH, ENTRY_PATH } from './voucher-config.js';

/**
 * The "Tồn kho" tab of an item (docs/design/kho-ui.md, mục 8; mock mat-hang.html ?s=k2 and ?s=book, not the K5 `ton`): the balance per
 * warehouse with its last movement, under it the layers still in stock for the FIFO method, or the book price / standard cost table and
 * the factors of the closed months for those methods. Each part is drawn only for the method it belongs to.
 */
function voucherLink(row: {
  lastVoucherType: string | null;
  lastVoucherNo: string | null;
}): string | undefined {
  if (!row.lastVoucherNo) return undefined;
  if (row.lastVoucherType === 'stockEntry')
    return `${ENTRY_PATH}/${row.lastVoucherNo}`;
  if (row.lastVoucherType === 'stockCount')
    return `${COUNT_PATH}/${row.lastVoucherNo}`;
  return undefined;
}

function Heading({
  title,
  note,
  action,
}: {
  readonly title: string;
  readonly note?: string;
  readonly action?: ReactNode;
}): ReactElement {
  return (
    <div className='flex flex-wrap items-center justify-between gap-2'>
      <h2 className='flex items-baseline gap-2 text-sm font-semibold'>
        {title}
        {note ? (
          <span className='font-normal text-muted-foreground'>{note}</span>
        ) : null}
      </h2>
      {action}
    </div>
  );
}

function Balances({ panel }: { readonly panel: ItemPanel }): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  // A person without the group "Giá và chi phí" of the item sees the quantities only: no value or rate column, no ô trống.
  const priced = panel.priced !== false;
  if (panel.balances.length === 0)
    return (
      <EmptyState
        icon={Warehouse}
        tone='teal'
        title={t('stockUi.item.noBalance')}
      />
    );
  return (
    <section className='flex flex-col gap-3'>
      <Heading
        title={t('stockUi.item.balances')}
        note={t('stockUi.item.warehouses', { count: panel.balances.length })}
      />
      <div className='hidden rounded-xl border md:block'>
        <Table data-column-lines>
          <TableHeader>
            <TableRow>
              <TableHead>{t('stockUi.item.columns.warehouse')}</TableHead>
              <TableHead className='text-right'>
                {t('stockUi.item.columns.qty')}
              </TableHead>
              {priced ? (
                <>
                  <TableHead className='text-right'>
                    {t('stockUi.item.columns.value')}
                  </TableHead>
                  <TableHead className='text-right'>
                    {t('stockUi.item.columns.rate')}
                  </TableHead>
                </>
              ) : null}
              <TableHead className='min-[769px]:max-[1279px]:hidden'>
                {t('stockUi.item.columns.last')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {panel.balances.map((row) => {
              const link = voucherLink(row);
              return (
                <TableRow key={row.warehouse}>
                  <TableCell>
                    <span className='flex items-center gap-2'>
                      <Warehouse
                        className='size-4 text-muted-foreground'
                        aria-hidden
                      />
                      {row.warehouseName ?? row.warehouse}
                    </span>
                  </TableCell>
                  <TableCell className='text-right tabular-nums'>
                    <Qty
                      value={row.qty}
                      unit={panel.uomName}
                      language={language}
                    />
                  </TableCell>
                  {priced ? (
                    <>
                      <TableCell className='text-right tabular-nums'>
                        {numberText(row.value, language)}
                      </TableCell>
                      <TableCell className='text-right tabular-nums'>
                        {numberText(row.rate, language)}
                      </TableCell>
                    </>
                  ) : null}
                  <TableCell className='min-[769px]:max-[1279px]:hidden'>
                    {row.lastVoucherNumber ? (
                      <div className='flex flex-col'>
                        {link ? (
                          <Link
                            to={link}
                            className='font-medium text-primary hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
                          >
                            {row.lastVoucherNumber}
                          </Link>
                        ) : (
                          <span>{row.lastVoucherNumber}</span>
                        )}
                        {row.lastDate ? (
                          <span className='text-xs text-muted-foreground'>
                            {dayText(row.lastDate)}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell className='font-semibold'>
                {t('stockUi.item.total')}
              </TableCell>
              <TableCell className='text-right font-semibold tabular-nums'>
                <Qty
                  value={panel.totalQty}
                  unit={panel.uomName}
                  language={language}
                />
              </TableCell>
              {priced ? (
                <>
                  <TableCell className='text-right font-semibold tabular-nums'>
                    {numberText(panel.totalValue, language)}
                  </TableCell>
                  <TableCell className='text-right font-semibold tabular-nums'>
                    {panel.totalQty > 0
                      ? numberText(panel.totalValue / panel.totalQty, language)
                      : ''}
                  </TableCell>
                </>
              ) : null}
              <TableCell className='min-[769px]:max-[1279px]:hidden' />
            </TableRow>
          </TableFooter>
        </Table>
      </div>
      <ul className='flex flex-col gap-2 md:hidden'>
        {panel.balances.map((row) => {
          const link = voucherLink(row);
          return (
            <li
              key={row.warehouse}
              className='flex flex-col gap-1 rounded-xl border p-3 text-sm'
            >
              <div className='flex justify-between gap-3 font-medium'>
                <span>{row.warehouseName ?? row.warehouse}</span>
                {priced ? (
                  <span className='tabular-nums'>
                    {numberText(row.value, language)}
                  </span>
                ) : null}
              </div>
              <div className='flex justify-between gap-3 text-muted-foreground'>
                <span className='tabular-nums'>
                  <Qty
                    value={row.qty}
                    unit={panel.uomName}
                    language={language}
                  />
                  {priced
                    ? ` ${t('stockUi.item.atRate', {
                        rate: numberText(row.rate, language),
                      })}`
                    : null}
                </span>
                {row.lastVoucherNumber ? (
                  link ? (
                    <Link to={link} className='text-primary pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'>
                      {row.lastVoucherNumber}
                    </Link>
                  ) : (
                    <span>{row.lastVoucherNumber}</span>
                  )
                ) : null}
              </div>
            </li>
          );
        })}
        <li className='flex justify-between gap-3 rounded-xl border p-3 text-sm font-semibold'>
          <span>{t('stockUi.item.total')}</span>
          <span className='tabular-nums'>
            <Qty
              value={panel.totalQty}
              unit={panel.uomName}
              language={language}
            />
            {priced ? ` ${numberText(panel.totalValue, language)}` : null}
          </span>
        </li>
      </ul>
    </section>
  );
}

export function Layers({
  panel,
  id,
}: {
  readonly panel: ItemPanel;
  readonly id: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const houses = panel.balances.filter((row) => row.qty > 0);
  const [picked, setPicked] = useState<string>();
  const warehouse = picked ?? houses[0]?.warehouse ?? '';
  const layers = useListData<{ data: readonly Layer[] }>(
    `stock/items/${encodeURIComponent(id)}/layers?warehouse=${encodeURIComponent(warehouse)}`,
    { active: warehouse !== '', scopes: ['stock/panel'] },
  );
  const rows = layers.data?.data ?? [];
  if (houses.length === 0) return null;
  const qty = rows.reduce((sum, row) => sum + row.qty, 0);
  const value = rows.reduce((sum, row) => sum + row.value, 0);
  const items = houses.map((row) => ({
    value: row.warehouse,
    label: row.warehouseName ?? row.warehouse,
  }));
  return (
    <section className='flex flex-col gap-3'>
      <Heading
        title={t('stockUi.item.layers')}
        note={items.find((item) => item.value === warehouse)?.label}
        action={
          houses.length > 1 ? (
            <Select
              value={warehouse}
              onValueChange={(next) => setPicked(String(next))}
              items={items}
            >
              <SelectTrigger
                aria-label={t('stockUi.item.columns.warehouse')}
                className='w-56'
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : undefined
        }
      />
      <div className='rounded-xl border'>
        <Table data-column-lines>
          <TableHeader>
            <TableRow>
              <TableHead>{t('stockUi.item.columns.layerDate')}</TableHead>
              <TableHead>{t('stockUi.item.columns.voucher')}</TableHead>
              <TableHead className='text-right'>
                {t('stockUi.item.columns.left')}
              </TableHead>
              <TableHead className='text-right'>
                {t('stockUi.item.columns.layerRate')}
              </TableHead>
              <TableHead className='text-right min-[769px]:max-[1279px]:hidden'>
                {t('stockUi.item.columns.value')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow
                key={`${row.voucherType}-${row.voucherNo}-${row.date}-${row.qty}-${row.rate}`}
                data-state={index === 0 ? 'selected' : undefined}
              >
                <TableCell className='tabular-nums'>
                  {dayText(row.date)}
                </TableCell>
                <TableCell>
                  <div className='flex flex-col'>
                    <Link
                      to={`${row.voucherType === 'stockCount' ? COUNT_PATH : ENTRY_PATH}/${row.voucherNo}`}
                      className='font-medium text-primary hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
                    >
                      {row.voucherNumber ?? row.voucherNo}
                    </Link>
                    {index === 0 ? (
                      <span className='text-xs text-muted-foreground'>
                        {t('stockUi.item.layerFirst')}
                      </span>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className='text-right tabular-nums'>
                  <Qty
                    value={row.qty}
                    unit={panel.uomName}
                    language={language}
                  />
                </TableCell>
                <TableCell className='text-right tabular-nums'>
                  {numberText(row.rate, language)}
                </TableCell>
                <TableCell className='text-right tabular-nums min-[769px]:max-[1279px]:hidden'>
                  {numberText(row.value, language)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell className='font-semibold'>
                {t('stockUi.item.total')}
              </TableCell>
              <TableCell />
              <TableCell className='text-right font-semibold tabular-nums'>
                <Qty value={qty} unit={panel.uomName} language={language} />
              </TableCell>
              <TableCell />
              <TableCell className='text-right font-semibold tabular-nums min-[769px]:max-[1279px]:hidden'>
                {numberText(value, language)}
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>
      <p className='text-xs text-muted-foreground'>
        {t('stockUi.item.layersNote')}
      </p>
    </section>
  );
}

export function Rates({
  panel,
  id,
  kind,
  canEdit,
}: {
  readonly panel: ItemPanel;
  readonly id: string;
  readonly kind: 'standard' | 'book';
  readonly canEdit: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const write = useStockWrite();
  const mayCreate =
    useCan({
      resource: { type: 'settings', id: 'stock.standardCosts' },
      action: 'create',
    }).can && canEdit;
  const costs = useListData<{ data: readonly StandardCost[] }>(
    `stock/valuation/standard-costs?itemCode=${encodeURIComponent(id)}&kind=${kind}`,
    { scopes: ['stock/standard-costs'] },
  );
  const rows = useMemo(
    () =>
      [...(costs.data?.data ?? [])].sort((a, b) =>
        a.effectiveDate.localeCompare(b.effectiveDate),
      ),
    [costs.data],
  );
  const [today] = useState(() => companyToday());
  const current = [...rows].reverse().find((row) => row.effectiveDate <= today);
  const [day, setDay] = useState('');
  const [rate, setRate] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const month = monthText(today.slice(0, 7)).split('/')[0].replace(/^0/u, '');
  const add = async (): Promise<void> => {
    const value = Number(rate.replace(',', '.'));
    if (!day || !(value > 0)) {
      setProblem(t('stockUi.item.rates.fill'));
      return;
    }
    setBusy(true);
    setProblem(undefined);
    try {
      await write(
        'POST',
        'stock/valuation/standard-costs',
        {
          itemCode: id,
          kind,
          rate: value,
          effectiveDate: day,
          note: note.trim() || null,
        },
        ['stock/standard-costs', 'stock/panel'],
      );
      setDay('');
      setRate('');
      setNote('');
    } catch (error) {
      setProblem(
        isRefusal(error) &&
          error.reason &&
          t(`accounting.errors.${error.reason}`, { defaultValue: '' })
          ? t(`accounting.errors.${error.reason}`)
          : t('stockUi.item.rates.failed'),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className='flex flex-col gap-3'>
      <Heading
        title={t(`stockUi.item.rates.${kind}.title`)}
        note={t('stockUi.item.rates.levels', { count: rows.length })}
      />
      <div className='rounded-xl border'>
        <Table data-column-lines>
          <TableHeader>
            <TableRow>
              <TableHead>{t('stockUi.item.rates.from')}</TableHead>
              <TableHead className='text-right'>
                {t(`stockUi.item.rates.${kind}.rate`)}
              </TableHead>
              <TableHead>{t('stockUi.item.rates.note')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={row.id}
                data-state={current?.id === row.id ? 'selected' : undefined}
              >
                <TableCell className='tabular-nums'>
                  {dayText(row.effectiveDate)}
                </TableCell>
                <TableCell className='text-right tabular-nums'>
                  {numberText(row.rate, language, 2)}
                </TableCell>
                <TableCell>
                  <div className='flex flex-col'>
                    <span>{row.note}</span>
                    {current?.id === row.id ? (
                      <span className='text-xs text-muted-foreground'>
                        {t('stockUi.item.rates.current', { month })}
                      </span>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {mayCreate ? (
              <TableRow className='hover:bg-transparent'>
                <TableCell>
                  <DatePicker
                    id='item-rate-day'
                    label={t('stockUi.item.rates.pickDay')}
                    value={day}
                    onChange={setDay}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    value={rate}
                    inputMode='decimal'
                    placeholder={t(`stockUi.item.rates.${kind}.placeholder`)}
                    aria-label={t(`stockUi.item.rates.${kind}.rate`)}
                    className='text-right tabular-nums'
                    onChange={(event) => setRate(event.target.value)}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    value={note}
                    placeholder={t('stockUi.item.rates.note')}
                    aria-label={t('stockUi.item.rates.note')}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        {mayCreate ? (
          <div className='flex flex-wrap items-center gap-4 border-t px-4 py-3'>
            <Button
              variant='ghost'
              className='text-primary'
              disabled={busy}
              onClick={() => void add()}
            >
              <Plus aria-hidden />
              {t(`stockUi.item.rates.${kind}.add`)}
            </Button>
            <span className='text-xs text-muted-foreground'>
              {t('stockUi.item.rates.rule')}
            </span>
          </div>
        ) : null}
      </div>
      {problem ? (
        <p role='alert' className='text-sm text-destructive'>
          {problem}
        </p>
      ) : null}
      {panel.factors.length > 0 ? (
        <div className='flex flex-col gap-1'>
          <h3 className='text-xs text-muted-foreground'>
            {t('stockUi.item.rates.factors')}
          </h3>
          <ul className='flex flex-col'>
            {panel.factors.map((row) => (
              <li
                key={row.period}
                className='flex justify-between gap-4 py-1.5 text-sm'
              >
                <span className='text-muted-foreground'>
                  {t('stockUi.period.monthName', {
                    month: monthText(row.period),
                  })}
                </span>
                <span className='tabular-nums'>
                  {numberText(row.factor, language, 4)}
                </span>
              </li>
            ))}
          </ul>
          <p className='text-xs text-muted-foreground'>
            {t('stockUi.item.rates.factorsNote')}
          </p>
        </div>
      ) : null}
    </section>
  );
}

export function ItemStockTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const id = String(page.bundle.record.id);
  const read = useItemPanel(id);
  const panel = read.data?.data;
  if (!panel) return null;
  const method = panel.effectiveMethod;
  const parentId =
    typeof page.bundle.record.variantOf === 'string'
      ? page.bundle.record.variantOf
      : '';
  return (
    <div className='flex flex-col gap-6 p-4 sm:p-6'>
      <Balances panel={panel} />
      <VariantSiblings id={id} parentId={parentId} />
      {panel.priced === false ? null : method === 'FIFO' ? (
        <Layers panel={panel} id={id} />
      ) : null}
      {panel.priced === false ? null : method === 'Book Rate' ? (
        <Rates panel={panel} id={id} kind='book' canEdit={page.editable} />
      ) : null}
      {panel.priced === false ? null : method === 'Standard Cost' ? (
        <Rates panel={panel} id={id} kind='standard' canEdit={page.editable} />
      ) : null}
    </div>
  );
}
