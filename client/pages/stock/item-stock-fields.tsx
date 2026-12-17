import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Lock, Warehouse } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { CatalogPicker } from '#components/catalog-picker';
import { DatePicker } from '#components/date-picker';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Switch } from '#components/ui/switch';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import {
  METHOD_KEY,
  METHOD_ORDER,
  SUPPORTED_METHODS,
  isRefusal,
  numberText,
  useStockWrite,
  type ItemPanel,
  type MethodDates,
} from './data.js';
import { Qty } from './qty.js';
import { MethodChangeDialog } from './method-change-dialog.js';
import { useFeatureOff } from '#lib/features';

/**
 * The stock fields of an item, live in the drawer's side column (docs/design/kho-ui.md, mục 8; mock mat-hang.html ?s=k2): the "Kho" group
 * (Quản lý tồn kho, Cách tính giá, Kho mặc định, Đơn giá dự phòng, Ngừng dùng từ) and the "Kế toán" group (Tài khoản kho, read only with
 * where it comes from). The controls are live; a small save bar stands under them after the first change and writes only these fields
 * (`PATCH documents/item/records/:id`), apart from the "Sửa" form of the other fields. Once the item has ledger rows the stock switch and
 * the method are locked and the method changes only from the first day of a fiscal year, through the dialog.
 */
interface Draft {
  isStockItem: boolean;
  hasBatchNo: boolean;
  valuationMethod: string;
  defaultWarehouse: string;
  valuationRate: string;
  endOfLife: string;
}

const draftOf = (panel: ItemPanel): Draft => ({
  isStockItem: panel.isStockItem,
  hasBatchNo: panel.hasBatchNo,
  valuationMethod: panel.valuationMethod ?? '',
  defaultWarehouse: panel.defaultWarehouse ?? '',
  valuationRate:
    panel.valuationRate === null ? '' : String(panel.valuationRate),
  endOfLife: panel.endOfLife ?? '',
});

function Hint({
  children,
}: {
  readonly children: React.ReactNode;
}): ReactElement {
  return (
    <p className='text-xs leading-snug text-muted-foreground'>{children}</p>
  );
}

