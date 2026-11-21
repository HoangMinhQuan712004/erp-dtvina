import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import {
  UsersClient,
  type UserRoleValue,
} from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement } from 'react';

import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';

import { useUserPermission } from '../hooks.js';
import { SettingsError } from '../shared.js';
import { RoleSelection } from '../user-form.js';
import { useRoleCatalog } from './hooks.js';
import { refusalKey, type ErpUser } from './model.js';

/**
 * The roles a person holds directly, changed in the profile (F2's sibling for roles): the same picker as the create
 * form, saved with the Users plugin's role-scope route. Roles held through a unit or a position are listed below it by
 * the access panel and are changed where they are assigned.
 */
export function RolesEditor({
  user,
  onSaved,
}: {
  readonly user: ErpUser;
  readonly onSaved: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const client = useMemo(() => new UsersClient(api), [api]);
  const catalog = useRoleCatalog();
  const canAssign = useUserPermission('assign-role', user.id);
  const submission = useSubmission();
  const scope = catalog.scope;
  const saved: UserRoleValue =
    (scope && user.roleScopes[scope.key]) ??
    (scope?.selection === 'single' ? '' : []);
  const [draft, setDraft] = useState<UserRoleValue>();
  const value = draft ?? saved;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  if (!scope || !canAssign) return null;
  const dirty =
    draft !== undefined && JSON.stringify(draft) !== JSON.stringify(saved);
  const save = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const done = await submission.run(
        { action: 'roles', id: user.id, value },
        (key) => client.replaceRoleScope(user.id, scope.key, value, key),
      );
      if (!done) return;
      // Removing a role takes effect at once, so the toast offers to put the previous roles back (acceptance review
      // 2026-11-21, design §3.2: removal must be recoverable).
      const before = saved;
      const list = (role: UserRoleValue): readonly string[] =>
        Array.isArray(role)
          ? (role as readonly string[])
          : role
            ? [String(role)]
            : [];
      const removed = list(before).some((key) => !list(value).includes(key));
      const id = `roles-${user.id}-${Date.now()}`;
      toaster.show({
        id,
        type: 'success',
        title: t('userAdmin.roles.saved', { name: user.name }),
        ...(removed
          ? {
              action: {
                label: t('userAdmin.roles.undo'),
                onClick: () => {
                  toaster.close(id);
                  void submission
                    .run(
                      { action: 'roles', id: user.id, value: before },
                      (key) =>
                        client.replaceRoleScope(
                          user.id,
                          scope.key,
                          before,
                          key,
                        ),
                    )
                    .then((restored) => {
                      if (!restored) return;
                      toaster.show({
                        type: 'success',
                        title: t('userAdmin.roles.restored', {
                          name: user.name,
                        }),
                      });
                      onSaved();
                    })
                    .catch((next: unknown) => setError(next));
                },
              },
            }
          : {}),
      });
      setDraft(undefined);
      onSaved();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };
  const refusal = refusalKey(error);
  return (
    <form
      noValidate
      className='flex max-w-xl flex-col gap-3'
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <RoleSelection
        scope={scope}
        value={value}
        disabled={busy}
        onChange={setDraft}
      />
      <p className='text-xs text-muted-foreground'>
        {t('userAdmin.roles.hint')}
      </p>
      {error ? (
        refusal ? (
          <p role='alert' className='text-sm text-destructive'>
            {t(refusal)}
          </p>
        ) : (
          <SettingsError error={error} inline />
        )
      ) : null}
      <div className='flex gap-2'>
        <PendingButton type='submit' busy={busy} disabled={!dirty}>
          {t('userAdmin.roles.save')}
        </PendingButton>
        {dirty ? (
          <Button
            type='button'
            variant='outline'
            disabled={busy}
            onClick={() => {
              setDraft(undefined);
              setError(undefined);
            }}
          >
            {t('userAdmin.form.undo')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
