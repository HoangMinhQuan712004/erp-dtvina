/**
 * The panel of one person (mock `mo-tc-2`, `mo-tc-9`): unit, place in it, job title, roles. Every choice is a change
 * in the bar under the page; nothing is written until Lưu.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDownIcon } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { CheckList } from '#components/cell-edit/index';
import { useMediaQuery } from '#components/list-detail';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '#components/ui/sheet';

import type { Seat } from './data.js';
import { isSubUnit, useOrgScreen, useSeatWords } from './model.js';
import { Pick } from './pick.js';
import { useUnitOptions } from './unit-options.js';

const SEATS: readonly Seat[] = ['member', 'deputy', 'head'];

const SELECT =
  'h-11 w-full rounded-lg border bg-card px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60';

function Label({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <span className='text-[0.8125rem] font-medium text-muted-foreground'>
      {children}
    </span>
  );
}

function PersonPanel({
  userId,
  unitId,
  phone,
  close,
  onSave,
}: {
  readonly userId: string;
  /** Null: the person is in no unit. */
  readonly unitId: string | null;
  readonly phone: boolean;
  readonly close: () => void;
  readonly onSave?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users, push, roleTitle, unitTitle } = useOrgScreen();
  const seatWords = useSeatWords();
  const unitOptions = useUnitOptions();
  const user = users.get(userId);
  const unit = unitId ? draft.units.get(unitId) : undefined;
  const [also, setAlso] = useState(false);
  const [roles, setRoles] = useState(false);
  const [title, setTitle] = useState(unit?.titles.get(userId) ?? '');
  const canEdit = grid.can.edit;
  const seat: Seat =
    unit?.head === userId
      ? 'head'
      : unit?.deputies.has(userId)
        ? 'deputy'
        : 'member';
  const move = (to: string) => {
    push({ kind: 'move', userId, from: unitId, to });
    close();
  };
  // Roles that come with a unit they are in; the panel shows them and does not take them away.
  const inherited = new Set(
    [...draft.units.values()].flatMap((other) =>
      other.members.has(userId) ? [...other.roles] : [],
    ),
  );
  const own = draft.userRoles.get(userId) ?? new Set<string>();
  const held = new Set([...inherited, ...own]);
  const others = grid.units.filter(
    (other) => !draft.units.get(other.id)?.members.has(userId),
  );
  const saveTitle = () => {
    if (unitId) push({ kind: 'title', userId, unitId, title: title.trim() });
  };

  return (
    <div
      className='grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3'
      data-testid='org-person'
    >
      <header className='flex items-center gap-3 pr-8'>
        <PersonAvatar id={userId} name={user?.name} size={40} decorative />
        <span className='min-w-0 flex-1'>
          <b className='block truncate text-base'>{user?.name ?? userId}</b>
          <span className='block truncate text-[0.8125rem] text-muted-foreground'>
            {user?.email}
            {user?.open
              ? `, ${t('orgGrid.holding', { count: user.open })}`
              : ''}
          </span>
        </span>
      </header>

      <div className='grid gap-1.5'>
        <Label>{t('orgGrid.unit')}</Label>
        {phone && grid.units.length <= 6 ? (
          <div className='grid grid-cols-2 gap-2'>
            {grid.units.map((other) => (
              <button
                key={other.id}
                type='button'
                disabled={!canEdit}
                aria-pressed={other.id === unitId}
                className={cn(
                  'min-h-11 rounded-xl border px-3 text-left text-sm font-semibold break-words',
                  other.id === unitId && 'border-2 border-primary bg-primary/10',
                )}
                onClick={() => other.id !== unitId && move(other.id)}
              >
                {other.title}
              </button>
            ))}
          </div>
        ) : (
          <Pick
            label={t('orgGrid.unit')}
            disabled={!canEdit}
            value={unitId}
            placeholder={t('orgGrid.noUnitTitle')}
            options={unitOptions(
              grid.units,
              (other) =>
                other.id !== unitId &&
                Boolean(draft.units.get(other.id)?.members.has(userId)),
            )}
            onPick={(to) => {
              if (to !== unitId) move(to);
            }}
          />
        )}
        {canEdit && unitId && others.length ? (
          also ? (
            <Pick
              label={t('orgGrid.alsoIn')}
              value={null}
              placeholder={t('orgGrid.alsoIn')}
              options={unitOptions(others)}
              onPick={(to) => {
                push({ kind: 'move', userId, from: null, to });
                close();
              }}
            />
          ) : (
            <button
              type='button'
              className='min-h-8 justify-self-start text-[0.8125rem] font-semibold text-primary pointer-coarse:min-h-11'
              onClick={() => setAlso(true)}
            >
              {t('orgGrid.alsoIn')}
            </button>
          )
        ) : null}
      </div>

      {unitId ? (
        <>
          <div className='grid gap-1.5'>
            <Label>{t('orgGrid.place')}</Label>
            <div className='grid grid-cols-3 rounded-lg bg-muted p-1'>
              {SEATS.map((value) => (
                <button
                  key={value}
                  type='button'
                  disabled={!canEdit}
                  aria-pressed={seat === value}
                  className={cn(
                    'min-h-9 rounded-md px-1 text-[0.8125rem] font-semibold whitespace-nowrap text-muted-foreground pointer-coarse:min-h-11',
                    seat === value && 'bg-card text-foreground shadow-sm',
                  )}
                  onClick={() =>
                    push({ kind: 'seat', userId, unitId, seat: value })
                  }
                >
                  {seatWords(value, isSubUnit(grid, unitId))}
                </button>
              ))}
            </div>
          </div>
          <label className='grid gap-1.5'>
            <Label>{t('orgGrid.jobTitle')}</Label>
            <Input
              className='h-11'
              value={title}
              maxLength={100}
              disabled={!canEdit}
              placeholder={seatWords(seat, isSubUnit(grid, unitId))}
              onChange={(event) => setTitle(event.target.value)}
              onBlur={saveTitle}
              onKeyDown={(event) => {
                if (event.key === 'Enter') saveTitle();
              }}
            />
          </label>
        </>
      ) : null}

      <div className='grid gap-1.5'>
        <Label>{t('orgGrid.role')}</Label>
        <button
          type='button'
          aria-expanded={roles}
          disabled={!grid.can.roles}
          className={cn(SELECT, 'flex items-center gap-2 text-left')}
          onClick={() => setRoles((open) => !open)}
        >
          <span className='min-w-0 flex-1 truncate'>
            {[...held].map(roleTitle).join(', ') || t('orgGrid.noRole')}
          </span>
          <ChevronDownIcon aria-hidden className='size-4 shrink-0 opacity-60' />
        </button>
        {roles ? (
          <div className='max-h-52 overflow-y-auto rounded-lg border p-1'>
            <CheckList
              groups={[
                grid.roles.map((role) => ({
                  value: role.key,
                  title: roleTitle(role.key),
                  ...(inherited.has(role.key)
                    ? { note: t('orgGrid.fromUnit') }
                    : {}),
                  disabled: inherited.has(role.key) || !role.assignable,
                })),
              ]}
              values={held}
              onToggle={(role, on) =>
                push({ kind: 'userRole', userId, role, on })
              }
            />
          </div>
        ) : null}
      </div>

      <footer className='flex flex-wrap items-center justify-between gap-2 border-t pt-2'>
        <Link
          to={`users/${encodeURIComponent(userId)}`}
          className='inline-flex min-h-9 items-center text-sm font-semibold text-primary pointer-coarse:min-h-11'
          onClick={close}
        >
          {t('orgGrid.profile')}
        </Link>
        {canEdit && unitId ? (
          <button
            type='button'
            className='min-h-9 text-sm font-semibold text-destructive pointer-coarse:min-h-11'
            onClick={() => {
              push({ kind: 'move', userId, from: unitId, to: null });
              close();
            }}
          >
            {t('orgGrid.takeOut', { unit: unitTitle(unitId) })}
          </button>
        ) : null}
        {phone && onSave ? (
          <Button
            className='h-12 w-full'
            onClick={() => {
              saveTitle();
              close();
              onSave();
            }}
          >
            {t('cellEdit.save')}
          </Button>
        ) : null}
      </footer>
    </div>
  );
}