export function ItemStockFields({
  panel,
  name,
  id,
  canEdit,
}: {
  readonly panel: ItemPanel;
  readonly name: string;
  readonly id: string;
  readonly canEdit: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const write = useStockWrite();
  const mayChange = useCan({
    resource: { type: 'settings', id: 'stock.methodChange' },
    action: 'update',
  }).can;
  const [edit, setEdit] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [changing, setChanging] = useState(false);
  const noAccounting = useFeatureOff('accounting');
  const noSales = useFeatureOff('sales');
  const saved = draftOf(panel);
  const draft = edit ?? saved;
  const set = <K extends keyof Draft>(key: K, value: Draft[K]): void =>
    setEdit({ ...draft, [key]: value });
  const changed =
    edit !== undefined &&
    (Object.keys(saved) as (keyof Draft)[]).some(
      (key) => edit[key] !== saved[key],
    );
  const locked = panel.ledgerRows > 0;
  const dates = useListData<{ data: MethodDates }>(
    'stock/valuation/method-changes',
    {
      active: locked && mayChange,
      scopes: ['stock/method-changes'],
    },
  );
  const firstDay = dates.data?.data.dates[0]?.startDate;
  const pendingChange = dates.data?.data.changes.find(
    (change) =>
      change.scope === 'item' &&
      change.itemCode === id &&
      change.pending === true,
  );
  const cancelPending = async (changeId: string | undefined): Promise<void> => {
    if (!changeId) return;
    try {
      await write(
        'DELETE',
        `stock/valuation/method-changes/${encodeURIComponent(changeId)}`,
        undefined,
        ['stock/method-changes', 'stock/panel'],
      );
      dates.reload();
    } catch {
      setProblem(t('stockUi.change.cancelFailed'));
    }
  };

  // Book Rate is settled against the books, Retail against a selling price: neither is offered while its part is off (an
  // item that already has it keeps it).
  const listed = (method: (typeof METHOD_ORDER)[number]): boolean =>
    SUPPORTED_METHODS.includes(method) &&
    !(noAccounting && method === 'Book Rate') &&
    !(noSales && method === 'Retail');
  const offered = METHOD_ORDER.filter(
    (method) =>
      listed(method) &&
      (method !== 'Specific Identification' || draft.hasBatchNo) &&
      panel.allowedMethods.includes(method),
  );
  const missing = METHOD_ORDER.filter(
    (method) => listed(method) && !panel.allowedMethods.includes(method),
  );
  const methodName = (value: string): string =>
    t(`stockUi.methods.${METHOD_KEY[value] ?? value}.label`);
  const describe = (value: string): string =>
    t(`stockUi.methods.${METHOD_KEY[value] ?? value}.description`);
  const options: { value: string; label: string; description: string }[] = [
    ...(draft.valuationMethod === ''
      ? [
          {
            value: '',
            label: t('stockUi.item.followsCompany', {
              method: methodName(panel.effectiveMethod),
            }),
            description: t('stockUi.item.followsCompanyHint'),
          },
        ]
      : []),
    ...offered.map((value) => ({
      value,
      label: methodName(value),
      description: describe(value),
    })),
  ];
  // A choice made before the item had ledger rows may be one the regime no longer lists; it stays in the list so it reads as chosen.
  if (
    draft.valuationMethod &&
    !(offered as readonly string[]).includes(draft.valuationMethod)
  )
    options.push({
      value: draft.valuationMethod,
      label: methodName(draft.valuationMethod),
      description: describe(draft.valuationMethod),
    });

  const reset = (): void => {
    setEdit(undefined);
    setProblem(undefined);
  };
  const save = async (): Promise<void> => {
    if (!edit) return;
    setBusy(true);
    setProblem(undefined);
    try {
      const values: Record<string, unknown> = {};
      if (edit.isStockItem !== saved.isStockItem)
        values.isStockItem = edit.isStockItem;
      if (edit.hasBatchNo !== saved.hasBatchNo)
        values.hasBatchNo = edit.hasBatchNo;
      if (edit.valuationMethod !== saved.valuationMethod)
        values.valuationMethod = edit.valuationMethod || null;
      if (edit.defaultWarehouse !== saved.defaultWarehouse)
        values.defaultWarehouse = edit.defaultWarehouse || null;
      if (edit.valuationRate !== saved.valuationRate)
        values.valuationRate =
          edit.valuationRate === ''
            ? null
            : Number(edit.valuationRate.replace(',', '.'));
      if (edit.endOfLife !== saved.endOfLife)
        values.endOfLife = edit.endOfLife || null;
      await write(
        'PATCH',
        `documents/item/records/${encodeURIComponent(id)}`,
        { values },
        ['documents/item', 'stock/panel'],
      );
      setEdit(undefined);
    } catch (error) {
      setProblem(
        isRefusal(error) &&
          error.reason &&
          t(`accounting.errors.${error.reason}`, { defaultValue: '' })
          ? t(`accounting.errors.${error.reason}`)
          : isRefusal(error) && error.message
            ? error.message
            : t('stockUi.item.saveFailed'),
      );
    } finally {
      setBusy(false);
    }
  };

  const frameworkName = t(
    `stockUi.item.frameworks.${panel.company.framework}`,
    { defaultValue: panel.company.framework },
  );
  const kindName = t(`stockUi.item.kinds.${panel.kind}`);

  return (
    <div className='flex flex-col gap-3'>
      <div className='flex flex-col gap-3'>
        <div className='flex flex-col gap-1'>
          <div className='flex items-center justify-between gap-2'>
            <label
              htmlFor='item-stock-switch'
              className='text-sm text-muted-foreground'
            >
              {t('stockUi.item.isStockItem')}
            </label>
            <span className='flex items-center gap-2'>
              {locked ? (
                <Lock className='size-3.5 text-muted-foreground' aria-hidden />
              ) : null}
              <Switch
                id='item-stock-switch'
                checked={draft.isStockItem}
                disabled={!canEdit || locked}
                onCheckedChange={(next) => set('isStockItem', next === true)}
              />
            </span>
          </div>
          {locked ? (
            <Hint>
              {t('stockUi.item.lockedStock', {
                count: panel.ledgerRows,
                formatted: numberText(panel.ledgerRows, language),
              })}
            </Hint>
          ) : null}
        </div>

        {draft.isStockItem ? (
          <>
            <div className='flex flex-col gap-1'>
              <div className='flex items-center justify-between gap-2'>
                <label
                  htmlFor='item-batch-switch'
                  className='text-sm text-muted-foreground'
                >
                  {t('stockUi.item.hasBatchNo')}
                </label>
                <span className='flex items-center gap-2'>
                  {locked ? (
                    <Lock
                      className='size-3.5 text-muted-foreground'
                      aria-hidden
                    />
                  ) : null}
                  <Switch
                    id='item-batch-switch'
                    checked={draft.hasBatchNo}
                    disabled={!canEdit || locked}
                    onCheckedChange={(next) => set('hasBatchNo', next === true)}
                  />
                </span>
              </div>
              <Hint>{t('stockUi.item.hasBatchNoHint')}</Hint>
            </div>
            <div className='flex flex-col gap-1'>
              <span
                className='text-sm text-muted-foreground'
                id='item-method-label'
              >
                {t('stockUi.item.valuationMethod')}
              </span>
              {locked ? (
                <div className='flex items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm'>
                  <Lock
                    className='size-3.5 text-muted-foreground'
                    aria-hidden
                  />
                  {methodName(panel.effectiveMethod)}
                </div>
              ) : (
                <Select
                  value={draft.valuationMethod}
                  onValueChange={(next) => set('valuationMethod', String(next))}
                  items={options}
                  disabled={!canEdit}
                >
                  <SelectTrigger
                    aria-labelledby='item-method-label'
                    className='w-full'
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {options.map((option) => (
                      <SelectItem
                        key={option.value || 'default'}
                        value={option.value}
                      >
                        <span className='flex min-w-0 flex-col whitespace-normal'>
                          <span>{option.label}</span>
                          <span className='text-xs text-muted-foreground'>
                            {option.description}
                          </span>
                        </span>
                      </SelectItem>
                    ))}
                    {missing.length > 0 ? (
                      <p className='border-t px-3 py-2 text-xs text-muted-foreground'>
                        {t('stockUi.item.methodWhy', {
                          framework: frameworkName,
                          kind: kindName,
                        })}
                      </p>
                    ) : null}
                  </SelectContent>
                </Select>
              )}
              {pendingChange ? (
                <p
                  data-slot='method-pending'
                  className='flex flex-wrap items-center gap-x-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs'
                >
                  <span className='font-medium'>
                    {t('stockUi.change.pendingLine', {
                      method: methodName(pendingChange.toMethod),
                      day: dayText(pendingChange.effectiveDate),
                    })}
                  </span>
                  {mayChange ? (
                    <Button
                      variant='link'
                      className='h-6 p-0 text-xs'
                      onClick={() => void cancelPending(pendingChange.id)}
                    >
                      {t('stockUi.change.cancelPending')}
                    </Button>
                  ) : null}
                </p>
              ) : null}
              {locked ? (
                <Hint>
                  {t('stockUi.item.lockedMethod')}{' '}
                  {mayChange && firstDay ? (
                    <Button
                      variant='link'
                      className='h-6 p-0 text-xs'
                      onClick={() => setChanging(true)}
                    >
                      {t('stockUi.change.link', { day: dayText(firstDay) })}
                    </Button>
                  ) : null}
                </Hint>
              ) : missing.length > 0 ? (
                <Hint>
                  {t('stockUi.item.methodWhy', {
                    framework: frameworkName,
                    kind: kindName,
                  })}
                </Hint>
              ) : null}
            </div>

            {/* Where this shows, the form beside it leaves the box out (`useItemSideFields`): one box per field. */}
            {panel.isStockItem ? (
              <div className='flex flex-col gap-1'>
                <span
                  className='text-sm text-muted-foreground'
                  id='item-warehouse-label'
                >
                  {t('stockUi.item.defaultWarehouse')}
                </span>
                <CatalogPicker
                  id='item-default-warehouse'
                  label={t('stockUi.item.defaultWarehouse')}
                  noun={t('stockUi.settings.warehouseNoun')}
                  source='documents/item/options/defaultWarehouse'
                  value={draft.defaultWarehouse || null}
                  icon={Warehouse}
                  tone='teal'
                  clearable
                  disabled={!canEdit}
                  onChange={(next) => set('defaultWarehouse', next ?? '')}
                />
              </div>
            ) : null}

            <div className='flex flex-col gap-1'>
              <div className='flex items-center justify-between gap-3'>
                <label
                  htmlFor='item-valuation-rate'
                  className='text-sm text-muted-foreground'
                >
                  {t('stockUi.item.valuationRate')}
                </label>
                <Input
                  id='item-valuation-rate'
                  inputMode='decimal'
                  className='w-36 text-right tabular-nums'
                  value={draft.valuationRate}
                  disabled={!canEdit}
                  onChange={(event) => set('valuationRate', event.target.value)}
                />
              </div>
              <Hint>{t('stockUi.item.valuationRateHint')}</Hint>
            </div>
          </>
        ) : null}

        <div className='flex items-center justify-between gap-3'>
          <span className='text-sm text-muted-foreground'>
            {t('stockUi.item.endOfLife')}
          </span>
          <div className='w-40'>
            <DatePicker
              id='item-end-of-life'
              label={t('stockUi.item.endOfLife')}
              placeholder={t('stockUi.item.endOfLifeNone')}
              value={draft.endOfLife}
              clearable
              disabled={!canEdit}
              onChange={(next) => set('endOfLife', next)}
            />
          </div>
        </div>
      </div>

      {changed ? (
        <div className='flex flex-col gap-2 rounded-lg border bg-muted/40 p-3'>
          {problem ? (
            <p role='alert' className='text-sm text-destructive'>
              {problem}
            </p>
          ) : null}
          <div className='flex items-center justify-end gap-2'>
            <Button variant='ghost' onClick={reset} disabled={busy}>
              {t('stockUi.item.undo')}
            </Button>
            <Button onClick={() => void save()} disabled={busy}>
              {t('stockUi.item.save')}
            </Button>
          </div>
        </div>
      ) : problem ? (
        <p role='alert' className='text-sm text-destructive'>
          {problem}
        </p>
      ) : null}

      <MethodChangeDialog
        open={changing}
        onClose={() => setChanging(false)}
        onDone={() => dates.reload()}
        scope='item'
        subject={name}
        itemCode={id}
        fromValue={panel.effectiveMethod}
        choices={offered.filter((value) => value !== panel.effectiveMethod)}
        dates={dates.data?.data}
        stock={{
          qty: panel.totalQty,
          value: numberText(panel.totalValue, language),
          qtyText:
            `${numberText(panel.totalQty, language, 3)} ${panel.uomName ?? ''}`.trim(),
        }}
      />
    </div>
  );
}

/** "Kế toán": the stock account that applies to the item and where it comes from (read only; it is set on the item group, warehouse or company). */
export function ItemAccountBlock({
  panel,
}: {
  readonly panel: ItemPanel;
}): ReactElement {
  const { t } = useTranslation();
  const account = panel.stockAccount;
  return (
    <div className='flex flex-col gap-2'>
      <span className='text-sm text-muted-foreground'>
        {t('stockUi.item.stockAccount')}
      </span>
      <div className='flex items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm'>
        <Lock className='size-3.5 text-muted-foreground' aria-hidden />
        {account
          ? [account.number, account.name].filter(Boolean).join(' ')
          : t('stockUi.unset')}
      </div>
      <Hint>
        {account
          ? t(`stockUi.item.accountSource.${account.source}`)
          : t('stockUi.item.accountNone')}
      </Hint>
    </div>
  );
}

/** "Tồn kho": the value, the quantity and the average rate over every warehouse. */
export function ItemFigures({
  panel,
}: {
  readonly panel: ItemPanel;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  return (
    <dl className='flex flex-col gap-1 text-sm'>
      <div className='flex items-baseline justify-between gap-3'>
        <dt className='font-semibold'>{t('stockUi.item.figures.value')}</dt>
        <dd className='text-base font-semibold tabular-nums'>
          {numberText(panel.totalValue, language)}
        </dd>
      </div>
      <div className='flex items-baseline justify-between gap-3'>
        <dt className='text-muted-foreground'>
          {t('stockUi.item.columns.qty')}
        </dt>
        <dd className='tabular-nums'>
          <Qty
            value={panel.totalQty}
            unit={panel.uomName}
            language={language}
          />
        </dd>
      </div>
      <div className='flex items-baseline justify-between gap-3'>
        <dt className='text-muted-foreground'>
          {t('stockUi.item.columns.rate')}
        </dt>
        <dd className='tabular-nums'>
          {panel.totalQty > 0
            ? numberText(panel.totalValue / panel.totalQty, language)
            : t('stockUi.item.figures.none')}
        </dd>
      </div>
    </dl>
  );
}
