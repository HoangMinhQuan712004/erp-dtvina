import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { PendingButton } from '#components/pending-button';
import { PersonAvatar } from '#components/person-avatar';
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
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';

import { useUndoableChange } from '../permissions/undo-change.js';
import { ConfirmAction, SettingsError } from '../shared.js';
import { orgErrorKey, PHONE_FULL_SCREEN, TOUCH_BUTTONS } from './model.js';

/**
 * The one way a membership is changed (access-redesign.md, "Chỗ sửa của từng quan hệ"): Tổ chức › Thành viên (a unit's
 * people) and the profile's Đơn vị (a person's units) both use this hook, so adding, making a unit primary, changing a
 * job title and leaving read alike and save alike: at once, with Hoàn tác in the toast. Making a unit primary asks
 * first when it takes the place of another unit's.
 */

/** One person in one unit. */
export interface Membership {
  readonly unitId: string;
  readonly unitTitle: string;
  readonly userId: string;
  readonly name: string;
  readonly isPrimary: boolean;
  readonly title: string | null;
}

interface Person {
  readonly id: string;
  readonly name: string;
}

interface Replaced {
  readonly userId: string;
  readonly unitId: string | null;
  readonly title: string | null;
}

/** Someone about to lose another primary unit, with the name each goes by here. */
interface Losing extends Replaced {
  readonly name: string;
}

type Ask =
  | {
      readonly kind: 'add';
      readonly unit: { id: string; title: string };
      readonly people: readonly Person[];
      readonly options: { primary: boolean; title: string };
      readonly losing: readonly Losing[];
    }
  | {
      readonly kind: 'primary';
      readonly member: Membership;
      readonly losing: Losing;
    }
  | { readonly kind: 'remove'; readonly members: readonly Membership[] }
  | { readonly kind: 'title'; readonly member: Membership };

const unitPath = (unitId: string) =>
  `org/units/${encodeURIComponent(unitId)}/members`;

export interface MembershipEditor {
  readonly busy: boolean;
  /** Adds people to a unit; asks first when the unit becomes primary in place of another. Resolves true once added. */
  readonly add: (
    unit: { id: string; title: string },
    people: readonly Person[],
    options: { primary: boolean; title: string },
  ) => Promise<boolean>;
  /** Asks, then takes these people out of their units. */
  readonly askRemove: (members: readonly Membership[]) => void;
  /** The row menu of one membership: primary unit, job title, leave. */
  readonly menu: (member: Membership) => readonly RowAction[];
  /** The questions and the job-title dialog; render once beside the list. */
  readonly dialogs: ReactElement;
  /** A refusal outside a dialog. */
  readonly error: unknown;
}