/** A person wherever they are drawn: a click opens their panel, under it or as a sheet on a phone. */
export function PersonTrigger({
  userId,
  unitId,
  className,
  children,
  onSave,
  draggable,
  style,
}: {
  readonly userId: string;
  readonly unitId: string | null;
  readonly className?: string;
  readonly children: ReactNode;
  readonly onSave?: () => void;
  readonly draggable?: boolean;
  readonly style?: React.CSSProperties;
}): ReactElement {
  const { users } = useOrgScreen();
  const phone = useMediaQuery('(max-width: 767px)');
  const [open, setOpen] = useState(false);
  const name = users.get(userId)?.name ?? userId;
  const close = () => setOpen(false);
  const drag = draggable
    ? {
        draggable: true,
        onDragStart: (event: React.DragEvent) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData(
            DRAG_TYPE,
            JSON.stringify({ userId, from: unitId }),
          );
        },
      }
    : {};
  const box = cn(
    'cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-ring data-popup-open:ring-2 data-popup-open:ring-primary',
    className,
  );
  if (phone)
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger className={box} style={style}>
          {children}
        </SheetTrigger>
        <SheetContent
          side='bottom'
          className='max-h-[92dvh] gap-0 overflow-y-auto rounded-t-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]'
        >
          <SheetTitle className='sr-only'>{name}</SheetTitle>
          {open ? (
            <PersonPanel
              userId={userId}
              unitId={unitId}
              phone
              close={close}
              onSave={onSave}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={box}
        style={style}
        aria-label={name}
        {...drag}
      >
        {children}
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className='max-h-[var(--available-height)] w-[21rem] overflow-y-auto p-4'
      >
        {open ? (
          <PersonPanel
            userId={userId}
            unitId={unitId}
            phone={false}
            close={close}
          />
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

export const DRAG_TYPE = 'application/x-erp-org-person';
