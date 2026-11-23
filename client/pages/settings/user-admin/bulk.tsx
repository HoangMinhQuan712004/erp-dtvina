import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleCheck, CircleX } from 'lucide-react';
import { useEffect, useId, useState, type ReactElement } from 'react';

import { OrgUnitPicker } from '#components/org-unit-picker';
import { cn } from '#lib/utils';
import { PHONE_SHEET } from '#lib/phone-sheet';
import { PendingButton } from '#components/pending-button';
import { PersonAvatar } from '#components/person-avatar';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';

import { useUserPermission } from '../hooks.js';
import { useRoles } from '../permissions/data.js';
import { errorKey } from '../permissions/model.js';
import { RolePicker } from '../permissions/role-assign.js';
import { UnitsField, type UnitChoice } from '../permissions/role-units.js';
import { useUndoableChange } from '../permissions/undo-change.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import {
  chunk,
  deletionReasonKey,
  reasonKey,
  refusalKey,
  type DeletionRow,
} from './model.js';
import {
  runBulk,
  useRoleCatalog,
  type BulkPerson,
  type ResultRow,
} from './hooks.js';

/** A refusal the role dialog explains in words: an account guard (PROTECTED_ACCOUNT…) or a role one (ROLE_PROTECTED…). */
const refusalOf = (error: unknown): string | undefined =>
  refusalKey(error) ?? errorKey(error);

