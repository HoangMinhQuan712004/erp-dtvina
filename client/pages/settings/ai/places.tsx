import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import { useSetting } from '@nocobase/app-plugin-agents/client/chat';
import type { RunnerListItem } from '@nocobase/app-plugin-agents/shared/runners';
import type { ModelServiceView } from '@nocobase/app-plugin-agents/shared/models';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { CloudIcon, PlusIcon, ServerIcon } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Outlet, useNavigate } from 'react-router';

import { CellStack, DataTable } from '#components/data-table';
import { Button } from '#components/ui/button';
import { usePageSearchParams } from '#hooks/use-page-search';

import { agoText } from '../technical/format.js';
import { Verdict } from '../technical/verdict.js';
import {
  LoadError,
  LookCell,
  OnOffState,
  PlainEmpty,
  RunnerState,
  Section,
  TableSkeleton,
} from './bits.js';
import { AiDeskFrame } from './frame.js';
import { machineLook, serviceLook } from './looks.js';
import { machineText, placesOf, toolTitle } from './model.js';
import { RunnerSheet } from './runner-sheet.js';
import { ServiceSheet, type ServiceTarget } from './service-sheet.js';
import { forgetAi, isDenied, useLoad } from './use-load.js';

/**
 * System settings → AI → Nơi chạy (docs/design/lam-lai-ai-2.md, mục 6): where the agents run, runners and model
 * services together. It replaces the plugin's Runtimes page; `<Outlet />` keeps the plugin's own child routes (the
 * "Thêm runner" dialog at `runtimes/connect`) opening on top of it.
 */
