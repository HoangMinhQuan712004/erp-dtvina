import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList } from 'lucide-react';
import { type ReactElement } from 'react';
import { useParams } from 'react-router';

import { DocLines, type DocLineColumn } from '#components/document-form';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import type { RecordPageContextValue } from '#components/record-page/context';
import { withoutRecordTab } from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import { RecordRefLink } from '#components/record-ref-link';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { PaperChip } from '../paper/status.js';
import { WORK_ORDER_PATH } from '../work-order/model.js';
import {
  JOB_CARD_KEY,
  JOB_CARD_PATH,
  durationText,
  leftOf,
  logsOf,
  minutesBetween,
} from './model.js';
import { JobCardRunPanel } from './run-panel.js';
import { WorkChip } from './status.js';
import { JobCardViewLeft } from './view.js';
import { useDurationWords } from '../flow/words.js';

type Row = Record<string, unknown>;

const at = (value: unknown, language: string): string => {
  const moment = textOf(value);
  if (!moment) return '';
  const date = new Date(moment);
  return Number.isNaN(date.getTime())
    ? ''
    : `${dayText(moment.slice(0, 10))} ${date.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' })}`;
};

/** Lượt ghi of a card: the start, pause and end of a run, then the runs written so far (mock cong-doan-chi-tiet). */
function LogsTab({
  page,
  wide = false,
}: {
  readonly page: RecordPageContextValue;
  /** The screen of short forms: the figures stand in the left column. */
  readonly wide?: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const long = useDurationWords();
  const uoms = useCatalogRows('uom');
  const record = page.bundle.record;
  // The name comes from the record's own references first: the catalog read by `useCatalogRows` holds only its first 200 units.
  const unit =
    textOf(page.bundle.refs?.catalogs?.uom?.[textOf(record.uomId)]?.name) ||
    uoms.name(textOf(record.uomId));
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.jobCard.${key}`, options);
  const figure = (value: number): string =>
    formatAmount(String(Math.round(value * 1e6) / 1e6), i18n.language);
  const logs: (Row & { id: string })[] = logsOf(record).map((log, index) => ({
    ...(log as Row),
    id: textOf(log.id) || String(index),
  }));
  const minutesOf = (log: Row): number =>
    numberOf(log.timeInMins) ||
    (textOf(log.toTime)
      ? minutesBetween(textOf(log.fromTime), textOf(log.toTime))
      : 0);
  const hasPeople = logs.some((log) => textOf(log.employeeName) !== '');
  const columns: DocLineColumn[] = [
    ...(hasPeople
      ? [
          {
            key: 'employee',
            header: text('columns.employee'),
            role: 'name' as const,
            width: 'minmax(8rem,1fr)',
          },
        ]
      : []),
    {
      key: 'from',
      header: text('columns.from'),
      role: 'text',
      width: 'minmax(8.5rem,12rem)',
      card: 'pair',
    },
    {
      key: 'to',
      header: text('columns.to'),
      role: 'text',
      width: 'minmax(8.5rem,12rem)',
      card: 'pair',
    },
    {
      key: 'time',
      header: text('columns.time'),
      role: 'text',
      width: 'minmax(5rem,10rem)',
      card: 'pair',
    },
    {
      key: 'good',
      header: text('columns.good'),
      role: 'quantity',
      width: '5rem',
      card: 'pair',
    },
    {
      key: 'uom',
      header: text('columns.uom'),
      role: 'text',
      width: 'minmax(4.5rem,7rem)',
      card: 'pair',
    },
  ];
  const duration = (minutes: number): string =>
    durationText(minutes, (key, options) =>
      t(`manufacturingScreens.workOrder.duration.${key}`, options),
      long,
    );
  const total = logs.reduce((sum, log) => sum + minutesOf(log), 0);
  const made = logs.reduce((sum, log) => sum + numberOf(log.completedQty), 0);
  return (
    <div
      data-slot='job-card-logs'
      className={wide ? 'mfg-short mfg-wo grid min-w-0 gap-4' : 'grid min-w-0 gap-4 py-4'}
    >
      {wide ? null : (
      <div
        data-slot='job-card-figures'
        className='grid min-w-0 grid-cols-3 gap-3 rounded-lg border bg-card p-3'
      >
        {[
          ['need', numberOf(record.forQuantity)],
          ['done', numberOf(record.totalCompletedQty)],
          ['left', leftOf(record)],
        ].map(([key, value]) => (
          <div key={String(key)} className='min-w-0'>
            <p className='text-12 text-muted-foreground'>
              {text(`figures.${String(key)}`)}
            </p>
            <p className='text-xl font-semibold tabular-nums'>
              {figure(Number(value))}
              {key === 'need' ? (
                <span className='ml-1 text-sm font-normal text-muted-foreground'>
                  {unit}
                </span>
              ) : null}
            </p>
          </div>
        ))}
      </div>
      )}
      <JobCardRunPanel page={page} wide={wide} />
      <section className='grid gap-2'>
        <h3 className='text-sm font-semibold'>
          {text('logsTitle')}{' '}
          <span className='font-normal text-muted-foreground'>{logs.length}</span>
        </h3>
        {logs.length > 0 ? (
          <DocLines<Row & { readonly id: string }>
            mode='view'
            tableId={`documents.${JOB_CARD_KEY}.timeLogs`}
            rows={logs}
            columns={columns}
            renderCell={(row, column) => {
              switch (column.key) {
                case 'employee':
                  return <span>{textOf(row.employeeName)}</span>;
                case 'from':
                  return (
                    <span className='tabular-nums'>
                      {at(row.fromTime, i18n.language)}
                    </span>
                  );
                case 'to':
                  return textOf(row.toTime) ? (
                    <span className='tabular-nums'>
                      {at(row.toTime, i18n.language)}
                    </span>
                  ) : (
                    <span className='text-(--status-warning)'>
                      {text('running')}
                    </span>
                  );
                case 'time':
                  return <span className='tabular-nums'>{duration(minutesOf(row))}</span>;
                case 'good':
                  return (
                    <span className='tabular-nums'>
                      {figure(numberOf(row.completedQty))}
                    </span>
                  );
                case 'uom':
                  return <span>{unit}</span>;
                default:
                  return null;
              }
            }}
            footer={(column) =>
              column.key === 'time' ? (
                <span className='tabular-nums'>{duration(total)}</span>
              ) : column.key === 'good' ? (
                <span className='tabular-nums'>{figure(made)}</span>
              ) : column.key === (hasPeople ? 'employee' : 'from') ? (
                text('total')
              ) : null
            }
            cellDeps={[t, i18n.language, unit]}
            rowLabel={(_row, index) => text('rowLabel', { number: index + 1 })}
            rowTitle={(row) => at(row.fromTime, i18n.language)}
          />
        ) : (
          <p className='text-13 text-muted-foreground'>{text('logsEmpty')}</p>
        )}
      </section>
    </div>
  );
}

function JobCardRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const search = usePageSearch();
  const listTo = `${JOB_CARD_PATH}${withoutRecordTab(search)}`;
  // A project of short forms opens a card on the screen that reads and runs it (`xem-phieu-cong-doan`).
  const short = useFeatureOff('fullEntry');
  return (
    <DocumentRecordDrawer
      type={JOB_CARD_KEY}
      recordId={id}
      width={DRAWER_WIDTH.invoice}
      {...(short
        ? {
            shortView: true,
            sideColumn: false,
            propertyColumn: false,
            frame: 'record' as const,
            submitInBarOnPhone: true,
            leftColumn: (current: RecordPageContextValue) => (
              <JobCardViewLeft page={current} />
            ),
          }
        : {})}
      icon={ClipboardList}
      tone='amber'
      list={{ label: t('manufacturingScreens.jobCard.title'), to: listTo }}
      recordHref={(other) =>
        `${JOB_CARD_PATH}/${encodeURIComponent(other)}${search}`
      }
      title={(current) => textOf(current.record.number)}
      badges={(current) => (
        <>
          {/* One state only: a confirmed card says how its work stands. */}
          {['approved', 'active', 'completed'].includes(
            textOf(current.record.status),
          ) ? (
            <WorkChip status={textOf(current.record.workStatus)} />
          ) : (
            <PaperChip status={textOf(current.record.status) || 'draft'} />
          )}
        </>
      )}
      singleStatus={() => true}
      summary={(current) => {
        const names = current.refs?.catalogs;
        const record = current.record;
        return [
          {
            label: t('manufacturingScreens.jobCard.operation'),
            value: textOf(names?.operation?.[textOf(record.operationId)]?.name),
          },
          {
            label: t('manufacturingScreens.jobCard.workstation'),
            value: textOf(
              names?.workstation?.[textOf(record.workstationId)]?.name,
            ),
          },
          {
            label: t('manufacturingScreens.jobCard.order'),
            text: t('manufacturingScreens.jobCard.order'),
            value: (
              <RecordRefLink
                to={`${WORK_ORDER_PATH}/${encodeURIComponent(textOf(record.workOrderId))}`}
                number={t('manufacturingScreens.jobCard.order')}
                fallback={t('manufacturingScreens.jobCard.order')}
              />
            ),
          },
          {
            label: t('manufacturingScreens.jobCard.item'),
            value: textOf(record.itemName),
          },
        ];
      }}
      blocks={['quickActions', 'approval', 'assignments', 'owner']}
      comments
      createItems={() => []}
      tabs={[
        {
          value: 'logs',
          label: short
            ? t('manufacturingShort.view.runs')
            : t('manufacturingScreens.jobCard.logsTab'),
          count: undefined,
          content: (page) => <LogsTab page={page} wide={short} />,
        },
      ]}
      watch={[`documents/${JOB_CARD_KEY}`]}
    />
  );
}

/** A job card's drawer over its list. */
export function JobCardRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <JobCardRecord key={id} id={id} />;
}
