import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement } from 'react';

import { LifecycleDiagram } from '#components/lifecycle-diagram';
import { Skeleton } from '#components/ui/skeleton';

import { STATE_KIND, useProcessCan, type ProcessTypeDetail } from '../data.js';
import ProcessParametersDialog from '../parameters-dialog.js';
import { useFlowVersions } from './data.js';

/**
 * The tab "Trạng thái" of a type's page (docs/design/luong-duyet-dag.md, 5.1; mock 06): the state diagram of the
 * type and, beside it, its parameters. They used to open as drawers over the page; now they are the tab, so nothing
 * covers the diagram. A state or step that carries a parameter puts that parameter first in the form.
 */
export function StateTab({
  detail,
  reload,
}: {
  readonly detail: ProcessTypeDetail | undefined;
  readonly reload: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const canConfigure = useProcessCan('parameters');
  const [focus, setFocus] = useState<readonly string[]>([]);
  const description = detail?.diagram.description;
  const configuration = useMemo(
    () =>
      description &&
      canConfigure &&
      description.parameterConfiguration?.groups.length
        ? {
            label: (target: { readonly kind: string; readonly name: string }) =>
              t('process.admin.definition.configure', {
                name:
                  target.kind === 'state'
                    ? t(
                        description.stateInfo.find(
                          (state) => state.name === target.name,
                        )?.title ?? target.name,
                      )
                    : t(
                        description.transitions.find(
                          (item) => item.name === target.name,
                        )?.title ?? target.name,
                      ),
              }),
            canConfigure: () => true,
            onConfigure: (selection: {
              readonly groups: readonly {
                readonly fields: Readonly<Record<string, unknown>>;
              }[];
            }) =>
              setFocus(
                selection.groups.flatMap((group) => Object.keys(group.fields)),
              ),
          }
        : undefined,
    [canConfigure, description, t],
  );
  if (!detail || !description)
    return (
      <div className='grid gap-3 p-4' aria-busy='true'>
        <Skeleton className='h-8 w-64' />
        <Skeleton className='h-80 w-full' />
      </div>
    );
  return (
    <div
      className='grid min-h-0 flex-1 gap-6 overflow-auto p-4 lg:grid-cols-[minmax(0,1fr)_24rem]'
      data-flow-states=''
    >
      <section aria-label={t('quyTrinh5.blocks.diagram')} className='min-w-0'>
        <h2 className='mb-3 text-14 font-semibold'>
          {t('quyTrinh5.blocks.diagram')}
        </h2>
        <LifecycleDiagram
          initialMinZoom={1}
          description={description}
          presentation='process'
          ariaLabel={t('process.admin.definition.diagram')}
          stateKind={(state) => STATE_KIND[state.name] ?? 'work'}
          stateLabel={(state) => t(state.title, { defaultValue: state.name })}
          transitionLabel={(transition) =>
            t(transition.title, { defaultValue: transition.name })
          }
          configuration={configuration}
        />
      </section>
      {canConfigure && detail.parameters.length ? (
        <section
          aria-label={t('process.admin.parameters.title')}
          className='min-w-0'
        >
          <h2 className='mb-3 text-14 font-semibold'>
            {t('process.admin.parameters.title')}
          </h2>
          <ProcessParametersDialog
            key={`${detail.parameterVersion?.version ?? 0}:${focus.join(',')}`}
            inline={{ detail, reload }}
            focus={focus}
          />
        </section>
      ) : null}
    </div>
  );
}

/** The tab "Nhật ký": every version of the flow, newest first, with who saved it and when. */
export function LogTab({ type }: { readonly type: string }): ReactElement {
  const { t, i18n } = useTranslation();
  const versions = useFlowVersions(type, true);
  const format = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    [i18n.language],
  );
  const rows = versions.data?.data ?? [];
  return (
    <div
      className='mx-auto w-full max-w-2xl flex-1 overflow-auto p-4'
      data-flow-log=''
    >
      <h2 className='mb-3 text-14 font-semibold'>
        {t('luongDuyet.log.title')}
      </h2>
      {!versions.data ? (
        <Skeleton className='h-24 w-full' />
      ) : rows.length === 0 ? (
        <p className='text-14 text-muted-foreground'>
          {t('luongDuyet.log.empty')}
        </p>
      ) : (
        <ul className='divide-y rounded-lg border bg-card'>
          {[...rows]
            .sort((a, b) => b.version - a.version)
            .map((row) => (
              <li key={row.version} className='grid gap-0.5 px-3 py-2'>
                <span className='text-14 font-semibold'>
                  {t('luongDuyet.log.version', { n: row.version })}
                </span>
                <span className='text-12 text-muted-foreground'>
                  {[
                    row.savedAt ? format.format(new Date(row.savedAt)) : '',
                    row.savedByName ?? '',
                    t('luongDuyet.log.steps', { n: row.steps }),
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
