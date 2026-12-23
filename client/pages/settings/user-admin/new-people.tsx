/**
 * "Thêm người" as rows on the list itself (mock `mo-them-nguoi`, `fullEntry` off): several people typed one under the
 * other, then added at once. "Đặt mật khẩu luôn" creates the accounts (the same calls the create form makes) and shows
 * each password once; "Gửi lời mời qua email" sends invitations, which carry an email and a role only, so the name,
 * unit and seat are not asked there.
 */
import { useApiClient, useSubmission } from '@nocobase/app-client';
import { UsersClient } from '@nocobase/app-plugin-users/client/user-client';
import { useLocale, useTranslation } from '@nocobase/i18n/client';
import { Plus, X } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { useSettingsData } from '../hooks.js';
import type { OrgUnitRow } from '../organization/model.js';
import { SettingsError } from '../shared.js';
import { useRoleCatalog } from './hooks.js';
import { generatePassword } from './model.js';

type Way = 'invite' | 'password';

interface Draft {
  readonly key: number;
  readonly name: string;
  readonly email: string;
  readonly unit: string;
  readonly position: string;
  readonly role: string;
}

interface Made {
  readonly email: string;
  readonly password?: string;
  readonly problem?: string;
}

const blank = (key: number): Draft => ({
  key,
  name: '',
  email: '',
  unit: '',
  position: 'staff',
  role: '',
});

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Pick({
  label,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly { value: string; label: string }[];
  readonly onChange: (next: string) => void;
}): ReactElement {
  return (
    <Select
      items={options}
      value={value || null}
      onValueChange={(next) => onChange(next ? String(next) : '')}
    >
      <SelectTrigger aria-label={label} className='w-full'>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function NewPeople({
  canInvite,
  canCreate,
  onClose,
  onAdded,
  onFullForm,
}: {
  readonly canInvite: boolean;
  readonly canCreate: boolean;
  readonly onClose: () => void;
  readonly onAdded: () => void;
  readonly onFullForm: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const { locale } = useLocale();
  const roles = useRoleCatalog();
  const units = useSettingsData<{ data: readonly OrgUnitRow[] }>('org/units');
  const client = useMemo(() => new UsersClient(api), [api]);
  const [rows, setRows] = useState<readonly Draft[]>([blank(1)]);
  const [way, setWay] = useState<Way>(canCreate ? 'password' : 'invite');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [tried, setTried] = useState(false);
  const [made, setMade] = useState<readonly Made[]>();
  const word = (key: string, values?: Record<string, unknown>): string =>
    String(t(`shortForms.newPeople.${key}`, values));

  const filled = rows.filter((row) => row.name.trim() || row.email.trim());
  const wrong = (row: Draft): boolean =>
    !EMAIL.test(row.email.trim()) || (way === 'password' && !row.name.trim());
  const change = (key: number, next: Partial<Draft>): void =>
    setRows((old) =>
      old.map((row) => (row.key === key ? { ...row, ...next } : row)),
    );
  const another = (): void =>
    setRows((old) => [...old, blank((old.at(-1)?.key ?? 0) + 1)]);
  const rolesFor = (role: string) => {
    const scope = roles.scope;
    if (!scope) return undefined;
    const base = scope.defaultValue;
    if (scope.selection === 'single')
      return { [scope.key]: role || (base as string | undefined) || '' };
    const kept = base === undefined || base === null ? [] : [base].flat();
    return { [scope.key]: [...new Set([...kept, ...(role ? [role] : [])])] };
  };

  const createOne = async (row: Draft): Promise<Made> => {
    const email = row.email.trim();
    const password = generatePassword();
    const roleScopes = rolesFor(row.role);
    const input = {
      name: row.name.trim(),
      email,
      password,
      ...(roleScopes ? { roleScopes } : {}),
    };
    const created = await submission.run(
      { action: 'addPerson', email },
      async (idempotencyKey) =>
        (
          await api.request<{ data: { id: string } }>({
            path: 'erp/users',
            method: 'POST',
            headers: { 'Idempotency-Key': idempotencyKey },
            json: input,
          })
        ).data,
    );
    if (!created) return { email, problem: word('notSaved') };
    if (!row.unit) return { email, password };
    try {
      const unit = `org/units/${encodeURIComponent(row.unit)}`;
      await api.request({
        path: `${unit}/members`,
        method: 'POST',
        json: { userIds: [created.id], primary: true },
      });
      const seat = units.data?.data.find((item) => item.id === row.unit);
      if (seat && row.position !== 'staff') {
        const fresh = await api.request<{ data: readonly OrgUnitRow[] }>({
          path: 'org/units',
        });
        const now = fresh.data.find((item) => item.id === row.unit) ?? seat;
        const deputies = now.deputies.map((person) => person.id);
        await api.request({
          path: unit,
          method: 'PATCH',
          json:
            row.position === 'head'
              ? { headId: created.id, deputyIds: deputies }
              : { deputyIds: [...deputies, created.id] },
        });
      }
    } catch {
      return { email, password, problem: word('unitFailed') };
    }
    return { email, password };
  };

  const add = async (): Promise<void> => {
    setTried(true);
    if (!filled.length || filled.some(wrong)) return;
    setBusy(true);
    setError(undefined);
    const done: Made[] = [];
    try {
      if (way === 'password')
        for (const row of filled) {
          try {
            done.push(await createOne(row));
          } catch (next) {
            done.push({
              email: row.email.trim(),
              problem:
                (next as { message?: string }).message ?? word('notSaved'),
            });
          }
        }
      else
        for (const role of new Set(filled.map((row) => row.role))) {
          const emails = filled
            .filter((row) => row.role === role)
            .map((row) => row.email.trim());
          const roleScopes = rolesFor(role);
          const sent = await client.invite({
            emails,
            locale,
            ...(roleScopes ? { roleScopes } : {}),
          });
          for (const result of sent)
            done.push({
              email: result.email,
              ...(result.outcome === 'invited'
                ? {}
                : { problem: word('notInvited') }),
            });
        }
      setMade(done);
      onAdded();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  if (made)
    return (
      <section className='flex flex-col gap-2 rounded-lg border p-3'>
        <p className='text-sm font-semibold'>{word(`done.${way}`)}</p>
        <ul className='flex flex-col gap-1 text-sm'>
          {made.map((row) => (
            <li key={row.email} className='flex flex-wrap gap-x-4'>
              <span>{row.email}</span>
              {row.password ? (
                <span className='font-mono select-all'>{row.password}</span>
              ) : null}
              {row.problem ? (
                <span className='text-destructive'>{row.problem}</span>
              ) : null}
            </li>
          ))}
        </ul>
        <Button variant='outline' className='self-start' onClick={onClose}>
          {word('close')}
        </Button>
      </section>
    );

  const unitOptions = (units.data?.data ?? [])
    .filter((unit) => unit.effective)
    .map((unit) => ({ value: unit.id, label: unit.title }));
  const positions = (['head', 'deputy', 'staff'] as const).map((value) => ({
    value,
    label: String(t(`shortForms.userCells.positions.${value}`)),
  }));
  const roleOptions = roles.options
    .filter((option) => option.value !== 'member')
    .map((option) => ({
      value: option.value,
      label: roles.title(option.value),
    }));

  return (
    <section
      aria-label={word('title')}
      className='flex flex-col gap-3 rounded-lg border bg-muted/40 p-3'
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
          event.preventDefault();
          another();
        }
      }}
    >
      {rows.map((row) => (
        <div
          key={row.key}
          className='grid gap-2 border-b pb-3 last:border-b-0 last:pb-0 md:grid-cols-[1fr_1fr_1fr_9rem_1fr_auto] md:border-b-0 md:pb-0'
        >
          <Input
            autoFocus
            aria-label={word('name')}
            placeholder={word('name')}
            disabled={busy || way === 'invite'}
            aria-invalid={
              tried && way === 'password' && !row.name.trim() && !!row.email
            }
            value={way === 'invite' ? '' : row.name}
            onChange={(event) => change(row.key, { name: event.target.value })}
          />
          <Input
            type='email'
            aria-label={word('email')}
            placeholder={word('email')}
            disabled={busy}
            aria-invalid={
              tried &&
              !!(row.name || row.email) &&
              !EMAIL.test(row.email.trim())
            }
            value={row.email}
            onChange={(event) => change(row.key, { email: event.target.value })}
          />
          {way === 'password' ? (
            <>
              <Pick
                label={word('unit')}
                value={row.unit}
                options={unitOptions}
                onChange={(unit) => change(row.key, { unit })}
              />
              <Pick
                label={word('position')}
                value={row.position}
                options={positions}
                onChange={(position) => change(row.key, { position })}
              />
            </>
          ) : (
            <p className='self-center text-xs text-muted-foreground md:col-span-2'>
              {word('inviteOnly')}
            </p>
          )}
          <Pick
            label={word('role')}
            value={row.role}
            options={roleOptions}
            onChange={(role) => change(row.key, { role })}
          />
          <Button
            variant='ghost'
            size='icon'
            className='justify-self-end'
            aria-label={word('remove')}
            disabled={busy}
            onClick={() =>
              rows.length === 1
                ? onClose()
                : setRows((old) => old.filter((item) => item.key !== row.key))
            }
          >
            <X aria-hidden />
          </Button>
        </div>
      ))}
      <div className='flex flex-wrap items-center gap-2'>
        <Button variant='ghost' size='sm' disabled={busy} onClick={another}>
          <Plus aria-hidden />
          {word('another')}
        </Button>
        <Button variant='link' size='sm' onClick={onFullForm}>
          {word('fullForm')}
        </Button>
      </div>
      {error ? <SettingsError error={error} inline /> : null}
      {tried && filled.some(wrong) ? (
        <p role='alert' className='text-sm text-destructive'>
          {word('fill')}
        </p>
      ) : null}
      <div className='flex flex-wrap items-center gap-3 border-t pt-3'>
        <p className='text-sm font-semibold'>
          {word('count', { count: filled.length })}
        </p>
        {canInvite && canCreate ? (
          <div
            role='group'
            aria-label={word('way')}
            className='flex rounded-lg bg-muted p-1'
          >
            {(['password', 'invite'] as const).map((value) => (
              <Button
                key={value}
                size='sm'
                variant={way === value ? 'outline' : 'ghost'}
                aria-pressed={way === value}
                disabled={busy}
                onClick={() => setWay(value)}
              >
                {word(`ways.${value}`)}
              </Button>
            ))}
          </div>
        ) : null}
        <span className='flex-1' />
        <Button variant='outline' disabled={busy} onClick={onClose}>
          {word('discard')}
        </Button>
        <Button disabled={busy || !filled.length} onClick={() => void add()}>
          {word('add', { count: filled.length })}
        </Button>
      </div>
    </section>
  );
}
