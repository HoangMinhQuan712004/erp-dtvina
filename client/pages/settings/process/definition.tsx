import { usePageBreadcrumb } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { LifecycleDescription } from '@nocobase/lifecycle';
import {
  FileText,
  GitBranch,
  History,
  ListChecks,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import {
  Link,
  Outlet,
  useNavigate,
  useParams,
  useResolvedPath,
} from 'react-router';

import { BackButton } from '#components/back-button';
import { documentTypeTone } from '#components/command-palette-model';
import { IconTile } from '#components/icon-tile';
import { LifecycleDiagram } from '#components/lifecycle-diagram';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { RouteChildPage } from '#components/route-child-page';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';

import { useAncestorSearch } from '../../../routing/route-context.js';
import { SettingsError } from '../shared.js';
import {
  parameterValue,
  STATE_KIND,
  typePath,
  useProcessCan,
  useProcessType,
  type ParameterVersion,
  type ProcessTypeDetail,
} from './data.js';
import { WorkSteps } from './work-steps.js';

/** What the parameters dialog reads from the page under it. */
export interface DefinitionOutlet {
  readonly detail: ProcessTypeDetail;
  readonly reload: () => void;
  readonly closeTo: { readonly pathname: string; readonly search: string };
}

/**
 * The page of one document type in System settings › Quy trình: its steps as a diagram (a step with a parameter opens
 * the parameter editor at that parameter), the parameters and their versions, the approval flows of the type, and the
 * follow-up actions. A child page over the tab, which keeps its search.
 */
export default function ProcessDefinitionPage(): ReactElement {
  const { t } = useTranslation();
  const { type = '' } = useParams();
  const navigate = useNavigate();
  const owner = useResolvedPath('..').pathname;
  const self = useResolvedPath('.').pathname;
  const ownerSearch = useAncestorSearch(owner, ['q']);
  const detail = useProcessType(type);
  const canParameters = useProcessCan('parameters');
  const data = detail.data?.data;
  const title = data
    ? t(data.title, { defaultValue: data.type })
    : t('process.admin.definition.title');
  const listLevel = {
    label: t('process.admin.tabs.definitions'),
    to: { pathname: owner, search: ownerSearch },
  };
  usePageBreadcrumb([
    listLevel,
    { label: title, to: { pathname: self, search: '' } },
  ]);
  const tone = documentTypeTone(type);

  let body: ReactNode;
  if (detail.error && !data)
    body = <SettingsError error={detail.error} retry={detail.reload} />;
  else if (!data)
    body = (
      <div className='grid gap-3' aria-busy='true'>
        <Skeleton className='h-72 w-full' />
        <Skeleton className='h-40 w-full' />
      </div>
    );
  else
    body = (
      <div className='grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)] lg:items-start'>
        <div className='grid min-w-0 gap-4'>
          <Block
            icon={ListChecks}
            tone={tone}
            title={t('process.admin.definition.diagram')}
          >
            <p className='text-sm text-muted-foreground'>
              {canParameters && data.parameters.length
                ? t('process.admin.definition.diagramHintEdit')
                : t('process.admin.definition.diagramHint')}
            </p>
            <Diagram
              description={data.diagram.description}
              canConfigure={canParameters}
              onConfigure={(fields) =>
                void navigate({
                  pathname: 'parameters',
                  search: fields.length
                    ? `?focus=${encodeURIComponent(fields.join(','))}`
                    : '',
                })
              }
            />
          </Block>
          {data.followUps.length ? (
            <Block
              icon={Zap}
              tone='amber'
              title={t('process.admin.definition.followUps')}
            >
              <ul className='grid gap-2'>
                {data.followUps.map((item) => (
                  <li
                    key={item.name}
                    className='flex min-w-0 flex-wrap items-center gap-2 text-sm'
                  >
                    <span className='min-w-0 flex-1 font-medium break-words'>
                      {t(item.title, { defaultValue: item.name })}
                    </span>
                    <span className='text-muted-foreground'>
                      {t('process.admin.definition.followUpOn', {
                        steps: (Array.isArray(item.on) ? item.on : [item.on])
                          .map((step) =>
                            t(`process.transitions.${step}`, {
                              defaultValue: step,
                            }),
                          )
                          .join(', '),
                      })}
                    </span>
                    <span className='text-muted-foreground'>
                      {t('process.admin.definition.attempts', {
                        count: item.attempts,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </Block>
          ) : null}
          <WorkSteps type={data.type} />
        </div>
        <div className='grid min-w-0 gap-4'>
          <ParametersBlock data={data} />
          <FlowsBlock data={data} />
          <VersionsBlock data={data} />
        </div>
      </div>
    );

  return (
    <RouteChildPage>
      <PageContainer>
        <BackButton to={listLevel.to}>
          {t('process.admin.tabs.definitions')}
        </BackButton>
        <PageHeader
          icon={FileText}
          tone={tone}
          title={title}
          description={
            data
              ? t(
                  data.versions.some(
                    (version) => version !== data.processVersion,
                  )
                    ? 'process.admin.definition.subtitle'
                    : 'process.admin.definition.subtitleOne',
                  {
                    version: data.processVersion,
                    versions: data.versions.join(', '),
                  },
                )
              : undefined
          }
          primaryAction={
            data && canParameters && data.parameters.length
              ? {
                  label: t('process.admin.parameters.edit'),
                  icon: SlidersHorizontal,
                  render: <Link to='parameters' />,
                }
              : undefined
          }
        />
        {body}
      </PageContainer>
      {data ? (
        <Outlet
          context={
            {
              detail: data,
              reload: detail.reload,
              closeTo: { pathname: self, search: '' },
            } satisfies DefinitionOutlet
          }
        />
      ) : null}
    </RouteChildPage>
  );
}

function Block({
  icon,
  tone,
  title,
  action,
  children,
}: {
  readonly icon: typeof FileText;
  readonly tone: Parameters<typeof IconTile>[0]['tone'];
  readonly title: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className='grid min-w-0 gap-3 rounded-lg border bg-card p-4'>
      <div className='flex min-w-0 flex-wrap items-center gap-2'>
        <IconTile icon={icon} tone={tone} size={24} />
        <h2 className='min-w-0 flex-1 text-sm font-semibold break-words'>
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Diagram({
  description,
  canConfigure,
  onConfigure,
}: {
  readonly description: LifecycleDescription;
  readonly canConfigure: boolean;
  readonly onConfigure: (fields: readonly string[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const configuration = useMemo(
    () =>
      canConfigure && description.parameterConfiguration?.groups.length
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
              onConfigure(
                selection.groups.flatMap((group) => Object.keys(group.fields)),
              ),
          }
        : undefined,
    [canConfigure, description, onConfigure, t],
  );
  return (
    // The diagram sizes itself to show every step at the available width (autoHeight); a fixed box cut its bottom off.
    <div className='min-w-0'>
      <LifecycleDiagram
        description={description}
        presentation='process'
        ariaLabel={t('process.admin.definition.diagram')}
        stateKind={(state) => STATE_KIND[state.name] ?? 'work'}
        stateLabel={(state) => t(state.title, { defaultValue: state.name })}
        transitionLabel={(transition) =>
          t(transition.title, { defaultValue: transition.name })
        }
        endLabel={t('process.admin.definition.end')}
        configuration={configuration}
      />
    </div>
  );
}

/** The current values. Editing is the page header's "Chỉnh tham số" and the diagram's gear, not a third button here. */
function ParametersBlock({
  data,
}: {
  readonly data: ProcessTypeDetail;
}): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <Block
      icon={SlidersHorizontal}
      tone='lime'
      title={t('process.admin.parameters.title')}
    >
      {data.parameters.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('process.admin.parameters.none')}
        </p>
      ) : (
        <dl className='grid gap-3'>
          {data.parameters.map((parameter) => (
            <div key={parameter.name} className='grid gap-0.5'>
              <dt className='text-sm text-muted-foreground break-words'>
                {t(parameter.title, { defaultValue: parameter.name })}
              </dt>
              <dd className='flex flex-wrap items-baseline gap-2'>
                <span className='text-sm font-semibold'>
                  {parameterValue(parameter, parameter.value, t, i18n.language)}
                </span>
                {parameter.value !== parameter.default ? (
                  <span className='text-xs text-muted-foreground'>
                    {t('process.admin.parameters.default', {
                      value: parameterValue(
                        parameter,
                        parameter.default,
                        t,
                        i18n.language,
                      ),
                    })}
                  </span>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {data.parameterVersion ? (
        <p className='text-xs text-muted-foreground'>
          {t('process.admin.parameters.versionSaved', {
            version: data.parameterVersion.version,
            when: new Date(data.parameterVersion.savedAt).toLocaleString(
              i18n.language,
              {
                dateStyle: 'medium',
                timeStyle: 'short',
              },
            ),
          })}
        </p>
      ) : data.parameters.length ? (
        <p className='text-xs text-muted-foreground'>
          {t('process.admin.parameters.defaults')}
        </p>
      ) : null}
    </Block>
  );
}

function FlowsBlock({
  data,
}: {
  readonly data: ProcessTypeDetail;
}): ReactElement {
  const { t } = useTranslation();
  const flowsTo = `../../flows?type=${encodeURIComponent(data.type)}`;
  return (
    <Block
      icon={GitBranch}
      tone='violet'
      title={t('process.admin.definition.flows')}
      action={
        <Button
          variant='outline'
          size='sm'
          className='pointer-coarse:min-h-11'
          nativeButton={false}
          render={<Link to={flowsTo} relative='path' />}
        >
          {t('process.admin.definition.openFlows')}
        </Button>
      }
    >
      <p className='text-sm text-muted-foreground'>
        {t(
          data.approval.submitLabel === 'confirm'
            ? 'process.admin.definition.noApproval'
            : 'process.admin.definition.hasApproval',
        )}
      </p>
      {data.approval.flows.length ? (
        <ul className='grid gap-2'>
          {data.approval.flows.map((flow) => (
            <li key={flow.id}>
              <Link
                to={`../../flows/${encodeURIComponent(flow.id)}?type=${encodeURIComponent(data.type)}`}
                relative='path'
                className='flex min-h-11 min-w-0 flex-wrap items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring'
              >
                <span className='min-w-0 flex-1 font-medium break-words'>
                  {flow.title}
                </span>
                {flow.isDefault ? (
                  <StatusBadge tone='info' size='sm'>
                    {t('process.admin.flows.default')}
                  </StatusBadge>
                ) : null}
                <StatusBadge
                  tone={flow.active ? 'success' : 'neutral'}
                  size='sm'
                >
                  {t(
                    flow.active
                      ? 'process.admin.flows.active'
                      : 'process.admin.flows.inactive',
                  )}
                </StatusBadge>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </Block>
  );
}

function VersionsBlock({
  data,
}: {
  readonly data: ProcessTypeDetail;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const versions = useListData<{ data: readonly ParameterVersion[] }>(
    `${typePath(data.type)}/parameters`,
    {
      active: data.parameters.length > 0,
    },
  );
  if (!data.parameters.length) return null;
  const items = versions.data?.data ?? [];
  return (
    <Block
      icon={History}
      tone='slate'
      title={t('process.admin.parameters.versions')}
    >
      {versions.error && !versions.data ? (
        <SettingsError error={versions.error} retry={versions.reload} inline />
      ) : !versions.data ? (
        <Skeleton className='h-16 w-full' />
      ) : items.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('process.admin.parameters.noVersions')}
        </p>
      ) : (
        <ol className='grid gap-2'>
          {items.map((version) => (
            <li
              key={version.id}
              className='grid gap-1 rounded-md border p-2 text-sm'
            >
              <span className='flex flex-wrap items-baseline gap-2'>
                <span className='font-semibold'>
                  {t('process.admin.parameters.versionN', {
                    version: version.version,
                  })}
                </span>
                <time
                  className='text-xs text-muted-foreground'
                  dateTime={version.savedAt}
                >
                  {new Date(version.savedAt).toLocaleString(i18n.language, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </time>
              </span>
              <span className='text-xs break-words text-muted-foreground'>
                {data.parameters
                  .filter(
                    (parameter) => version.values[parameter.name] !== undefined,
                  )
                  .map(
                    (parameter) =>
                      `${t(parameter.title, { defaultValue: parameter.name })}: ${parameterValue(parameter, version.values[parameter.name], t, i18n.language)}`,
                  )
                  .join('; ')}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Block>
  );
}
