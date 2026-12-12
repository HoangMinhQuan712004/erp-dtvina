import { useTranslation } from '@nocobase/i18n/client';
import type { LifecycleDescription } from '@nocobase/lifecycle';
import { SlidersHorizontal } from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import {
  Link,
  Outlet,
  useNavigate,
  useParams,
  useResolvedPath,
} from 'react-router';
import { usePageBreadcrumb, useToaster } from '@nocobase/app-client';

import { refusalOf } from '#components/approval/model';
import { LifecycleDiagram } from '#components/lifecycle-diagram';
import { Button } from '#components/ui/button';
import { Label } from '#components/ui/label';
import { Skeleton } from '#components/ui/skeleton';
import { Switch } from '#components/ui/switch';
import { useListData } from '#hooks/use-list-data';

import { ConfirmAction, SettingsError } from '../shared.js';
import {
  STATE_KIND,
  typePath,
  useProcessCan,
  useProcessType,
  type ProcessTypeDetail,
} from './data.js';
import { FlowsPanel } from './flows-panel.js';
import { useFlowPatch } from './flow-patch.js';
import type { FlowField, FlowListItem } from './flow-model.js';
import { WorkSteps } from './work-steps.js';

/** What the drawers over a type's page read from it. */
export interface DefinitionOutlet {
  readonly detail: ProcessTypeDetail;
  /** The type's flows, in the order they are tried, the default last. */
  readonly flows: readonly FlowListItem[];
  readonly reload: () => void;
  readonly closeTo: { readonly pathname: string; readonly search: string };
}

/**
 * The page of one document type in System settings › Quy trình duyệt, the right column of the list of types
 * (docs/design/lam-lai-5-module.md, "Quy trình duyệt"): the type's name with its "Cần duyệt" switch and its Tham số
 * button, the flows as rows of steps, the state diagram, what is waiting and the follow-up actions. No block icons, no
 * "Quy trình phiên bản 1" (the version is in the flow's history), no sentence under a heading. Under 768 px it is its own
 * screen with a way back to the list.
 */
