import { useTranslation } from '@nocobase/i18n/client';
import { Lock, Warehouse } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { CatalogPicker } from '#components/catalog-picker';
import { DatePicker } from '#components/date-picker';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Switch } from '#components/ui/switch';

import {
  isRefusal,
  numberText,
  useStockWrite,
  type ItemPanel,
} from './data.js';
import { MoneyInput } from '../catalogs/money-input.js';
import { Qty } from './qty.js';
import { useFeatureOff } from '#lib/features';

/**
 * The stock fields of an item, live in the drawer's side column (docs/design/kho-ui.md, mục 8; mock mat-hang.html ?s=k2): the "Kho" group
 * (Quản lý tồn kho, Cách tính giá, Kho mặc định, Đơn giá dự phòng, Ngừng dùng từ) and the "Kế toán" group (Tài khoản kho, read only with
 * where it comes from). The controls are live; a small save bar stands under them after the first change and writes only these fields
 * (`PATCH documents/item/records/:id`), apart from the "Sửa" form of the other fields. Once the item has ledger rows the stock switch and
 * the method are locked for good: the method is chosen once (owner decision 18/12/2026), the screen says so with a padlock.
 * There is no valuation method box any more (owner order 20/12/2026: "chọn lúc đầu rồi thì không chọn sau nữa, và không cần thấy nữa"): every item is valued by the method of the company.
 */
export interface Draft {
  isStockItem: boolean;
  hasBatchNo: boolean;
  hasSerialNo: boolean;
  hasExpiryDate: boolean;
  shelfLifeInDays: string;
  defaultWarehouse: string;
  valuationRate: string;
  endOfLife: string;
}

