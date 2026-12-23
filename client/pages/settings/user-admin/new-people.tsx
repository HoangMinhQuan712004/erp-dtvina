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
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';

import { usePhone } from '#components/list-toolbar/use-phone';
import { Button } from '#components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '#components/ui/dialog';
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

/** A phone screen has the field's name above it; the row on a wider screen says it in the box. */
function Field({
  label,
  half = false,
  children,
}: {
  readonly label: string | undefined;
  /** Vị trí and Vai trò share a line on a phone. */
  readonly half?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  if (!label) return <>{children}</>;
  return (
    <div className={half ? 'half flex min-w-0 flex-col gap-1' : 'flex min-w-0 flex-col gap-1'}>
      <span aria-hidden className='text-13 text-muted-foreground'>
        {label}
      </span>
      {children}
    </div>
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
  const phone = usePhone();
  const roles = useRoleCatalog();
  const units = useSettingsData<{ data: readonly OrgUnitRow[] }>('org/units');
  const client = useMemo(() => new UsersClient(api), [api]);
  const [rows, setRows] = useState<readonly Draft[]>([blank(1)]);
  const [way, setWay] = useState<Way>(canCreate ? 'password' : 'invite');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [tried, setTried] = useState(false);
  const [made, setMade] = useState<readonly Made[]>();
  // "Thêm và nhập tiếp": the form stays, under what was just added (its passwords are shown once).
  const [going, setGoing] = useState(false);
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

  const add = async (more = false): Promise<void> => {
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
      setMade((old) => [...(old ?? []), ...done]);
      setGoing(more);
      if (more) {
        const last = filled.at(-1)!;
        setRows([
          {
            ...blank((rows.at(-1)?.key ?? 0) + 1),
            unit: last.unit,
            role: last.role,
          },
        ]);
        setTried(false);
      }
      onAdded();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  const results = made ? (
    <>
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
    </>
  ) : null;

  /** On a phone adding people is a screen of its own, not a box over the list (mock `mo-dt-mot-nguoi`). */
  const screen = (content: ReactElement): ReactElement =>
    phone ? (
      <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
        <DialogContent
          showCloseButton={false}
          className='flex h-dvh max-h-none w-screen max-w-none flex-col gap-3 rounded-none p-3 ring-0'
        >
          <div className='-mx-3 -mt-1 flex items-center gap-2 border-b px-2 pb-2'>
            <Button
              variant='ghost'
              size='icon'
              aria-label={word('close')}
              disabled={busy}
              onClick={onClose}
            >
              <X aria-hidden />
            </Button>
            <DialogTitle className='text-16 font-semibold'>
              {word('title')}
            </DialogTitle>
          </div>
          {content}
        </DialogContent>
      </Dialog>
    ) : (
      content
    );
  const label = (key: string): string | undefined =>
    phone ? word(key) : undefined;

  if (made && !going)
    return screen(
      <section className='flex flex-col gap-2 rounded-lg border p-3'>
        {results}
        <Button variant='outline' className='self-start' onClick={onClose}>
          {word('close')}
        </Button>
      </section>,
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

  const toggle =
    canInvite && canCreate ? (
      <div
        role='group'
        aria-label={word('way')}
        className='flex shrink-0 rounded-lg bg-muted p-1'
      >
        {(phone
          ? (['invite', 'password'] as const)
          : (['password', 'invite'] as const)
        ).map((value) => (
          <Button
            key={value}
            size='sm'
            className={phone ? 'h-10 flex-1' : undefined}
            variant={way === value ? 'outline' : 'ghost'}
            aria-pressed={way === value}
            disabled={busy}
            onClick={() => setWay(value)}
          >
            {word(`${phone ? 'waysShort' : 'ways'}.${value}`)}
          </Button>
        ))}
      </div>
    ) : null;

  return screen(
    <section
      aria-label={word('title')}
      className={
        phone
          ? 'flex min-h-0 flex-1 flex-col gap-3'
          : 'flex flex-col gap-3 rounded-lg border bg-muted/40 p-3'
      }
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
          event.preventDefault();
          another();
        }
      }}
    >
      {results ? (
        <div className='flex flex-col gap-2 rounded-lg border bg-background p-3'>
          {results}
        </div>
      ) : null}
      <div className={phone ? 'flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto' : 'contents'}>
      {rows.map((row) => (
        <div
          key={row.key}
          className={
            phone
              ? 'grid grid-cols-2 content-start gap-3 border-b pb-3 last:border-b-0 last:pb-0 [&>*]:col-span-2 [&>.half]:col-span-1'
              : 'grid gap-2 border-b pb-3 last:border-b-0 last:pb-0 md:grid-cols-[1fr_1fr_1fr_9rem_1fr] md:border-b-0 md:pb-0'
          }
        >
          <Field label={label('name')}>
            <div className='flex min-w-0 items-center gap-1'>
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
              {rows.length > 1 ? (
                <Button
                  variant='ghost'
                  size='icon'
                  aria-label={word('remove')}
                  disabled={busy}
                  onClick={() =>
                    setRows((old) =>
                      old.filter((item) => item.key !== row.key),
                    )
                  }
                >
                  <X aria-hidden />
                </Button>
              ) : null}
            </div>
          </Field>
          <Field label={label('email')}>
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
          </Field>
          {way === 'password' ? (
            <>
<Field label={label('unit')}>
              <Pick
                label={word('unit')}
                value={row.unit}
                options={unitOptions}
                onChange={(unit) => change(row.key, { unit })}
              />
</Field>
<Field label={label('position')} half>
              <Pick
                label={word('position')}
                value={row.position}
                options={positions}
                onChange={(position) => change(row.key, { position })}
              />
</Field>
            </>
          ) : (
            <p className='self-center text-xs text-muted-foreground md:col-span-2'>
              {word('inviteOnly')}
            </p>
          )}
<Field label={label('role')} half>
          <Pick
            label={word('role')}
            value={row.role}
            options={roleOptions}
            onChange={(role) => change(row.key, { role })}
          />
</Field>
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
      {phone ? toggle : null}
      {error ? <SettingsError error={error} inline /> : null}
      {tried && filled.some(wrong) ? (
        <p role='alert' className='text-sm text-destructive'>
          {word('fill')}
        </p>
      ) : null}
      </div>
      <div className='flex flex-wrap items-center gap-3 border-t pt-3'>
        {phone ? null : (
          <p className='text-sm font-semibold'>
            {word('count', { count: filled.length })}
          </p>
        )}
        {phone ? null : toggle}
        {phone ? null : <span className='flex-1' />}
        {phone ? null : (
          <Button variant='outline' disabled={busy} onClick={onClose}>
            {word('discard')}
          </Button>
        )}
        <Button
          variant='outline'
          className={phone ? 'h-11 flex-1' : undefined}
          disabled={busy || !filled.length}
          onClick={() => void add(true)}
        >
          {word('addMore')}
        </Button>
        <Button
          className={phone ? 'h-11 flex-1' : undefined}
          disabled={busy || !filled.length}
          onClick={() => void add()}
        >
          {phone && filled.length < 2
            ? word('addOne')
            : filled.length
              ? word('add', { count: filled.length })
              : word('title')}
        </Button>
      </div>
    </section>
  );
}
