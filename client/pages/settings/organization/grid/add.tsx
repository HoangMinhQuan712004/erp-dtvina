/** "Thêm người" into a unit (mock `mo-tc-5`) and "Thêm phòng" as a card of its own (mock `mo-tc-6`). */
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { PlusIcon, SearchIcon } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';

import {
  companyTop,
  fold,
  type Grid,
  type GridUser,
  unitsUnder,
} from './data.js';
import { useOrgScreen } from './model.js';
import { Pick } from './pick.js';
import { useUnitOptions } from './unit-options.js';

/** As many rows of each group as the list draws; the search finds the rest. */
const SHOWN = 30;

export function AddPeople({
  unitId,
  className,
  children,
}: {
  readonly unitId: string;
  readonly className?: string;
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { draft, users, push, unitTitle, grid } = useOrgScreen();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<ReadonlyMap<string, string | null>>(
    new Map(),
  );
  const needle = fold(search.trim());
  const unitsOf = (userId: string) =>
    grid.units.filter((unit) => draft.units.get(unit.id)?.members.has(userId));
  const found = [...users.values()]
    .filter(
      (user) =>
        !user.disabled &&
        !draft.units.get(unitId)?.members.has(user.id) &&
        (!needle || fold(`${user.name} ${user.email}`).includes(needle)),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  const row = (user: GridUser, from: string | null) => (
    <label
      key={user.id}
      className='flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2 hover:bg-muted'
    >
      <Checkbox
        checked={picked.has(user.id)}
        onCheckedChange={(on) =>
          setPicked((old) => {
            const next = new Map(old);
            if (on === true) next.set(user.id, from);
            else next.delete(user.id);
            return next;
          })
        }
      />
      <PersonAvatar id={user.id} name={user.name} size={32} decorative />
      <span className='min-w-0 flex-1 truncate text-sm font-semibold'>
        {user.name}
      </span>
      {from ? (
        <span className='shrink-0 text-xs text-muted-foreground'>
          {unitTitle(from)}
        </span>
      ) : null}
    </label>
  );
  const free = found.filter((user) => !unitsOf(user.id).length).slice(0, SHOWN);
  const elsewhere = found
    .flatMap((user) => {
      const from = unitsOf(user.id)[0];
      return from ? [[user, from.id] as const] : [];
    })
    .slice(0, SHOWN);
  const group = (title: string) => (
    <p className='px-2 pt-2 text-[0.8125rem] font-medium text-muted-foreground'>
      {title}
    </p>
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setSearch('');
        setPicked(new Map());
      }}
    >
      <PopoverTrigger
        aria-label={t('orgGrid.addPersonTo', { unit: unitTitle(unitId) })}
        className={cn(
          'flex min-h-9 items-center gap-2.5 rounded-lg text-sm font-semibold text-primary outline-none hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-primary/10 pointer-coarse:min-h-11',
          className,
        )}
      >
        {children ?? (
          <>
            <PlusIcon aria-hidden className='size-4' />
            {t('orgGrid.addPerson')}
          </>
        )}
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className='flex max-h-[min(34rem,var(--available-height))] w-[min(21rem,calc(100vw-1.5rem))] flex-col gap-0 p-3'
      >
        <label className='relative block'>
          <SearchIcon
            aria-hidden
            className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground'
          />
          <Input
            className='h-11 pl-9'
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('orgGrid.findPerson')}
            aria-label={t('orgGrid.findPerson')}
          />
        </label>
        <div className='min-h-0 flex-1 overflow-y-auto'>
          {free.length ? group(t('orgGrid.noUnitTitle')) : null}
          {free.map((user) => row(user, null))}
          {elsewhere.length ? group(t('orgGrid.fromOther')) : null}
          {elsewhere.map(([user, from]) => row(user, from))}
          {!free.length && !elsewhere.length ? (
            <p className='px-2 py-3 text-sm text-muted-foreground'>
              {t('orgGrid.nobody')}
            </p>
          ) : null}
        </div>
        <footer className='-mx-3 mt-2 flex items-center justify-between gap-2 border-t px-3 pt-2'>
          <Link
            to='/settings/users'
            className='inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-primary pointer-coarse:min-h-11'
          >
            <PlusIcon aria-hidden className='size-4' />
            {t('orgGrid.invite')}
          </Link>
          <Button
            disabled={!picked.size}
            onClick={() => {
              push(
                ...[...picked].map(([userId, from]) => ({
                  kind: 'move' as const,
                  userId,
                  from,
                  to: unitId,
                })),
              );
              setOpen(false);
              setPicked(new Map());
            }}
          >
            {t('orgGrid.addCount', { count: picked.size })}
          </Button>
        </footer>
      </PopoverContent>
    </Popover>
  );
}

