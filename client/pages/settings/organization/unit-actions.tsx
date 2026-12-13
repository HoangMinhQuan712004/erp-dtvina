import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Building2 } from 'lucide-react';

import { OrgUnitPicker } from '#components/org-unit-picker';
import { StatusBadge } from '#components/status-badge';
import type { RowAction } from '#components/row-actions';
import {
  ConfirmDialog,
  FormDialog,
  FormField,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Alert, AlertDescription } from '#components/ui/alert';

import { SettingsError } from '../shared.js';
import { ArchiveImpactRows } from './archive-impact.js';
import {
  branchDeletable,
  neighbourOf,
  totalMembers,
  orgErrorKey,
  parentOf,
  pathTitle,
  subtreeOf,
  unitTone,
  type DropPosition,
  type OrgTree,
  type ArchiveImpact,
  type OrgUnitRow,
  type UnitDeletion,
} from './model.js';

/** What the page hands every view, so the tree, the chart, the table and the detail run the same actions. */
export interface UnitActionsHost {
  readonly tree: OrgTree;
  readonly canUpdate: boolean;
  readonly reload: () => void;
  /** Select a unit (or none) in the address. */
  readonly select: (id: string | undefined) => void;
  readonly selected?: string;
  /** Opens the whole-tree chart at a unit ("Xem trên sơ đồ", the first item of a unit's menu). */
  readonly onChart?: (unitId: string) => void;
}

type Pending =
  | { readonly kind: 'archive'; readonly units: readonly OrgUnitRow[] }
  | {
      readonly kind: 'move';
      readonly unit: OrgUnitRow;
      readonly target: string | null;
      readonly position: DropPosition;
    }
  | { readonly kind: 'pickParent'; readonly unit: OrgUnitRow }
  | { readonly kind: 'pickParentMany'; readonly units: readonly OrgUnitRow[] }
  | { readonly kind: 'checking'; readonly unit: OrgUnitRow }
  | {
      readonly kind: 'delete';
      readonly unit: OrgUnitRow;
      readonly ids: readonly string[];
      readonly branch: boolean;
    }
  | {
      readonly kind: 'blocked';
      readonly unit: OrgUnitRow;
      readonly rows: readonly UnitDeletion[];
    }
  | { readonly kind: 'kept'; readonly rows: readonly UnitDeletion[] };

/**
 * The unit actions every view offers (Organization redo 2026-11-21): add a sub-unit or a sibling (F8), edit, move,
 * reorder, archive or restore, and delete by the policy (F1: a unit never used is deleted for real; a used one is
 * explained and can be archived instead). Returns the menu for one unit, the operations, and the dialogs to render.
 */
