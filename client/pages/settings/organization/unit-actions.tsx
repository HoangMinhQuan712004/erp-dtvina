import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { OrgUnitPicker } from '#components/org-unit-picker';
import { PendingButton } from '#components/pending-button';
import { StatusBadge } from '#components/status-badge';
import type { RowAction } from '#components/row-actions';
import { Alert, AlertDescription } from '#components/ui/alert';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Field, FieldDescription, FieldLabel } from '#components/ui/field';

import { SettingsError } from '../shared.js';
import {
  branchDeletable,
  neighbourOf,
  orgErrorKey,
  parentOf,
  pathTitle,
  PHONE_SHEET,
  TOUCH_BUTTONS,
  subtreeOf,
  unitTone,
  type DropPosition,
  type OrgTree,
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
  /**
   * The unit whose drawer is open (docs/design/drawer.md, "Mở bản ghi bằng ngăn ở các module"): its "Edit" stacks the
   * edit dialog on the drawer (`units/:unitId/edit`); elsewhere the dialog opens alone over the view
   * (`units/edit/:unitId`).
   */
  readonly drawerUnit?: string;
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
  const { tree, canUpdate, reload, select, selected, drawerUnit } = host;
  const [pending, setPending] = useState<Pending>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [parentPick, setParentPick] = useState<string | null>(null);
  // Read out by the page's live region after a move, which a toast alone may not reach (review: tree a11y).
  const [announcement, setAnnouncement] = useState('');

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
  const edit = (unit: string, focus?: 'head') => {
    const next = new URLSearchParams(params);
    if (focus) next.set('focus', focus);
    void navigate({
      pathname:
        unit === drawerUnit
          ? `units/${encodeURIComponent(unit)}/edit`
          : `units/edit/${encodeURIComponent(unit)}`,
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

  /** The menu of one unit, in the same order everywhere; destructive last. */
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
    if (!canUpdate) return actions;
    const parent = parentOf(tree, unit.id);
    if (unit.active)
      actions.push(
        {
          key: 'child',
          label: t('org.actions.addChild'),
          onClick: () => create(unit.id),
        },
        {
          key: 'sibling',
          label: t('org.actions.addSibling'),
          onClick: () => create(parent),
        },
      );
    actions.push(
      {
        key: 'edit',
        label: t('org.actions.edit'),
        onClick: () => edit(unit.id),
      },
      {
        key: 'moveTo',
        label: t('org.actions.moveTo'),
        onClick: () => {
          setError(undefined);
          setParentPick(parent);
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
        label: t('org.actions.archive'),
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

  let dialog: ReactNode = null;
  if (pending?.kind === 'archive') {
    const [first] = pending.units;
    dialog = (
      <Confirm
        title={
          pending.units.length === 1 && first
            ? t('org.archive.title', { name: first.title })
            : t('org.archive.titleMany', { count: pending.units.length })
        }
        description={t('org.archive.description')}
        confirmLabel={t('org.actions.archive')}
        busy={busy}
        error={errorBlock}
        onCancel={close}
        onConfirm={() => void setActive(pending.units, false)}
      />
    );
  } else if (pending?.kind === 'move') {
    const parent =
      pending.target === null || pending.position === 'into'
        ? pending.target
        : parentOf(tree, pending.target);
    dialog = (
      <Confirm
        title={t('org.move.title', {
          unit: pending.unit.title,
          parent: titleOf(parent),
        })}
        description={t('org.move.description')}
        confirmLabel={t('org.move.confirm')}
        busy={busy}
        primary
        error={errorBlock}
        onCancel={close}
        onConfirm={() =>
          void sendMove(pending.unit, pending.target, pending.position, true)
        }
      />
    );
  } else if (pending?.kind === 'pickParent') {
    const unchanged = parentPick === parentOf(tree, pending.unit.id);
    dialog = (
      <Dialog open onOpenChange={(open) => (!open ? close() : undefined)}>
        <DialogContent
          className={cn('sm:max-w-md', PHONE_SHEET, TOUCH_BUTTONS)}
        >
          <DialogHeader>
            <DialogTitle>
              {t('org.move.pickTitle', { name: pending.unit.title })}
            </DialogTitle>
            <DialogDescription>{t('org.move.description')}</DialogDescription>
          </DialogHeader>
          {errorBlock}
          <Field>
            <FieldLabel htmlFor='org-move-parent'>
              {t('org.form.parent')}
            </FieldLabel>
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
            <FieldDescription>{t('org.form.parentHint')}</FieldDescription>
          </Field>
          <DialogFooter>
            <Button variant='outline' disabled={busy} onClick={close}>
              {t('settings.cancel')}
            </Button>
            <PendingButton
              busy={busy}
              disabled={unchanged}
              onClick={() =>
                void sendMove(pending.unit, parentPick, 'into', true)
              }
            >
              {t('org.move.confirm')}
            </PendingButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  } else if (pending?.kind === 'checking') {
    dialog = (
      <AlertDialog open onOpenChange={(open) => (!open ? close() : undefined)}>
        <AlertDialogContent className={TOUCH_BUTTONS}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('org.deletion.title', { name: pending.unit.title })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('org.deletion.checking')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('settings.cancel')}</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  } else if (pending?.kind === 'delete') {
    dialog = (
      <Confirm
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
        onCancel={close}
        onConfirm={() => void deleteUnits(pending.ids)}
      >
        {pending.branch ? (
          // Every unit that goes, so nothing is deleted unseen (review: delete dialogs).
          <ul className='flex max-h-56 flex-col gap-1 overflow-y-auto rounded-lg border p-2 text-sm'>
            {pending.ids.map((id) => (
              <li key={id} className='flex min-w-0 items-center gap-2'>
                <span className='truncate'>
                  {tree.byId.get(id)?.title ?? id}
                </span>
                <span className='shrink-0 font-mono text-xs text-muted-foreground'>
                  {id}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </Confirm>
    );
  } else if (pending?.kind === 'blocked') {
    const own = pending.rows.find((row) => row.id === pending.unit.id);
    const blockers = pending.rows.filter(
      (row) =>
        !row.deletable &&
        !row.reasons.every((reason) => reason === 'HAS_CHILDREN'),
    );
    dialog = (
      <AlertDialog open onOpenChange={(open) => (!open ? close() : undefined)}>
        <AlertDialogContent className={TOUCH_BUTTONS}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('org.deletion.blockedTitle', { name: pending.unit.title })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending.unit.active
                ? t('org.deletion.blockedDescription')
                : t('org.deletion.blockedArchived')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {errorBlock}
          {blockers.length ? reasonList(blockers) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>
              {t('org.common.close')}
            </AlertDialogCancel>
            {pending.unit.active && (own?.archivable ?? true) && canUpdate ? (
              <PendingButton
                busy={busy}
                onClick={() => void setActive([pending.unit], false)}
              >
                {t('org.deletion.archiveInstead')}
              </PendingButton>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  } else if (pending?.kind === 'kept') {
    const archivable = pending.rows
      .map((row) => tree.byId.get(row.id))
      .filter((unit): unit is OrgUnitRow => Boolean(unit?.active));
    dialog = (
      <AlertDialog open onOpenChange={(open) => (!open ? close() : undefined)}>
        <AlertDialogContent className={TOUCH_BUTTONS}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('org.deletion.keptTitle', { count: pending.rows.length })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('org.deletion.keptDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {errorBlock}
          {reasonList(pending.rows)}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>
              {t('org.common.close')}
            </AlertDialogCancel>
            {archivable.length ? (
              <PendingButton
                busy={busy}
                onClick={() => void setActive(archivable, false)}
              >
                {t('org.deletion.archiveKept', { count: archivable.length })}
              </PendingButton>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
    busy,
    dialog,
    announcement,
  };
}

export type UnitActions = ReturnType<typeof useUnitActions>;

/** A confirmation: red for archive and delete, the primary colour for a move, which loses nothing. */
// eslint-disable-next-line react-refresh/only-export-components -- private to the hook's dialogs, never exported
function Confirm({
  title,
  description,
  confirmLabel,
  busy,
  error,
  primary = false,
  onCancel,
  onConfirm,
  children,
}: {
  readonly title: string;
  readonly description: ReactNode;
  readonly confirmLabel: string;
  readonly busy: boolean;
  readonly error?: ReactNode;
  readonly primary?: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <AlertDialogContent className={TOUCH_BUTTONS}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        {error}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>
            {t('settings.cancel')}
          </AlertDialogCancel>
          <PendingButton
            busy={busy}
            variant={primary ? 'default' : 'destructive'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </PendingButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
