import { dayText } from '#lib/day-text';
import { ExportButtons } from './export-buttons.js';
import { useTranslation } from '@nocobase/i18n/client';
import { WrenchIcon } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  PickChip,
  PickField,
  SelectField,
} from '#components/accounting-report/filters';
import {
  FilterChip,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import {
  ReportTable,
  type ReportColumn,
} from '#components/accounting-report/report-table';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';

import { useUrlParams } from '../../accounting/analysis/use-url-params.js';
import { useFinancialRead } from '../../accounting/financial/use-financial.js';
import { useReportPaging } from '../../accounting/reports/use-report-paging.js';
import type { MaintenanceDueResult, MaintenanceDueRow } from './model.js';

const TEAM_SOURCE = 'assets/reports/options/maintenanceTeam';
const WITHIN = ['7', '30', '90', '365'] as const;

/**
 * "Bảo trì sắp tới hạn và quá hạn" (docs/design/tai-san-khong-ke-toan.md, 5): the tasks of the maintenance schedules that fall due soon
 * or are late, the nearest first. Nothing in it is an amount.
 */
export function MaintenanceDuePage(): ReactElement {
  const { t } = useTranslation();
  const url = useUrlParams();
  const paging = useReportPaging();
  const within = (WITHIN as readonly string[]).includes(url.text('within'))
    ? url.text('within')
    : '30';
  const onlyOverdue = url.flag('overdue');
  const team = url.text('team');
  const { page, pageSize } = paging;
  const back = { page: '' };
  const body = useMemo(
    () => ({
      withinDays: Number(within),
      ...(onlyOverdue ? { onlyOverdue: true } : {}),
      ...(team ? { team } : {}),
      page,
      limit: pageSize,
    }),
    [within, onlyOverdue, team, page, pageSize],
  );
  const read = useFinancialRead<MaintenanceDueResult>(
    'assets/reports/maintenanceDue',
    body,
  );
  const result = read.data;

  const columns = useMemo<ReportColumn<MaintenanceDueRow>[]>(
    () => [
      {
        key: 'assetNumber',
        header: t('assetsOwn.reports.maintenanceDue.col.asset'),
        title: true,
        fit: 150,
        sort: (row) => row.assetNumber,
        cell: (row) => (
          <Link
            to={`/fixed-assets/assets/${encodeURIComponent(row.asset)}`}
            className='font-medium underline-offset-4 hover:underline'
          >
            {row.assetNumber}
          </Link>
        ),
      },
      {
        key: 'assetName',
        header: t('assetsOwn.reports.maintenanceDue.col.name'),
        fit: 280,
        sort: (row) => row.assetName,
        cell: (row) => row.assetName,
      },
      {
        key: 'task',
        header: t('assetsOwn.reports.maintenanceDue.col.task'),
        fit: 220,
        sort: (row) => row.task,
        cell: (row) => row.task,
      },
      {
        key: 'assigneeName',
        header: t('assetsOwn.reports.maintenanceDue.col.assignee'),
        fit: 160,
        hideRank: 2,
        sort: (row) => row.assigneeName ?? '',
        cell: (row) => row.assigneeName ?? '',
      },
      {
        key: 'nextDueDate',
        header: t('assetsOwn.reports.maintenanceDue.col.due'),
        fit: 130,
        sort: (row) => row.nextDueDate,
        cell: (row) => dayText(row.nextDueDate),
      },
      {
        key: 'daysLeft',
        header: t('assetsOwn.reports.maintenanceDue.col.daysLeft'),
        align: 'end',
        fit: 190,
        sort: (row) => row.daysLeft,
        cell: (row) =>
          row.overdue ? (
            <span className='font-medium whitespace-nowrap text-destructive'>
              {t('assetsOwn.reports.maintenanceDue.lateBy', {
                count: -row.daysLeft,
              })}
            </span>
          ) : (
            <span className='whitespace-nowrap'>
              {t('assetsOwn.reports.maintenanceDue.daysLeft', {
                count: row.daysLeft,
              })}
            </span>
          ),
      },
      {
        key: 'lastCompletionDate',
        header: t('assetsOwn.reports.maintenanceDue.col.last'),
        fit: 130,
        hideRank: 1,
        sort: (row) => row.lastCompletionDate ?? '',
        cell: (row) => dayText(row.lastCompletionDate ?? ''),
      },
    ],
    [t],
  );

  const withinOptions = WITHIN.map((value) => ({
    value,
    label: t('assetsOwn.reports.maintenanceDue.withinOption', {
      count: Number(value),
    }),
  }));
  const withinLabel = t('assetsOwn.reports.maintenanceDue.within');
  const overdueLabel = t('assetsOwn.reports.maintenanceDue.onlyOverdue');
  const filters: ReportFilter[] = [
    {
      key: 'overdue',
      label: overdueLabel,
      control: (
        <SelectField
          named
          label={overdueLabel}
          value={onlyOverdue ? '1' : ''}
          options={[
            { value: '', label: t('assetsOwn.reports.maintenanceDue.allDue') },
            {
              value: '1',
              label: t('assetsOwn.reports.maintenanceDue.overdueOnly'),
            },
          ]}
          onChange={(value) => url.set({ overdue: value === '1', ...back })}
          className='sm:w-full'
        />
      ),
      on: onlyOverdue,
      chips: (
        <FilterChip
          label={overdueLabel}
          text={t('assetsOwn.reports.maintenanceDue.overdueOnly')}
          onRemove={() => url.set({ overdue: false, ...back })}
        />
      ),
    },
    {
      key: 'team',
      label: t('assetsOwn.reports.maintenanceDue.col.team'),
      control: (
        <PickField
          label={t('assetsOwn.reports.maintenanceDue.col.team')}
          noun={t('assetsOwn.reports.maintenanceDue.teamNoun')}
          source={TEAM_SOURCE}
          value={team}
          icon={WrenchIcon}
          emptyText={t('assetsOwn.reports.maintenanceDue.anyTeam')}
          className='sm:w-full'
          onChange={(id) => url.set({ team: id, ...back })}
        />
      ),
      on: Boolean(team),
      chips: (
        <PickChip
          label={t('assetsOwn.reports.maintenanceDue.col.team')}
          source={TEAM_SOURCE}
          id={team}
          onRemove={() => url.set({ team: '', ...back })}
        />
      ),
    },
  ];

  return (
    <ReportPage
      title={t('assetsOwn.reports.maintenanceDue.title')}
      icon={WrenchIcon}
      exporting={
        <ExportButtons
          report='maintenanceDue'
          title={t('assetsOwn.reports.maintenanceDue.title')}
          filters={{
            withinDays: within,
            onlyOverdue: onlyOverdue ? 'true' : '',
            team,
          }}
        />
      }
      filterBar={
        <ReportToolbar
          reportKey='assets.reports.maintenanceDue'
          main={
            <SelectField
              named
              label={withinLabel}
              value={within}
              options={withinOptions}
              onChange={(value) =>
                url.set({ within: value === '30' ? '' : value, ...back })
              }
              className='w-full sm:w-64'
            />
          }
          filters={filters}
          filtered={within !== '30' || onlyOverdue || Boolean(team)}
          onClear={url.clear}
        />
      }
    >
      <ReportState
        report={read}
        showing={Boolean(result)}
        empty={read.status === 'ready' && (result?.rows.length ?? 0) === 0}
        emptyTitle={t('assetsOwn.reports.maintenanceDue.emptyTitle')}
      >
        {result ? (
          <>
            <p
              data-slot='asset-maintenance-overdue'
              className='text-sm text-muted-foreground'
            >
              {t('assetsOwn.reports.maintenanceDue.summary', {
                total: result.total,
                overdue: result.overdue,
              })}
            </p>
            <ReportTable
              tableId='assets.reports.maintenanceDue'
              columns={columns}
              rows={result.rows}
              rowKey={(row) =>
                `${row.maintenance}:${row.task}:${row.nextDueDate}`
              }
              paging={{
                page: result.page,
                pageSize,
                count: result.total,
                onChange: paging.setPaging,
              }}
            />
          </>
        ) : null}
      </ReportState>
    </ReportPage>
  );
}
