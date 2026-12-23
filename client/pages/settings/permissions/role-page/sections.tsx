/** The blocks of the role page under the level grid (mock `mo-vt-2-mo`, `mo-vt-8-cai-dat`). */
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Plus,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { useMediaQuery } from '#components/list-detail/layout';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Switch } from '#components/ui/switch';

import {
  SCOPES,
  type Column,
  type ItemLevel,
  type Levels,
  type ReceiverPick,
  type Scope,
} from './model.js';
import { COLUMN_LOOK, useWord } from './look.js';
import { Card, Segmented } from './parts.js';

const SHARED = ['none', 'dispatch', 'pool'] as const;
const SEGMENT_ON = 'border bg-card text-primary shadow-sm';

/** The same choices in one box, for a phone. */
const choices = (
  holders: readonly { readonly id: string; readonly name: string }[],
  word: (key: string) => string,
) => [
  ...SHARED.map((mode) => ({
    value: String(mode),
    label: word(`incoming.${mode}`),
  })),
  ...holders.map((person) => ({
    value: `direct:${person.id}`,
    label: `${word('incoming.direct')}: ${person.name}`,
  })),
];

const DOTS: Readonly<Record<Scope, number>> = {
  'erp.personal': 1,
  'erp.unit': 5,
  'erp.all': 10,
};
/** Which dots light up: one, one group, everybody. */
const lit = (scope: Scope, index: number) =>
  scope === 'erp.unit' ? index % 5 < 3 && !(index === 7) : index < DOTS[scope];

