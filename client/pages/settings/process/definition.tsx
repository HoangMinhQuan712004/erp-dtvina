import { useTranslation } from '@nocobase/i18n/client';
import type { LifecycleDescription } from '@nocobase/lifecycle';
import {
  ArrowLeft,
  FileText,
  GitBranch,
  History,
  ListChecks,
  Plus,
  SlidersHorizontal,
  UserRoundCheck,
  Zap,
} from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import {
  Link,
  Outlet,
  useNavigate,
  useParams,
  useResolvedPath,
} from 'react-router';

import { documentTypeTone } from '#components/command-palette-model';
import { IconTile } from '#components/icon-tile';
import { LifecycleDiagram } from '#components/lifecycle-diagram';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';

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
import { FlowsPanel } from './flows-panel.js';
import { WorkSteps } from './work-steps.js';

/** What the parameters dialog reads from the page under it. */
export interface DefinitionOutlet {
  readonly detail: ProcessTypeDetail;
  readonly reload: () => void;
  readonly closeTo: { readonly pathname: string; readonly search: string };
}

/**
 * The page of one document type in System settings › Quy trình, shown in the right column of the list of types
 * (docs/design/lam-lai-chung-tu.md, mục 2.1): who approves (the flows and their steps, "Thêm bước duyệt"), the diagram,
 * the parameters and their versions, what is waiting and the follow-up actions.
 *
 * Application change (2026-12-12): this was a drawer over the list of types and the tab Luồng duyệt held the flows; the
 * two are one screen now. Nothing is folded away. Under 768 px it is its own screen with a way back to the list.
 */
