import { useTranslation } from '@nocobase/i18n/client';
import { AlertTriangleIcon, ShieldCheckIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useParams, useResolvedPath } from 'react-router';

import { ReportState } from '#components/accounting-report/report-frame';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { visibleStatementRows, openGroups } from './model.js';
import type {
  RunRow,
  StatementResult,
  StatementKind,
  TemplateResult,
} from './model.js';
import { momentText, useRunPeriod, useRunTitle } from './run-format.js';
import { StatementTable } from './statement-table.js';
import { Tt99Checks, Tt99Table, type Tt99Kind } from './tt99-view.js';
import { useFinancialRead, useFiscalYears } from './use-financial.js';

interface RunDetail {
  readonly run: RunRow;
  readonly result: StatementResult | TemplateResult | null;
  readonly verified: boolean;
}

/** The kind of TT99 statement a saved template run is of, from the template's name. */
function tt99KindOf(result: TemplateResult): Tt99Kind {
  const name = result.template.name.toLowerCase();
  return name.includes('b03') ? 'b03' : name.includes('b02') ? 'b02' : 'b01';
}

/**
 * A saved run opened over the list (`report-runs/:id`): the figures exactly as the server stored them, not read again, with
 * the seal ("Số liệu khớp với lúc chạy") when the stored result still matches its hash. The links to the ledger work from
 * here too: they leave the drawer for the ledger with the run's own filters.
 */
export function ReportRunViewPage(): ReactElement {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const here = useResolvedPath('.').pathname;
  const base = here.replace(/\/report-runs\/[^/]+\/?$/u, '');
  return (
    <RouteDrawer title={t('financial.runs.view')} description={undefined}>
      <RunBody id={id} base={base} />
    </RouteDrawer>
  );
}

function RunBody({
  id,
  base,
}: {
  readonly id: string;
  readonly base: string;
}): ReactElement {
  const { t } = useTranslation();
  const { years } = useFiscalYears();
  const title = useRunTitle();
  const period = useRunPeriod();
  const [chosen, setChosen] = useState<ReadonlySet<string> | undefined>();
  const read = useFinancialRead<RunDetail>(`accounting/financial/runs/${id}`, {}, 'GET');
  const detail = read.data;
  const result = detail?.result ?? null;
  const isStatement = result !== null && 'accumulated' in result;
  const statement = isStatement ? (result) : null;
  const template = result && !isStatement ? (result) : null;
  const open = useMemo(
    () => chosen ?? (statement ? openGroups(statement.rows) : new Set<string>()),
    [chosen, statement],
  );
  const shown = useMemo(
    () => (statement ? visibleStatementRows(statement.rows, open) : []),
    [statement, open],
  );
  const groups = useMemo(
    () =>
      statement?.rows
        .filter((row) => row.kind === 'account' && row.isGroup && row.account)
        .map((row) => row.account!) ?? [],
    [statement],
  );
  return (
    <div data-slot='run-view' className='flex min-w-0 flex-col gap-4'>
      {detail ? (
        <div className='flex flex-col gap-1'>
          <h2 className='text-lg font-semibold'>{title(detail.run)}</h2>
          <p className='text-sm text-muted-foreground tabular-nums'>
            {period(detail.run)}
            {', '}
            {t('financial.runs.ranAt', { time: momentText(detail.run.createdAt) })}
          </p>
        </div>
      ) : null}
      {detail ? (
        detail.verified ? (
          <p
            data-slot='run-verified'
            className='flex items-center gap-2 text-sm text-muted-foreground'
          >
            <ShieldCheckIcon className='size-4 text-primary' aria-hidden />
            {t('financial.runs.verified')}
          </p>
        ) : (
          <Alert variant='destructive' data-slot='run-unverified'>
            <AlertTriangleIcon aria-hidden />
            <AlertTitle>{t('financial.runs.unverifiedTitle')}</AlertTitle>
            <AlertDescription>{t('financial.runs.unverified')}</AlertDescription>
          </Alert>
        )
      ) : null}
      <ReportState
        report={read}
        empty={detail !== undefined && result === null}
        emptyTitle={t('financial.runs.noResultTitle')}
        summary={t('financial.runs.noResultText')}
        onClearFilters={() => undefined}
        showing={Boolean(result)}
      >
        {statement && detail ? (
          <StatementTable
            report={detail.run.report as StatementKind}
            tableId={`accounting.reports.runs.${detail.run.report}`}
            rows={shown}
            columns={statement.columns}
            view='report'
            accumulated={statement.accumulated}
            open={open}
            onToggle={(key) => {
              const next = new Set(open);
              if (!next.delete(key)) next.add(key);
              setChosen(next);
            }}
            onOpenAll={() => setChosen(new Set(groups))}
            onCloseAll={() => setChosen(new Set())}
            linkOf={() => null}
          />
        ) : null}
        {template ? (
          <>
            <Tt99Checks result={template} assignPath={null} base={base} />
            <Tt99Table
              kind={tt99KindOf(template)}
              result={template}
              years={years}
              tableId='accounting.reports.runs.tt99'
              base={base}
            />
          </>
        ) : null}
      </ReportState>
    </div>
  );
}