/**
 * A new unit, written at once: it has its own button, so nothing waits in the bar. The code is suggested from the
 * name; the head joins and the role is given in a second write.
 */
export function NewUnitCard({
  parentId,
  onClose,
  onMade,
}: {
  readonly parentId: string | null;
  readonly onClose: () => void;
  readonly onMade: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { grid, users, roleTitle } = useOrgScreen();
  const unitOptions = useUnitOptions();
  const [name, setName] = useState('');
  // Under the company's one top unit unless a card asked for a team of its own.
  const roots = unitsUnder(grid.units, null);
  const [parent, setParent] = useState(
    parentId ?? (roots.length === 1 ? roots[0].id : ''),
  );
  // Under a unit that is not the company's top, what is being made is a team.
  const team = Boolean(parent) && parent !== companyTop(grid.units)?.id;
  const headLabel = t(`orgGrid.seat.${team ? 'sub' : 'top'}.head`);
  const [head, setHead] = useState('');
  const [role, setRole] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const make = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const { data: suggested } = await api.request<{
        data: { code: string };
      }>({
        path: `erp/codes/suggest?kind=unit&name=${encodeURIComponent(name.trim())}`,
      });
      const id = suggested.code || `unit-${Date.now()}`;
      await api.request({
        path: 'org/units',
        method: 'POST',
        json: { id, title: name.trim(), parentId: parent || null },
      });
      if (head || role) {
        const { data: now } = await api.request<{ data: Grid }>({
          path: 'org/grid',
        });
        await api.request({
          path: 'org/grid',
          method: 'PUT',
          json: {
            version: now.version,
            units: [
              {
                unitId: id,
                ...(head ? { add: [head], headId: head } : {}),
                ...(role ? { roles: { add: [role], remove: [] } } : {}),
              },
            ],
          },
        });
      }
      toaster.show({ type: 'success', title: t('orgGrid.saved') });
      onMade();
      onClose();
    } catch {
      setFailed(true);
      onMade();
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, select: ReactElement) => (
    <div className='grid gap-1.5'>
      <span className='text-[0.8125rem] font-medium text-muted-foreground'>
        {label}
      </span>
      {select}
    </div>
  );

  return (
    <form
      className='grid gap-3 rounded-2xl border border-primary bg-card p-3.5 ring-4 ring-primary/15'
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) void make();
      }}
    >
      <Input
        autoFocus
        className='h-11 font-semibold'
        value={name}
        maxLength={200}
        onChange={(event) => setName(event.target.value)}
        placeholder={t(team ? 'orgGrid.teamName' : 'orgGrid.unitName')}
        aria-label={t(team ? 'orgGrid.teamName' : 'orgGrid.unitName')}
      />
      {field(
        t('orgGrid.within'),
        <Pick
          label={t('orgGrid.within')}
          value={parent}
          options={[
            { value: '', label: t('orgGrid.ownUnit') },
            ...unitOptions(grid.units),
          ]}
          onPick={setParent}
        />,
      )}
      {field(
        headLabel,
        <Pick
          label={headLabel}
          value={head}
          options={[
            { value: '', label: t('orgGrid.later') },
            ...[...users.values()]
              .filter((user) => !user.disabled)
              .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
              .map((user) => ({ value: user.id, label: user.name })),
          ]}
          onPick={setHead}
        />,
      )}
      {grid.can.roles
        ? field(
            t(team ? 'orgGrid.teamRole' : 'orgGrid.unitRole'),
            <Pick
              label={t(team ? 'orgGrid.teamRole' : 'orgGrid.unitRole')}
              value={role}
              options={[
                { value: '', label: t('orgGrid.noRole') },
                ...grid.roles
                  .filter((entry) => entry.assignable)
                  .map((entry) => ({
                    value: entry.key,
                    label: roleTitle(entry.key),
                  })),
              ]}
              onPick={setRole}
            />,
          )
        : null}
      {failed ? (
        <p role='alert' className='text-sm text-destructive'>
          {t('cellEdit.failed')}
        </p>
      ) : null}
      <div className='flex gap-2'>
        <Button
          type='button'
          variant='outline'
          className='h-11 flex-1 !border-border !text-foreground'
          onClick={onClose}
        >
          {t('cellEdit.discard')}
        </Button>
        <Button
          type='submit'
          className='h-11 flex-[1.5]'
          disabled={!name.trim() || busy}
        >
          {t(team ? 'orgGrid.addSub' : 'orgGrid.add')}
        </Button>
      </div>
    </form>
  );
}