export default function ProcessDefinitionPage(): ReactElement {
  const { t } = useTranslation();
  const { type = '' } = useParams();
  const navigate = useNavigate();
  const self = useResolvedPath('.').pathname;
  const detail = useProcessType(type);
  // A step saved in the drawer changes the flows block: a new key reads it again.
  const [stamp, setStamp] = useState(0);
  const reload = () => {
    detail.reload();
    setStamp((old) => old + 1);
  };
  const canParameters = useProcessCan('parameters');
  const canFlows = useProcessCan('approvalFlows');
  const data = detail.data?.data;
  const title = data
    ? t(data.title, { defaultValue: data.type })
    : t('process.admin.definition.title');
  const tone = documentTypeTone(type);

  let body: ReactNode;
  if (detail.error && !data)
    body = <SettingsError error={detail.error} retry={detail.reload} />;
  else if (!data)
    body = (
      <div className='grid gap-3' aria-busy='true'>
        <Skeleton className='h-40 w-full' />
        <Skeleton className='h-72 w-full' />
      </div>
    );
  else
    body = (
      <div className='grid gap-4'>
        <Block
          icon={UserRoundCheck}
          tone='violet'
          title={t('chungTu.process.whoApproves')}
        >
          <FlowsPanel
            key={stamp}
            typeKey={data.type}
            onChanged={detail.reload}
            actions={({ flows }) => (
              <div className='flex flex-wrap items-center gap-2'>
                <p className='min-w-0 flex-1 text-sm text-muted-foreground'>
                  {flows.length === 0
                    ? t('chungTu.process.noneYet')
                    : t('chungTu.process.tryOrder')}
                </p>
                {canFlows ? (
                  <Button
                    nativeButton={false}
                    className='max-md:hidden pointer-coarse:min-h-11'
                    render={<Link to='steps/new' />}
                  >
                    <Plus aria-hidden />
                    {t('chungTu.process.addStep')}
                  </Button>
                ) : null}
              </div>
            )}
          />
          {canFlows ? (
            <div className='grid gap-2 border-t pt-3'>
              <p className='text-sm text-muted-foreground'>
                {t('chungTu.process.conditionalHint')}
              </p>
              <Button
                variant='outline'
                className='justify-self-start pointer-coarse:min-h-11'
                nativeButton={false}
                render={
                  <Link
                    to={`../../flows/new?type=${encodeURIComponent(data.type)}`}
                    relative='path'
                  />
                }
              >
                <GitBranch aria-hidden />
                {t('chungTu.process.addConditional')}
              </Button>
            </div>
          ) : null}
        </Block>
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
        <PendingBlock type={data.type} />
        {data.parameters.length ? (
          <>
            <ParametersBlock data={data} canEdit={canParameters} />
            <VersionsBlock data={data} />
          </>
        ) : null}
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
                          // A follow-up waits for a transition or for a status (approved, cancelled).
                          t(`process.transitions.${step}`, {
                            defaultValue: t(`docs.statuses.${step}`, {
                              defaultValue: step,
                            }),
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
        {canFlows ? (
          // Under 768 px the main action stays in reach while the page scrolls (docs/design/lam-lai-chung-tu.md, 2.1);
          // the inline button above is hidden there so the page has one "Thêm bước duyệt".
          <div className='sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 md:hidden'>
            <Button
              nativeButton={false}
              className='w-full shadow-md pointer-coarse:min-h-11'
              render={<Link to='steps/new' />}
            >
              <Plus aria-hidden />
              {t('chungTu.process.addStep')}
            </Button>
          </div>
        ) : null}
      </div>
    );

  return (
    <div className='grid min-w-0 gap-4'>
      <header className='flex min-w-0 items-center gap-3'>
        <Button
          variant='ghost'
          size='icon'
          className='pointer-coarse:size-11 md:hidden'
          nativeButton={false}
          aria-label={t('chungTu.process.backToList')}
          render={<Link to='..' relative='path' />}
        >
          <ArrowLeft aria-hidden />
        </Button>
        <IconTile icon={FileText} tone={tone} size={32} />
        <div className='grid min-w-0 flex-1'>
          <h2 className='text-lg font-semibold break-words'>{title}</h2>
          {data ? (
            <p className='text-sm text-muted-foreground'>
              {t(
                data.versions.some((version) => version !== data.processVersion)
                  ? 'process.admin.definition.subtitle'
                  : 'process.admin.definition.subtitleOne',
                {
                  version: data.processVersion,
                  versions: data.versions.join(', '),
                },
              )}
            </p>
          ) : null}
        </div>
      </header>
      {body}
      {data ? (
        <Outlet
          context={
            {
              detail: data,
              reload,
              closeTo: { pathname: self, search: '' },
            } satisfies DefinitionOutlet
          }
        />
      ) : null}
    </div>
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
  canEdit,
}: {
  readonly data: ProcessTypeDetail;
  readonly canEdit: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <Block
      icon={SlidersHorizontal}
      tone='lime'
      title={t('process.admin.parameters.title')}
      action={
        canEdit && data.parameters.length ? (
          <Button
            variant='outline'
            size='sm'
            className='pointer-coarse:min-h-11'
            nativeButton={false}
            render={<Link to='parameters' />}
          >
            <SlidersHorizontal aria-hidden />
            {t('process.admin.parameters.edit')}
          </Button>
        ) : undefined
      }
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

/** What is waiting on this type: the latest documents in Đang duyệt, and the way to the whole history. */
function PendingBlock({ type }: { readonly type: string }): ReactElement {
  const { t, i18n } = useTranslation();
  const runs = useListData<{
    data: {
      items: readonly {
        id: string;
        number?: string | null;
        createdAt?: string | null;
      }[];
      total: number;
    };
  }>(`${typePath(type)}/runs?pendingApproval=true&limit=5`, {
    keepPreviousData: true,
  });
  const items = runs.data?.data.items ?? [];
  return (
    <Block
      icon={History}
      tone='amber'
      title={t('chungTu.process.waiting', {
        count: runs.data?.data.total ?? 0,
      })}
      action={
        <Button
          variant='outline'
          size='sm'
          className='pointer-coarse:min-h-11'
          nativeButton={false}
          render={
            <Link
              to={`../../runs?type=${encodeURIComponent(type)}&pendingApproval=true`}
              relative='path'
            />
          }
        >
          {t('chungTu.process.seeAll')}
        </Button>
      }
    >
      {runs.error && !runs.data ? (
        <SettingsError error={runs.error} retry={runs.reload} inline />
      ) : !runs.data ? (
        <Skeleton className='h-12 w-full' />
      ) : items.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('chungTu.process.waitingNone')}
        </p>
      ) : (
        <ul className='grid gap-1'>
          {items.map((item) => (
            <li key={item.id}>
              <Link
                to={`../../runs/${encodeURIComponent(type)}/${encodeURIComponent(item.id)}`}
                relative='path'
                className='flex min-h-11 items-center justify-between gap-3 rounded-md px-2 text-sm hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring'
              >
                <span className='font-medium'>{item.number ?? item.id}</span>
                {item.createdAt ? (
                  <time
                    className='text-xs text-muted-foreground'
                    dateTime={item.createdAt}
                  >
                    {new Date(item.createdAt).toLocaleDateString(i18n.language)}
                  </time>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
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
