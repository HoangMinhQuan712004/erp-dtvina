/**
 * One role (short edition; storage/ui-workflow/qt-bo-o/de-bai-vai-tro.md): Quyền, Người, Nhật ký. Everything changed
 * on Quyền is saved at once with the role's revision; a save refused keeps the changes on the screen.
 */
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  ChevronLeft,
  Copy,
  Ellipsis,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';

import { CellSaveBar } from '#components/cell-edit/index';
import { IconTile } from '#components/icon-tile';
import { DetailTabs } from '#components/list-detail';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { refusalOf } from '#components/excel/model';
import { useFeatureOff } from '#lib/features';

import { useRolePermission, useSettingsData } from '../../hooks.js';
import { AssigneesPanel } from '../assignees-panel.js';
import { rolePath, useCatalog, useTitle } from '../data.js';
import type { RoleDetail } from '../model.js';
import { RoleDeleteDialog } from '../role-delete-dialog.js';
import { RoleInfoDialog } from '../role-info-dialog.js';
import { PermissionHistory } from '../trail.js';
import { LevelGrid } from './grid.js';
import {
  bodyOf,
  changeCount,
  COLUMNS,
  LEVELS,
  subsystemOf,
  commonScope,
  EMPTY,
  levelOf,
  ownRows,
  ownsItem,
  ownsType,
  savedScope,
  type Column,
  type Draft,
  type Levels,
} from './model.js';
import { roleLook, useWord } from './look.js';
import {
  ApprovalCard,
  AssistantCard,
  PriceCard,
  ReceiverCard,
  ScopeCard,
  SystemCard,
  type ApprovalStep,
  type ReceiverModule,
} from './sections.js';
import { ChangeSummary } from './summary.js';
import { TypeTable } from './types.js';

type Detail = RoleDetail & { readonly levels: Levels };

interface ReceiversView {
  readonly role: null | {
    readonly holders: readonly { readonly id: string; readonly name: string }[];
    readonly headsCover: boolean;
    readonly heads: readonly { readonly id: string; readonly name: string }[];
  };
  readonly modules: readonly ReceiverModule[];
}

/** The settings rows of "Cài đặt hệ thống", in the menu's order. */
const SYSTEM = [
  'company',
  'features',
  'organization',
  'users',
  'roles',
  'approvals',
  'catalogs',
  'numbering',
  'printing',
  'notifications',
  'audit',
  'agents',
  'system',
  'personalKeys',
] as const;

const TABS = ['permissions', 'people', 'log'] as const;
type Tab = (typeof TABS)[number];

