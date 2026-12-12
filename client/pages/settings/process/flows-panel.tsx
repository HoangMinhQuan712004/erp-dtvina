import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { BookCheck, ChevronRight, EllipsisVertical, Plus } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link, useNavigate } from 'react-router';

import { refusalOf } from '#components/approval/model';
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
import { cn } from '#lib/utils';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
} from '#hooks/use-submissions';

import { ConfirmAction } from '../shared.js';
import { useProcessCan } from './data.js';
import { useIsMobile } from '#hooks/use-mobile';
import { useRoleCatalog } from '../user-admin/hooks.js';
import {
  APPROVER_VISUAL,
  approverShort,
  approverWho,
  pickOf,
} from './approver-model.js';
import { useFlowPatch } from './flow-patch.js';
import {
  conditionsSentence,
  move,
  removeAt,
  sourceSentence,
  toDefinition,
  type FlowField,
  type FlowListItem,
  type FlowNames,
} from './flow-model.js';

/** The icon and tone of a step: the kind of its first approver. */
function stepVisual(level: FlowListItem['definition']['levels'][number]) {
  const source = level.groups[0]?.sources[0];
  return APPROVER_VISUAL[source ? pickOf(source) : 'other'];
}

/**
 * The flows of one document type as rows (docs/design/lam-lai-5-module.md, "Quy trình duyệt"): "Mọi chứng từ" (the default
 * flow, always last) and one row per conditional flow, each a chain "Người lập gửi → bước → … → Ghi sổ" with a + between
 * the cells. A step opens its Sửa / Xoá menu, a + adds a step right there, and "Thêm trường hợp" makes a new row. Order
 * changes (Lên, Xuống), turning a case off, the full editor and deleting a case sit in the row's menu, so a touch screen
 * needs no drag. A type with no flow yet shows the default row with only its +.
 */
