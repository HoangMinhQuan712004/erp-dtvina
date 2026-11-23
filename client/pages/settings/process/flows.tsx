import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowDown,
  ArrowUp,
  EllipsisVertical,
  GitBranch,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link, Outlet, useNavigate, useSearchParams } from 'react-router';

import { ChoiceSelect } from '#components/approval/choice-select';
import { refusalOf } from '#components/approval/model';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Label } from '#components/ui/label';
import { Skeleton } from '#components/ui/skeleton';
import { Switch } from '#components/ui/switch';
import { useListData } from '#hooks/use-list-data';
import { cn } from '#lib/utils';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  useSubmissions,
} from '#hooks/use-submissions';

import { SettingsModulePage } from '../settings-module-page.js';
import { ConfirmAction, SettingsError } from '../shared.js';
import {
  pickType,
  PROCESS_TONE,
  useProcessCan,
  useProcessTypes,
} from './data.js';
import {
  conditionsSentence,
  move,
  type FlowField,
  type FlowListItem,
  type FlowNames,
} from './flow-model.js';

const NAMES: FlowNames = {
  user: () => undefined,
  unit: () => undefined,
  role: (key) => key,
};

/**
 * Tab Luồng duyệt (approval.md, "Giao diện: chi tiết"): pick a document type, then its flows in the order they are
 * tried, the default flow always last. Each row: its title, its conditions in words, how many levels, its version and
 * whether it is in use. Order changes with Lên and Xuống in the row's menu, so a touch screen needs no drag.
 */