export default function RolePage({
  roleKey,
}: {
  readonly roleKey: string;
}): ReactElement {
  const { t } = useTranslation();
  const word = useWord();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const title = useTitle();
  const [params, setParams] = useSearchParams();
  const canUpdate = useRolePermission('update');
  const canAssign = useRolePermission('assign');
  const canCreate = useRolePermission('create');
  const canDelete = useRolePermission('delete');
  const read = useSettingsData<{ data: Detail }>(rolePath(roleKey), true);
  const catalog = useCatalog();
  const work = useSettingsData<{ data: ReceiversView }>(
    `work/receivers?role=${encodeURIComponent(roleKey)}`,
    true,
  );
  const approvals = useSettingsData<{ data: readonly ApprovalStep[] }>(
    `${rolePath(roleKey)}/approvals`,
  );
  const off: Partial<Record<Column, boolean>> = {
    stock: useFeatureOff('stock'),
    manufacturing: useFeatureOff('manufacturing'),
    assets: useFeatureOff('fixedAssets'),
  };
  // Project edition: dtvina, nobody draws the way of a paper, so no role is a step of one.
  const fixedWay = useFeatureOff('dtvPapers');
  const columns = COLUMNS.filter((column) => !off[column]);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [open, setOpen] = useState<Column | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const types = useMemo(
    () => new Map(catalog.data?.data.types.map((type) => [type.key, type])),
    [catalog.data],
  );

  const role = read.data?.data;
  const tab: Tab =
    TABS.find((entry) => entry === params.get('tab')) ?? 'permissions';
  const go = (next: Record<string, string | undefined>) => {
    const query = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next))
      if (value === undefined) query.delete(key);
      else query.set(key, value);
    setParams(query, { replace: true });
  };

  if (!role || !catalog.data)
    return (
      <div className='p-6 text-14 text-muted-foreground'>
        {read.error ? (
          <Button variant='outline' onClick={read.reload}>
            {t('settings.retry')}
          </Button>
        ) : (
          word('loading')
        )}
      </div>
    );

  const saved = role.levels;
  const name = title(role.title, role.key);
  const locked =
    !canUpdate || !role.editable || role.unrestricted || role.key === 'member';
  const actionsOf = (type: string): readonly string[] | undefined =>
    types
      .get(type.split(':')[0])
      ?.actions.map((action) => action.name)
      .filter(
        (action) => !(type.includes(':') && /^(collect|pay)$/u.test(action)),
      );
  const change = (next: (current: Draft) => Draft) => {
    setError(undefined);
    setDraft(next);
  };

  /** A level picked resets what its column held of its own. */
  const pick = (column: Column, level: Draft['levels'][Column] & string) =>
    change((current) => {
      const keep = { ...current.types };
      for (const type of Object.keys(keep))
        if (ownsType(column, type)) delete keep[type];
      return {
        ...current,
        levels: { ...current.levels, [column]: level },
        types: keep,
        items: Object.fromEntries(
          Object.entries(current.items).filter(
            ([key]) => !ownsItem(column, key),
          ),
        ),
      };
    });

  const common = commonScope(saved, draft, columns);
  const held = columns.filter(
    (column) => levelOf(saved, draft, column) !== 'none',
  );
  const scopeOfColumn = (column: Column) =>
    draft.scopes[column] ?? savedScope(saved, column) ?? common;
  const ownScopes = held
    .filter((column) => scopeOfColumn(column) !== common)
    .map((column) => ({ column, scope: scopeOfColumn(column) }));

  const modules = (work.data?.data.modules ?? []).filter((module) => {
    if (module.receiver?.roleKey === roleKey) return true;
    // A paper two columns list (a delivery note) is written by either of them.
    return columns.some((column) => {
      if (!ownsType(column, module.type)) return false;
      const level = levelOf(saved, draft, column);
      return level === 'work' || level === 'manage';
    });
  });

  const itemLevel = (key: string) =>
    draft.items[key] ?? saved.items[key]?.level ?? 'none';
  const systemRows = SYSTEM.flatMap((key) => {
    const state = saved.items[key];
    return state ? [{ key, level: itemLevel(key), levels: state.levels }] : [];
  });

  const save = async () => {
    setSaving(true);
    setError(undefined);
    const receivers = Object.entries(draft.receivers).flatMap(
      ([type, entry]) => {
        const module = work.data?.data.modules.find(
          (candidate) => candidate.type === type,
        );
        return module
          ? [
              {
                type,
                on: entry.on,
                version: module.version,
                ...(entry.on
                  ? { mode: entry.mode, assigneeId: entry.assigneeId }
                  : {}),
              },
            ]
          : [];
      },
    );
    try {
      const answer = await api.request<{ data: Detail }>({
        path: `${rolePath(roleKey)}/levels`,
        method: 'PUT',
        json: {
          expectedRevision: role.revision ?? '',
          ...bodyOf(saved, draft, columns, actionsOf),
          ...(receivers.length ? { receivers } : {}),
        },
      });
      read.replaceData({ data: answer.data });
      work.reload();
      setDraft(EMPTY);
      toaster.show({ type: 'success', title: word('saved') });
    } catch (failure) {
      // The server's own sentences are English: each refusal of this save is said in the reader's language.
      const { reason, metadata } = refusalOf(failure);
      const refused = metadata.refusal;
      const title = metadata.type ? types.get(metadata.type)?.title : undefined;
      // A right the person does not hold: the message already names it (lib/right-refusal.ts). The save bar says it,
      // so its toast goes.
      const missing = Boolean(metadata.missingLevel);
      if (missing) toaster.close('right-refusal');
      setError(
        missing
          ? (failure as Error).message
          : (failure as { status?: number }).status === 409
          ? word('conflict')
          : refused
            ? word(`refusal.${refused}`, {
                type: title
                  ? String(t(title, { defaultValue: title }))
                  : (metadata.type ?? ''),
              })
            : word(
                reason === 'ROLE_PROTECTED'
                  ? 'refusal.protected'
                  : 'refusal.other',
              ),
      );
      read.reload();
      work.reload();
    } finally {
      setSaving(false);
    }
  };

  const look = roleLook(role, columns, (column) => {
    const side = column === 'collect' || column === 'pay';
    const state = saved.subsystems[subsystemOf(column)];
    if (!state || (side && !state.sides?.includes(column))) return 0;
    const level = state.level === 'custom' ? state.base : state.level;
    return Math.max(0, LEVELS.indexOf(level));
  });

  return (
    <div className='laptop-zoom flex h-full min-h-0 flex-col overflow-y-auto'>
      <div className='grid gap-2 px-3 pt-3 md:px-5'>
        <header className='flex flex-wrap items-center gap-3'>
          <Button
            variant='ghost'
            size='icon'
            aria-label={word('back')}
            render={<Link to='/settings/permissions' />}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <IconTile
            icon={look[0]}
            tone={look[1]}
            size={32}
          />
          <h1 className='min-w-0 truncate text-20 font-semibold'>{name}</h1>
          {!locked ? (
            <Button
              variant='ghost'
              size='icon'
              aria-label={word('rename')}
              className='max-sm:hidden'
              onClick={() => setEditing(true)}
            >
              <Pencil aria-hidden />
            </Button>
          ) : null}
          <span className='ml-auto flex items-center gap-2'>
            {canAssign && !role.unrestricted && role.key !== 'member' ? (
              <Button
                variant='outline'
                className='max-sm:hidden'
                onClick={() => go({ tab: 'people', add: '1' })}
              >
                <Plus aria-hidden />
                {word('addPeople')}
              </Button>
            ) : null}
            {(canCreate && !role.unrestricted) ||
            (canDelete && role.deletable) ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant='outline'
                      size='icon'
                      aria-label={word('more')}
                    />
                  }
                >
                  <Ellipsis aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end'>
                  {!locked ? (
                    <DropdownMenuItem
                      className='sm:hidden'
                      onClick={() => setEditing(true)}
                    >
                      <Pencil aria-hidden />
                      {word('rename')}
                    </DropdownMenuItem>
                  ) : null}
                  {canCreate && !role.unrestricted ? (
                    <DropdownMenuItem
                      onClick={() =>
                        void navigate(
                          `/settings/permissions/roles/new?copy=${encodeURIComponent(role.key)}`,
                        )
                      }
                    >
                      <Copy aria-hidden />
                      {word('duplicate')}
                    </DropdownMenuItem>
                  ) : null}
                  {canDelete && role.deletable ? (
                    <DropdownMenuItem
                      variant='destructive'
                      onClick={() => setDeleting(true)}
                    >
                      <Trash2 aria-hidden />
                      {word('remove')}
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </span>
        </header>
        <DetailTabs
          label={name}
          value={tab}
          onChange={(next) =>
            go({ tab: next === 'permissions' ? undefined : next })
          }
          tabs={TABS.map((entry) => ({
            value: entry,
            label: word(`tab.${entry}`),
            count: entry === 'people' ? role.recipientCount : undefined,
          }))}
        />
      </div>

      {tab === 'people' ? (
        <AssigneesPanel
          roleKey={role.key}
          roleName={name}
          canAssign={canAssign}
          params={params}
          safeGo={go}
          onSaved={read.reload}
        />
      ) : tab === 'log' ? (
        <div className='px-3 py-3 md:px-5'>
          <PermissionHistory query={{ role: role.key }} changes />
        </div>
      ) : role.unrestricted ? (
        <p className='p-5 text-14'>{word('everything')}</p>
      ) : (
        <div className='grid gap-3 px-3 py-3 md:px-5'>
          {role.key === 'member' ? (
            <p className='text-13 text-muted-foreground'>{word('member')}</p>
          ) : (
            <LevelGrid
              columns={columns}
              levelOf={(column) => levelOf(saved, draft, column)}
              ownOf={(column) =>
                ownRows(column, actionsOf, saved, draft, columns)
              }
              changedOf={(column) => draft.levels[column] !== undefined}
              open={open}
              readOnly={locked}
              onPick={pick}
              onOpen={(column) => setOpen(open === column ? null : column)}
            >
              {open ? (
                <TypeTable
                  column={open}
                  columns={columns}
                  saved={saved}
                  draft={draft}
                  catalog={types}
                  readOnly={locked}
                  onDraft={change}
                  onReset={() => pick(open, levelOf(saved, draft, open))}
                />
              ) : null}
            </LevelGrid>
          )}
          <div className='grid gap-3 xl:grid-cols-2'>
            <ScopeCard
              value={common}
              own={ownScopes}
              columns={held}
              readOnly={locked}
              onAll={(scope) =>
                change((current) => ({
                  ...current,
                  scopes: Object.fromEntries(
                    held.map((column) => [column, scope]),
                  ),
                }))
              }
              onOne={(column, scope) =>
                change((current) => ({
                  ...current,
                  scopes: { ...current.scopes, [column]: scope },
                }))
              }
            />
            <PriceCard
              prices={draft.prices ?? saved.prices}
              readOnly={locked}
              onChange={(prices) =>
                change((current) => ({
                  ...current,
                  prices:
                    prices.sell === saved.prices.sell &&
                    prices.buy === saved.prices.buy
                      ? undefined
                      : prices,
                }))
              }
            />
          </div>
          <ReceiverCard
            roleKey={roleKey}
            modules={modules}
            picks={draft.receivers}
            holders={work.data?.data.role?.holders ?? []}
            heads={work.data?.data.role?.heads ?? []}
            headsCover={work.data?.data.role?.headsCover ?? false}
            columnOf={(type) =>
              columns.find(
                (column) =>
                  ownsType(column, type) &&
                  levelOf(saved, draft, column) !== 'none',
              )
            }
            readOnly={locked}
            onPick={(type, entry) =>
              change((current) => ({
                ...current,
                receivers: { ...current.receivers, [type]: entry },
              }))
            }
          />
          <div className='grid gap-3 xl:grid-cols-2'>
            {fixedWay ? null : <ApprovalCard steps={approvals.data?.data ?? []} />}
            {saved.items.assistant ? (
              <AssistantCard
                on={itemLevel('assistant') === 'edit'}
                readOnly={locked}
                onChange={(on) =>
                  change((current) => ({
                    ...current,
                    items: {
                      ...current.items,
                      assistant: on ? 'edit' : 'none',
                    },
                  }))
                }
              />
            ) : null}
          </div>
          <SystemCard
            rows={systemRows}
            readOnly={locked}
            onPick={(key, level) =>
              change((current) => ({
                ...current,
                items: { ...current.items, [key]: level },
              }))
            }
            onClear={() =>
              change((current) => ({
                ...current,
                items: {
                  ...current.items,
                  ...Object.fromEntries(
                    systemRows.map((row) => [row.key, 'none' as const]),
                  ),
                },
              }))
            }
          />
          <CellSaveBar
            row
            count={changeCount(draft)}
            detail={
              <ChangeSummary
                saved={saved}
                draft={draft}
                columns={columns}
                people={role.recipientCount}
                actionsOf={actionsOf}
                titleOf={(type) => types.get(type.split(':')[0])?.title}
                receiverTitle={(type) =>
                  work.data?.data.modules.find((module) => module.type === type)
                    ?.title
                }
              />
            }
            saving={saving}
            error={error}
            onDiscard={() => {
              setDraft(EMPTY);
              setError(undefined);
            }}
            onSave={() => void save()}
          />
        </div>
      )}

      {editing ? (
        <RoleInfoDialog
          role={role}
          name={name}
          open
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            read.reload();
          }}
        />
      ) : null}
      <RoleDeleteDialog
        roleKey={role.key}
        name={name}
        open={deleting}
        onClose={() => setDeleting(false)}
        onDeleted={() => void navigate('/settings/permissions')}
      />
    </div>
  );
}