export default function ProcessDefinitionPage(): ReactElement {
  const { t } = useTranslation();
  const { type = '' } = useParams();
  const navigate = useNavigate();
  const toaster = useToaster();
  const self = useResolvedPath('.').pathname;
  const detail = useProcessType(type);
  const flowsData = useListData<{ data: readonly FlowListItem[] }>(
    `approvals/flows?type=${encodeURIComponent(type)}`,
    { keepPreviousData: true },
  );
  const fieldsData = useListData<{ data: readonly FlowField[] }>(
    `approvals/types/${encodeURIComponent(type)}/fields`,
  );
  const patch = useFlowPatch();
  const canEditParameters = useProcessCan('parameters');
  const canFlows = useProcessCan('approvalFlows');
  const data = detail.data?.data;
  const flows = flowsData.data?.data ?? [];
  const ordered = [
    ...flows.filter((flow) => !flow.isDefault),
    ...flows.filter((flow) => flow.isDefault),
  ];
  const needsApproval = flows.some(
    (flow) => flow.active && flow.levelCount > 0,
  );
  const [turningOff, setTurningOff] = useState(false);
  const [offError, setOffError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reload = () => {
    detail.reload();
    flowsData.reload();
  };
  const title = data
    ? t(data.title, { defaultValue: data.type })
    : t('process.admin.definition.title');

  // The trail names the type, so the header's way back (a phone's back arrow) returns to the list of types.
  const list = self.replace(/\/[^/]+\/?$/u, '') || '/';
  usePageBreadcrumb([
    {
      label: t('settings.title', { defaultValue: 'System settings' }),
      to: list.replace(/\/process\/definitions$/u, '') || '/',
    },
    { label: t('process.admin.title'), to: list },
    { label: title },
  ]);

  async function turnOff(): Promise<void> {
    setBusy(true);
    setOffError(null);
    try {
      // Without approval every document is confirmed at once: the default flow loses its steps and the cases are paused.
      for (const flow of flows) {
        if (flow.isDefault && flow.levelCount > 0)
          await patch(flow, {
            title: flow.title,
            definition: { ...flow.definition, levels: [] },
          });
        else if (!flow.isDefault && flow.active)
          await patch(flow, { active: false });
      }
      toaster.show({ type: 'success', title: t('quyTrinh5.off.done') });
      setTurningOff(false);
      reload();
    } catch (error) {
      setOffError(t(refusalOf(error).key ?? 'process.admin.flows.failed'));
      reload();
    } finally {
      setBusy(false);
    }
  }

  let body: ReactNode;
  if (detail.error && !data)
    body = <SettingsError error={detail.error} retry={detail.reload} />;
  else if (!data || !flowsData.data)
    body = (
      <div className='grid gap-3' aria-busy='true'>
        <Skeleton className='h-32 w-full' />
        <Skeleton className='h-72 w-full' />
      </div>
    );
  else
    body = (
      <div className='grid gap-4'>
        <Block>
          <FlowsPanel
            typeKey={data.type}
            endLabel={t(
              data.subsystem === 'accounting'
                ? 'quyTrinh5.chain.endPosted'
                : 'quyTrinh5.chain.endApproved',
            )}
            flows={ordered}
            fields={fieldsData.data?.data ?? []}
            reload={reload}
          />
        </Block>
        <Block title={t('quyTrinh5.blocks.diagram')}>
          <Diagram
            description={data.diagram.description}
            canConfigure={canEditParameters}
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
        {data.followUps.length ? (
          <Block title={t('process.admin.definition.followUps')}>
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
                        .map((step: string) =>
                          // A follow-up waits for a transition or for a status (approved, cancelled).
                          t(`process.transitions.${step}`, {
                            defaultValue: String(
                              t(`docs.statuses.${step}`, {
                                defaultValue: step,
                              }),
                            ),
                          }),
                        )
                        .join(', '),
                    })}
                  </span>
                </li>
              ))}
            </ul>
          </Block>
        ) : null}
        <WorkSteps type={data.type} />
      </div>
    );

  return (
    <div className='grid min-w-0 gap-4'>
      <header className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2'>
        <h2 className='min-w-0 flex-1 text-lg font-semibold break-words'>
          {title}
        </h2>
        {data && data.parameters.length > 0 && canEditParameters ? (
          <Button
            variant='outline'
            className='pointer-coarse:min-h-11'
            nativeButton={false}
            render={<Link to='parameters' />}
          >
            <SlidersHorizontal aria-hidden />
            {t('quyTrinh5.parameters')}
          </Button>
        ) : null}
        {data && flowsData.data && canFlows ? (
          <div className='flex min-h-9 items-center gap-2 pointer-coarse:min-h-11'>
            <Switch
              id='process-needs-approval'
              checked={needsApproval}
              onCheckedChange={(checked) => {
                if (checked) void navigate('steps/new?flow=default&at=0');
                else {
                  setOffError(null);
                  setTurningOff(true);
                }
              }}
            />
            <Label htmlFor='process-needs-approval'>
              {t('quyTrinh5.needsApproval')}
            </Label>
          </div>
        ) : null}
      </header>
      {body}
      {data ? (
        <Outlet
          context={
            {
              detail: data,
              flows: ordered,
              reload,
              closeTo: { pathname: self, search: '' },
            } satisfies DefinitionOutlet
          }
        />
      ) : null}
      <ConfirmAction
        open={turningOff}
        title={t('quyTrinh5.off.title', { type: title })}
        description={t('quyTrinh5.off.hint')}
        confirmLabel={t('quyTrinh5.off.action')}
        destructive
        busy={busy}
        error={offError}
        onCancel={() => setTurningOff(false)}
        onConfirm={() => void turnOff()}
      />
    </div>
  );
}

function Block({
  title,
  children,
}: {
  readonly title?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className='grid min-w-0 gap-2 rounded-lg border bg-card px-4 pt-3 pb-4'>
      {title ? (
        <h3 className='text-sm font-semibold break-words'>{title}</h3>
      ) : null}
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
    // Left to right was tried: five states and their return wires shrink to a third of their size, unreadable. A
    // column centred in the card keeps the text at full size.
    <div className='mx-auto w-full max-w-lg min-w-0'>
      <LifecycleDiagram
        // Text never shrinks below its normal size: on a narrow screen the drawing is wider than its frame and is panned.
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
    </div>
  );
}

/** What is waiting on this type: the latest documents in Đang duyệt, and the way to the whole history. */
function PendingBlock({
  type,
}: {
  readonly type: string;
}): ReactElement | null {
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
  // Nothing waiting is not worth a block of its own (docs/design/lam-lai-5-module.md, principle 5: no empty things).
  if (runs.data && items.length === 0) return null;
  return (
    <section className='grid min-w-0 gap-2 rounded-lg border bg-card px-4 pt-3 pb-4'>
      <div className='flex min-w-0 flex-wrap items-center gap-2'>
        <h3 className='min-w-0 flex-1 text-sm font-semibold break-words'>
          {t('chungTu.process.waiting', { count: runs.data?.data.total ?? 0 })}
        </h3>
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
      </div>
      {runs.error && !runs.data ? (
        <SettingsError error={runs.error} retry={runs.reload} inline />
      ) : !runs.data ? (
        <Skeleton className='h-12 w-full' />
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
    </section>
  );
}
