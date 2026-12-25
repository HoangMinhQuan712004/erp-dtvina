/** The two choices of a new paper's head: which work order, and whether it issues, issues more or takes back. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { cn } from 'cn';
import { ChoiceCombobox } from '#components/choice-combobox';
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
import {
  itemsLabel,
  WORK_ORDER_KEY,
  WORKING_STATUSES,
} from '../work-order/model.js';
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
    { field: 'status', op: 'in', value: [...WORKING_STATUSES] },
  ]);
  const read = useListData<{
    data: { items: readonly Record<string, unknown>[] };
  }>(
    `documents/${WORK_ORDER_KEY}/records?limit=100&count=false&filter=${encodeURIComponent(filter)}`,
  );
  const listed = read.data?.data.items ?? [];
  // The order already named keeps its number even when it is no longer offered (on hold, or finished).
  const held = useListData<{ data: Readonly<Record<string, unknown>> }>(
    `documents/${WORK_ORDER_KEY}/records/${encodeURIComponent(orderId)}`,
    {
      active:
        orderId !== '' &&
        Boolean(read.data) &&
        !listed.some((row) => String(row.id) === orderId),
    },
  ).data?.data;
  const options = (
    held && String(held.id) === orderId ? [held, ...listed] : listed
  ).map((row) => ({
    value: String(row.id),
    label: textOf(row.number),
    item: itemsLabel(row.itemName, t),
  }));
  return (
    <ChoiceCombobox
      label={t('manufacturingShort.paper.order')}
      value={orderId}
      options={options.map((option) => ({
        value: option.value,
        label: option.label,
        note: option.item,
      }))}
      placeholder={t('manufacturingShort.paper.pickOrder')}
      onChange={(next) => {
        if (next) onPick(next);
      }}
      className='text-16 font-bold pointer-coarse:h-11'
    />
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
