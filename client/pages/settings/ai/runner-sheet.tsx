import { useToaster } from '@nocobase/app-client';
import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import type {
  RunnerListItem,
  RunnerPatch,
  RunnerRecentRun,
  RunnerSummary,
} from '@nocobase/app-plugin-agents/shared/runners';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { IconTile } from '#components/icon-tile';
import { PendingButton } from '#components/pending-button';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { Skeleton } from '#components/ui/skeleton';
import { Switch } from '#components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';

import { ConfirmAction } from '../shared.js';
import { agoText, bytesText } from '../technical/format.js';
import { AiSheet, AiSheetFrame } from './ai-sheet.js';
import { LoadError, RunnerState } from './bits.js';
import { toolLook } from './looks.js';
import { machineText, percentOf, toolTitle } from './model.js';
import { useLoad } from './use-load.js';

type Tool = NonNullable<RunnerPatch['enabledTools']>[number];

const RUN_COLOUR = {
  queued: 'draft',
  dispatched: 'approved',
  running: 'active',
  completed: 'completed',
  failed: 'cancelled',
  cancelled: 'closed',
} as const;

/** A runner's drawer: general, tools and limits, working folders, recent runs (docs/design/lam-lai-ai-2.md, mục 6). */
export function RunnerSheet({
  runner,
  onClose,
  onChanged,
}: {
  readonly runner: RunnerListItem | undefined;
  readonly onClose: () => void;
  readonly onChanged: () => void;
}): ReactElement {
  return (
    <AiSheet
      open={runner !== undefined}
      onClose={onClose}
      testId='ai-runner-sheet'
    >
      {runner ? (
        <RunnerBody
          key={runner.id}
          listed={runner}
          onClose={onClose}
          onChanged={onChanged}
        />
      ) : null}
    </AiSheet>
  );
}