export function useMembershipEditor({
  onChanged,
}: {
  /** Reloads what lists the memberships (and the tree's counts); runs after a change and after Hoàn tác. */
  readonly onChanged: () => void;
}): MembershipEditor {
  const { t } = useTranslation();
  const api = useApiClient();
  const change = useUndoableChange();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [ask, setAsk] = useState<Ask>();
  const [titleDraft, setTitleDraft] = useState('');

  const post = (unitId: string, path: string, json: unknown) =>
    api.request<{ data?: { replacedPrimary?: Replaced[] } }>({
      path: `${unitPath(unitId)}${path}`,
      method: 'POST',
      json,
    });
  const run = async (
    apply: () => Promise<void>,
    undo: () => Promise<void>,
    title: string,
    undone: string,
  ) => {
    setBusy(true);
    setError(undefined);
    try {
      await change({
        apply,
        undo,
        title,
        undone,
        onDone: onChanged,
        onUndoError: setError,
      });
      setAsk(undefined);
      return true;
    } catch (failure) {
      setError(failure);
      return false;
    } finally {
      setBusy(false);
    }
  };
  /** Who would lose another primary unit if this unit became theirs. */
  const losingOf = async (
    unitId: string,
    people: readonly Person[],
  ): Promise<Losing[]> => {
    const response = await api.request<{ data: Replaced[] }>({
      path: 'org/primaryUnits',
      query: { userIds: people.map((person) => person.id).join(',') },
    });
    const names = new Map(people.map((person) => [person.id, person.name]));
    return response.data
      .filter((row) => row.unitId !== null && row.unitId !== unitId)
      .map((row) => ({ ...row, name: names.get(row.userId) ?? row.userId }));
  };
  /** Puts back the primary unit each person had before. */
  const restorePrimary = async (losing: readonly Losing[]) => {
    for (const row of losing)
      if (row.unitId)
        await api.request({
          path: `${unitPath(row.unitId)}/${encodeURIComponent(row.userId)}/primary`,
          method: 'PUT',
        });
  };

  const doAdd = (
    unit: { id: string; title: string },
    people: readonly Person[],
    options: { primary: boolean; title: string },
    losing: readonly Losing[],
  ) => {
    const ids = people.map((person) => person.id);
    const names = people.map((person) => person.name).join(', ');
    return run(
      async () => {
        await post(unit.id, '', {
          userIds: ids,
          primary: options.primary,
          ...(options.title.trim() ? { title: options.title.trim() } : {}),
        });
      },
      async () => {
        await post(unit.id, '/remove', { userIds: ids });
        await restorePrimary(losing);
      },
      t('org.membership.added', { name: names, unit: unit.title }),
      t('org.membership.addUndone', { name: names, unit: unit.title }),
    );
  };
  const add: MembershipEditor['add'] = async (unit, people, options) => {
    if (!people.length) return false;
    if (!options.primary) return doAdd(unit, people, options, []);
    setBusy(true);
    setError(undefined);
    try {
      const losing = await losingOf(unit.id, people);
      setBusy(false);
      if (losing.length) {
        setAsk({ kind: 'add', unit, people, options, losing });
        return false;
      }
      return await doAdd(unit, people, options, []);
    } catch (failure) {
      setBusy(false);
      setError(failure);
      return false;
    }
  };
  const doPrimary = (member: Membership, losing: Losing | undefined) =>
    run(
      async () => {
        await api.request({
          path: `${unitPath(member.unitId)}/${encodeURIComponent(member.userId)}/primary`,
          method: 'PUT',
        });
      },
      () => restorePrimary(losing ? [losing] : []),
      t('org.membership.primarySet', {
        name: member.name,
        unit: member.unitTitle,
      }),
      t('org.membership.undone'),
    );
  const startPrimary = async (member: Membership) => {
    setBusy(true);
    setError(undefined);
    try {
      const [losing] = await losingOf(member.unitId, [
        { id: member.userId, name: member.name },
      ]);
      setBusy(false);
      if (losing) setAsk({ kind: 'primary', member, losing });
      else await doPrimary(member, undefined);
    } catch (failure) {
      setBusy(false);
      setError(failure);
    }
  };
  const remove = (members: readonly Membership[]) =>
    run(
      async () => {
        const byUnit = new Map<string, string[]>();
        for (const member of members)
          byUnit.set(member.unitId, [
            ...(byUnit.get(member.unitId) ?? []),
            member.userId,
          ]);
        for (const [unitId, userIds] of byUnit)
          await post(unitId, '/remove', { userIds });
      },
      async () => {
        // Each comes back with the job title and the primary unit they had.
        for (const member of members)
          await post(member.unitId, '', {
            userIds: [member.userId],
            primary: member.isPrimary,
            ...(member.title ? { title: member.title } : {}),
          });
      },
      members.length === 1
        ? t('org.membership.removed', {
            name: members[0].name,
            unit: members[0].unitTitle,
          })
        : t('org.membership.removedMany', { count: members.length }),
      t('org.membership.undone'),
    );
  const saveTitle = (member: Membership) => {
    const next = titleDraft.trim() || null;
    const patch = (title: string | null) => async () => {
      await api.request({
        path: `${unitPath(member.unitId)}/${encodeURIComponent(member.userId)}`,
        method: 'PATCH',
        json: { title },
      });
    };
    return run(
      patch(next),
      patch(member.title),
      t('org.membership.titleSaved', { name: member.name }),
      t('org.membership.undone'),
    );
  };

  const menu = (member: Membership): readonly RowAction[] => [
    ...(member.isPrimary
      ? []
      : [
          {
            key: 'primary',
            label: t('org.members.makePrimary'),
            disabled: busy,
            onClick: () => void startPrimary(member),
          },
        ]),
    {
      key: 'title',
      label: t('org.members.editTitle'),
      disabled: busy,
      onClick: () => {
        setTitleDraft(member.title ?? '');
        setAsk({ kind: 'title', member });
      },
    },
    {
      key: 'remove',
      label: t('org.membership.leave'),
      destructive: true,
      disabled: busy,
      onClick: () => setAsk({ kind: 'remove', members: [member] }),
    },
  ];

  const message = orgErrorKey(error);
  const errorBlock = message ? (
    <Alert variant='destructive'>
      <AlertDescription>{t(message)}</AlertDescription>
    </Alert>
  ) : (
    <SettingsError error={error} />
  );
  const losingList =
    ask?.kind === 'add'
      ? ask.losing
      : ask?.kind === 'primary'
        ? [ask.losing]
        : [];
  const replaceUnit =
    ask?.kind === 'add'
      ? ask.unit.title
      : ask?.kind === 'primary'
        ? ask.member.unitTitle
        : '';
  const removing = ask?.kind === 'remove' ? ask.members : [];

  const dialogs = (
    <>
      {ask?.kind === 'add' || ask?.kind === 'primary' ? (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setAsk(undefined);
          }}
        >
          <AlertDialogContent className={TOUCH_BUTTONS}>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t('org.members.replaceTitle', { count: losingList.length })}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t('org.members.replaceDescription', { unit: replaceUnit })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {errorBlock}
            <ul className='flex max-h-56 flex-col gap-2 overflow-y-auto text-sm'>
              {losingList.map((row) => (
                <li key={row.userId} className='flex items-center gap-2'>
                  <PersonAvatar
                    id={row.userId}
                    name={row.name}
                    size={24}
                    decorative
                  />
                  <span className='min-w-0'>
                    {t('org.members.replaceLine', {
                      name: row.name,
                      from: row.title ?? row.unitId,
                      to: replaceUnit,
                    })}
                  </span>
                </li>
              ))}
            </ul>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>
                {t('settings.cancel')}
              </AlertDialogCancel>
              <PendingButton
                busy={busy}
                onClick={() =>
                  void (ask.kind === 'add'
                    ? doAdd(ask.unit, ask.people, ask.options, ask.losing)
                    : doPrimary(ask.member, ask.losing))
                }
              >
                {t('org.members.replaceConfirm')}
              </PendingButton>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
      {ask?.kind === 'title' ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setAsk(undefined);
          }}
        >
          <DialogContent
            className={cn('sm:max-w-md', PHONE_FULL_SCREEN, TOUCH_BUTTONS)}
          >
            <DialogHeader>
              <DialogTitle>
                {t('org.members.editTitleFor', { name: ask.member.name })}
              </DialogTitle>
              <DialogDescription>
                {t('org.membership.titleHint', { unit: ask.member.unitTitle })}
              </DialogDescription>
            </DialogHeader>
            {errorBlock}
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor='org-membership-title'>
                {t('org.members.jobTitle')}
              </Label>
              <Input
                id='org-membership-title'
                value={titleDraft}
                maxLength={100}
                autoFocus
                onChange={(event) => setTitleDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void saveTitle(ask.member);
                }}
              />
            </div>
            <DialogFooter>
              <Button
                variant='outline'
                disabled={busy}
                onClick={() => setAsk(undefined)}
              >
                {t('settings.cancel')}
              </Button>
              <PendingButton
                busy={busy}
                onClick={() => void saveTitle(ask.member)}
              >
                {t('org.members.saveTitle')}
              </PendingButton>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
      <ConfirmAction
        open={ask?.kind === 'remove'}
        title={
          removing.length === 1
            ? t('org.membership.leaveTitle', {
                name: removing[0]?.name ?? '',
                unit: removing[0]?.unitTitle ?? '',
              })
            : t('org.members.removeManyTitle')
        }
        description={t('org.membership.leaveDescription')}
        confirmLabel={t('org.membership.leave')}
        error={ask?.kind === 'remove' ? errorBlock : undefined}
        busy={busy}
        onCancel={() => setAsk(undefined)}
        onConfirm={() => void remove(removing)}
      />
    </>
  );

  return {
    busy,
    add,
    askRemove: (members) => setAsk({ kind: 'remove', members }),
    menu,
    dialogs,
    error: ask ? undefined : error,
  };
}
