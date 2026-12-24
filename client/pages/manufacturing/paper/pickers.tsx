/** The two choices of a new paper's head: which work order, and whether it issues, issues more or takes back. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { cn } from 'cn';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { useErpSettings } from '#hooks/use-erp-settings';
import { useListData } from '#hooks/use-list-data';

import { textOf } from '../../catalogs/form-model.js';
import { OPEN_STATUSES, WORK_ORDER_KEY } from '../work-order/model.js';
import type { PaperKind } from './model.js';

export function OrderPicker({
  orderId,
  onPick,
}: {
  readonly orderId: string;
  readonly onPick: (id: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const filter = JSON.stringify([
    { field: 'status', op: 'in', value: [...OPEN_STATUSES] },
  ]);
  const read = useListData<{
    data: { items: readonly Record<string, unknown>[] };
  }>(
    `documents/${WORK_ORDER_KEY}/records?limit=100&count=false&filter=${encodeURIComponent(filter)}`,
  );
  const options = (read.data?.data.items ?? []).map((row) => ({
    value: String(row.id),
    label: textOf(row.number),
    item: textOf(row.itemName),
  }));
  return (
    <Select
      items={options}
      value={orderId || null}
      onValueChange={(next) => next && onPick(String(next))}
    >
      <SelectTrigger
        aria-label={t('manufacturingShort.paper.order')}
        className='w-full min-w-0 text-16 font-bold pointer-coarse:h-11'
      >
        <SelectValue placeholder={t('manufacturingShort.paper.pickOrder')} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
            <span className='ml-2 text-muted-foreground'>{option.item}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function KindTabs({
  kind,
  orderId,
  onPick,
}: {
  readonly kind: PaperKind;
  readonly orderId: string;
  readonly onPick: (kind: PaperKind) => void;
}): ReactElement {
  const { t } = useTranslation();
  const settings = useErpSettings('manufacturing');
  const overview = useListData<{
    data: {
      materials: readonly {
        transferred: number;
        consumed: number;
        returned: number;
      }[];
    };
  }>(`manufacturing/workOrders/${encodeURIComponent(orderId)}/overview`, {
    active: orderId !== '',
  }).data?.data;
  const issued = (overview?.materials ?? []).some(
    (row) => row.transferred - row.consumed - row.returned > 0,
  );
  const why: Partial<Record<PaperKind, string>> = {
    ...(Number(settings?.transferExtraMaterialsPercentage ?? 0) > 0
      ? {}
      : { additional: t('manufacturingShort.paper.noExtra') }),
    ...(issued ? {} : { return: t('manufacturingShort.paper.nothingOut') }),
  };
  const names = ['transfer', 'additional', 'return'] as const;
  return (
    <>
      {/* A phone has no room for three words beside the title: the same choice in one box. */}
      <Select
        items={names.map((name) => ({
          value: name,
          label: t(`manufacturingShort.paper.kind.${name}`),
        }))}
        value={kind}
        onValueChange={(next) => next && next !== kind && onPick(next)}
      >
        <SelectTrigger
          aria-label={t('manufacturingShort.paper.kinds')}
          className='shrink-0 font-semibold sm:hidden pointer-coarse:h-11'
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {names.map((name) => (
            <SelectItem
              key={name}
              value={name}
              disabled={kind !== name && (!orderId || Boolean(why[name]))}
            >
              {t(`manufacturingShort.paper.kind.${name}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div
        role='tablist'
        aria-label={t('manufacturingShort.paper.kinds')}
        className='flex gap-1 rounded-lg bg-muted p-1 text-13 font-semibold max-sm:hidden'
      >
        {names.map((name) => (
          <button
            key={name}
            type='button'
            role='tab'
            aria-selected={kind === name}
            disabled={kind !== name && (!orderId || Boolean(why[name]))}
            title={why[name]}
            className={cn(
              'h-8 rounded-md px-3 whitespace-nowrap disabled:opacity-50 pointer-coarse:h-11',
              kind === name && 'bg-background shadow-sm',
            )}
            onClick={() => kind !== name && onPick(name)}
          >
            {t(`manufacturingShort.paper.kind.${name}`)}
          </button>
        ))}
      </div>
    </>
  );
}