function RunnerBody({
  listed,
  onClose,
  onChanged,
}: {
  readonly listed: RunnerListItem;
  readonly onClose: () => void;
  readonly onChanged: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const toaster = useToaster();
  const detail = useLoad<RunnerSummary>(`ai:runner:${listed.id}`, () =>
    api.runner(listed.id),
  );
  const runner = detail.data;
  const [form, setForm] = useState<{
    name: string;
    slots: string;
    trust: 'team' | 'ownerOnly';
    acceptJobs: boolean;
    enabled: readonly string[];
    toolSlots: Record<string, string>;
    limits: Record<string, string>;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<'revoke' | 'delete' | 'trust' | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const draft =
    form ??
    (runner
      ? {
          name: runner.name,
          slots: String(runner.slots),
          trust: runner.trust,
          acceptJobs: runner.acceptJobs,
          enabled: runner.enabledTools ?? runner.tools.map((tool) => tool.kind),
          toolSlots: Object.fromEntries(
            Object.entries(runner.toolSlots ?? {}).map(([tool, count]) => [
              tool,
              String(count),
            ]),
          ),
          limits: Object.fromEntries(
            Object.entries(runner.quotaLimits ?? {}).map(([tool, count]) => [
              tool,
              String(count),
            ]),
          ),
        }
      : null);
  const edit = (patch: Partial<NonNullable<typeof draft>>) =>
    draft && setForm({ ...draft, ...patch });

  const whole = (value: string, min: number, max: number) =>
    /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max;
  const nameBad = draft ? draft.name.trim() === '' : false;
  const slotsBad = draft ? !whole(draft.slots, 1, 64) : false;
  const dirty = form !== null;
  const canManage = runner?.canManage ?? false;

  const save = async () => {
    if (!draft || !runner) return;
    setSubmitted(true);
    if (nameBad || slotsBad) return;
    const all = runner.tools.map((tool) => tool.kind);
    const toolSlots = Object.fromEntries(
      Object.entries(draft.toolSlots)
        .filter(([, value]) => value !== '')
        .map(([tool, value]) => [tool, Number(value)]),
    );
    const quotaLimits = Object.fromEntries(
      Object.entries(draft.limits)
        .filter(([, value]) => value !== '')
        .map(([tool, value]) => [tool, Number(value)]),
    );
    const patch: RunnerPatch = {
      name: draft.name.trim(),
      slots: Number(draft.slots),
      acceptJobs: draft.acceptJobs,
      ...(draft.trust !== runner.trust ? { trust: draft.trust } : {}),
      ...(runner.canManageTools !== false
        ? {
            enabledTools:
              draft.enabled.length === all.length
                ? null
                : (draft.enabled as readonly Tool[]),
            toolSlots: Object.keys(toolSlots).length ? toolSlots : null,
            quotaLimits: Object.keys(quotaLimits).length ? quotaLimits : null,
          }
        : {}),
    };
    setBusy(true);
    try {
      await api.updateRunner(runner.id, patch);
      toaster.show({ type: 'success', title: t('aiDesk.runners.saved') });
      onChanged();
      onClose();
    } catch {
      toaster.show({ type: 'error', title: t('aiDesk.runners.saveFailed') });
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!runner || !ask) return;
    if (ask === 'trust') {
      setAsk(null);
      return;
    }
    setBusy(true);
    try {
      if (ask === 'revoke') await api.revokeRunner(runner.id);
      else await api.deleteRunner(runner.id);
      toaster.show({
        type: 'success',
        title: t(
          ask === 'revoke'
            ? 'aiDesk.runners.revoked'
            : 'aiDesk.runners.deleted',
        ),
      });
      setAsk(null);
      onChanged();
      onClose();
    } catch {
      toaster.show({ type: 'error', title: t('aiDesk.runners.saveFailed') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AiSheetFrame
      title={listed.name}
      onClose={onClose}
      footer={
        <>
          <Button variant='outline' onClick={onClose}>
            {t('aiDesk.cancel')}
          </Button>
          {canManage ? (
            <PendingButton
              type='button'
              busy={busy}
              disabled={!dirty}
              onClick={() => void save()}
            >
              {t('aiDesk.save')}
            </PendingButton>
          ) : null}
        </>
      }
    >
      {detail.error ? (
        <div className='p-4'>
          <LoadError error={detail.error} retry={detail.reload} />
        </div>
      ) : !runner || !draft ? (
        <div className='p-4'>
          <Skeleton className='h-40' />
        </div>
      ) : (
        <Tabs
          defaultValue='general'
          className='flex min-h-0 flex-1 flex-col gap-0'
        >
          <div className='shrink-0 overflow-x-auto border-b px-4'>
            <TabsList variant='line' className='w-max'>
              {(['general', 'tools', 'folders', 'runs'] as const).map(
                (value) => (
                  <TabsTrigger key={value} value={value}>
                    {t(`aiDesk.runners.tabs.${value}`)}
                  </TabsTrigger>
                ),
              )}
            </TabsList>
          </div>
          <TabsContent
            value='general'
            className='min-h-0 flex-1 overflow-y-auto p-4 pb-6'
          >
            <div className='flex flex-col gap-5'>
              <div className='flex items-center gap-2'>
                <RunnerState status={runner.status} />
                <span className='text-sm text-muted-foreground'>
                  {machineText(runner.os, runner.arch)}
                </span>
              </div>
              <div className='flex flex-col gap-1.5'>
                <Label htmlFor='ai-runner-name'>
                  {t('aiDesk.runners.name')}
                </Label>
                <Input
                  id='ai-runner-name'
                  value={draft.name}
                  disabled={!canManage}
                  aria-invalid={submitted && nameBad}
                  onChange={(event) => edit({ name: event.target.value })}
                />
                {submitted && nameBad ? (
                  <p className='text-sm text-destructive'>
                    {t('aiDesk.runners.nameRequired')}
                  </p>
                ) : null}
              </div>
              <div className='flex flex-col gap-1.5'>
                <Label htmlFor='ai-runner-slots'>
                  {t('aiDesk.runners.slots')}
                </Label>
                <Input
                  id='ai-runner-slots'
                  type='number'
                  min={1}
                  max={64}
                  className='w-24'
                  value={draft.slots}
                  disabled={!canManage}
                  aria-invalid={submitted && slotsBad}
                  onChange={(event) => edit({ slots: event.target.value })}
                />
                {submitted && slotsBad ? (
                  <p className='text-sm text-destructive'>
                    {t('aiDesk.runners.slotsInvalid')}
                  </p>
                ) : null}
              </div>
              <div className='flex flex-col gap-1.5'>
                <Label>{t('aiDesk.runners.trust')}</Label>
                <ToggleGroup
                  value={[draft.trust]}
                  disabled={!runner.canChangeTrust}
                  onValueChange={(next) => {
                    const value = next[0];
                    if (value === 'team' || value === 'ownerOnly') {
                      if (value === 'team' && runner.trust === 'ownerOnly')
                        setAsk('trust');
                      edit({ trust: value });
                    }
                  }}
                  variant='outline'
                  className='w-fit rounded-lg'
                >
                  <ToggleGroupItem value='ownerOnly' className='rounded-md'>
                    {t('aiDesk.runners.personal')}
                  </ToggleGroupItem>
                  <ToggleGroupItem value='team' className='rounded-md'>
                    {t('aiDesk.runners.team')}
                  </ToggleGroupItem>
                </ToggleGroup>
                {runner.ownerName ? (
                  <span className='text-sm text-muted-foreground'>
                    {runner.ownerName}
                  </span>
                ) : null}
              </div>
              <Label className='justify-between font-medium'>
                {t('aiDesk.runners.acceptJobs')}
                <Switch
                  checked={draft.acceptJobs}
                  disabled={!canManage}
                  onCheckedChange={(on) => edit({ acceptJobs: on })}
                />
              </Label>
              <dl className='grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-sm'>
                <dt className='text-muted-foreground'>
                  {t('aiDesk.runners.version')}
                </dt>
                <dd>
                  {runner.version}
                  {runner.updateVersion
                    ? ` (${t('aiDesk.runners.newer', { version: runner.updateVersion })})`
                    : ''}
                </dd>
                {runner.hostname ? (
                  <>
                    <dt className='text-muted-foreground'>
                      {t('aiDesk.runners.machine')}
                    </dt>
                    <dd className='break-all'>{runner.hostname}</dd>
                  </>
                ) : null}
                <dt className='text-muted-foreground'>
                  {t('aiDesk.runners.lastSeen')}
                </dt>
                <dd>{agoText(runner.lastSeenAt, i18n.language)}</dd>
                {runner.policy ? (
                  <>
                    <dt className='text-muted-foreground'>
                      {t('aiDesk.runners.policy')}
                    </dt>
                    <dd>{t('aiDesk.runners.policySet')}</dd>
                  </>
                ) : null}
                {runner.variables?.length ? (
                  <>
                    <dt className='text-muted-foreground'>
                      {t('aiDesk.runners.variables')}
                    </dt>
                    <dd className='break-words'>
                      {runner.variables.join(', ')}
                    </dd>
                  </>
                ) : null}
              </dl>
              {runner.canRevoke || canManage ? (
                <div className='flex flex-wrap gap-2'>
                  {runner.canRevoke && runner.status !== 'revoked' ? (
                    <Button variant='outline' onClick={() => setAsk('revoke')}>
                      {t('aiDesk.runners.revoke')}
                    </Button>
                  ) : null}
                  {canManage ? (
                    <Button variant='outline' onClick={() => setAsk('delete')}>
                      {t('aiDesk.runners.delete')}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </TabsContent>
          <TabsContent
            value='tools'
            className='min-h-0 flex-1 overflow-y-auto p-4 pb-6'
          >
            <ToolsTab
              runner={runner}
              draft={draft}
              edit={edit}
              canManage={canManage && runner.canManageTools !== false}
              onCleared={() => {
                detail.reload();
                onChanged();
              }}
            />
          </TabsContent>
          <TabsContent
            value='folders'
            className='min-h-0 flex-1 overflow-y-auto p-4 pb-6'
          >
            <FoldersTab runner={runner} />
          </TabsContent>
          <TabsContent
            value='runs'
            className='min-h-0 flex-1 overflow-y-auto p-4 pb-6'
          >
            <RunsTab runnerId={runner.id} />
          </TabsContent>
        </Tabs>
      )}
      <ConfirmAction
        open={ask !== null}
        title={t(`aiDesk.runners.confirm.${ask ?? 'revoke'}.title`)}
        description={t(`aiDesk.runners.confirm.${ask ?? 'revoke'}.body`)}
        confirmLabel={t(`aiDesk.runners.confirm.${ask ?? 'revoke'}.button`)}
        busy={busy}
        destructive={ask !== 'trust'}
        onCancel={() => {
          if (ask === 'trust') edit({ trust: 'ownerOnly' });
          setAsk(null);
        }}
        onConfirm={() => void confirm()}
      />
    </AiSheetFrame>
  );
}

function ToolsTab({
  runner,
  draft,
  edit,
  canManage,
  onCleared,
}: {
  readonly runner: RunnerSummary;
  readonly draft: {
    enabled: readonly string[];
    toolSlots: Record<string, string>;
    limits: Record<string, string>;
  };
  readonly edit: (patch: {
    enabled?: readonly string[];
    toolSlots?: Record<string, string>;
    limits?: Record<string, string>;
  }) => void;
  readonly canManage: boolean;
  readonly onCleared: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const toaster = useToaster();
  const [redetecting, setRedetecting] = useState(false);
  const [now] = useState(() => Date.now());
  if (runner.tools.length === 0)
    return <p className='text-sm'>{t('aiDesk.runners.noTools')}</p>;
  const marks = (runner.quotaUsage ?? []).filter(
    (usage) =>
      usage.exhausted && (!usage.resetsAt || Date.parse(usage.resetsAt) > now),
  );
  return (
    <div className='flex flex-col gap-4'>
      <ul className='flex flex-col divide-y rounded-lg border'>
        {runner.tools.map((tool) => {
          const on = draft.enabled.includes(tool.kind);
          const used = (runner.quotaUsage ?? [])
            .filter(
              (usage) =>
                usage.tool === tool.kind &&
                typeof usage.usedPercent === 'number',
            )
            .map((usage) => usage.usedPercent ?? 0);
          return (
            <li key={tool.kind} className='flex flex-col gap-2 p-3'>
              <div className='flex items-center gap-3'>
                <IconTile
                  icon={toolLook(tool.kind).icon}
                  tone={toolLook(tool.kind).tone}
                  size={32}
                />
                <span className='min-w-0 flex-1'>
                  <span className='block font-medium'>
                    {toolTitle(tool.kind)}
                  </span>
                  <span className='block text-xs text-muted-foreground'>
                    {tool.version}
                    {tool.authenticated
                      ? ''
                      : ` ${t('aiDesk.runners.notSignedIn')}`}
                  </span>
                </span>
                {used.length ? (
                  <span className='text-sm'>
                    {t('aiDesk.runners.used', {
                      percent: percentOf(Math.max(...used)),
                    })}
                  </span>
                ) : null}
                <Switch
                  checked={on}
                  disabled={!canManage}
                  aria-label={t('aiDesk.runners.toolOn', {
                    tool: toolTitle(tool.kind),
                  })}
                  onCheckedChange={(next) =>
                    edit({
                      enabled: next
                        ? [...draft.enabled, tool.kind]
                        : draft.enabled.filter((kind) => kind !== tool.kind),
                    })
                  }
                />
              </div>
              {on ? (
                <div className='flex flex-wrap items-end gap-3'>
                  <label className='flex flex-col gap-1 text-xs text-muted-foreground'>
                    {t('aiDesk.runners.toolSlots')}
                    <Input
                      type='number'
                      min={1}
                      className='h-8 w-20 text-sm text-foreground'
                      value={draft.toolSlots[tool.kind] ?? ''}
                      placeholder={t('aiDesk.runners.noLimit')}
                      disabled={!canManage}
                      onChange={(event) =>
                        edit({
                          toolSlots: {
                            ...draft.toolSlots,
                            [tool.kind]: event.target.value,
                          },
                        })
                      }
                    />
                  </label>
                  <label className='flex flex-col gap-1 text-xs text-muted-foreground'>
                    {t('aiDesk.runners.ceiling')}
                    <Input
                      type='number'
                      min={1}
                      max={100}
                      className='h-8 w-20 text-sm text-foreground'
                      value={draft.limits[tool.kind] ?? ''}
                      placeholder='100'
                      disabled={!canManage}
                      onChange={(event) =>
                        edit({
                          limits: {
                            ...draft.limits,
                            [tool.kind]: event.target.value,
                          },
                        })
                      }
                    />
                  </label>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {marks.length > 0 && runner.canClearQuota ? (
        <div className='flex flex-col gap-2'>
          {marks.map((mark) => (
            <div
              key={`${mark.tool}${mark.scope}${mark.target}${mark.window}`}
              className='flex items-center gap-3 rounded-lg border p-3 text-sm'
            >
              <StatusBadge
                status='cancelled'
                dot={false}
                className='rounded-md'
              >
                {t('aiDesk.runners.exhausted', { tool: toolTitle(mark.tool) })}
              </StatusBadge>
              <span className='min-w-0 flex-1 text-muted-foreground'>
                {mark.resetsAt ? agoText(mark.resetsAt, i18n.language) : ''}
              </span>
              <Button
                variant='outline'
                size='sm'
                onClick={() =>
                  void api
                    .clearQuota(runner.id, {
                      tool: mark.tool,
                      scope: mark.scope,
                      target: mark.target,
                      window: mark.window,
                    })
                    .then(() => {
                      toaster.show({
                        type: 'success',
                        title: t('aiDesk.runners.cleared'),
                      });
                      onCleared();
                    })
                    .catch(() =>
                      toaster.show({
                        type: 'error',
                        title: t('aiDesk.runners.saveFailed'),
                      }),
                    )
                }
              >
                {t('aiDesk.runners.clearMark')}
              </Button>
            </div>
          ))}
        </div>
      ) : null}
      {canManage ? (
        <PendingButton
          type='button'
          variant='outline'
          busy={redetecting}
          className='self-start'
          onClick={() => {
            setRedetecting(true);
            void api
              .updateRunner(runner.id, { redetectTools: true })
              .then(() => {
                toaster.show({
                  type: 'success',
                  title: t('aiDesk.runners.redetected'),
                });
                onCleared();
              })
              .catch(() =>
                toaster.show({
                  type: 'error',
                  title: t('aiDesk.runners.saveFailed'),
                }),
              )
              .finally(() => setRedetecting(false));
          }}
        >
          {t('aiDesk.runners.redetect')}
        </PendingButton>
      ) : null}
    </div>
  );
}

function FoldersTab({
  runner,
}: {
  readonly runner: RunnerSummary;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const folders = useLoad(`ai:runner-folders:${runner.id}`, () =>
    api.runnerWorkspaces(runner.id),
  );
  const usage = runner.workspaceUsage;
  if (folders.error)
    return <LoadError error={folders.error} retry={folders.reload} />;
  if (!folders.data) return <Skeleton className='h-24' />;
  return (
    <div className='flex flex-col gap-4 text-sm'>
      {usage ? (
        <dl className='grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1'>
          <dt className='text-muted-foreground'>
            {t('aiDesk.runners.folderCount')}
          </dt>
          <dd>{usage.count}</dd>
          <dt className='text-muted-foreground'>
            {t('aiDesk.runners.folderSize')}
          </dt>
          <dd>
            {usage.totalBytes !== undefined
              ? bytesText(usage.totalBytes, i18n.language)
              : ''}
          </dd>
          {usage.disk ? (
            <>
              <dt className='text-muted-foreground'>
                {t('aiDesk.runners.diskFree')}
              </dt>
              <dd>{bytesText(usage.disk.freeBytes, i18n.language)}</dd>
            </>
          ) : null}
          <dt className='text-muted-foreground'>
            {t('aiDesk.runners.unpushed')}
          </dt>
          <dd>{usage.unpushedCount}</dd>
        </dl>
      ) : null}
      {folders.data.data.length === 0 ? (
        <p>{t('aiDesk.runners.folderNone')}</p>
      ) : (
        <ul className='flex flex-col divide-y rounded-lg border'>
          {folders.data.data.map((folder) => (
            <li
              key={folder.workDir}
              className='flex items-center gap-3 px-3 py-2'
            >
              <span className='min-w-0 flex-1 truncate font-mono text-xs'>
                {folder.workDir}
              </span>
              <span className='shrink-0 text-muted-foreground'>
                {folder.sizeBytes !== undefined
                  ? bytesText(folder.sizeBytes, i18n.language)
                  : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RunsTab({ runnerId }: { readonly runnerId: string }): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const first = useLoad(`ai:runner-runs:${runnerId}`, () =>
    api.runnerRuns(runnerId),
  );
  const [more, setMore] = useState<readonly RunnerRecentRun[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const next =
    cursor === undefined ? (first.data?.meta.nextCursor ?? null) : cursor;
  if (first.error)
    return <LoadError error={first.error} retry={first.reload} />;
  if (!first.data) return <Skeleton className='h-24' />;
  const rows = [...first.data.data, ...more];
  if (rows.length === 0)
    return <p className='text-sm'>{t('aiDesk.runners.runsNone')}</p>;
  return (
    <div className='flex flex-col gap-3'>
      <ul className='flex flex-col divide-y rounded-lg border text-sm'>
        {rows.map((run) => (
          <li key={run.id} className='flex items-center gap-3 px-3 py-2'>
            <StatusBadge
              status={RUN_COLOUR[run.status] ?? 'draft'}
              dot={false}
              className='rounded-md'
            >
              {t(`aiDesk.runStatus.${run.status}`, {
                defaultValue: run.status,
              })}
            </StatusBadge>
            <span className='min-w-0 flex-1 truncate'>{run.title}</span>
            <span className='shrink-0 text-muted-foreground'>
              {agoText(run.startedAt ?? run.createdAt, i18n.language)}
            </span>
          </li>
        ))}
      </ul>
      {next ? (
        <Button
          variant='outline'
          className='self-start'
          onClick={() =>
            void api.runnerRuns(runnerId, next).then((page) => {
              setMore([...more, ...page.data]);
              setCursor(page.meta.nextCursor);
            })
          }
        >
          {t('aiDesk.runners.runsMore')}
        </Button>
      ) : null}
    </div>
  );
}
