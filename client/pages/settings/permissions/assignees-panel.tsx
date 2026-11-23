import { useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { Alert, AlertDescription } from '#components/ui/alert';
import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';

import { useSettingsData } from '../hooks.js';
import { UserPicker } from '../organization/user-picker.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import { rolePath } from './data.js';
import {
  errorKey,
  isAssignmentsChanged,
  type EveryoneSource,
  type RoleAssignments,
  type UnitRef,
} from './model.js';
import { RecipientsTable } from './recipients-table.js';
import { AssignmentList, type AssignmentItem } from './role-assign.js';
import { HeldAt, UnitPicker, UnitsDialog } from './role-units.js';
import { useUndoableChange } from './undo-change.js';

const NO_USERS: readonly { id: string; name: string }[] = [];
const NO_UNITS: readonly UnitRef[] = [];

/**
 * One change of `PUT …/assignments`: only the kind of holder the screen changed. A field left out keeps what the role
 * has, so a list read earlier is never written back over someone else's change.
 */
type HoldingChange =
  | { readonly units: readonly string[] }
  | { readonly heads: boolean }
  | { readonly deputies: boolean };

/**
 * Người nhận (access-redesign.md, "Tab Người nhận"): people (each with the units it is held at, "tại đơn vị"), units
 * (with every unit below), every head and every deputy, and every signed-in person, each change saved at once with
 * Hoàn tác; then Ai thực sự nhận, one row per person, paged by the server. People use the shared assignment parts of
 * the profile's Quyền tab. A role that skips every check is assigned only by a system administrator; anyone else reads
 * why instead of a missing-permission note.
 */
export function AssigneesPanel({
  roleKey,
  roleName,
  canAssign,
  locked,
  onSaved,
}: {
  readonly roleKey: string;
  readonly roleName: string;
  readonly canAssign: boolean;
  /** Why nothing can be changed here although the viewer may assign roles (a role with every permission). */
  readonly locked?: string;
  readonly onSaved: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const change = useUndoableChange();
  const id = useId();
  const request = useSettingsData<{ data: RoleAssignments }>(
    `${rolePath(roleKey)}/assignments`,
  );
  const editable = canAssign && !locked;
  const units = useSettingsData<{
    data: { id: string; title: string; path: string }[];
  }>('erp/permissions/units', { active: editable });
  const viewerUnrestricted = useCan('unrestricted').can;
  const everyone = useSettingsData<{ data: EveryoneSource }>(
    `${rolePath(roleKey)}/everyone`,
  );
  const loaded = request.data?.data;
  const handles = useNameHandles(loaded?.users ?? NO_USERS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [unitsOf, setUnitsOf] = useState<{
    id: string;
    name: string;
    units: readonly UnitRef[];
  } | null>(null);
  // Bumped after every change so Ai thực sự nhận reads its page again.
  const [stamp, setStamp] = useState(0);
  // The latest answer, so a change and its Hoàn tác start from what is stored now rather than from an older render.
  const latestRef = useRef(loaded);
  useEffect(() => {
    latestRef.current = loaded;
  }, [loaded]);

  if (request.error)
    return <SettingsError error={request.error} retry={request.reload} />;
  if (!loaded) return <SettingsLoading />;

  const done = () => {
    request.reload();
    everyone.reload();
    setStamp((value) => value + 1);
    onSaved();
  };
  /** A refusal is said; when the holders changed meanwhile (409) the list is read again and nothing is retried. */
  const fail = (failure: unknown) => {
    setError(failure);
    if (isAssignmentsChanged(failure)) done();
  };
  /** Keeps the answer of a write, with its new revision, as the latest. */
  const keep = (data: RoleAssignments) => {
    latestRef.current = data;
    request.replaceData({ data });
  };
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
        onDone: done,
        onUndoError: fail,
      });
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  };
  const people = (json: { add?: string[]; remove?: string[] }) => async () => {
    const result = await api.request<{ data: RoleAssignments }>({
      path: `${rolePath(roleKey)}/users`,
      method: 'POST',
      json,
    });
    // The answer is the assignments with their new revision; kept so the next change sends it.
    if (Array.isArray(result?.data?.users)) keep(result.data);
  };
  /** One person's direct assignment at these units (empty: every unit); gives the role when they lack it. */
  const heldAt = (userId: string, units: readonly string[]) => async () => {
    await api.request({
      path: `${rolePath(roleKey)}/users/${encodeURIComponent(userId)}`,
      method: 'PUT',
      json: { units },
    });
  };
  const setEveryone = (enabled: boolean) => async () => {
    const result = await api.request<{ data: EveryoneSource }>({
      path: `${rolePath(roleKey)}/everyone`,
      method: 'PUT',
      json: { enabled },
    });
    everyone.replaceData({ data: result.data });
  };
  /**
   * Units and positions: only the field changed is sent, worked out from the latest answer when the change runs (so
   * Hoàn tác starts from what is stored then), with that answer's revision; a change made since answers 409.
   */
  const holding =
    (edit: (current: RoleAssignments) => HoldingChange) => async () => {
      const current = latestRef.current ?? loaded;
      const result = await api.request<{ data: RoleAssignments }>({
        path: `${rolePath(roleKey)}/assignments`,
        method: 'PUT',
        json: {
          ...edit(current),
          ...(current.revision ? { expectedRevision: current.revision } : {}),
        },
      });
      keep(result.data);
    };
  const unitIds = (current: RoleAssignments) =>
    current.units.map((unit) => unit.id);

  const unitTitles = new Map<string, string>([
    ...loaded.units.map((unit) => [unit.id, unit.title] as const),
    ...(units.data?.data ?? []).map((unit) => [unit.id, unit.path] as const),
  ]);
  // Units narrow nothing on a role that skips every check (the server refuses them there).
  const unitsEditable = editable && !loaded.unrestricted;
  const personItems: AssignmentItem[] = loaded.users.map((user) => ({
    id: user.id,
    kind: 'person',
    title: user.name,
    secondary: handles[user.id],
    direct: true,
    badge: user.disabled ? t('permissionAdmin.users.disabled') : undefined,
    detail: loaded.unrestricted ? undefined : (
      <HeldAt
        units={user.units ?? NO_UNITS}
        name={user.name}
        onEdit={
          unitsEditable
            ? () =>
                setUnitsOf({
                  id: user.id,
                  name: user.name,
                  units: user.units ?? NO_UNITS,
                })
            : undefined
        }
      />
    ),
  }));
  const source = everyone.data?.data;
  const unitItems: AssignmentItem[] = loaded.units.map((unit) => ({
    id: unit.id,
    kind: 'unit',
    title: unitTitles.get(unit.id) ?? unit.title,
    direct: true,
    badge: unit.active
      ? undefined
      : t('permissionAdmin.assignees.unitDisabled'),
  }));

  return (
    <div className='flex flex-col gap-6'>
      {locked ? (
        <Alert>
          <AlertDescription>{locked}</AlertDescription>
        </Alert>
      ) : !canAssign ? (
        <Alert>
          <AlertDescription>
            {t('permissionAdmin.assignees.readOnly')}
          </AlertDescription>
        </Alert>
      ) : null}
      {error ? (
        <Alert variant='destructive'>
          <AlertDescription>
            {t(errorKey(error) ?? 'settings.failed')}
          </AlertDescription>
        </Alert>
      ) : null}

      <Part title={t('permissionAdmin.assignees.users')}>
        {editable ? (
          <UserPicker
            label={t('permissionAdmin.assignees.addUsers')}
            placeholder={t('permissionAdmin.assignees.addUsers')}
            source='erp/permissions/userOptions'
            multiple
            value={[]}
            exclude={loaded.users.map((user) => user.id)}
            disabled={busy}
            onChange={(picked) => {
              const ids = picked
                .map((person) => person.id)
                .filter(
                  (user) => !loaded.users.some((item) => item.id === user),
                );
              if (!ids.length) return;
              const names = picked.map((person) => person.name).join(', ');
              void run(
                people({ add: ids }),
                people({ remove: ids }),
                t('permissionAdmin.assign.added', {
                  role: roleName,
                  name: names,
                }),
                t('permissionAdmin.assign.addUndone', {
                  role: roleName,
                  name: names,
                }),
              );
            }}
          />
        ) : null}
        <AssignmentList
          label={t('permissionAdmin.assignees.users')}
          items={personItems}
          canChange={editable}
          busy={busy}
          empty={t('permissionAdmin.assignees.noUsers')}
          onRemove={(item) =>
            void run(
              people({ remove: [item.id] }),
              // Hoàn tác gives the role back at the units it was held at.
              heldAt(
                item.id,
                (
                  loaded.users.find((user) => user.id === item.id)?.units ??
                  NO_UNITS
                ).map((unit) => unit.id),
              ),
              t('permissionAdmin.assign.removed', {
                role: roleName,
                name: item.title,
              }),
              t('permissionAdmin.assign.removeUndone', {
                role: roleName,
                name: item.title,
              }),
            )
          }
        />
      </Part>

      <Part
        title={t('permissionAdmin.assignees.units')}
        hint={t('permissionAdmin.assignees.unitsHint')}
      >
        {editable ? (
          <UnitPicker
            options={(units.data?.data ?? []).filter(
              (unit) => !loaded.units.some((item) => item.id === unit.id),
            )}
            disabled={busy}
            onPick={(unit) =>
              void run(
                holding((current) => ({
                  units: [...new Set([...unitIds(current), unit.id])],
                })),
                holding((current) => ({
                  units: unitIds(current).filter((item) => item !== unit.id),
                })),
                t('permissionAdmin.assign.added', {
                  role: roleName,
                  name: unit.path,
                }),
                t('permissionAdmin.assign.addUndone', {
                  role: roleName,
                  name: unit.path,
                }),
              )
            }
          />
        ) : null}
        <AssignmentList
          label={t('permissionAdmin.assignees.units')}
          items={unitItems}
          canChange={editable}
          busy={busy}
          empty={t('permissionAdmin.assignees.noUnits')}
          onRemove={(item) =>
            void run(
              holding((current) => ({
                units: unitIds(current).filter((unit) => unit !== item.id),
              })),
              holding((current) => ({
                units: [...new Set([...unitIds(current), item.id])],
              })),
              t('permissionAdmin.assign.removed', {
                role: roleName,
                name: item.title,
              }),
              t('permissionAdmin.assign.removeUndone', {
                role: roleName,
                name: item.title,
              }),
            )
          }
        />
      </Part>

      <Part title={t('permissionAdmin.assignees.positions')}>
        {(['heads', 'deputies'] as const).map((field) => (
          <div
            key={field}
            className='flex min-h-11 items-center gap-2 md:min-h-8'
          >
            <Switch
              id={`${id}-${field}`}
              checked={loaded[field]}
              disabled={!editable || busy}
              onCheckedChange={(checked) => {
                const label = t(`permissionAdmin.assignees.${field}Short`);
                void run(
                  holding(() =>
                    field === 'heads'
                      ? { heads: checked }
                      : { deputies: checked },
                  ),
                  holding(() =>
                    field === 'heads'
                      ? { heads: !checked }
                      : { deputies: !checked },
                  ),
                  t(
                    checked
                      ? 'permissionAdmin.assign.added'
                      : 'permissionAdmin.assign.removed',
                    { role: roleName, name: label },
                  ),
                  t(
                    checked
                      ? 'permissionAdmin.assign.addUndone'
                      : 'permissionAdmin.assign.removeUndone',
                    { role: roleName, name: label },
                  ),
                );
              }}
            />
            <Label htmlFor={`${id}-${field}`} className='font-normal'>
              {t(`permissionAdmin.assignees.${field}`)}
            </Label>
          </div>
        ))}
      </Part>

      {/* Mọi người đã đăng nhập (access-redesign.md, Mô hình 2): always shown, on or off; only a system administrator
          changes it (the answer's `editable`). */}
      <Part title={t('permissionAdmin.assignees.everyoneTitle')}>
        {everyone.error ? (
          <SettingsError
            error={everyone.error}
            retry={everyone.reload}
            inline
          />
        ) : source ? (
          <>
            <div className='flex min-h-11 items-center gap-2 md:min-h-8'>
              <Switch
                id={`${id}-everyone`}
                checked={source.enabled}
                disabled={!source.editable || busy}
                onCheckedChange={(checked) =>
                  void run(
                    setEveryone(checked),
                    setEveryone(!checked),
                    t(
                      checked
                        ? 'permissionAdmin.assign.everyoneOn'
                        : 'permissionAdmin.assign.everyoneOff',
                      { role: roleName },
                    ),
                    t('permissionAdmin.assign.undone'),
                  )
                }
              />
              <Label htmlFor={`${id}-everyone`} className='font-normal'>
                {t('permissionAdmin.assignees.everyoneSwitch')}
              </Label>
            </div>
            <p className='text-sm text-muted-foreground'>
              {t('permissionAdmin.assignees.everyoneHint', {
                count: source.recipientCount,
              })}
            </p>
            {source.editable ? null : (
              <p className='text-sm text-muted-foreground'>
                {t(
                  // A system administrator who still cannot change it is looking at a role the system manages.
                  loaded.unrestricted || viewerUnrestricted
                    ? 'permissionAdmin.assignees.everyoneProtected'
                    : 'permissionAdmin.assignees.everyoneOnlyAdmin',
                )}
              </p>
            )}
          </>
        ) : (
          <SettingsLoading />
        )}
      </Part>

      <Part
        title={t('permissionAdmin.assignees.recipientCount', {
          count: loaded.recipientCount,
        })}
      >
        <RecipientsTable roleKey={roleKey} stamp={stamp} />
      </Part>
      {unitsOf ? (
        <UnitsDialog
          open
          roleName={roleName}
          personName={unitsOf.name}
          userId={unitsOf.id}
          units={unitsOf.units}
          unitScoped={loaded.unitScoped}
          onClose={() => setUnitsOf(null)}
          onSave={async (next) => {
            const before = unitsOf.units.map((unit) => unit.id);
            await change({
              apply: heldAt(
                unitsOf.id,
                next.map((unit) => unit.id),
              ),
              undo: heldAt(unitsOf.id, before),
              title: t('permissionAdmin.assign.unitsSaved', {
                role: roleName,
                name: unitsOf.name,
              }),
              undone: t('permissionAdmin.assign.undone'),
              onDone: done,
              onUndoError: fail,
            });
          }}
        />
      ) : null}
    </div>
  );
}

