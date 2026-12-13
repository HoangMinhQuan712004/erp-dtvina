import type {
  UsageGroupBy,
  UsageRow,
} from '@nocobase/app-plugin-agents/shared/reports';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { BotIcon, CpuIcon, ShapesIcon } from 'lucide-react';
import type { ReactElement } from 'react';

import { DataTable } from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { toneOf } from '#components/tone';

import { TOTAL_TOKENS, tokenText } from './model.js';

/** A person's own avatar, an agent's or a model's tile: what a row of the usage table starts with. */
function RowMark({
  groupBy,
  row,
  size,
}: {
  readonly groupBy: UsageGroupBy;
  readonly row: UsageRow;
  readonly size: 24 | 32;
}): ReactElement {
  if (groupBy === 'person')
    return (
      <PersonAvatar
        id={row.key || '-'}
        name={row.name}
        size={size}
        decorative
      />
    );
  const icon =
    groupBy === 'model' ? CpuIcon : groupBy === 'agent' ? BotIcon : ShapesIcon;
  return (
    <IconTile
      icon={icon}
      tone={groupBy === 'model' ? 'violet' : toneOf(row.key)}
      size={size}
    />
  );
}

/** The share of the whole as a bar that takes the room the numbers leave, and the percentage beside it. */
function ShareBar({ share }: { readonly share: number }): ReactElement {
  return (
    <span className='flex items-center gap-2'>
      <span className='h-2 min-w-0 flex-1 overflow-hidden rounded-sm bg-muted'>
        <span
          className='block h-full rounded-sm bg-chart-1'
          style={{ width: `${share}%` }}
        />
      </span>
      <span className='w-10 text-right text-xs tabular-nums text-muted-foreground'>
        {share}%
      </span>
    </span>
  );
}

/**
 * The usage table of System settings → AI → Mức sử dụng (vong-3/tinh-trang-ai v3): the app's DataTable sized by
 * record-layout rule 22 (names whole, numbers right and fitted, the share bar takes the rest, thin column lines from the
 * table itself). Under 768px each row is a card with the cost on the right and a full-width share bar.
 */
export function UsageTable({
  rows,
  groupBy,
  locale,
  grand,
  byMoney,
  valueOf,
  costOrGap,
}: {
  readonly rows: readonly UsageRow[];
  readonly groupBy: UsageGroupBy;
  readonly locale: string;
  readonly grand: number;
  /** Whether the share counts money (some row has a price) or tokens. */
  readonly byMoney: boolean;
  readonly valueOf: (row: UsageRow) => number;
  readonly costOrGap: (row: UsageRow) => string;
}): ReactElement {
  const { t } = useTranslation();
  const number = (value: number) => new Intl.NumberFormat(locale).format(value);
  const shareOf = (row: UsageRow): number =>
    grand > 0 ? Math.round((valueOf(row) / grand) * 100) : 0;
  const nameOf = (row: UsageRow): string => row.name ?? row.key;

  const columns: ColumnDef<UsageRow>[] = [
    {
      id: 'name',
      header: t(`aiDesk.usage.groups.${groupBy}`),
      accessorFn: (row) => nameOf(row),
      meta: { wrap: true, minWidth: 200 },
      cell: ({ row }) => (
        <span className='flex min-w-0 items-center gap-2.5'>
          <RowMark groupBy={groupBy} row={row.original} size={24} />
          <span className='min-w-0 font-medium break-words [overflow-wrap:anywhere]'>
            {nameOf(row.original)}
          </span>
        </span>
      ),
    },
    {
      id: 'runs',
      header: t('aiDesk.usage.columns.runs'),
      accessorFn: (row) => row.runs,
      meta: { align: 'end', fitWidth: 90 },
      cell: ({ row }) => number(row.original.runs),
    },
    {
      id: 'tokens',
      header: t('aiDesk.usage.columns.tokens'),
      accessorFn: (row) => TOTAL_TOKENS(row),
      meta: { align: 'end', fitWidth: 100 },
      cell: ({ row }) => tokenText(TOTAL_TOKENS(row.original), locale),
    },
    {
      id: 'cost',
      header: t('aiDesk.usage.columns.cost'),
      accessorFn: (row) => valueOf(row),
      meta: { align: 'end', fitWidth: 120 },
      cell: ({ row }) => costOrGap(row.original),
    },
    {
      id: 'share',
      header: t(
        byMoney ? 'aiDesk.usage.shareCost' : 'aiDesk.usage.shareTokens',
      ),
      accessorFn: (row) => valueOf(row),
      meta: { minWidth: 200 },
      cell: ({ row }) => <ShareBar share={shareOf(row.original)} />,
    },
  ];

  return (
    <DataTable<UsageRow>
      tableId='settings.ai.usage'
      actionsColumnId={null}
      columns={columns}
      data={rows}
      getRowId={(row) => row.key || '-'}
      pagination={false}
      renderCard={(row) => (
        <div
          className='flex flex-col gap-2 rounded-lg border p-3 text-sm'
          data-testid='ai-usage-card'
        >
          <div className='flex items-center gap-2.5'>
            <RowMark groupBy={groupBy} row={row.original} size={32} />
            <span className='min-w-0 flex-1 font-medium break-words [overflow-wrap:anywhere]'>
              {nameOf(row.original)}
            </span>
            <span className='shrink-0 font-medium tabular-nums'>
              {costOrGap(row.original)}
            </span>
          </div>
          <div className='flex items-center justify-between gap-3 text-muted-foreground'>
            <span>
              {t('aiDesk.usage.columns.runs')}{' '}
              <span className='font-medium text-foreground tabular-nums'>
                {number(row.original.runs)}
              </span>
            </span>
            <span>
              {t('aiDesk.usage.columns.tokens')}{' '}
              <span className='font-medium text-foreground tabular-nums'>
                {tokenText(TOTAL_TOKENS(row.original), locale)}
              </span>
            </span>
          </div>
          <ShareBar share={shareOf(row.original)} />
        </div>
      )}
    />
  );
}