export default function ProcessFlowsPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const types = useProcessTypes();
  const canEdit = useProcessCan('approvalFlows');
  const type = pickType(types.data?.data, params.get('type'));
  const flows = useListData<{ data: readonly FlowListItem[] }>(
    `approvals/flows?type=${encodeURIComponent(type?.type ?? '-')}`,
    { active: Boolean(type), keepPreviousData: true },
  );
  const fields = useListData<{ data: readonly FlowField[] }>(
    `approvals/types/${encodeURIComponent(type?.type ?? '-')}/fields`,
    { active: Boolean(type) },
  );
  const [busy, setBusy] = useState<string | null>(null);
  // Turning a flow on or off writes a new flow version: one operation key per click, reused by its retries (submission.md).
  // One controller per flow and version: once the flow has a new version, the earlier switch's outcome is known.
  const submissions = useSubmissions();
  const [deleting, setDeleting] = useState<FlowListItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const items = flows.data?.data ?? [];
  const ordered = [
    ...items.filter((flow) => !flow.isDefault),
    ...items.filter((flow) => flow.isDefault),
  ];
  const others = ordered.filter((flow) => !flow.isDefault);
  const hasDefault = items.some((flow) => flow.isDefault);
  const typeQuery = type ? `?type=${encodeURIComponent(type.type)}` : '';

  async function run(
    key: string,
    request: () => Promise<unknown>,
    done: string,
  ): Promise<void> {
    setBusy(key);
    try {
      await request();
      toaster.show({ type: 'success', title: t(done) });
      flows.reload();
    } catch (error) {
      toaster.show({
        type: 'error',
        title: t(
          isPendingSubmission(error)
            ? PENDING_SUBMISSION_MESSAGE
            : (refusalOf(error).key ?? 'process.admin.flows.failed'),
        ),
      });
      flows.reload();
    } finally {
      setBusy(null);
    }
  }

  function toggle(flow: FlowListItem, active: boolean): Promise<unknown> {
    const json = { active, expectedVersion: flow.version };
    return submissions.run(flow.id, String(flow.version), json, (key, signal) =>
      api.request({
        path: `approvals/flows/${encodeURIComponent(flow.id)}`,
        method: 'PATCH',
        json,
        headers: { 'Idempotency-Key': key },
        signal,
      }),
    );
  }

  function reorder(index: number, by: -1 | 1): void {
    if (!type) return;
    const ids = move(others, index, by).map((flow) => flow.id);
    void run(
      `order:${index}`,
      () =>
        api.request({
          path: `approvals/types/${encodeURIComponent(type.type)}/flowOrder`,
          method: 'PUT',
          json: { ids },
        }),
      'process.admin.flows.reordered',
    );
  }

  return (
    <SettingsModulePage
      description={t('process.admin.flows.description')}
      primaryAction={
        canEdit && type
          ? {
              label: t('process.admin.flows.new'),
              icon: Plus,
              render: <Link to={{ pathname: 'new', search: typeQuery }} />,
            }
          : undefined
      }
    >
      <div className='grid gap-4'>
        {types.error && !types.data ? (
          <SettingsError error={types.error} retry={types.reload} />
        ) : !types.data ? (
          <Skeleton className='h-11 w-full max-w-sm' />
        ) : !type ? (
          <EmptyState
            icon={GitBranch}
            tone={PROCESS_TONE}
            title={t('process.admin.definitions.emptyTitle')}
            description={t('process.admin.definitions.emptyDescription')}
          />
        ) : (
          <>
            <div className='grid max-w-sm gap-2'>
              <Label htmlFor='process-flows-type'>
                {t('process.admin.flows.type')}
              </Label>
              <ChoiceSelect
                id='process-flows-type'
                value={type.type}
                onChange={(value) => {
                  const next = new URLSearchParams(params);
                  next.set('type', value);
                  setParams(next, { replace: true });
                }}
                options={(types.data.data ?? []).map((item) => ({
                  value: item.type,
                  label: t(item.title, { defaultValue: item.type }),
                }))}
              />
            </div>
            {flows.error && !flows.data ? (
              <SettingsError error={flows.error} retry={flows.reload} />
            ) : !flows.data ? (
              <div className='grid gap-2' aria-busy='true'>
                <Skeleton className='h-20 w-full' />
                <Skeleton className='h-20 w-full' />
              </div>
            ) : ordered.length === 0 ? (
              <EmptyState
                icon={GitBranch}
                tone={PROCESS_TONE}
                title={t('process.admin.flows.emptyTitle')}
                description={t('process.admin.flows.emptyDescription')}
                action={
                  canEdit ? (
                    <Button
                      className='pointer-coarse:min-h-11'
                      disabled={busy !== null}
                      onClick={() =>
                        void run(
                          'default',
                          () =>
                            api.request({
                              path: `approvals/types/${encodeURIComponent(type.type)}/defaultFlow`,
                              method: 'POST',
                            }),
                          'process.admin.flows.defaultCreated',
                        )
                      }
                    >
                      <Plus aria-hidden />
                      {t('process.admin.flows.createDefault')}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <ol
                className='grid gap-2'
                aria-label={t('process.admin.flows.listLabel')}
              >
                {ordered.map((flow, index) => {
                  const position = others.indexOf(flow);
                  return (
                    <li
                      key={flow.id}
                      className={cn(
                        'grid gap-3 rounded-lg border bg-card p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center',
                        !flow.active && 'opacity-75',
                      )}
                    >
                      <span className='flex items-center gap-3 sm:contents'>
                        <IconTile
                          icon={GitBranch}
                          tone={flow.isDefault ? 'slate' : 'violet'}
                          size={32}
                        />
                        <span className='sr-only'>
                          {t('process.admin.flows.position', {
                            index: index + 1,
                          })}
                        </span>
                      </span>
                      <div className='grid min-w-0 gap-1'>
                        <div className='flex min-w-0 flex-wrap items-center gap-2'>
                          <Link
                            to={{
                              pathname: encodeURIComponent(flow.id),
                              search: typeQuery,
                            }}
                            className='min-w-0 text-sm font-semibold break-words hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
                          >
                            {flow.title}
                          </Link>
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
                        </div>
                        <p className='text-sm break-words text-muted-foreground'>
                          {flow.isDefault
                            ? t('process.admin.flows.defaultWhen')
                            : conditionsSentence(
                                flow.definition.conditions,
                                fields.data?.data ?? [],
                                t,
                                NAMES,
                                i18n.language,
                                t('process.admin.flow.condition.always'),
                              )}
                        </p>
                        <p className='flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground'>
                          <span>
                            {flow.levelCount
                              ? t('process.admin.flows.levels', {
                                  count: flow.levelCount,
                                })
                              : t('process.admin.flows.noLevels')}
                          </span>
                          <span>
                            {t('process.admin.flows.version', {
                              version: flow.version,
                            })}
                          </span>
                        </p>
                      </div>
                      <div className='flex items-center justify-end gap-2'>
                        {canEdit && !flow.isDefault ? (
                          <label className='flex min-h-11 items-center gap-2 text-sm md:pointer-fine:min-h-9'>
                            <Switch
                              checked={flow.active}
                              disabled={busy !== null}
                              aria-label={t(
                                'process.admin.flows.activeToggle',
                                { title: flow.title },
                              )}
                              onCheckedChange={(checked) =>
                                void run(
                                  `active:${flow.id}`,
                                  () => toggle(flow, checked),
                                  checked
                                    ? 'process.admin.flows.activated'
                                    : 'process.admin.flows.deactivated',
                                )
                              }
                            />
                            <span className='max-sm:sr-only'>
                              {t('process.admin.flows.inUse')}
                            </span>
                          </label>
                        ) : null}
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                variant='ghost'
                                size='icon'
                                className='pointer-coarse:size-11'
                                aria-label={t('process.admin.flows.menu', {
                                  title: flow.title,
                                })}
                              />
                            }
                          >
                            <EllipsisVertical aria-hidden />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align='end'>
                            <DropdownMenuItem
                              onClick={() =>
                                void navigate({
                                  pathname: encodeURIComponent(flow.id),
                                  search: typeQuery,
                                })
                              }
                            >
                              <Pencil aria-hidden />
                              {t(
                                canEdit
                                  ? 'process.admin.flows.edit'
                                  : 'process.admin.flows.view',
                              )}
                            </DropdownMenuItem>
                            {canEdit && !flow.isDefault ? (
                              <>
                                <DropdownMenuItem
                                  disabled={position <= 0 || busy !== null}
                                  onClick={() => reorder(position, -1)}
                                >
                                  <ArrowUp aria-hidden />
                                  {t('process.admin.flows.up')}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  disabled={
                                    position >= others.length - 1 ||
                                    busy !== null
                                  }
                                  onClick={() => reorder(position, 1)}
                                >
                                  <ArrowDown aria-hidden />
                                  {t('process.admin.flows.down')}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  variant='destructive'
                                  onClick={() => {
                                    setDeleteError(null);
                                    setDeleting(flow);
                                  }}
                                >
                                  <Trash2 aria-hidden />
                                  {t('process.admin.flows.delete')}
                                </DropdownMenuItem>
                              </>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {canEdit && flows.data && ordered.length > 0 && !hasDefault ? (
              <Button
                variant='outline'
                className='justify-self-start pointer-coarse:min-h-11'
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    'default',
                    () =>
                      api.request({
                        path: `approvals/types/${encodeURIComponent(type.type)}/defaultFlow`,
                        method: 'POST',
                      }),
                    'process.admin.flows.defaultCreated',
                  )
                }
              >
                {t('process.admin.flows.createDefault')}
              </Button>
            ) : null}
          </>
        )}
      </div>
      <ConfirmAction
        open={deleting !== null}
        title={t('process.admin.flows.deleteTitle', {
          title: deleting?.title ?? '',
        })}
        description={t('process.admin.flows.deleteHint')}
        confirmLabel={t('process.admin.flows.delete')}
        destructive
        busy={busy === 'delete'}
        error={deleteError}
        onCancel={() => setDeleting(null)}
        onConfirm={() =>
          void (async () => {
            if (!deleting) return;
            setBusy('delete');
            try {
              await api.request({
                path: `approvals/flows/${encodeURIComponent(deleting.id)}`,
                method: 'DELETE',
              });
              toaster.show({
                type: 'success',
                title: t('process.admin.flows.deleted'),
              });
              setDeleting(null);
              flows.reload();
            } catch (error) {
              setDeleteError(
                t(refusalOf(error).key ?? 'process.admin.flows.failed'),
              );
            } finally {
              setBusy(null);
            }
          })()
        }
      />
      <Outlet context={{ reload: flows.reload }} />
    </SettingsModulePage>
  );
}