function Part({
  title,
  hint,
  children,
}: {
  readonly title: string;
  readonly hint?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className='flex flex-col gap-2'>
      <h2 className='text-sm font-semibold'>{title}</h2>
      {hint ? <p className='text-sm text-muted-foreground'>{hint}</p> : null}
      {children}
    </section>
  );
}

/**
 * People with the same name told apart (audit 2026-11-21: six chips read "Bảo Lê"): for each name held by more than
 * one listed person, the account list is searched once by that name and each row gets its username, else its email.
 * Names that are unique need nothing.
 */
function useNameHandles(
  users: readonly { id: string; name: string }[],
): Readonly<Record<string, string>> {
  const api = useApiClient();
  const repeated = useMemo(() => {
    const counts = new Map<string, number>();
    for (const user of users)
      counts.set(user.name, (counts.get(user.name) ?? 0) + 1);
    return [...counts]
      .filter(([, count]) => count > 1)
      .map(([name]) => name)
      .sort();
  }, [users]);
  const key = repeated.join('\u0000');
  const [answer, setAnswer] = useState<{
    key: string;
    handles: Record<string, string>;
  }>();
  useEffect(() => {
    if (!key) return;
    let live = true;
    void Promise.all(
      key.split('\u0000').map((name) =>
        api
          .request<{
            data: readonly {
              id: string;
              username?: string | null;
              email?: string | null;
            }[];
          }>({
            path: `erp/users?${new URLSearchParams({ q: name, pageSize: '100' })}`,
          })
          .then(({ data }) => data)
          .catch(() => []),
      ),
    ).then((lists) => {
      if (!live) return;
      const handles: Record<string, string> = {};
      for (const person of lists.flat())
        handles[person.id] = person.username || person.email || '';
      setAnswer({ key, handles });
    });
    return () => {
      live = false;
    };
  }, [api, key]);
  return answer?.key === key && key ? answer.handles : {};
}
