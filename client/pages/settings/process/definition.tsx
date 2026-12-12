import { useTranslation } from '@nocobase/i18n/client';
import { BookCheck, Network, SlidersHorizontal } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import {
  Link,
  Outlet,
  useNavigate,
  useOutletContext,
  useParams,
  useResolvedPath,
} from 'react-router';
import { useApiClient, usePageBreadcrumb, useToaster } from '@nocobase/app-client';

import { refusalOf } from '#components/approval/model';
import { IconTile } from '#components/icon-tile';
import { Button } from '#components/ui/button';
import { Label } from '#components/ui/label';
import { Skeleton } from '#components/ui/skeleton';
import { Switch } from '#components/ui/switch';
import { useListData } from '#hooks/use-list-data';

import { ConfirmAction, SettingsError } from '../shared.js';
import {
  typePath,
  useProcessCan,
  useProcessType,
  type ProcessTypeDetail,
} from './data.js';
import type { TypesOutlet } from './definitions.js';
import { FlowsPanel } from './flows-panel.js';
import { useFlowPatch } from './flow-patch.js';
import {
  newGroup,
  newLevel,
  toDefinition,
  type FlowField,
  type FlowListItem,
} from './flow-model.js';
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
 * (docs/design/lam-lai-5-module.md; docs/design/vong-2-danh-so-quy-trinh.md): the type's name with its "Cần duyệt"
 * switch, "Sơ đồ" (a drawer, shown only while approval is on) and "Tham số". With approval off the page is one line
 * ("Ghi sổ ngay khi lưu"); with it on, the flows as rows of steps, what is waiting and the follow-up actions. No block icons, no
 * "Quy trình phiên bản 1" (the version is in the flow's history), no sentence under a heading. Under 768 px it is its own
 * screen with a way back to the list.
 */
export default function ProcessDefinitionPage(): ReactElement {
  const { t } = useTranslation();
  const { type = '' } = useParams();
  const navigate = useNavigate();
  const toaster = useToaster();
  const api = useApiClient();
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
  const around = useOutletContext<TypesOutlet | undefined>();
  const reload = () => {
    detail.reload();
    flowsData.reload();
    around?.reloadTypes();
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

  /**
   * Turning approval on for the first time: the machine writes the first step ("Trưởng đơn vị của người lập", the
   * drawer's own default) and opens it, so the person only has to change who approves
   * (docs/design/vong-2-danh-so-quy-trinh.md). A type that already has steps just turns them back on from the drawer.
   */
  async function turnOn(): Promise<void> {
    setBusy(true);
    try {
      let flow: FlowListItem | undefined = flows.find((item) => item.isDefault);
      if (!flow) {
        const created = await api.request<{ data: { id: string } }>({
          path: `approvals/types/${encodeURIComponent(type)}/defaultFlow`,
          method: 'POST',
        });
        flow = (
          await api.request<{ data: FlowListItem }>({
            path: `approvals/flows/${encodeURIComponent(created.data.id)}`,
          })
        ).data;
      }
      if (!flow) return;
      if (flow.definition.levels.length === 0) {
        const level = newLevel(0, t('quyTrinh5.approver.head1'));
        await patch(flow, {
          title: flow.title,
          definition: toDefinition({
            conditions: flow.definition.conditions,
            levels: [{ ...level, groups: [newGroup()] }],
          }),
        });
      }
      reload();
      void navigate(`steps/${encodeURIComponent(flow.id)}/0`);
    } catch (error) {
      toaster.show({
        type: 'error',
        title: t(refusalOf(error).key ?? 'quyTrinh6.turnOnFailed'),
      });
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
        {needsApproval ? (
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
        ) : (
          <p className='flex min-h-11 items-center gap-2 rounded-lg border bg-card px-4 text-sm'>
            <IconTile icon={BookCheck} tone='green' size={24} />
            {t(
              data.subsystem === 'accounting'
                ? 'quyTrinh6.offPosted'
                : 'quyTrinh6.offApproved',
            )}
          </p>
        )}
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
        <h2 className='min-w-0 flex-1 basis-48 text-lg font-semibold break-words'>
          {title}
        </h2>
        <div className='flex min-w-0 flex-wrap items-center justify-end gap-2'>
          {data && needsApproval ? (
            <Button
              variant='outline'
              nativeButton={false}
              render={<Link to='diagram' />}
            >
              <Network aria-hidden />
              {t('quyTrinh6.diagramButton')}
            </Button>
          ) : null}
          {data && data.parameters.length > 0 && canEditParameters ? (
            <Button
              variant='outline'
              nativeButton={false}
              render={<Link to='parameters' />}
            >
              <SlidersHorizontal aria-hidden />
              {t('quyTrinh5.parameters')}
            </Button>
          ) : null}
          {data && flowsData.data && canFlows ? (
            <div className='flex min-h-9 shrink-0 items-center gap-2 whitespace-nowrap pointer-coarse:min-h-11'>
              <Switch
                id='process-needs-approval'
                checked={needsApproval}
                disabled={busy}
                onCheckedChange={(checked) => {
                  if (checked) void turnOn();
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
        </div>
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