const draftOf = (panel: ItemPanel): Draft => ({
  isStockItem: panel.isStockItem,
  hasBatchNo: panel.hasBatchNo,
  hasSerialNo: panel.hasSerialNo,
  hasExpiryDate: panel.hasExpiryDate,
  shelfLifeInDays:
    panel.shelfLifeInDays === null ? '' : String(panel.shelfLifeInDays),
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

/** "Lô tiếp theo: LO-0001" and the way to change the pattern: the numbers come from the numbering page, no box of its own. */
function NextNumber({
  label,
  show,
  type,
}: {
  readonly label: string;
  readonly show: boolean;
  readonly type: 'batch' | 'serialNo';
}): ReactElement {
  const { t } = useTranslation();
  return (
    <p className='text-xs leading-snug text-muted-foreground'>
      {show ? `${label}. ` : ''}
      <Link
        to={`/settings/numbering?type=${type}`}
        className='text-primary underline-offset-4 hover:underline'
      >
        {t('k57b.item.changePattern')}
      </Link>
    </p>
  );
}

export function ItemStockFields({
  panel,
  id,
  canEdit,
  edit,
  onEdit,
}: {
  readonly panel: ItemPanel;
  readonly id: string;
  readonly canEdit: boolean;
  /**
   * What is typed in the box. Held by the caller (`useItemStockSummary`, which lives above the page), not here: the page
   * draws the summary in its side column from 48rem and in a fold under the body when narrower, so this component is
   * drawn again when the width crosses that line, and its own state would be lost (qt-mold re-check, item 14).
   */
  readonly edit: Draft | undefined;
  readonly onEdit: (edit: Draft | undefined) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const write = useStockWrite();
  const setEdit = onEdit;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  // The box a refusal belongs to: its sentence stands under it, not at the foot of the group.
  const [problemField, setProblemField] = useState<keyof Draft>();
  const noSerials = useFeatureOff('serialNumbers');
  const noExpiry = useFeatureOff('batchExpiry');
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

  const reset = (): void => {
    setEdit(undefined);
    setProblem(undefined);
    setProblemField(undefined);
  };
  const save = async (): Promise<void> => {
    if (!edit) return;
    setBusy(true);
    setProblem(undefined);
    setProblemField(undefined);
    try {
      const values: Record<string, unknown> = {};
      if (edit.isStockItem !== saved.isStockItem)
        values.isStockItem = edit.isStockItem;
      if (edit.hasBatchNo !== saved.hasBatchNo)
        values.hasBatchNo = edit.hasBatchNo;
      if (edit.hasSerialNo !== saved.hasSerialNo)
        values.hasSerialNo = edit.hasSerialNo;
      if (edit.hasExpiryDate !== saved.hasExpiryDate)
        values.hasExpiryDate = edit.hasExpiryDate;
      if (edit.shelfLifeInDays !== saved.shelfLifeInDays)
        values.shelfLifeInDays =
          edit.shelfLifeInDays === '' ? null : Number(edit.shelfLifeInDays);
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
        { values, mark: 'keep' },
        ['documents/item', 'stock/panel'],
      );
      setEdit(undefined);
    } catch (error) {
      // The stock rules' sentences are kept under `docs.errors` (the catalog form reads them there) and the older ones under
      // `accounting.errors`: both are looked up, so no refusal falls back to the server's English (qt-mold re-check, item 6).
      const reason = isRefusal(error) ? error.reason : undefined;
      const key = reason
        ? [`docs.errors.${reason}`, `accounting.errors.${reason}`].find(
            (name) => t(name, { defaultValue: '' }) !== '',
          )
        : undefined;
      setProblemField(
        reason === 'ACCOUNTING_STOCK_SHELF_LIFE' ? 'shelfLifeInDays' : undefined,
      );
      setProblem(
        key
          ? t(key)
          : isRefusal(error) && error.message
            ? error.message
            : t('stockUi.item.saveFailed'),
      );
    } finally {
      setBusy(false);
    }
  };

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
            <p className='pt-1 text-xs font-medium text-muted-foreground'>
              {t('k57b.item.lotsGroup')}
            </p>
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
              {draft.hasBatchNo ? (
                <NextNumber
                  label={t('k57b.item.nextBatch', { batch: panel.nextBatch })}
                  show={panel.nextBatch !== null}
                  type='batch'
                />
              ) : null}
            </div>
            {noExpiry || !draft.hasBatchNo ? null : (
              <div className='flex flex-col gap-1'>
                <div className='flex items-center justify-between gap-2'>
                  <label
                    htmlFor='item-expiry-switch'
                    className='text-sm text-muted-foreground'
                  >
                    {t('k57b.item.hasExpiryDate')}
                  </label>
                  <Switch
                    id='item-expiry-switch'
                    checked={draft.hasExpiryDate}
                    disabled={!canEdit}
                    onCheckedChange={(next) =>
                      set('hasExpiryDate', next === true)
                    }
                  />
                </div>
                {draft.hasExpiryDate ? (
                  <label className='flex flex-col gap-1 text-sm text-muted-foreground'>
                    {t('k57b.item.shelfLifeInDays')}
                    <Input
                      inputMode='numeric'
                      value={draft.shelfLifeInDays}
                      aria-invalid={problemField === 'shelfLifeInDays' || undefined}
                      disabled={!canEdit}
                      onChange={(event) =>
                        set(
                          'shelfLifeInDays',
                          event.target.value.replace(/\D/gu, ''),
                        )
                      }
                    />
                    {problem && problemField === 'shelfLifeInDays' ? (
                      <span role='alert' className='text-xs text-destructive'>
                        {problem}
                      </span>
                    ) : null}
                  </label>
                ) : null}
              </div>
            )}
            {noSerials ? null : (
              <div className='flex flex-col gap-1'>
                <div className='flex items-center justify-between gap-2'>
                  <label
                    htmlFor='item-serial-switch'
                    className='text-sm text-muted-foreground'
                  >
                    {t('k57b.item.hasSerialNo')}
                  </label>
                  <span className='flex items-center gap-2'>
                    {locked ? (
                      <Lock
                        className='size-3.5 text-muted-foreground'
                        aria-hidden
                      />
                    ) : null}
                    <Switch
                      id='item-serial-switch'
                      checked={draft.hasSerialNo}
                      disabled={!canEdit || locked}
                      onCheckedChange={(next) =>
                        set('hasSerialNo', next === true)
                      }
                    />
                  </span>
                </div>
                {draft.hasSerialNo ? (
                  <NextNumber
                    label={t('k57b.item.nextSerial', {
                      serial: panel.nextSerial,
                    })}
                    show={panel.nextSerial !== null}
                    type='serialNo'
                  />
                ) : null}
              </div>
            )}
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

            {panel.priced === false ? null : (
              <div className='flex flex-col gap-1'>
                <div className='flex items-center justify-between gap-3'>
                  <label
                    htmlFor='item-valuation-rate'
                    className='text-sm text-muted-foreground'
                  >
                    {t('stockUi.item.valuationRate')}
                  </label>
                  {/* An amount like every other: grouped by thousands while read and while typed (owner 2026-12-20: 125000 had no dot). */}
                  <div className='w-36'>
                    <MoneyInput
                      id='item-valuation-rate'
                      value={draft.valuationRate}
                      invalid={false}
                      readOnly={!canEdit}
                      suffixClassName='hidden'
                      onChange={(next) => set('valuationRate', next)}
                    />
                  </div>
                </div>
                <Hint>{t('stockUi.item.valuationRateHint')}</Hint>
              </div>
            )}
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
          {problem && !problemField ? (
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
      ) : problem && !problemField ? (
        <p role='alert' className='text-sm text-destructive'>
          {problem}
        </p>
      ) : null}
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
      {panel.priced === false ? null : (
        <div className='flex items-baseline justify-between gap-3'>
          <dt className='font-semibold'>{t('stockUi.item.figures.value')}</dt>
          <dd className='text-base font-semibold tabular-nums'>
            {numberText(panel.totalValue, language)}
          </dd>
        </div>
      )}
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
      {panel.priced === false ? null : (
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
      )}
    </dl>
  );
}
