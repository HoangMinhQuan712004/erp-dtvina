import { useApiClient } from '@nocobase/app-client';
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

import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '#components/ui/combobox';
import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';

import { useSettingsData } from '../hooks.js';
import { UserPicker } from '../organization/user-picker.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import { rolePath, useViaLabel } from './data.js';
import { errorKey, type RoleAssignments } from './model.js';
import { AssignmentList, type AssignmentItem } from './role-assign.js';
import { useUndoableChange } from './undo-change.js';

const NO_USERS: readonly { id: string; name: string }[] = [];

/** What `PUT …/assignments` keeps: the people, units and positions holding the role. */
interface Holding {
  readonly users: readonly string[];
  readonly units: readonly string[];
  readonly heads: boolean;
  readonly deputies: boolean;
}

/**
 * Người nhận (access-redesign.md, "Tab Người nhận"): people, units (with every unit below), every head and every deputy,
 * and every signed-in person, each change saved at once with Hoàn tác; then Ai thực sự nhận, one row per person.
 * People use the shared assignment parts of the profile's Quyền tab. A role that skips every check is assigned only by
 * a system administrator; anyone else reads why instead of a missing-permission note.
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
  const viaLabel = useViaLabel();
  const change = useUndoableChange();
  const id = useId();
  const request = useSettingsData<{ data: RoleAssignments }>(
    `${rolePath(roleKey)}/assignments`,
  );
  const editable = canAssign && !locked;
  const units = useSettingsData<{
    data: { id: string; title: string; path: string }[];
  }>('erp/permissions/units', { active: editable });
  const loaded = request.data?.data;
  const handles = useNameHandles(loaded?.users ?? NO_USERS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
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
    onSaved();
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
        onUndoError: setError,
      });
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  };
  const people = (json: { add?: string[]; remove?: string[] }) => async () => {
    await api.request({
      path: `${rolePath(roleKey)}/users`,
      method: 'POST',
      json,
    });
  };
  /** Units and positions: the whole holding is written, changed from the latest answer. */
  const holding = (edit: (current: Holding) => Holding) => async () => {
    const current = latestRef.current ?? loaded;
    const result = await api.request<{ data: RoleAssignments }>({
      path: `${rolePath(roleKey)}/assignments`,
      method: 'PUT',
      json: edit({
        users: current.users.map((user) => user.id),
        units: current.units.map((unit) => unit.id),
        heads: current.heads,
        deputies: current.deputies,
      }),
    });
    request.replaceData({ data: result.data });
  };

  const unitTitles = new Map<string, string>([
    ...loaded.units.map((unit) => [unit.id, unit.title] as const),
    ...(units.data?.data ?? []).map((unit) => [unit.id, unit.path] as const),
  ]);
  const personItems: AssignmentItem[] = loaded.users.map((user) => ({
    id: user.id,
    kind: 'person',
    title: user.name,
    secondary: handles[user.id],
    direct: true,
  }));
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
              people({ add: [item.id] }),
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
                  ...current,
                  units: [...new Set([...current.units, unit.id])],
                })),
                holding((current) => ({
                  ...current,
                  units: current.units.filter((item) => item !== unit.id),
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
                ...current,
                units: current.units.filter((unit) => unit !== item.id),
              })),
              holding((current) => ({
                ...current,
                units: [...new Set([...current.units, item.id])],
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
                  holding((current) => ({ ...current, [field]: checked })),
                  holding((current) => ({ ...current, [field]: !checked })),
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

      {/* Mọi người đã đăng nhập (access-redesign.md, Mô hình 2): always shown, on or off. Changing it waits for the
          server's route; only a system administrator will be offered it. */}
      <Part title={t('permissionAdmin.assignees.everyoneTitle')}>
        <div className='flex flex-wrap items-center gap-2 text-sm'>
          <StatusBadge tone={loaded.everyone ? 'success' : 'neutral'} size='sm'>
            {t(
              loaded.everyone
                ? 'permissionAdmin.assignees.everyoneOn'
                : 'permissionAdmin.assignees.everyoneOff',
            )}
          </StatusBadge>
          <span className='text-muted-foreground'>
            {t('permissionAdmin.assignees.everyoneOnlyAdmin')}
          </span>
        </div>
      </Part>

      <Part
        title={t('permissionAdmin.assignees.recipientCount', {
          count: loaded.recipientCount,
        })}
      >
        {loaded.recipients.length < loaded.recipientCount ? (
          <p className='text-sm text-muted-foreground'>
            {t('permissionAdmin.assignees.recipientsCapped', {
              shown: loaded.recipients.length,
              count: loaded.recipientCount,
            })}
          </p>
        ) : null}
        {loaded.recipients.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('permissionAdmin.assignees.person')}</TableHead>
                <TableHead>{t('permissionAdmin.assignees.source')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loaded.recipients.map((person) => (
                <TableRow key={person.userId}>
                  <TableCell>{person.name}</TableCell>
                  <TableCell className='whitespace-normal'>
                    {person.via.map(viaLabel).join(', ')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className='text-sm text-muted-foreground'>
            {t('permissionAdmin.assignees.noRecipients')}
          </p>
        )}
      </Part>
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

/** Adds one unit: picking it saves at once. */
function UnitPicker({
  options,
  disabled,
  onPick,
}: {
  readonly options: readonly { id: string; title: string; path: string }[];
  readonly disabled: boolean;
  readonly onPick: (unit: { id: string; title: string; path: string }) => void;
}): ReactElement {
  const { t } = useTranslation();
  const byId = new Map(options.map((unit) => [unit.id, unit]));
  return (
    <Combobox
      items={options.map((unit) => unit.id)}
      itemToStringLabel={(unit: string) => byId.get(unit)?.path ?? unit}
      value={null}
      disabled={disabled}
      onValueChange={(next: string | null) => {
        const unit = next ? byId.get(next) : undefined;
        if (unit) onPick(unit);
      }}
    >
      <ComboboxTrigger
        aria-label={t('permissionAdmin.assignees.pickUnits')}
        disabled={disabled}
        render={
          <Button
            variant='outline'
            className='w-full justify-between font-normal sm:w-80'
          />
        }
      >
        <span className='min-w-0 truncate text-muted-foreground'>
          {t('permissionAdmin.assignees.pickUnits')}
        </span>
      </ComboboxTrigger>
      <ComboboxContent>
        <ComboboxInput
          aria-label={t('permissionAdmin.assignees.searchUnits')}
          placeholder={t('permissionAdmin.assignees.searchUnits')}
          showTrigger={false}
        />
        <ComboboxEmpty>{t('org.picker.empty')}</ComboboxEmpty>
        <ComboboxList>
          {(unit: string) => (
            <ComboboxItem key={unit} value={unit}>
              {byId.get(unit)?.path ?? unit}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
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