export default function PlacesPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const navigate = useNavigate();
  const manageRunners = useSetting('agents.runners', 'manage');
  const manageServices = useSetting('agents.services', 'manage');
  const readsServices = useSetting('agents.services', 'read');
  const [params, setParams] = usePageSearchParams();
  const [service, setService] = useState<ServiceTarget>(undefined);

  const runners = useLoad('ai:runners', () => api.runners());
  const services = useLoad<ModelServiceView[]>(
    'ai:services',
    () => api.services(),
    readsServices,
  );
  const providers = useLoad(
    'ai:providers',
    () => api.modelProviders(),
    readsServices,
  );

  const runnerList = runners.data ?? [];
  const serviceList = services.data ?? [];
  const verdict = placesOf(runnerList, serviceList);
  const selected = runnerList.find(
    (runner) => runner.id === params.get('runner'),
  );
  const setRunnerParam = (id: string | null) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (id) next.set('runner', id);
      else next.delete('runner');
      return next;
    });
  const refresh = () => {
    forgetAi('ai:');
    runners.reload();
    services.reload();
  };
  const add = () => void navigate('/settings/runtimes/connect');

  const runnerColumns: ColumnDef<RunnerListItem>[] = [
    {
      id: 'name',
      header: t('aiDesk.runners.columns.runner'),
      accessorFn: (runner) => runner.name,
      meta: { wrap: true, minWidth: 200 },
      cell: ({ row }) => (
        <LookCell
          look={machineLook(row.original.os)}
          primary={row.original.name}
          secondary={machineText(row.original.os, row.original.arch)}
        />
      ),
    },
    {
      id: 'state',
      header: t('aiDesk.runners.columns.state'),
      accessorFn: (runner) => runner.status,
      meta: { fitWidth: 150 },
      cell: ({ row }) => <RunnerState status={row.original.status} />,
    },
    {
      id: 'tools',
      header: t('aiDesk.runners.columns.tools'),
      enableSorting: false,
      meta: { wrap: true, autoHide: 2, fitWidth: 220 },
      cell: ({ row }) =>
        row.original.tools.length
          ? row.original.tools.map((tool) => toolTitle(tool.kind)).join(', ')
          : t('aiDesk.runners.noTools'),
    },
    {
      id: 'seen',
      header: t('aiDesk.runners.columns.seen'),
      accessorFn: (runner) => runner.lastSeenAt ?? '',
      meta: { autoHide: 3, fitWidth: 140 },
      cell: ({ row }) => agoText(row.original.lastSeenAt, i18n.language),
    },
    {
      id: 'owner',
      header: t('aiDesk.runners.columns.owner'),
      accessorFn: (runner) => runner.ownerName ?? '',
      meta: { autoHide: 4, fitWidth: 160 },
      cell: ({ row }) =>
        row.original.trust === 'team'
          ? t('aiDesk.runners.team')
          : (row.original.ownerName ?? t('aiDesk.runners.personal')),
    },
  ];

  const serviceColumns: ColumnDef<ModelServiceView>[] = [
    {
      id: 'name',
      header: t('aiDesk.services.columns.service'),
      accessorFn: (item) => item.title,
      meta: { wrap: true, minWidth: 200 },
      cell: ({ row }) => (
        <LookCell
          look={serviceLook(row.original.provider)}
          primary={row.original.title}
          secondary={row.original.provider}
        />
      ),
    },
    {
      id: 'models',
      header: t('aiDesk.services.columns.models'),
      accessorFn: (item) => item.models.length,
      // The names fill the room the other columns leave; a count would leave a blank stretch at the row's end.
      meta: { autoHide: 2, fitWidth: 260, wrap: true, minWidth: 160 },
      cell: ({ row }) =>
        row.original.models.length
          ? row.original.models.map((model) => model.label).join(', ')
          : '-',
    },
    {
      id: 'key',
      header: t('aiDesk.services.columns.key'),
      accessorFn: (item) => String(item.apiKeySet),
      meta: { autoHide: 3, fitWidth: 130 },
      cell: ({ row }) =>
        row.original.apiKeySet
          ? t('aiDesk.services.keyIsSet')
          : t('aiDesk.services.keyNotSet'),
    },
    {
      id: 'enabled',
      header: t('aiDesk.services.columns.state'),
      accessorFn: (item) => String(item.enabled),
      meta: { fitWidth: 130 },
      cell: ({ row }) => (
        <OnOffState
          on={row.original.enabled}
          labels={[t('aiDesk.on'), t('aiDesk.off')]}
        />
      ),
    },
  ];

  const ready = runners.data !== undefined;
  const level =
    verdict.kind === 'ready'
      ? 'ok'
      : verdict.kind === 'offline'
        ? 'down'
        : 'warn';
  const addButton = manageRunners ? (
    <Button onClick={add}>
      <PlusIcon aria-hidden />
      {t('aiDesk.runners.add')}
    </Button>
  ) : null;

  return (
    <AiDeskFrame>
      <>
        <LoadError
          error={!isDenied(runners.error) ? runners.error : undefined}
          retry={refresh}
        />
        {/* With nothing set up, the two empty sections already say so; a banner would repeat it. */}
        {ready ? (
          verdict.kind === 'none' ? null : (
            <Verdict
              level={level}
              title={t(`aiDesk.places.${verdict.kind}`, {
                runners: verdict.online,
                services: verdict.services,
              })}
            />
          )
        ) : runners.error ? null : (
          <TableSkeleton rows={1} />
        )}

        <Section
          title={t('aiDesk.runners.title')}
          icon={ServerIcon}
          tone='teal'
          testId='ai-runners'
          actions={addButton}
        >
          {!runners.data && !runners.error ? <TableSkeleton /> : null}
          {runners.data ? (
            runnerList.length === 0 ? (
              <PlainEmpty
                title={t('aiDesk.runners.emptyTitle')}
                icon={ServerIcon}
                tone='teal'
              />
            ) : (
              <DataTable<RunnerListItem>
                tableId={null}
                columns={runnerColumns}
                data={runnerList}
                getRowId={(runner) => runner.id}
                pagination={false}
                onRowClick={(row) => setRunnerParam(row.original.id)}
                renderCard={(row) => (
                  <div
                    role='button'
                    tabIndex={0}
                    onClick={() => setRunnerParam(row.original.id)}
                    onKeyDown={(event) =>
                      event.key === 'Enter' && setRunnerParam(row.original.id)
                    }
                    className='flex min-h-11 flex-col gap-2 rounded-lg border p-3 text-sm'
                  >
                    <div className='flex items-start justify-between gap-3'>
                      <CellStack
                        wrap
                        primary={
                          <span className='font-medium'>
                            {row.original.name}
                          </span>
                        }
                        secondary={machineText(
                          row.original.os,
                          row.original.arch,
                        )}
                      />
                      <RunnerState status={row.original.status} />
                    </div>
                    {row.original.tools.length ? (
                      <p>
                        {row.original.tools
                          .map((tool) => toolTitle(tool.kind))
                          .join(', ')}
                      </p>
                    ) : null}
                  </div>
                )}
              />
            )
          ) : null}
        </Section>

        {readsServices ? (
          <Section
            title={t('aiDesk.services.title')}
            icon={CloudIcon}
            tone='violet'
            testId='ai-services'
            actions={
              manageServices ? (
                <Button variant='outline' onClick={() => setService('new')}>
                  <PlusIcon aria-hidden />
                  {t('aiDesk.services.add')}
                </Button>
              ) : null
            }
          >
            <LoadError
              error={!isDenied(services.error) ? services.error : undefined}
              retry={services.reload}
            />
            {!services.data && !services.error ? (
              <TableSkeleton rows={2} />
            ) : null}
            {services.data ? (
              serviceList.length === 0 ? (
                <PlainEmpty
                  title={t('aiDesk.services.emptyTitle')}
                  icon={CloudIcon}
                  tone='violet'
                />
              ) : (
                <DataTable<ModelServiceView>
                  tableId={null}
                  columns={serviceColumns}
                  data={serviceList}
                  getRowId={(item) => item.name}
                  pagination={false}
                  onRowClick={(row) => setService(row.original)}
                  renderCard={(row) => (
                    <div
                      role='button'
                      tabIndex={0}
                      onClick={() => setService(row.original)}
                      onKeyDown={(event) =>
                        event.key === 'Enter' && setService(row.original)
                      }
                      className='flex min-h-11 items-start justify-between gap-3 rounded-lg border p-3 text-sm'
                    >
                      <CellStack
                        wrap
                        primary={
                          <span className='font-medium'>
                            {row.original.title}
                          </span>
                        }
                        secondary={row.original.provider}
                      />
                      <OnOffState
                        on={row.original.enabled}
                        labels={[t('aiDesk.on'), t('aiDesk.off')]}
                      />
                    </div>
                  )}
                />
              )
            ) : null}
          </Section>
        ) : null}
      </>
      <RunnerSheet
        runner={selected}
        onClose={() => setRunnerParam(null)}
        onChanged={refresh}
      />
      <ServiceSheet
        target={service}
        providers={providers.data ?? []}
        onClose={() => setService(undefined)}
        onChanged={refresh}
      />
      <Outlet />
    </AiDeskFrame>
  );
}