/** Who was handled and who was not, and why, one line each (Entra's bulk results; F23). */
export function BulkResultDialog({
  title,
  rows,
  onClose,
}: {
  readonly title: string;
  readonly rows: readonly ResultRow[] | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const done = rows?.filter((row) => row.ok).length ?? 0;
  return (
    <Dialog open={Boolean(rows)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className={cn('max-h-[calc(100dvh-2rem)] overflow-y-auto', PHONE_SHEET)}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {t('userAdmin.bulk.resultSummary', {
              done,
              skipped: (rows?.length ?? 0) - done,
            })}
          </DialogDescription>
        </DialogHeader>
        <ul className='flex max-h-80 flex-col gap-2 overflow-y-auto text-sm'>
          {(rows ?? [])
            .slice()
            .sort((a, b) => Number(a.ok) - Number(b.ok))
            .map((row) => (
              <li key={row.id} className='flex items-start gap-2'>
                {row.ok ? (
                  <CircleCheck
                    aria-hidden
                    className='mt-0.5 size-4 shrink-0 text-(--status-success)'
                  />
                ) : (
                  <CircleX
                    aria-hidden
                    className='mt-0.5 size-4 shrink-0 text-destructive'
                  />
                )}
                <span className='flex min-w-0 flex-col'>
                  <span className='font-medium'>{row.name}</span>
                  <span className='text-xs text-muted-foreground'>
                    {row.ok ? t('userAdmin.bulk.ok') : t(reasonKey(row.reason))}
                  </span>
                </span>
              </li>
            ))}
        </ul>
        <DialogFooter>
          <Button onClick={onClose}>{t('userAdmin.bulk.close')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PeopleList({
  people,
}: {
  readonly people: readonly BulkPerson[];
}): ReactElement {
  return (
    <ul className='flex max-h-36 flex-wrap gap-1.5 overflow-y-auto'>
      {people.map((person) => (
        <li
          key={person.id}
          className='inline-flex h-7 items-center gap-1.5 rounded-[calc(var(--radius)*0.45)] border pr-2.5 pl-0.5 text-sm'
        >
          <PersonAvatar
            id={person.id}
            name={person.name}
            size={24}
            decorative
          />
          {person.name}
        </li>
      ))}
    </ul>
  );
}

/**
 * Gán vào đơn vị (F2, F22): one unit for every selected person, optionally as their primary unit and with a job
 * title. Before saving it lists who loses which primary unit, so nobody's primary unit changes silently.
 */
export function BulkUnitDialog({
  people,
  onClose,
}: {
  readonly people: readonly BulkPerson[] | undefined;
  readonly onClose: (changed: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const id = useId();
  const [unit, setUnit] = useState<{ id: string; title: string } | null>(null);
  const [primary, setPrimary] = useState(true);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  // Answers are kept with the selection they belong to, so a new selection never shows the last one's rows.
  const [answer, setAnswer] = useState<{
    ids: string;
    rows: readonly {
      userId: string;
      unitId: string | null;
      title: string | null;
    }[];
    failed?: boolean;
  }>();
  const ids = people?.map((person) => person.id).join(',') ?? '';
  const current = answer?.ids === ids ? answer.rows : undefined;
  useEffect(() => {
    if (!ids) return;
    let cancelled = false;
    void api
      .request<{
        data: { userId: string; unitId: string | null; title: string | null }[];
      }>({ path: `org/primaryUnits?userIds=${encodeURIComponent(ids)}` })
      .then((response) => {
        if (!cancelled) setAnswer({ ids, rows: response.data });
      })
      .catch(() => {
        // Said, not swallowed: without the current primary units nobody can be warned about replacing one (F22).
        if (!cancelled) setAnswer({ ids, rows: [], failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [api, ids]);
  const reset = () => {
    setUnit(null);
    setPrimary(true);
    setTitle('');
    setError(undefined);
  };
  const losing =
    primary && unit
      ? (current ?? []).filter((row) => row.unitId && row.unitId !== unit.id)
      : [];
  const nameOf = (userId: string) =>
    people?.find((person) => person.id === userId)?.name ?? userId;
  const save = async () => {
    if (!unit || !people) return;
    setBusy(true);
    setError(undefined);
    try {
      for (const part of chunk(
        people.map((person) => person.id),
        200,
      ))
        await api.request({
          path: `org/units/${encodeURIComponent(unit.id)}/members`,
          method: 'POST',
          json: {
            userIds: part,
            primary,
            ...(title.trim() ? { title: title.trim() } : {}),
          },
        });
      toaster.show({
        type: 'success',
        title: t('userAdmin.bulk.unitDone', {
          count: people.length,
          unit: unit.title,
        }),
      });
      reset();
      onClose(true);
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={Boolean(people)}
      onOpenChange={(open) => {
        if (!open && !busy) {
          reset();
          onClose(false);
        }
      }}
    >
      <DialogContent
        className={cn(
          'max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg',
          PHONE_SHEET,
        )}
      >
        <DialogHeader>
          <DialogTitle>
            {t('userAdmin.bulk.unitTitle', { count: people?.length ?? 0 })}
          </DialogTitle>
          <DialogDescription>{t('userAdmin.bulk.unitHint')}</DialogDescription>
        </DialogHeader>
        <div className='flex flex-col gap-4'>
          <PeopleList people={people ?? []} />
          <div className='flex flex-col gap-2'>
            <Label htmlFor={`${id}-unit`}>{t('userAdmin.units.unit')} *</Label>
            <OrgUnitPicker
              id={`${id}-unit`}
              label={t('userAdmin.units.unit')}
              placeholder={t('userAdmin.units.pick')}
              value={unit?.id ?? null}
              valueLabel={unit?.title}
              onChange={(next, option) =>
                setUnit(
                  next ? { id: next, title: option?.title ?? next } : null,
                )
              }
              disabled={busy}
            />
          </div>
          <div className='flex flex-col gap-2'>
            <Label htmlFor={`${id}-title`}>
              {t('userAdmin.units.jobTitle')}
            </Label>
            <Input
              id={`${id}-title`}
              value={title}
              maxLength={100}
              disabled={busy}
              placeholder={t('userAdmin.units.jobTitleKeep')}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className='flex items-start gap-2'>
            <Checkbox
              id={`${id}-primary`}
              checked={primary}
              disabled={busy}
              onCheckedChange={(next) => setPrimary(next === true)}
            />
            <Label htmlFor={`${id}-primary`} className='font-normal'>
              {t('userAdmin.bulk.makePrimary')}
            </Label>
          </div>
          {primary && unit && answer?.ids === ids && answer.failed ? (
            <Alert>
              <AlertDescription>
                {t('userAdmin.bulk.primaryCheckFailed')}
              </AlertDescription>
            </Alert>
          ) : null}
          {losing.length ? (
            <Alert>
              <AlertDescription>
                <span className='font-medium text-foreground'>
                  {t('userAdmin.bulk.primaryReplaced', {
                    count: losing.length,
                  })}
                </span>
                <ul className='mt-1 flex flex-col gap-0.5'>
                  {losing.map((row) => (
                    <li key={row.userId}>
                      {t('userAdmin.bulk.primaryFromTo', {
                        name: nameOf(row.userId),
                        from: row.title ?? row.unitId,
                        to: unit?.title ?? '',
                      })}
                    </li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}
          {error ? <SettingsError error={error} inline /> : null}
        </div>
        <DialogFooter>
          <Button
            variant='outline'
            disabled={busy}
            onClick={() => {
              reset();
              onClose(false);
            }}
          >
            {t('settings.cancel')}
          </Button>
          <PendingButton
            busy={busy}
            disabled={!unit}
            onClick={() => void save()}
          >
            {t('userAdmin.bulk.unitSubmit', { count: people?.length ?? 0 })}
          </PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Gán vai trò and Gỡ vai trò for many people (`POST /erp/permissions/roles/:key/users`); units and positions stay. The
 * role is picked with the shared picker of the profile's Quyền tab and the change is saved the same way: at once, with
 * Hoàn tác in the toast (access-redesign.md). Hoàn tác reverses only the people this change moved, read from the role's
 * holders before it.
 */
export function BulkRoleDialog({
  people,
  mode,
  onClose,
}: {
  readonly people: readonly BulkPerson[] | undefined;
  readonly mode: 'add' | 'remove';
  readonly onClose: (changed: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const roles = useRoleCatalog();
  const change = useUndoableChange();
  const id = useId();
  const [role, setRole] = useState<string | null>(null);
  // "Tại đơn vị" for the people who receive the role here (access-redesign.md, "Người dùng"); empty: every unit.
  const [units, setUnits] = useState<UnitChoice[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const summaries = useRoles();
  const summary = summaries.data?.data?.find((item) => item.key === role);
  const choices = roles.options
    .filter((option) =>
      mode === 'add' ? option.assignable !== false : option.removable !== false,
    )
    .map((option) => ({
      value: option.value,
      label: roles.title(option.value),
    }));
  const close = (changed: boolean) => {
    setRole(null);
    setUnits([]);
    setError(undefined);
    onClose(changed);
  };
  /**
   * Adds or removes people. An added person gets `unitsOf(id)` ("tại đơn vị", empty: every unit): the units picked
   * here, or on Hoàn tác of a removal the units each person held before, never "every unit" by default.
   */
  const send = async (
    key: string,
    field: 'add' | 'remove',
    ids: string[],
    unitsOf: (id: string) => readonly string[] = () => [],
  ): Promise<Set<string>> => {
    // Who already held the role when an `add` ran: the server leaves them as they are, never at every unit.
    const held = new Set<string>();
    for (const part of chunk(ids, 500)) {
      const answer = await api.request<{
        data?: { alreadyHeld?: readonly string[] };
      }>({
        path: `erp/permissions/roles/${encodeURIComponent(key)}/users`,
        method: 'POST',
        json: {
          [field]:
            field === 'add'
              ? part.map((userId) => ({ userId, units: [...unitsOf(userId)] }))
              : part,
        },
      });
      for (const id of answer?.data?.alreadyHeld ?? []) held.add(id);
    }
    return held;
  };
  const save = async () => {
    if (!role || !people) return;
    setBusy(true);
    setError(undefined);
    try {
      const before = await api.request<{
        data: {
          users: readonly { id: string; units?: readonly { id: string }[] }[];
        };
      }>({
        path: `erp/permissions/roles/${encodeURIComponent(role)}/assignments`,
      });
      const held = new Set(before.data.users.map((user) => user.id));
      // Each holder's units now, so Hoàn tác of a removal gives the role back where it was held.
      const heldAt = new Map(
        before.data.users.map(
          (user) =>
            [user.id, (user.units ?? []).map((unit) => unit.id)] as const,
        ),
      );
      const picked = units.map((unit) => unit.id);
      const moved = people
        .map((person) => person.id)
        .filter((user) => (mode === 'add' ? !held.has(user) : held.has(user)));
      const title = roles.title(role);
      if (!moved.length) {
        toaster.show({
          type: 'success',
          title: t('userAdmin.bulk.roleUnchanged', { role: title }),
        });
        close(false);
        return;
      }
      // Hoàn tác of an add takes back only the people that save gave the role to, not someone given it meanwhile.
      let created = moved;
      await change({
        apply: async () => {
          const held = await send(role, mode, moved, () => picked);
          created = moved.filter((id) => !held.has(id));
        },
        undo: async () => {
          if (mode === 'add') await send(role, 'remove', created);
          else await send(role, 'add', moved, (id) => heldAt.get(id) ?? []);
        },
        title: t(
          mode === 'add'
            ? 'userAdmin.bulk.roleAdded'
            : 'userAdmin.bulk.roleRemoved',
          { count: moved.length, role: title },
        ),
        undone: t('permissionAdmin.assign.undone'),
        onDone: () => onClose(true),
        onUndoError: (failure) =>
          toaster.show({
            type: 'error',
            title: t(refusalOf(failure) ?? 'settings.failed'),
          }),
      });
      setRole(null);
      setUnits([]);
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={Boolean(people)}
      onOpenChange={(open) => !open && !busy && close(false)}
    >
      <DialogContent
        className={cn(
          'max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg',
          PHONE_SHEET,
        )}
      >
        <DialogHeader>
          <DialogTitle>
            {t(
              mode === 'add'
                ? 'userAdmin.bulk.roleAddTitle'
                : 'userAdmin.bulk.roleRemoveTitle',
              { count: people?.length ?? 0 },
            )}
          </DialogTitle>
          <DialogDescription>
            {t(
              mode === 'add'
                ? 'userAdmin.bulk.roleAddHint'
                : 'userAdmin.bulk.roleRemoveHint',
            )}
          </DialogDescription>
        </DialogHeader>
        <div className='flex flex-col gap-4'>
          <PeopleList people={people ?? []} />
          {roles.loading && !roles.options.length ? (
            <SettingsLoading />
          ) : (
            <div className='flex flex-col gap-2'>
              <Label htmlFor={`${id}-role`}>
                {t('userAdmin.columns.role')} *
              </Label>
              <RolePicker
                id={`${id}-role`}
                label={t('userAdmin.columns.role')}
                placeholder={t('userAdmin.bulk.pickRole')}
                choices={choices}
                value={role}
                className='sm:w-full'
                onPick={setRole}
              />
            </div>
          )}
          {mode === 'add' && role && !summary?.unrestricted ? (
            <div className='flex flex-col gap-1'>
              <UnitsField
                value={units}
                onChange={setUnits}
                disabled={busy}
                unitScoped={summary?.unitScoped}
              />
              <p className='text-xs text-muted-foreground'>
                {t('permissionAdmin.units.bulkHint')}
              </p>
            </div>
          ) : null}
          {error ? (
            refusalOf(error) ? (
              <p role='alert' className='text-sm text-destructive'>
                {t(refusalOf(error) as string)}
              </p>
            ) : (
              <SettingsError error={error} inline />
            )
          ) : null}
        </div>
        <DialogFooter>
          <Button
            variant='outline'
            disabled={busy}
            onClick={() => close(false)}
          >
            {t('settings.cancel')}
          </Button>
          <PendingButton
            busy={busy}
            disabled={!role}
            variant={mode === 'remove' ? 'destructive' : 'default'}
            onClick={() => void save()}
          >
            {t(
              mode === 'add'
                ? 'userAdmin.bulk.roleAddSubmit'
                : 'userAdmin.bulk.roleRemoveSubmit',
              { count: people?.length ?? 0 },
            )}
          </PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Xoá (F1): the deletion policy says before anything happens. An account never used is deleted for real; one that
 * was used can only be disabled, and the dialog names why for each person and offers to disable the ones still on.
 */
export function DeleteUsersDialog({
  people,
  onClose,
}: {
  readonly people: readonly BulkPerson[] | undefined;
  readonly onClose: (changed: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  // "Disable instead" is offered only to someone who may disable (acceptance review 2026-11-21).
  const canDisable = useUserPermission('disable');
  const [answer, setAnswer] = useState<{
    ids: string;
    rows?: readonly DeletionRow[];
    error?: unknown;
  }>();
  const [busy, setBusy] = useState<'delete' | 'disable'>();
  const [error, setError] = useState<unknown>();
  const [results, setResults] = useState<ResultRow[]>();
  const ids = people?.map((person) => person.id).join(',') ?? '';
  const check = answer?.ids === ids ? answer.rows : undefined;
  const checkError = answer?.ids === ids ? answer.error : undefined;
  useEffect(() => {
    if (!ids) return;
    let cancelled = false;
    void (async () => {
      try {
        const rows: DeletionRow[] = [];
        for (const part of chunk(ids.split(',')))
          rows.push(
            ...(
              await api.request<{ data: DeletionRow[] }>({
                path: 'erp/users/deletionCheck',
                method: 'POST',
                json: { userIds: part },
              })
            ).data,
          );
        if (!cancelled) setAnswer({ ids, rows });
      } catch (next) {
        if (!cancelled) setAnswer({ ids, error: next });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, ids]);
  const nameOf = (row: DeletionRow) =>
    people?.find((person) => person.id === row.id)?.name ?? row.name ?? row.id;
  const deletable = (check ?? []).filter((row) => row.deletable);
  const kept = (check ?? []).filter((row) => !row.deletable);
  const disablable = kept.filter(
    (row) =>
      canDisable &&
      row.archivable &&
      !people?.find((person) => person.id === row.id)?.disabledAt,
  );
  const request = <T,>(path: string, json: unknown) =>
    api.request<T>({ path, method: 'POST', json });
  const run = async (action: 'delete' | 'disable') => {
    const targets = (action === 'delete' ? deletable : disablable).map(
      (row) => ({ id: row.id, name: nameOf(row) }),
    );
    setBusy(action);
    setError(undefined);
    try {
      const rows = await runBulk(request, action, targets);
      const failed = rows.filter((row) => !row.ok);
      if (failed.length) setResults(rows);
      else {
        toaster.show({
          type: 'success',
          title: t(
            action === 'delete'
              ? 'userAdmin.delete.deleted'
              : 'userAdmin.bulk.disabled',
            { count: rows.length },
          ),
        });
        onClose(true);
      }
    } catch (next) {
      setError(next);
    } finally {
      setBusy(undefined);
    }
  };
  return (
    <>
      <Dialog
        open={Boolean(people) && !results}
        onOpenChange={(open) => !open && !busy && onClose(false)}
      >
        <DialogContent
          className={cn(
            'max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg',
            PHONE_SHEET,
          )}
        >
          <DialogHeader>
            <DialogTitle>
              {people?.length === 1
                ? t('userAdmin.delete.titleOne', { name: people[0].name })
                : t('userAdmin.delete.title', { count: people?.length ?? 0 })}
            </DialogTitle>
            <DialogDescription>
              {t('userAdmin.delete.policy')}
            </DialogDescription>
          </DialogHeader>
          {checkError ? (
            <SettingsError error={checkError} inline />
          ) : !check ? (
            <SettingsLoading />
          ) : (
            <div className='flex max-h-96 flex-col gap-4 overflow-y-auto text-sm'>
              {deletable.length ? (
                <section className='flex flex-col gap-1.5'>
                  <h3 className='font-semibold'>
                    {t('userAdmin.delete.canDelete', {
                      count: deletable.length,
                    })}
                  </h3>
                  <ul className='flex flex-col gap-1'>
                    {deletable.map((row) => (
                      <li key={row.id} className='flex items-center gap-2'>
                        <PersonAvatar
                          id={row.id}
                          name={nameOf(row)}
                          size={24}
                          decorative
                        />
                        {nameOf(row)}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {kept.length ? (
                <section className='flex flex-col gap-1.5'>
                  <h3 className='font-semibold'>
                    {t('userAdmin.delete.cannotDelete', { count: kept.length })}
                  </h3>
                  <ul className='flex flex-col gap-2'>
                    {kept.map((row) => (
                      <li key={row.id} className='flex items-start gap-2'>
                        <PersonAvatar
                          id={row.id}
                          name={nameOf(row)}
                          size={24}
                          decorative
                        />
                        <span className='flex min-w-0 flex-col'>
                          <span>{nameOf(row)}</span>
                          <span className='text-xs text-muted-foreground'>
                            {row.reasons
                              .map((reason) => t(deletionReasonKey(reason)))
                              .join(', ')}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          )}
          {error ? <SettingsError error={error} inline /> : null}
          <DialogFooter>
            <Button
              variant='outline'
              disabled={Boolean(busy)}
              onClick={() => onClose(false)}
            >
              {t('settings.cancel')}
            </Button>
            {disablable.length ? (
              <PendingButton
                variant='outline'
                busy={busy === 'disable'}
                disabled={Boolean(busy)}
                onClick={() => void run('disable')}
              >
                {t('userAdmin.delete.disableInstead', {
                  count: disablable.length,
                })}
              </PendingButton>
            ) : null}
            {deletable.length ? (
              <PendingButton
                variant='destructive'
                busy={busy === 'delete'}
                disabled={Boolean(busy)}
                onClick={() => void run('delete')}
              >
                {t('userAdmin.delete.submit', { count: deletable.length })}
              </PendingButton>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <BulkResultDialog
        title={t('userAdmin.delete.resultTitle')}
        rows={results}
        onClose={() => {
          setResults(undefined);
          onClose(true);
        }}
      />
    </>
  );
}