export function ScopeCard({
  value,
  own,
  columns,
  readOnly,
  onAll,
  onOne,
}: {
  readonly value: Scope;
  /** Columns that see differently from the rest. */
  readonly own: readonly { readonly column: Column; readonly scope: Scope }[];
  /** Columns the role has that could be set by themselves. */
  readonly columns: readonly Column[];
  readonly readOnly: boolean;
  readonly onAll: (scope: Scope) => void;
  readonly onOne: (column: Column, scope: Scope) => void;
}): ReactElement {
  const word = useWord();
  const [picking, setPicking] = useState(false);
  const free = columns.filter(
    (column) => !own.some((entry) => entry.column === column),
  );
  const name = (scope: Scope) => word(`scope.${scope.replace('erp.', '')}`);
  return (
    <Card title={word('whose')}>
      <div
        role='radiogroup'
        aria-label={word('whose')}
        className='grid grid-cols-3 gap-2'
      >
        {SCOPES.map((scope) => (
          <button
            key={scope}
            type='button'
            role='radio'
            aria-checked={value === scope}
            disabled={readOnly}
            onClick={() => onAll(scope)}
            className={cn(
              'grid justify-items-center gap-2 rounded-xl border p-3',
              value === scope && 'border-2 border-primary bg-primary/5',
            )}
          >
            <span aria-hidden className='grid grid-cols-5 gap-1'>
              {Array.from({ length: 10 }, (_, index) => (
                <span
                  key={index}
                  className={cn(
                    'size-3 rounded-full',
                    lit(scope, index) ? 'bg-primary' : 'bg-muted',
                  )}
                />
              ))}
            </span>
            <span
              className={cn(
                'text-14 font-semibold',
                value === scope && 'text-primary',
              )}
            >
              {name(scope)}
            </span>
          </button>
        ))}
      </div>
      <div className='flex flex-wrap items-center gap-2'>
        {own.map((entry) => (
          <span
            key={entry.column}
            className='flex items-center gap-1 rounded-lg border py-1 pr-1 pl-3 text-13 font-semibold'
          >
            {word(`column.${entry.column}`)}: {name(entry.scope)}
            {readOnly ? null : (
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label={word('scopeBack', {
                  column: word(`column.${entry.column}`),
                })}
                onClick={() => onOne(entry.column, value)}
              >
                <X aria-hidden />
              </Button>
            )}
          </span>
        ))}
        {readOnly || !free.length ? null : picking ? (
          free.map((column) => (
            <Select
              key={column}
              value=''
              onValueChange={(next) => {
                onOne(column, next as Scope);
                setPicking(false);
              }}
            >
              <SelectTrigger aria-label={word(`column.${column}`)}>
                <SelectValue placeholder={word(`column.${column}`)} />
              </SelectTrigger>
              <SelectContent>
                {SCOPES.filter((scope) => scope !== value).map((scope) => (
                  <SelectItem key={scope} value={scope}>
                    {name(scope)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))
        ) : (
          <Button
            variant='outline'
            size='sm'
            className='border-dashed text-primary'
            onClick={() => setPicking(true)}
          >
            <Plus aria-hidden />
            {word('scopeOne')}
          </Button>
        )}
      </div>
    </Card>
  );
}

export function PriceCard({
  prices,
  readOnly,
  onChange,
}: {
  readonly prices: Levels['prices'];
  readonly readOnly: boolean;
  readonly onChange: (prices: Levels['prices']) => void;
}): ReactElement {
  const word = useWord();
  return (
    <Card title={word('prices')}>
      <div className='grid gap-2 sm:grid-cols-2'>
        {(['sell', 'buy'] as const).map((side) => (
          <label
            key={side}
            className='flex items-center gap-3 rounded-xl border p-3'
          >
            {prices[side] ? (
              <Eye aria-hidden className='size-4 shrink-0 text-primary' />
            ) : (
              <EyeOff
                aria-hidden
                className='size-4 shrink-0 text-muted-foreground'
              />
            )}
            <span className='grid flex-1'>
              <span className='text-14 font-semibold'>
                {word(`price.${side}`)}
              </span>
              <span className='text-12 text-muted-foreground'>
                {word(`price.${side}Hint`)}
              </span>
            </span>
            <Switch
              checked={prices[side]}
              disabled={readOnly}
              onCheckedChange={(on) =>
                onChange({ ...prices, [side]: Boolean(on) })
              }
            />
          </label>
        ))}
      </div>
      <p className='text-13 text-muted-foreground'>{word('price.off')}</p>
    </Card>
  );
}

/** What arrives and makes the work: the words at the start of each row. */
const triggerKey = (module: ReceiverModule) =>
  module.type === 'manufactureTransfer' ? 'manufactureTransfer' : module.source;

export interface ReceiverModule {
  readonly type: string;
  readonly source: string;
  readonly title: string;
  readonly version: number;
  readonly receiver: null | {
    readonly roleKey: string;
    readonly roleTitle: string;
    readonly mode: ReceiverPick['mode'];
    readonly assignee: null | { readonly id: string; readonly name: string };
  };
}

export function ReceiverCard({
  roleKey,
  modules,
  picks,
  holders,
  heads,
  headsCover,
  columnOf,
  readOnly,
  onPick,
}: {
  readonly roleKey: string;
  readonly modules: readonly ReceiverModule[];
  readonly picks: Readonly<Record<string, ReceiverPick>>;
  readonly holders: readonly { readonly id: string; readonly name: string }[];
  readonly heads: readonly { readonly id: string; readonly name: string }[];
  readonly headsCover: boolean;
  /** The subsystem whose picture stands before a module. */
  readonly columnOf: (type: string) => Column | undefined;
  readonly readOnly: boolean;
  readonly onPick: (type: string, pick: ReceiverPick) => void;
}): ReactElement {
  const { t } = useTranslation();
  const word = useWord();
  // A phone has no room for four words side by side: one box holds them.
  const wide = useMediaQuery('(min-width: 640px)');
  return (
    <Card title={word('incoming.title')}>
      {modules.length ? (
        <ul className='divide-y'>
          {modules.map((module) => {
            const mine = module.receiver?.roleKey === roleKey;
            const pick: ReceiverPick = picks[module.type] ?? {
              on: mine,
              mode: module.receiver?.mode ?? 'dispatch',
              assigneeId: module.receiver?.assignee?.id ?? null,
            };
            const value = pick.on ? pick.mode : 'none';
            const title = String(
              t(module.title, { defaultValue: module.title }),
            );
            const other = !mine && module.receiver ? module.receiver : null;
            const column = columnOf(module.type);
            const chosen = holders.find(
              (person) => person.id === pick.assigneeId,
            );
            const set = (mode: (typeof SHARED)[number]) =>
              onPick(module.type, {
                on: mode !== 'none',
                mode: mode === 'none' ? pick.mode : mode,
                assigneeId: null,
              });
            return (
              <li
                key={module.type}
                className='grid items-center gap-2 py-3 xl:grid-cols-[21rem_auto_minmax(0,1fr)]'
              >
                <span className='flex items-center gap-2'>
                  <span className='shrink-0 text-13 text-muted-foreground sm:w-36'>
                    {word(`incoming.when.${triggerKey(module)}`)}
                  </span>
                  <ArrowRight
                    aria-hidden
                    className='size-4 shrink-0 text-muted-foreground'
                  />
                  {column ? (
                    <IconTile
                      icon={COLUMN_LOOK[column].icon}
                      tone={COLUMN_LOOK[column].tone}
                      size={32}
                    />
                  ) : null}
                  <span className='min-w-0 text-14 font-semibold'>{title}</span>
                </span>
                {wide ? (
                  <span
                    role='radiogroup'
                    aria-label={title}
                    className='flex max-w-full flex-wrap justify-self-start gap-0.5 rounded-lg bg-muted p-1'
                  >
                    {SHARED.map((mode) => (
                      <button
                        key={mode}
                        type='button'
                        role='radio'
                        aria-checked={value === mode}
                        disabled={readOnly}
                        onClick={() => set(mode)}
                        className={cn(
                          'min-h-9 rounded-md px-3 text-13 font-semibold pointer-coarse:min-h-11',
                          value === mode ? SEGMENT_ON : 'text-muted-foreground',
                        )}
                      >
                        {word(`incoming.${mode}`)}
                      </button>
                    ))}
                    <Select
                      value={value === 'direct' ? (pick.assigneeId ?? '') : ''}
                      disabled={readOnly || !holders.length}
                      items={holders.map((person) => ({
                        value: person.id,
                        label: person.name,
                      }))}
                      onValueChange={(next) =>
                        onPick(module.type, {
                          on: true,
                          mode: 'direct',
                          assigneeId: String(next),
                        })
                      }
                    >
                      <SelectTrigger
                        aria-label={`${title}: ${word('incoming.direct')}`}
                        className={cn(
                          'gap-1 border-0 bg-transparent px-3 text-13 font-semibold shadow-none',
                          value === 'direct'
                            ? SEGMENT_ON
                            : 'text-muted-foreground',
                        )}
                      >
                        {value === 'direct' && chosen ? (
                          <span className='flex items-center gap-1'>
                            <PersonAvatar
                              id={chosen.id}
                              name={chosen.name}
                              size={24}
                              decorative
                            />
                            {chosen.name}
                          </span>
                        ) : (
                          <span>{word('incoming.direct')}</span>
                        )}
                      </SelectTrigger>
                      <SelectContent>
                        {holders.map((person) => (
                          <SelectItem key={person.id} value={person.id}>
                            {person.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </span>
                ) : (
                  <Select
                    value={
                      value === 'direct' ? `direct:${pick.assigneeId}` : value
                    }
                    disabled={readOnly}
                    items={choices(holders, word)}
                    onValueChange={(next) => {
                      const chosenValue = String(next);
                      if (chosenValue.startsWith('direct:'))
                        onPick(module.type, {
                          on: true,
                          mode: 'direct',
                          assigneeId: chosenValue.slice('direct:'.length),
                        });
                      else set(chosenValue as (typeof SHARED)[number]);
                    }}
                  >
                    <SelectTrigger
                      aria-label={title}
                      className='min-h-11 w-full'
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {choices(holders, word).map((choice) => (
                        <SelectItem key={choice.value} value={choice.value}>
                          {choice.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <span className='text-13 text-muted-foreground xl:text-right'>
                  {other && !pick.on
                    ? word('incoming.atOther', { role: other.roleTitle })
                    : other && pick.on
                      ? word('incoming.moving', { role: other.roleTitle })
                      : pick.on && !holders.length
                        ? word('incoming.noHolder')
                        : pick.on && pick.mode === 'pool'
                          ? word('incoming.seen', { count: holders.length })
                          : pick.on && pick.mode === 'dispatch'
                            ? headsCover
                              ? word('incoming.cover', {
                                  first: heads[0]?.name,
                                  second: heads[1]?.name,
                                })
                              : heads.map((head) => head.name).join(', ')
                            : ''}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className='text-13 text-muted-foreground'>
          {word('incoming.empty')}
        </p>
      )}
    </Card>
  );
}

export interface ApprovalStep {
  readonly type: string;
  readonly title: string;
  readonly step: number;
  readonly steps: number;
}

export function ApprovalCard({
  steps,
}: {
  readonly steps: readonly ApprovalStep[];
}): ReactElement {
  const { t } = useTranslation();
  const word = useWord();
  return (
    <Card
      title={word('approves.title')}
      action={
        <Link
          to='/settings/process'
          className='inline-flex items-center text-14 font-semibold text-primary pointer-coarse:min-h-11'
        >
          {word('approves.open')}
        </Link>
      }
    >
      {steps.length ? (
        <ul className='divide-y'>
          {steps.map((entry) => (
            <li
              key={`${entry.type}:${entry.step}`}
              className='flex items-center gap-3 py-2'
            >
              <ShieldCheck aria-hidden className='size-4 text-primary' />
              <span className='flex-1 text-14 font-semibold'>
                {String(t(entry.title, { defaultValue: entry.title }))}
              </span>
              <span className='text-13 text-muted-foreground'>
                {word('approves.step', {
                  step: entry.step,
                  steps: entry.steps,
                })}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className='text-13 text-muted-foreground'>
          {word('approves.empty')}
        </p>
      )}
    </Card>
  );
}

export function AssistantCard({
  on,
  readOnly,
  onChange,
}: {
  readonly on: boolean;
  readonly readOnly: boolean;
  readonly onChange: (on: boolean) => void;
}): ReactElement {
  const word = useWord();
  return (
    <Card title={word('assistant.title')}>
      <label className='flex items-center gap-3 rounded-xl border p-3'>
        <Sparkles aria-hidden className='size-4 shrink-0 text-primary' />
        <span className='grid flex-1'>
          <span className='text-14 font-semibold'>{word('assistant.ask')}</span>
          <span className='text-12 text-muted-foreground'>
            {word('assistant.hint')}
          </span>
        </span>
        <Switch
          checked={on}
          disabled={readOnly}
          onCheckedChange={(next) => onChange(Boolean(next))}
        />
      </label>
    </Card>
  );
}

export interface SystemRow {
  readonly key: string;
  readonly level: ItemLevel | 'custom';
  readonly levels: readonly ItemLevel[];
}

export function SystemCard({
  rows,
  readOnly,
  onPick,
  onClear,
}: {
  readonly rows: readonly SystemRow[];
  readonly readOnly: boolean;
  readonly onPick: (key: string, level: ItemLevel) => void;
  readonly onClear: () => void;
}): ReactElement {
  const word = useWord();
  const any = rows.some((row) => row.level !== 'none');
  const [open, setOpen] = useState(false);
  const shown = open || any;
  return (
    <Card
      title={word('system.title')}
      action={
        readOnly ? undefined : shown && any ? (
          <Button variant='ghost' size='sm' onClick={onClear}>
            {word('system.clear')}
          </Button>
        ) : !shown ? (
          <Button variant='outline' size='sm' onClick={() => setOpen(true)}>
            {word('system.choose')}
          </Button>
        ) : undefined
      }
    >
      {shown ? (
        <ul className='gap-x-8 lg:columns-2'>
          {rows.map((row) => (
            <li
              key={row.key}
              className='flex break-inside-avoid flex-wrap items-center justify-between gap-2 border-b py-2'
            >
              <span className='grid'>
                <span className='text-14 font-semibold'>
                  {word(`system.item.${row.key}`)}
                </span>
                {row.key === 'users' || row.key === 'catalogs' ? (
                  <span className='text-12 text-muted-foreground'>
                    {word(`system.hint.${row.key}`)}
                  </span>
                ) : row.level === 'custom' ? (
                  <span className='text-12 text-muted-foreground'>
                    {word('system.custom')}
                  </span>
                ) : null}
              </span>
              <Segmented
                label={word(`system.item.${row.key}`)}
                value={row.level === 'custom' ? null : row.level}
                disabled={readOnly}
                options={row.levels.map((level) => ({
                  value: level,
                  title: word(`system.level.${level}`),
                }))}
                onPick={(level) => onPick(row.key, level)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className='flex items-center gap-2 text-13 text-muted-foreground'>
          <Settings aria-hidden className='size-4' />
          {word('system.none')}
        </p>
      )}
    </Card>
  );
}
