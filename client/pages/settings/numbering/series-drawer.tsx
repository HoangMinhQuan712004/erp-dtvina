import { useTranslation } from '@nocobase/i18n/client';
import { LockIcon, PencilIcon, SkipForwardIcon } from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import {
  Link,
  Outlet,
  useOutletContext,
  useParams,
  useSearchParams,
} from 'react-router';

import { Loading } from '#components/loading';
import { RouteDrawer } from '#components/route-drawer';
import { Button } from '#components/ui/button';

import { SettingsError } from '../shared.js';
import { useNumberingAccess, usePeriodLabel, useValueLabels } from './data.js';
import type { NumberingOutlet } from './index.js';
import { ConditionSummary, PatternChips, SeriesStatus } from './parts.js';

function Fact({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    // Label left, value right on one grid (record-layout.md rules 11 and 28), never label over value.
    <div className='grid min-w-0 grid-cols-[minmax(0,8rem)_minmax(0,1fr)] items-baseline gap-x-3'>
      <dt className='text-sm text-muted-foreground'>{label}</dt>
      <dd className='min-w-0 text-sm'>{children}</dd>
    </div>
  );
}

/**
 * `:seriesId`: one numbering pattern, opened by clicking its row, in the right-hand drawer over the type it belongs to
 * (docs/design/drawer.md, "Mở bản ghi bằng ngăn ở các module", 2026-11-22). "Edit" and "Set next number" stack their
 * dialogs on it (`:seriesId/edit`, `:seriesId/next`, the addresses those dialogs had before); closing them returns here.
 */
export default function SeriesDrawer(): ReactElement {
  const { t } = useTranslation();
  const outlet = useOutletContext<NumberingOutlet | undefined>();
  const { seriesId = '' } = useParams();
  const [params] = useSearchParams();
  const search = params.size ? `?${params.toString()}` : '';
  const { canUpdate } = useNumberingAccess();
  const periodLabel = usePeriodLabel();
  const state = outlet?.state;
  const series = state?.series.find((item) => item.id === seriesId);
  const conditions = useMemo(() => series?.conditions ?? [], [series]);
  const valueLabel = useValueLabels(
    state?.type ?? null,
    outlet?.fields,
    conditions,
  );

  return (
    <RouteDrawer
      title={series?.pattern ?? t('numbering.admin.columns.pattern')}
      description={outlet?.title || undefined}
      footer={
        series && canUpdate ? (
          <>
            <Button
              variant='outline'
              nativeButton={false}
              render={<Link to={{ pathname: 'next', search }} />}
            >
              <SkipForwardIcon aria-hidden />
              {t('numbering.admin.menu.next')}
            </Button>
            <Button
              nativeButton={false}
              render={<Link to={{ pathname: 'edit', search }} />}
            >
              <PencilIcon aria-hidden />
              {t('numbering.admin.menu.edit')}
            </Button>
          </>
        ) : undefined
      }
    >
      {outlet?.error ? (
        <SettingsError error={outlet.error} />
      ) : !state ? (
        <Loading />
      ) : !series ? (
        <SettingsError error={{ status: 404 }} />
      ) : (
        <div className='flex flex-col gap-5'>
          <div className='flex min-w-0 flex-wrap items-center gap-2'>
            <PatternChips pattern={series.pattern} />
            {series.isDefault ? (
              <span className='rounded-md border px-1.5 text-xs leading-5 text-muted-foreground'>
                {t('numbering.admin.defaultLabel')}
              </span>
            ) : null}
            <SeriesStatus active={series.active} />
          </div>
          {series.used ? (
            <p className='flex items-start gap-2 text-sm text-muted-foreground'>
              <LockIcon className='mt-0.5 size-4 shrink-0' aria-hidden />
              {t('numbering.admin.usedHint')}
            </p>
          ) : null}
          <dl className='flex flex-col gap-3'>
            <Fact label={t('numbering.admin.columns.appliesWhen')}>
              <ConditionSummary
                conditions={series.conditions}
                isDefault={series.isDefault}
                fields={outlet?.fields}
                valueLabel={valueLabel}
              />
            </Fact>
            <Fact label={t('numbering.admin.columns.reset')}>
              {t(`numbering.admin.reset.${series.reset}`)}
            </Fact>
            <Fact label={t('numbering.admin.columns.next')}>
              <span className='flex flex-col gap-0.5'>
                {series.next ? (
                  <span className='font-mono break-all'>{series.next}</span>
                ) : (
                  <span className='text-muted-foreground'>
                    {t('numbering.admin.nextPerUnit')}
                  </span>
                )}
                <span className='text-xs text-muted-foreground'>
                  {periodLabel(series.reset, series.periodKey)}
                </span>
              </span>
            </Fact>
          </dl>
        </div>
      )}
      <Outlet context={outlet} />
    </RouteDrawer>
  );
}
