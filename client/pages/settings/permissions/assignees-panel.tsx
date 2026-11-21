import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { X } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type ReactElement } from 'react';

import { PendingButton } from '#components/pending-button';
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
import { rolePath } from './data.js';
import { errorKey, type RoleAssignments } from './model.js';
import { useViaLabel } from './data.js';

const NO_USERS: readonly { id: string; name: string }[] = [];

interface Draft {
  readonly users: readonly { id: string; name: string }[];
  readonly units: readonly string[];
  readonly heads: boolean;
  readonly deputies: boolean;
}

const same = (a: Draft, b: Draft) =>
  a.heads === b.heads &&
  a.deputies === b.deputies &&
  a.users
    .map((user) => user.id)
    .sort()
    .join() ===
    b.users
      .map((user) => user.id)
      .sort()
      .join() &&
  [...a.units].sort().join() === [...b.units].sort().join();

/**
 * Người được gán (permissions.md, mục 4): people, units (with every unit below) and "every head/deputy", saved together,
 * then who actually receives the role and through what.
 */
export function AssigneesPanel({
  roleKey,
  canAssign,
  onDirty,
  registerDiscard,
  onSaved,
}: {
  readonly roleKey: string;
  readonly canAssign: boolean;
  readonly onDirty: (dirty: boolean, busy: boolean) => void;
  readonly registerDiscard: (discard: (() => void) | undefined) => void;
  readonly onSaved: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const viaLabel = useViaLabel();
  const id = useId();
  const request = useSettingsData<{ data: RoleAssignments }>(
    `${rolePath(roleKey)}/assignments`,
  );
  const units = useSettingsData<{
    data: { id: string; title: string; path: string }[];
  }>('erp/permissions/units', { active: canAssign });
  const loaded = request.data?.data;
  const saved = useMemo<Draft | undefined>(
    () =>
      loaded && {
        users: loaded.users,
        units: loaded.units.map((unit) => unit.id),
        heads: loaded.heads,
        deputies: loaded.deputies,
      },
    [loaded],
  );
  const [draft, setDraft] = useState<Draft>();
  const current = draft ?? saved;
  const handles = useNameHandles(current?.users ?? NO_USERS);
  const dirty = Boolean(draft && saved && !same(draft, saved));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  useEffect(() => onDirty(dirty, busy), [dirty, busy, onDirty]);
  // Leaving this view (another sub-tab, role or tab) ends its draft.
  useEffect(() => () => onDirty(false, false), [onDirty]);
  useEffect(() => {
    registerDiscard(() => setDraft(undefined));
    return () => registerDiscard(undefined);
  }, [registerDiscard]);

  if (request.error)
    return <SettingsError error={request.error} retry={request.reload} />;
  if (!loaded || !current) return <SettingsLoading />;

  const unitTitles = new Map<string, string>([
    ...loaded.units.map((unit) => [unit.id, unit.title] as const),
    ...(units.data?.data ?? []).map((unit) => [unit.id, unit.path] as const),
  ]);
  const disabled = !canAssign || busy;
  const update = (next: Partial<Draft>) => setDraft({ ...current, ...next });

  const save = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const result = await api.request<{ data: RoleAssignments }>({
        path: `${rolePath(roleKey)}/assignments`,
        method: 'PUT',
        json: {
          users: current.users.map((user) => user.id),
          units: current.units,
          heads: current.heads,
          deputies: current.deputies,
        },
      });
      request.replaceData({ data: result.data });
      setDraft(undefined);
      toaster.show({
        type: 'success',
        title: t('permissionAdmin.assignees.saved'),
      });
      onSaved();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className='flex flex-col gap-6'>
      {!canAssign ? (
        <Alert>
          <AlertDescription>
            {t('permissionAdmin.assignees.readOnly')}
          </AlertDescription>
        </Alert>
      ) : null}
      {loaded.everyone ? (
        <Alert>
          <AlertDescription>
            {t('permissionAdmin.assignees.everyone')}
          </AlertDescription>
        </Alert>
      ) : null}

      <section className='flex flex-col gap-2'>
        <h2 className='text-sm font-semibold'>
          {t('permissionAdmin.assignees.users')}
        </h2>
        {canAssign ? (
          <UserPicker
            label={t('permissionAdmin.assignees.addUsers')}
            placeholder={t('permissionAdmin.assignees.addUsers')}
            source='erp/permissions/userOptions'
            multiple
            value={[]}
            exclude={current.users.map((user) => user.id)}
            disabled={disabled}
            onChange={(people) =>
              update({
                users: [
                  ...current.users,
                  ...people.filter(
                    (person) =>
                      !current.users.some((user) => user.id === person.id),
                  ),
                ],
              })
            }
          />
        ) : null}
        {current.users.length ? (
          <ul className='flex flex-wrap gap-2'>
            {current.users.map((user) => (
              <li
                key={user.id}
                className='flex items-center gap-1 rounded-md border py-0.5 pr-0.5 pl-2 text-sm'
              >
                <span className='flex min-w-0 flex-col leading-tight'>
                  {user.name}
                  {handles[user.id] ? (
                    <span className='text-xs text-muted-foreground'>
                      {handles[user.id]}
                    </span>
                  ) : null}
                </span>
                {canAssign ? (
                  <Button
                    variant='ghost'
                    size='icon-xs'
                    disabled={disabled}
                    aria-label={t('permissionAdmin.assignees.remove', {
                      name: user.name,
                    })}
                    onClick={() =>
                      update({
                        users: current.users.filter(
                          (item) => item.id !== user.id,
                        ),
                      })
                    }
                  >
                    <X />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className='text-sm text-muted-foreground'>
            {t('permissionAdmin.assignees.noUsers')}
          </p>
        )}
      </section>

      <section className='flex flex-col gap-2'>
        <h2 className='text-sm font-semibold'>
          {t('permissionAdmin.assignees.units')}
        </h2>
        <p className='text-sm text-muted-foreground'>
          {t('permissionAdmin.assignees.unitsHint')}
        </p>
        {canAssign ? (
          <UnitPicker
            options={units.data?.data ?? []}
            value={current.units}
            disabled={disabled}
            onChange={(next) => update({ units: next })}
          />
        ) : null}
        {current.units.length ? (
          <ul className='flex flex-wrap gap-2'>
            {current.units.map((unit) => {
              const inactive =
                loaded.units.find((item) => item.id === unit)?.active === false;
              return (
                <li
                  key={unit}
                  className='flex items-center gap-1 rounded-md border py-0.5 pr-0.5 pl-2 text-sm'
                >
                  {unitTitles.get(unit) ?? unit}
                  {inactive ? (
                    <StatusBadge size='sm'>
                      {t('permissionAdmin.assignees.unitDisabled')}
                    </StatusBadge>
                  ) : null}
                  {canAssign ? (
                    <Button
                      variant='ghost'
                      size='icon-xs'
                      disabled={disabled}
                      aria-label={t('permissionAdmin.assignees.remove', {
                        name: unitTitles.get(unit) ?? unit,
                      })}
                      onClick={() =>
                        update({
                          units: current.units.filter((item) => item !== unit),
                        })
                      }
                    >
                      <X />
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className='text-sm text-muted-foreground'>
            {t('permissionAdmin.assignees.noUnits')}
          </p>
        )}
      </section>

      <section className='flex flex-col gap-3'>
        <h2 className='text-sm font-semibold'>
          {t('permissionAdmin.assignees.positions')}
        </h2>
        {(['heads', 'deputies'] as const).map((field) => (
          <div key={field} className='flex items-center gap-2'>
            <Switch
              id={`${id}-${field}`}
              checked={current[field]}
              disabled={disabled}
              onCheckedChange={(checked) => update({ [field]: checked })}
            />
            <Label htmlFor={`${id}-${field}`} className='font-normal'>
              {t(`permissionAdmin.assignees.${field}`)}
            </Label>
          </div>
        ))}
      </section>

      {error ? (
        <Alert variant='destructive'>
          <AlertDescription>
            {t(errorKey(error) ?? 'settings.failed')}
          </AlertDescription>
        </Alert>
      ) : null}
      {canAssign ? (
        <div className='flex flex-wrap gap-2'>
          <PendingButton
            busy={busy}
            disabled={!dirty}
            onClick={() => void save()}
          >
            {t('permissionAdmin.assignees.save')}
          </PendingButton>
          {dirty ? (
            <Button
              variant='outline'
              disabled={busy}
              onClick={() => setDraft(undefined)}
            >
              {t('permissionAdmin.matrix.discard')}
            </Button>
          ) : null}
        </div>
      ) : null}

      <section className='flex flex-col gap-2'>
        <h2 className='text-sm font-semibold'>
          {t('permissionAdmin.assignees.recipientCount', {
            count: loaded.recipientCount,
          })}
        </h2>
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
      </section>
    </div>
  );
}

function UnitPicker({
  options,
  value,
  disabled,
  onChange,
}: {
  readonly options: readonly { id: string; title: string; path: string }[];
  readonly value: readonly string[];
  readonly disabled: boolean;
  readonly onChange: (units: string[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const titles = new Map(options.map((unit) => [unit.id, unit.path]));
  return (
    <Combobox
      items={options.map((unit) => unit.id)}
      itemToStringLabel={(unit: string) => titles.get(unit) ?? unit}
      multiple
      value={[...value]}
      disabled={disabled}
      onValueChange={(next: string[] | null) => onChange(next ?? [])}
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
              {titles.get(unit) ?? unit}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/**
 * People with the same name told apart (audit 2026-11-21: six chips read "Bảo Lê"): for each name held by more than
 * one listed person, the account list is searched once by that name and each chip gets its username, else its email.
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
