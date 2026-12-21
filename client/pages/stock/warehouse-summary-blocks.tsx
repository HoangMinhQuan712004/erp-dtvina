import { useTranslation } from '@nocobase/i18n/client';
import { Lock } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { useCatalogRows } from './catalog-rows.js';
import { numberText, useStockWrite, type WarehousePanel } from './data.js';

const NONE = '__none__';

function Hint({ children }: { readonly children: ReactNode }): ReactElement {
  return <p className='text-xs text-muted-foreground'>{children}</p>;
}

function Row({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className='flex items-baseline justify-between gap-3 text-sm'>
      <dt className='text-muted-foreground'>{label}</dt>
      <dd className='text-right'>{children}</dd>
    </div>
  );
}

/** "Tồn kho": the value and the number of items with stock (a group warehouse counts what its children hold). */
export function Figures({
  panel,
}: {
  readonly panel: WarehousePanel;
}): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <dl className='flex flex-col gap-1'>
      {panel.priced === false ? null : (
        <div className='flex items-baseline justify-between gap-3 text-sm'>
          <dt className='font-semibold'>{t('stockUi.item.figures.value')}</dt>
          <dd className='text-base font-semibold tabular-nums'>
            {numberText(panel.totalValue, i18n.language)}
          </dd>
        </div>
      )}
      <Row label={t('stockUi.warehouse.itemsWithStock')}>
        <span className='tabular-nums'>{panel.itemsWithStock}</span>
      </Row>
    </dl>
  );
}

/**
 * "Kho": the default transit warehouse (a leaf the transfer code reads first, `defaultInTransitWarehouse`), picked here and saved by the
 * small bar that stands under it after the first change; and why a warehouse that already holds stock cannot become a group.
 */
export function Place({
  panel,
  canEdit,
}: {
  readonly panel: WarehousePanel;
  readonly canEdit: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const write = useStockWrite();
  const warehouses = useCatalogRows('warehouse');
  const [picked, setPicked] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const saved = panel.inTransitDefault ?? '';
  const value = picked ?? saved;
  const changed = picked !== undefined && picked !== saved;
  const options = [
    { value: NONE, label: t('stockUi.unset') },
    ...warehouses.rows
      .filter((row) => row.id !== panel.id && row.isGroup !== true)
      .map((row) => ({ value: row.id, label: warehouses.name(row.id) })),
  ];
  const save = async (): Promise<void> => {
    setBusy(true);
    setProblem(undefined);
    try {
      await write(
        'PATCH',
        `documents/warehouse/records/${encodeURIComponent(panel.id)}`,
        { values: { defaultInTransitWarehouse: value || null } },
        ['documents/warehouse', 'stock/panel'],
      );
      setPicked(undefined);
    } catch {
      setProblem(t('stockUi.item.saveFailed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className='flex flex-col gap-2'>
      {panel.isGroup ? (
        <dl className='flex flex-col gap-1'>
          <Row label={t('stockUi.warehouse.children')}>
            <span className='tabular-nums'>{panel.children}</span>
          </Row>
        </dl>
      ) : null}
      <div className='flex flex-col gap-1'>
        <span
          id='warehouse-in-transit-label'
          className='text-sm text-muted-foreground'
        >
          {t('stockUi.warehouse.inTransit')}
        </span>
        <Select
          value={value || NONE}
          items={options}
          disabled={!canEdit}
          onValueChange={(next) =>
            setPicked(next && next !== NONE ? String(next) : '')
          }
        >
          <SelectTrigger
            aria-labelledby='warehouse-in-transit-label'
            className='w-full pointer-coarse:min-h-11'
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Hint>{t('stockUi.warehouse.inTransitHint')}</Hint>
      </div>
      {!panel.isGroup && panel.ledgerRows > 0 ? (
        <Hint>
          <Lock className='mr-1 inline size-3' aria-hidden />
          {t('stockUi.warehouse.lockedGroup', { count: panel.ledgerRows })}
        </Hint>
      ) : null}
      {changed ? (
        <div className='flex flex-col gap-2 rounded-lg border bg-muted/40 p-3'>
          {problem ? (
            <p role='alert' className='text-sm text-destructive'>
              {problem}
            </p>
          ) : null}
          <div className='flex items-center justify-end gap-2'>
            <Button
              variant='ghost'
              disabled={busy}
              onClick={() => setPicked(undefined)}
            >
              {t('stockUi.item.undo')}
            </Button>
            <Button disabled={busy} onClick={() => void save()}>
              {t('stockUi.item.save')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** "Kế toán": the stock account that applies to the warehouse's goods and where it comes from. */
export function Account({
  panel,
}: {
  readonly panel: WarehousePanel;
}): ReactElement {
  const { t } = useTranslation();
  const account = panel.stockAccount;
  return (
    <div className='flex flex-col gap-2'>
      <div className='flex items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm'>
        <Lock className='size-3.5 text-muted-foreground' aria-hidden />
        {account
          ? [account.number, account.name].filter(Boolean).join(' ')
          : t('stockUi.unset')}
      </div>
      <Hint>
        {account
          ? t(`stockUi.warehouse.accountSource.${account.source}`)
          : t('stockUi.warehouse.accountNone')}
      </Hint>
    </div>
  );
}