export function FlowsPanel({
  typeKey,
  endLabel,
  flows,
  fields,
  reload,
}: {
  readonly typeKey: string;
  /** What the chain ends in: "Ghi sổ" for accounting documents, "Đã duyệt" for the others. */
  readonly endLabel: string;
  readonly flows: readonly FlowListItem[];
  readonly fields: readonly FlowField[];
  readonly reload: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const canEdit = useProcessCan('approvalFlows');
  const patch = useFlowPatch();
  const mobile = useIsMobile();
  const roleCatalog = useRoleCatalog();
  // Names of the catalog records the conditions name (a supplier), read once by id.
  const [catalogNames, setCatalogNames] = useState<Record<string, string>>({});
  const wanted = new Map<string, Set<string>>();
  for (const flow of flows)
    for (const condition of [
      ...flow.definition.conditions,
      ...flow.definition.levels.flatMap((level) => level.conditions),
    ]) {
      const kind = fields.find((item) => item.name === condition.field)?.kind;
      if (kind !== 'catalog') continue;
      for (const id of Array.isArray(condition.value)
        ? condition.value
        : [condition.value])
        if (typeof id === 'string' && id && !catalogNames[id])
          wanted.set(
            condition.field,
            (wanted.get(condition.field) ?? new Set()).add(id),
          );
    }
  const wantedKey = JSON.stringify(
    [...wanted].map(([field, ids]) => [field, [...ids]]),
  );
  useEffect(() => {
    const groups = JSON.parse(wantedKey) as [string, string[]][];
    for (const [field, ids] of groups)
      void api
        .request<{ data: { id: string; name: string }[] }>({
          path: `documents/${encodeURIComponent(typeKey)}/options/${encodeURIComponent(field)}?ids=${encodeURIComponent(ids.join(','))}`,
        })
        .then((reply) =>
          setCatalogNames((old) => ({
            ...old,
            ...Object.fromEntries(reply.data.map((row) => [row.id, row.name])),
          })),
        )
        .catch(() => undefined);
  }, [api, typeKey, wantedKey]);
  const names: FlowNames = {
    user: () => undefined,
    unit: () => undefined,
    role: (key) => roleCatalog.title(key),
    catalog: (id) => catalogNames[id],
  };
  /** A few words for a step chip: the machine's short name for its approver, or the name the person gave the step. */
  const chipLabel = (
    level: FlowListItem['definition']['levels'][number],
  ): string => {
    const source = level.groups[0]?.sources[0];
    if (!source) return level.title;
    const pick = pickOf(source);
    if (pick === 'user' || pick === 'other') return level.title;
    const short = approverShort(source, fields, t, names);
    const sentence = (text: string) =>
      text.charAt(0).toLocaleUpperCase() + text.slice(1);
    const automatic = new Set([
      short,
      sentence(approverWho(source, fields, t, names)),
      sentence(sourceSentence(source, fields, t, names)),
      pick in APPROVER_VISUAL ? t(`quyTrinh5.approver.${pick}`) : '',
    ]);
    return automatic.has(level.title) ||
      /^(Bước|Step|步骤) \d+$/.test(level.title)
      ? short
      : level.title;
  };
  const [busy, setBusy] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<FlowListItem | null>(null);
  const [removing, setRemoving] = useState<{
    readonly flow: FlowListItem;
    readonly index: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const others = flows.filter((flow) => !flow.isDefault);
  // "Mọi chứng từ" first, the cases under it in the order they are tried.
  const rows: readonly (FlowListItem | null)[] = [
    flows.find((flow) => flow.isDefault) ?? null,
    ...others,
  ];

  async function run(
    key: string,
    request: () => Promise<unknown>,
    done: string,
  ): Promise<boolean> {
    setBusy(key);
    setError(null);
    try {
      await request();
      toaster.show({ type: 'success', title: t(done) });
      reload();
      return true;
    } catch (failure) {
      const message = t(
        isPendingSubmission(failure)
          ? PENDING_SUBMISSION_MESSAGE
          : (refusalOf(failure).key ?? 'process.admin.flows.failed'),
      );
      setError(message);
      toaster.show({ type: 'error', title: message });
      reload();
      return false;
    } finally {
      setBusy(null);
    }
  }

  function moveStep(flow: FlowListItem, index: number, by: -1 | 1): void {
    void run(
      `step:${flow.id}:${index}`,
      () =>
        patch(flow, {
          title: flow.title,
          definition: {
            ...flow.definition,
            levels: move(flow.definition.levels, index, by),
          },
        }),
      'quyTrinh5.step.updated',
    );
  }

  function reorder(index: number, by: -1 | 1): void {
    const ids = move(others, index, by).map((flow) => flow.id);
    void run(
      `order:${index}`,
      () =>
        api.request({
          path: `approvals/types/${encodeURIComponent(typeKey)}/flowOrder`,
          method: 'PUT',
          json: { ids },
        }),
      'process.admin.flows.reordered',
    );
  }

  const stepButtonClass =
    'flex min-h-9 min-w-0 items-center gap-2 rounded-md border bg-card px-2.5 py-1 text-left text-sm font-medium pointer-coarse:min-h-11';
  /** The faint last cell of every chain: what the document becomes once the last step has approved. */
  const endCell = (
    <span className='flex min-h-9 items-center gap-2 rounded-md border border-dashed px-2.5 py-1 text-sm text-muted-foreground pointer-coarse:min-h-11'>
      <IconTile icon={BookCheck} tone='green' size={24} />
      {endLabel}
    </span>
  );
  // A chevron, not a line: when a long chain wraps, a line would be left hanging at the edge of the row, a chevron still reads as "then".
  const line = (
    <ChevronRight
      aria-hidden
      className='mx-0.5 size-4 shrink-0 text-muted-foreground'
    />
  );

  /** The chip of one step: its icon and a few words; the whole sentence and its condition are its tooltip. */
  const stepChip = (
    flow: FlowListItem | null,
    level: FlowListItem['definition']['levels'][number],
    index: number,
    wide: boolean,
  ): ReactElement => {
    const visual = stepVisual(level);
    const full = [
      level.title,
      level.conditions.length
        ? t('chungTu.process.onlyWhen', {
            when: conditionsSentence(
              level.conditions,
              fields,
              t,
              names,
              i18n.language,
              '',
            ),
          })
        : '',
    ]
      .filter(Boolean)
      .join(': ');
    const body = (
      <>
        <IconTile icon={visual.icon} tone={visual.tone} size={24} />
        <span className='min-w-0 break-words'>{chipLabel(level)}</span>
      </>
    );
    if (!(canEdit && flow))
      return (
        <span
          title={full}
          className={cn(stepButtonClass, wide ? 'w-full' : 'max-w-80')}
        >
          {body}
        </span>
      );
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type='button'
              title={full}
              className={cn(
                stepButtonClass,
                wide ? 'w-full' : 'max-w-80',
                'cursor-pointer hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring',
              )}
            />
          }
        >
          {body}
        </DropdownMenuTrigger>
        <DropdownMenuContent align='start'>
          <DropdownMenuItem
            onClick={() =>
              void navigate({
                pathname: `steps/${encodeURIComponent(flow.id)}/${index}`,
              })
            }
          >
            {t('quyTrinh5.chain.edit')}
          </DropdownMenuItem>
          {index > 0 ? (
            <DropdownMenuItem onClick={() => void moveStep(flow, index, -1)}>
              {t('quyTrinh5.chain.moveUp')}
            </DropdownMenuItem>
          ) : null}
          {index < flow.definition.levels.length - 1 ? (
            <DropdownMenuItem onClick={() => void moveStep(flow, index, 1)}>
              {t('quyTrinh5.chain.moveDown')}
            </DropdownMenuItem>
          ) : null}
          {[
            ['insertBefore', index],
            ['insertAfter', index + 1],
          ].map(([key, at]) => (
            <DropdownMenuItem
              key={key}
              onClick={() =>
                void navigate({
                  pathname: 'steps/new',
                  search: `?flow=${encodeURIComponent(flow.id)}&at=${at}`,
                })
              }
            >
              {t(`quyTrinh5.chain.${key}`)}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem
            variant='destructive'
            onClick={() => {
              setError(null);
              setRemoving({ flow, index });
            }}
          >
            {t('quyTrinh5.chain.remove')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const rowMenu = (flow: FlowListItem, label: string, position: number) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant='ghost'
            size='icon'
            className='pointer-coarse:size-11'
            aria-label={t('process.admin.flows.menu', { title: label })}
          />
        }
      >
        <EllipsisVertical aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <DropdownMenuItem
          onClick={() =>
            void navigate({ pathname: `cases/${encodeURIComponent(flow.id)}` })
          }
        >
          {t(canEdit ? 'quyTrinh5.chain.editCase' : 'process.admin.flows.view')}
        </DropdownMenuItem>
        {canEdit && !flow.isDefault ? (
          <>
            <DropdownMenuItem
              disabled={position <= 0 || busy !== null}
              onClick={() => reorder(position, -1)}
            >
              {t('process.admin.flows.up')}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={position >= others.length - 1 || busy !== null}
              onClick={() => reorder(position, 1)}
            >
              {t('process.admin.flows.down')}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={busy !== null}
              onClick={() =>
                void run(
                  `active:${flow.id}`,
                  () => patch(flow, { active: !flow.active }),
                  flow.active
                    ? 'process.admin.flows.deactivated'
                    : 'process.admin.flows.activated',
                )
              }
            >
              {t(
                flow.active
                  ? 'quyTrinh5.chain.pause'
                  : 'quyTrinh5.chain.resume',
              )}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant='destructive'
              onClick={() => {
                setError(null);
                setDeleting(flow);
              }}
            >
              {t('process.admin.flows.delete')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className='grid gap-3'>
      <ol className='grid'>
        {rows.map((flow, rowIndex) => {
          const levels = flow?.definition.levels ?? [];
          const flowParam = flow?.id ?? 'default';
          const position = flow ? others.indexOf(flow) : -1;
          const label = flow
            ? flow.isDefault
              ? t('quyTrinh5.chain.everyDocument')
              : conditionsSentence(
                  flow.definition.conditions,
                  fields,
                  t,
                  names,
                  i18n.language,
                  t('process.admin.flow.condition.always'),
                )
            : t('quyTrinh5.chain.everyDocument');
          const addLink = (
            at: number,
            text?: string,
            small?: boolean,
            quiet?: boolean,
          ) =>
            canEdit ? (
              <Button
                variant={quiet ? 'ghost' : 'outline'}
                size={text ? 'sm' : 'icon-sm'}
                nativeButton={false}
                className={cn(
                  'shrink-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
                  small && 'size-6 rounded-full bg-background',
                )}
                aria-label={t('quyTrinh5.chain.addHere')}
                title={t('quyTrinh5.chain.addHere')}
                render={
                  <Link
                    to={{
                      pathname: 'steps/new',
                      search: `?flow=${encodeURIComponent(flowParam)}&at=${at}`,
                    }}
                  />
                }
              >
                <Plus aria-hidden />
                {text}
              </Button>
            ) : null;
          return (
            <li
              // The default flow may not exist yet; its row then has no id.
              key={flow?.id ?? 'default'}
              className={cn(
                'grid gap-x-4 gap-y-2 pb-3',
                rowIndex > 0 ? 'border-t pt-3' : 'pt-0',
                flow && !flow.active && 'opacity-70',
              )}
            >
              <div className='flex min-w-0 items-center gap-2'>
                <div className='flex min-w-0 flex-1 flex-wrap items-center gap-2'>
                  <span className='min-w-0 text-sm font-semibold break-words'>
                    {label}
                  </span>
                  {flow && !flow.active ? (
                    <StatusBadge tone='neutral' size='sm'>
                      {t('quyTrinh5.chain.off')}
                    </StatusBadge>
                  ) : null}
                </div>
                <div className='flex justify-end md:justify-self-end'>
                  {flow ? rowMenu(flow, label, position) : null}
                </div>
              </div>
              {mobile ? null : (
                <ol
                  className='flex min-w-0 flex-wrap items-center gap-y-2.5'
                  aria-label={label}
                >
                  {/* Each unit carries the connector that LEADS to it, so a step that wraps to a new row starts with "›"
                      (it continues the row above) and no connector is ever left hanging at the end of a row. */}
                  {levels.map((level, index) => (
                    <li key={level.key} className='flex min-w-0 items-center'>
                      {index > 0 ? (
                        // The gap between two steps: a chevron that shows a "+" under the pointer or the keyboard.
                        <span className='group/gap relative flex w-6 shrink-0 items-center justify-center self-stretch'>
                          <ChevronRight
                            aria-hidden
                            className='size-4 shrink-0 text-muted-foreground'
                          />
                          {canEdit ? (
                            <span className='absolute inset-0 flex items-center justify-center opacity-0 group-focus-within/gap:opacity-100 group-hover/gap:opacity-100 pointer-coarse:opacity-0'>
                              {addLink(index, undefined, true)}
                            </span>
                          ) : null}
                        </span>
                      ) : null}
                      {stepChip(flow, level, index, false)}
                    </li>
                  ))}
                  <li className='flex items-center'>
                    {levels.length ? line : null}
                    {addLink(levels.length)}
                  </li>
                  <li className='flex items-center'>
                    {line}
                    {endCell}
                  </li>
                </ol>
              )}
              {mobile ? (
                <ol className='grid gap-2' aria-label={label}>
                  {levels.map((level, index) => (
                    <li
                      key={level.key}
                      className='grid grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-2'
                    >
                      <span className='text-right text-sm text-muted-foreground tabular-nums'>
                        {index + 1}
                      </span>
                      {stepChip(flow, level, index, true)}
                    </li>
                  ))}
                  {canEdit ? (
                    <li className='pl-8'>
                      {addLink(
                        levels.length,
                        t('quyTrinh5.step.add'),
                        false,
                        true,
                      )}
                    </li>
                  ) : null}
                  <li className='pl-8'>{endCell}</li>
                </ol>
              ) : null}
            </li>
          );
        })}
      </ol>
      {canEdit ? (
        <Button
          variant='outline'
          className='justify-self-start pointer-coarse:min-h-11'
          nativeButton={false}
          render={<Link to='cases/new' />}
        >
          <Plus aria-hidden />
          {t('quyTrinh5.chain.addCase')}
        </Button>
      ) : null}
      {error && !deleting && !removing ? (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      ) : null}
      <ConfirmAction
        open={removing !== null}
        title={t('quyTrinh5.chain.removeTitle', {
          title: removing?.flow.definition.levels[removing.index]?.title ?? '',
        })}
        description={t('quyTrinh5.chain.removeHint')}
        confirmLabel={t('quyTrinh5.chain.remove')}
        destructive
        busy={busy === 'remove'}
        error={error}
        onCancel={() => setRemoving(null)}
        onConfirm={() =>
          void (async () => {
            if (!removing) return;
            const { flow, index } = removing;
            const ok = await run(
              'remove',
              () =>
                patch(flow, {
                  title: flow.title,
                  definition: toDefinition({
                    conditions: flow.definition.conditions,
                    levels: removeAt(flow.definition.levels, index),
                  }),
                }),
              'quyTrinh5.step.removed',
            );
            if (ok) setRemoving(null);
          })()
        }
      />
      <ConfirmAction
        open={deleting !== null}
        title={t('process.admin.flows.deleteTitle', {
          title: deleting?.title ?? '',
        })}
        description={t('process.admin.flows.deleteHint')}
        confirmLabel={t('process.admin.flows.delete')}
        destructive
        busy={busy === 'delete'}
        error={error}
        onCancel={() => setDeleting(null)}
        onConfirm={() =>
          void (async () => {
            if (!deleting) return;
            const ok = await run(
              'delete',
              () =>
                api.request({
                  path: `approvals/flows/${encodeURIComponent(deleting.id)}`,
                  method: 'DELETE',
                }),
              'process.admin.flows.deleted',
            );
            if (ok) setDeleting(null);
          })()
        }
      />
    </div>
  );
}