export function useUnitActions(host: UnitActionsHost) {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { tree, canUpdate, reload, select, selected, onChart } = host;
  const [pending, setPending] = useState<Pending>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [parentPick, setParentPick] = useState<string | null>(null);
  // Read out by the page's live region after a move, which a toast alone may not reach (review: tree a11y).
  const [announcement, setAnnouncement] = useState('');
  // What archiving the units in the question would stop (organization-ui.md, "Hộp thoại": said in figures, never a
  // block): `GET /org/units/:unitId/archiveImpact` per unit, summed.
  const [impact, setImpact] = useState<{
    readonly ids: string;
    readonly value?: ArchiveImpact;
    readonly failed?: boolean;
  }>();
  const archiving =
    pending?.kind === 'archive'
      ? pending.units.map((unit) => unit.id).join(',')
      : '';
  useEffect(() => {
    if (!archiving) return;
    const controller = new AbortController();
    const ids = archiving.split(',');
    void Promise.all(
      ids.map((id) =>
        api.request<{ data: ArchiveImpact }>({
          path: `org/units/${encodeURIComponent(id)}/archiveImpact`,
          signal: controller.signal,
        }),
      ),
    ).then(
      (answers) => {
        const sum = answers
          .map((answer) => answer.data)
          .reduce<ArchiveImpact>(
            (total, one) => ({
              ...total,
              units: total.units + one.units,
              people: total.people + one.people,
              noUnit: total.noUnit + one.noUnit,
              roleLosses: {
                people: total.roleLosses.people + one.roleLosses.people,
                roles: [...total.roleLosses.roles, ...one.roleLosses.roles],
              },
              steps: {
                count: total.steps.count + one.steps.count,
                units: total.steps.units + one.steps.units,
                items: [...total.steps.items, ...one.steps.items].slice(0, 5),
                more:
                  total.steps.count +
                  one.steps.count -
                  Math.min(
                    5,
                    total.steps.items.length + one.steps.items.length,
                  ),
              },
            }),
            {
              unitId: ids[0] ?? '',
              archived: false,
              units: 0,
              people: 0,
              noUnit: 0,
              roleLosses: { people: 0, roles: [] },
              steps: { count: 0, units: 0, items: [], more: 0 },
              roleUnitLimits: { assignments: 0, people: 0, roles: 0 },
            },
          );
        setImpact({ ids: archiving, value: sum });
      },
      () => {
        if (!controller.signal.aborted)
          setImpact({ ids: archiving, failed: true });
      },
    );
    return () => controller.abort();
  }, [api, archiving]);

  const close = () => {
    if (busy) return;
    setPending(undefined);
    setError(undefined);
  };
  const titleOf = (id: string | null) =>
    id === null ? t('org.move.root') : (tree.byId.get(id)?.title ?? id);

  /** Opens the create dialog under `parent` (null: the top level). */
  const create = (parent: string | null) => {
    const next = new URLSearchParams(params);
    if (parent) next.set('parent', parent);
    else next.set('parent', '');
    void navigate({ pathname: 'units/new', search: `?${next.toString()}` });
  };
  const edit = (unit: string) => {
    const next = new URLSearchParams(params);
    void navigate({
      pathname: `units/edit/${encodeURIComponent(unit)}`,
      search: `?${next.toString()}`,
    });
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
      return true;
    } catch (next) {
      setError(next);
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Moves a unit; reordering among the same siblings needs no question, changing the parent asks first. */
  const move = (
    unit: string,
    target: string | null,
    position: DropPosition,
  ) => {
    const row = tree.byId.get(unit);
    if (!row) return;
    const newParent =
      target === null || position === 'into' ? target : parentOf(tree, target);
    if (newParent !== parentOf(tree, unit)) {
      setError(undefined);
      setPending({ kind: 'move', unit: row, target, position });
      return;
    }
    void sendMove(row, target, position, false);
  };
  const sendMove = async (
    unit: OrgUnitRow,
    target: string | null,
    position: DropPosition,
    fromDialog: boolean,
  ) => {
    // Where the unit stood, so a reorder can be undone from its toast (undo-support).
    const siblings = tree.children.get(parentOf(tree, unit.id) ?? '') ?? [];
    const at = siblings.findIndex((row) => row.id === unit.id);
    const previous = siblings[at - 1]?.id;
    const following = siblings[at + 1]?.id;
    const undo: [string | null, DropPosition] = previous
      ? [previous, 'after']
      : following
        ? [following, 'before']
        : [parentOf(tree, unit.id), 'into'];
    const done = await run(async () => {
      await api.request({
        path: `org/units/${encodeURIComponent(unit.id)}/move`,
        method: 'POST',
        json: { targetId: target, position },
      });
    });
    if (done) {
      const message = fromDialog ? t('org.move.done') : t('org.move.reordered');
      toaster.show({
        type: 'success',
        title: message,
        ...(fromDialog
          ? {}
          : {
              action: {
                label: t('org.move.undo'),
                onClick: () => {
                  void api
                    .request({
                      path: `org/units/${encodeURIComponent(unit.id)}/move`,
                      method: 'POST',
                      json: { targetId: undo[0], position: undo[1] },
                    })
                    .then(reload, () =>
                      toaster.show({
                        type: 'error',
                        title: t('org.move.failed'),
                      }),
                    );
                },
              },
            }),
      });
      setAnnouncement(`${unit.title}: ${message}`);
      setPending(undefined);
      reload();
    } else if (!fromDialog) {
      toaster.show({ type: 'error', title: t('org.move.failed') });
    }
  };

  const setActive = async (units: readonly OrgUnitRow[], active: boolean) => {
    const done = await run(async () => {
      // No bulk endpoint: one request per unit, in order, a handful at most from the table.
      for (const unit of units)
        await api.request({
          path: `org/units/${encodeURIComponent(unit.id)}/active`,
          method: 'PUT',
          json: { active },
        });
    });
    if (done) {
      toaster.show({
        type: 'success',
        title: active
          ? t('org.archive.restored', { count: units.length })
          : t('org.archive.archived', { count: units.length }),
      });
      setPending(undefined);
      reload();
    }
    return done;
  };

  const startDelete = async (unit: OrgUnitRow) => {
    setError(undefined);
    setPending({ kind: 'checking', unit });
    const ids = [...subtreeOf(tree, unit.id)];
    // The check takes at most 200 units; a branch that large is never deleted at once, and it has sub-units anyway.
    if (ids.length > 200) {
      setPending({
        kind: 'blocked',
        unit,
        rows: [
          {
            id: unit.id,
            title: unit.title,
            deletable: false,
            reasons: ['HAS_CHILDREN'],
            archivable: unit.active,
          },
        ],
      });
      return;
    }
    try {
      const response = await api.request<{ data: UnitDeletion[] }>({
        path: 'org/units/deletionCheck',
        method: 'POST',
        json: { unitIds: ids },
      });
      const rows = response.data;
      const own = rows.find((row) => row.id === unit.id);
      // A unit with sub-units goes only with its whole branch: the check judges the requested set together, so the
      // unit's own row can read deletable while deleting it alone would leave its sub-units without a parent.
      if (ids.length > 1)
        setPending(
          branchDeletable(rows)
            ? { kind: 'delete', unit, ids, branch: true }
            : { kind: 'blocked', unit, rows },
        );
      else if (own?.deletable)
        setPending({ kind: 'delete', unit, ids: [unit.id], branch: false });
      else setPending({ kind: 'blocked', unit, rows });
    } catch (next) {
      setPending({ kind: 'blocked', unit, rows: [] });
      setError(next);
    }
  };

  /** Deletes what was never used and reports the rest; used by one unit's dialog and by the table's bulk action. */
  const deleteUnits = async (ids: readonly string[]) => {
    let rows: UnitDeletion[] = [];
    const done = await run(async () => {
      const response = await api.request<{ data: UnitDeletion[] }>({
        path: 'org/units/delete',
        method: 'POST',
        json: { unitIds: ids },
      });
      rows = response.data;
    });
    if (!done) return false;
    const deleted = rows.filter((row) => row.deleted);
    const kept = rows.filter((row) => !row.deleted);
    if (deleted.length)
      toaster.show({
        type: 'success',
        title: t('org.deletion.deleted', { count: deleted.length }),
      });
    if (selected && deleted.some((row) => row.id === selected))
      select(parentOf(tree, selected) ?? undefined);
    reload();
    setPending(kept.length ? { kind: 'kept', rows: kept } : undefined);
    return true;
  };

  /**
   * The menu of one unit, in the same order everywhere (organization-ui.md, "Đầu chi tiết"): Xem trên sơ đồ, Sửa thông
   * tin, Thêm đơn vị con, Chuyển cấp trên…, Lên trên and Xuống dưới (reordering without a mouse), Lưu trữ… or Khôi
   * phục, Xoá last. A viewer who may only read keeps "Xem trên sơ đồ" and sees the rest switched off.
   */
  const menuFor = (
    unit: OrgUnitRow,
    options: { readonly open?: () => void } = {},
  ): RowAction[] => {
    const actions: RowAction[] = [];
    if (options.open)
      actions.push({
        key: 'open',
        label: t('org.actions.open'),
        onClick: options.open,
      });
    if (onChart)
      actions.push({
        key: 'chart',
        label: t('org.actions.viewOnChart'),
        onClick: () => onChart(unit.id),
      });
    if (!canUpdate) {
      actions.push(
        { key: 'edit', label: t('org.actions.editInfo'), disabled: true },
        ...(unit.active
          ? [
              {
                key: 'child',
                label: t('org.actions.addChild'),
                disabled: true,
              },
              {
                key: 'moveTo',
                label: t('org.actions.moveTo'),
                disabled: true,
              },
            ]
          : []),
        {
          key: unit.active ? 'archive' : 'restore',
          label: unit.active
            ? t('org.actions.archiveAsk')
            : t('org.actions.restore'),
          disabled: true,
        },
      );
      return actions;
    }
    actions.push({
      key: 'edit',
      label: t('org.actions.editInfo'),
      onClick: () => edit(unit.id),
    });
    if (unit.active)
      actions.push(
        {
          key: 'child',
          label: t('org.actions.addChild'),
          onClick: () => create(unit.id),
        },
        {
          key: 'moveTo',
          label: t('org.actions.moveTo'),
          onClick: () => {
            setError(undefined);
            setParentPick(parentOf(tree, unit.id));
            setPending({ kind: 'pickParent', unit });
          },
        },
      );
    const up = neighbourOf(tree, unit.id, 'up');
    const down = neighbourOf(tree, unit.id, 'down');
    if (up)
      actions.push({
        key: 'up',
        label: t('org.actions.moveUp'),
        disabled: busy,
        onClick: () => void sendMove(unit, up, 'before', false),
      });
    if (down)
      actions.push({
        key: 'down',
        label: t('org.actions.moveDown'),
        disabled: busy,
        onClick: () => void sendMove(unit, down, 'after', false),
      });
    if (unit.active)
      actions.push({
        key: 'archive',
        label: t('org.actions.archiveAsk'),
        destructive: true,
        onClick: () => {
          setError(undefined);
          setPending({ kind: 'archive', units: [unit] });
        },
      });
    else
      actions.push({
        key: 'restore',
        label: t('org.actions.restore'),
        disabled: busy,
        onClick: () => void setActive([unit], true),
      });
    actions.push({
      key: 'delete',
      label: t('org.actions.delete'),
      destructive: true,
      onClick: () => void startDelete(unit),
    });
    return actions;
  };

  /** Moves several units under one new parent, one request each (Đơn vị con's bulk "Chuyển cấp trên…"). */
  const moveMany = async (
    units: readonly OrgUnitRow[],
    parent: string | null,
  ) => {
    const done = await run(async () => {
      for (const unit of units)
        await api.request({
          path: `org/units/${encodeURIComponent(unit.id)}/move`,
          method: 'POST',
          json: { targetId: parent, position: 'into' },
        });
    });
    if (done) {
      toaster.show({
        type: 'success',
        title: t('org.move.doneMany', { count: units.length }),
      });
      setPending(undefined);
      reload();
    }
  };

  const message = orgErrorKey(error);
  const errorBlock = message ? (
    <Alert variant='destructive'>
      <AlertDescription>{t(message)}</AlertDescription>
    </Alert>
  ) : (
    <SettingsError error={error} />
  );
  const reasonList = (rows: readonly UnitDeletion[]) => (
    <ul className='flex max-h-64 flex-col gap-2 overflow-y-auto text-sm'>
      {rows.map((row) => (
        <li key={row.id} className='flex flex-col gap-0.5'>
          <span className='font-medium'>
            {row.title ?? tree.byId.get(row.id)?.title ?? row.id}
          </span>
          <span className='flex flex-wrap gap-1'>
            {row.reasons.map((reason) => (
              <StatusBadge key={reason} tone='neutral' size='sm'>
                {t(`userAdmin.unitDeletionReasons.${reason}`, {
                  defaultValue: reason,
                })}
              </StatusBadge>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );

  const unitLead = (unitId: string) => (
    <TileLead icon={Building2} tone={unitTone(tree, unitId)} />
  );
  let dialog: ReactNode = null;
  if (pending?.kind === 'archive') {
    const [first] = pending.units;
    dialog = (
      <ConfirmDialog
        onClose={close}
        eyebrow={t('org.dialog.archive')}
        title={
          pending.units.length === 1 && first
            ? t('org.archive.title', { name: first.title })
            : t('org.archive.titleMany', { count: pending.units.length })
        }
        description={
          <span className='flex flex-col gap-2'>
            {impact?.value && impact.ids === archiving ? (
              <ArchiveImpactRows
                impact={impact.value}
                unitTitle={
                  pending.units.length === 1 ? first?.title : undefined
                }
              />
            ) : impact?.failed && impact.ids === archiving ? null : (
              <span className='text-muted-foreground'>
                {t('org.archive.counting')}
              </span>
            )}
            <span>{t('org.archive.nothingDeleted')}</span>
          </span>
        }
        confirmLabel={t('org.actions.archive')}
        busy={busy}
        error={errorBlock}
        onConfirm={() => void setActive(pending.units, false)}
      />
    );
  } else if (pending?.kind === 'move') {
    const parent =
      pending.target === null || pending.position === 'into'
        ? pending.target
        : parentOf(tree, pending.target);
    dialog = (
      <ConfirmDialog
        tone='neutral'
        onClose={close}
        lead={unitLead(pending.unit.id)}
        eyebrow={t('org.dialog.move')}
        title={t('org.move.title', {
          unit: pending.unit.title,
          parent: titleOf(parent),
        })}
        description={t('org.move.description')}
        confirmLabel={t('org.move.confirm')}
        busy={busy}
        error={errorBlock}
        onConfirm={() =>
          void sendMove(pending.unit, pending.target, pending.position, true)
        }
      />
    );
  } else if (pending?.kind === 'pickParent') {
    const unchanged = parentPick === parentOf(tree, pending.unit.id);
    dialog = (
      <FormDialog
        open
        onClose={close}
        busy={busy}
        header={
          <OverlayHeader
            lead={unitLead(pending.unit.id)}
            eyebrow={t('org.dialog.move')}
            title={t('org.move.pickTitle', { name: pending.unit.title })}
            description={t('org.move.description')}
          />
        }
        footer={
          <OverlayFooter
            note={t('org.move.description')}
            primary={{
              label: t('org.move.confirm'),
              busy,
              disabled: unchanged,
              onClick: () =>
                void sendMove(pending.unit, parentPick, 'into', true),
            }}
          />
        }
      >
        {errorBlock}
        <FormSection>
          <FormField
            id='org-move-parent'
            label={t('org.form.parent')}
            hint={t('org.form.parentHint')}
          >
            <OrgUnitPicker
              id='org-move-parent'
              label={t('org.form.parent')}
              value={parentPick}
              valueLabel={parentPick ? pathTitle(tree, parentPick) : undefined}
              rootLabel={t('org.form.topLevel')}
              excludeSubtreeOf={pending.unit.id}
              toneOf={(id) => unitTone(tree, id)}
              onChange={(id) => setParentPick(id)}
            />
          </FormField>
        </FormSection>
        {!unchanged ? (
          <div
            data-slot='move-preview'
            className='flex flex-col gap-2 rounded-lg bg-muted p-3 text-sm'
          >
            <p>
              {t('org.move.preview', {
                path: [
                  parentPick
                    ? pathTitle(tree, parentPick)
                    : t('org.form.topLevel'),
                  pending.unit.title,
                ].join(' / '),
              })}
            </p>
            <p className='text-xs leading-[1.45] text-muted-foreground'>
              {t('org.move.previewPeople', {
                units: subtreeOf(tree, pending.unit.id).size - 1,
                people: totalMembers(tree, pending.unit.id),
              })}
            </p>
          </div>
        ) : null}
      </FormDialog>
    );
  } else if (pending?.kind === 'pickParentMany') {
    const excluded = new Set(
      pending.units.flatMap((unit) => [...subtreeOf(tree, unit.id)]),
    );
    const invalid = parentPick !== null && excluded.has(parentPick);
    const [first] = pending.units;
    dialog = (
      <FormDialog
        open
        onClose={close}
        busy={busy}
        header={
          <OverlayHeader
            lead={first ? unitLead(first.id) : undefined}
            eyebrow={t('org.dialog.move')}
            title={t('org.move.pickTitleMany', { count: pending.units.length })}
            description={t('org.move.description')}
          />
        }
        footer={
          <OverlayFooter
            note={t('org.move.description')}
            primary={{
              label: t('org.move.confirm'),
              busy,
              disabled: invalid,
              onClick: () => void moveMany(pending.units, parentPick),
            }}
          />
        }
      >
        {errorBlock}
        <FormSection>
          <FormField
            id='org-move-many-parent'
            label={t('org.move.newParent')}
            error={invalid ? t('org.errors.PARENT_CYCLE') : undefined}
          >
            <OrgUnitPicker
              id='org-move-many-parent'
              label={t('org.move.newParent')}
              value={parentPick}
              valueLabel={parentPick ? pathTitle(tree, parentPick) : undefined}
              rootLabel={t('org.form.topLevel')}
              excludeSubtreeOf={
                pending.units.length === 1 ? pending.units[0]?.id : undefined
              }
              toneOf={(id) => unitTone(tree, id)}
              invalid={invalid}
              onChange={(id) => setParentPick(id)}
            />
          </FormField>
        </FormSection>
      </FormDialog>
    );
  } else if (pending?.kind === 'checking') {
    dialog = (
      <ConfirmDialog
        onClose={close}
        eyebrow={t('org.dialog.delete')}
        title={t('org.deletion.title', { name: pending.unit.title })}
        description={t('org.deletion.checking')}
        confirmLabel={t('org.deletion.confirm')}
        disabled
        onConfirm={close}
      />
    );
  } else if (pending?.kind === 'delete') {
    dialog = (
      <ConfirmDialog
        onClose={close}
        eyebrow={t('org.dialog.delete')}
        title={
          pending.branch
            ? t('org.deletion.branchTitle', {
                name: pending.unit.title,
                count: pending.ids.length - 1,
              })
            : t('org.deletion.title', { name: pending.unit.title })
        }
        description={
          pending.branch
            ? t('org.deletion.branchDescription')
            : t('org.deletion.description')
        }
        confirmLabel={
          pending.branch
            ? t('org.deletion.confirmMany', { count: pending.ids.length })
            : t('org.deletion.confirm')
        }
        busy={busy}
        error={errorBlock}
        note={t('org.dialog.irreversible')}
        onConfirm={() => void deleteUnits(pending.ids)}
      >
        {pending.branch ? (
          // Every unit that goes, so nothing is deleted unseen (review: delete dialogs).
          <ul className='flex max-h-56 flex-col gap-1 overflow-y-auto text-sm'>
            {pending.ids.map((id) => (
              <li
                key={id}
                className='flex min-w-0 flex-wrap items-center gap-x-2'
              >
                <span className='break-words'>
                  {tree.byId.get(id)?.title ?? id}
                </span>
                <span className='shrink-0 font-mono text-xs text-muted-foreground'>
                  {id}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </ConfirmDialog>
    );
  } else if (pending?.kind === 'blocked') {
    const own = pending.rows.find((row) => row.id === pending.unit.id);
    const blockers = pending.rows.filter(
      (row) =>
        !row.deletable &&
        !row.reasons.every((reason) => reason === 'HAS_CHILDREN'),
    );
    const canArchive =
      pending.unit.active && (own?.archivable ?? true) && canUpdate;
    dialog = (
      <ConfirmDialog
        tone='neutral'
        onClose={close}
        lead={unitLead(pending.unit.id)}
        eyebrow={t('org.dialog.delete')}
        title={t('org.deletion.blockedTitle', { name: pending.unit.title })}
        description={
          pending.unit.active
            ? t('org.deletion.blockedDescription')
            : t('org.deletion.blockedArchived')
        }
        informational={!canArchive}
        cancelLabel={t('org.common.close')}
        confirmLabel={t('org.deletion.archiveInstead')}
        busy={busy}
        error={errorBlock}
        onConfirm={() => void setActive([pending.unit], false)}
      >
        {blockers.length ? reasonList(blockers) : null}
      </ConfirmDialog>
    );
  } else if (pending?.kind === 'kept') {
    const archivable = pending.rows
      .map((row) => tree.byId.get(row.id))
      .filter((unit): unit is OrgUnitRow => Boolean(unit?.active));
    dialog = (
      <ConfirmDialog
        tone='neutral'
        onClose={close}
        lead={<TileLead icon={Building2} tone='slate' />}
        eyebrow={t('org.dialog.delete')}
        title={t('org.deletion.keptTitle', { count: pending.rows.length })}
        description={t('org.deletion.keptDescription')}
        informational={!archivable.length}
        cancelLabel={t('org.common.close')}
        confirmLabel={t('org.deletion.archiveKept', {
          count: archivable.length,
        })}
        busy={busy}
        error={errorBlock}
        onConfirm={() => void setActive(archivable, false)}
      >
        {reasonList(pending.rows)}
      </ConfirmDialog>
    );
  }

  return {
    menuFor,
    create,
    edit,
    move,
    startDelete,
    deleteUnits,
    archive: (units: readonly OrgUnitRow[]) => {
      setError(undefined);
      setPending({ kind: 'archive', units });
    },
    restore: (units: readonly OrgUnitRow[]) => setActive(units, true),
    /** "Chuyển cấp trên…" for one or several units (the header's menu, Đơn vị con's bulk action). */
    pickParent: (units: readonly OrgUnitRow[]) => {
      setError(undefined);
      const [first] = units;
      if (!first) return;
      if (units.length === 1) {
        setParentPick(parentOf(tree, first.id));
        setPending({ kind: 'pickParent', unit: first });
      } else {
        setParentPick(null);
        setPending({ kind: 'pickParentMany', units });
      }
    },
    busy,
    dialog,
    announcement,
  };
}

export type UnitActions = ReturnType<typeof useUnitActions>;
