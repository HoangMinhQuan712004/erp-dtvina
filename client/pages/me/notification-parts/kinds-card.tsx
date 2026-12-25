import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ClipboardList,
  Factory,
  FileSpreadsheet,
  MessageSquare,
  Settings2,
  UserRound,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { TONE_CLASSES, type Tone } from '#components/tone';
import { Button } from '#components/ui/button';

import {
  changesFor,
  currentMode,
  GROUPS,
  groupOf,
  switchOf,
  type Change,
  type ChannelKey,
  type GroupKey,
  type Kind,
  type SwitchState,
  type Text,
} from '../notification-model.js';

const LOOK: Readonly<Record<GroupKey, { icon: LucideIcon; tone: Tone }>> = {
  approval: { icon: ClipboardCheck, tone: 'violet' },
  work: { icon: ClipboardList, tone: 'blue' },
  comments: { icon: MessageSquare, tone: 'teal' },
  stock: { icon: Warehouse, tone: 'orange' },
  production: { icon: Factory, tone: 'amber' },
  excel: { icon: FileSpreadsheet, tone: 'green' },
  account: { icon: UserRound, tone: 'rose' },
  system: { icon: Settings2, tone: 'slate' },
};

const MODES = ['everything', 'mine', 'minimal'] as const;

/** "Tin nào thì báo lên máy": the groups with their switches, a group opening onto its kinds. */
export function KindsCard({
  kinds,
  text,
  busy,
  onChange,
}: {
  readonly kinds: readonly Kind[];
  readonly text: (value: Text) => string;
  readonly busy: boolean;
  readonly onChange: (changes: readonly Change[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState<ReadonlySet<GroupKey>>(new Set());
  const mode = currentMode(kinds);
  const channels: readonly ChannelKey[] = [
    'push',
    ...(kinds.some((kind) => kind.channels.email) ? ['email' as const] : []),
  ];
  const groups = GROUPS.map((key) => ({
    key,
    kinds: kinds.filter((kind) => groupOf(kind.id) === key),
  })).filter((group) =>
    group.kinds.some((kind) => channels.some((item) => kind.channels[item])),
  );
  const flip = (list: readonly Kind[], channel: ChannelKey, on: boolean) =>
    onChange(
      list.flatMap((kind) => {
        const state = kind.channels[channel];
        return state && !state.required && state.enabled !== on
          ? [{ kind: kind.id, channel, enabled: on }]
          : [];
      }),
    );
  const title = t('personal.me.notify.which');

  return (
    <section aria-label={title}>
      <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
        <h2 className='text-16 font-semibold tracking-tight @[640px]:text-[14.5px]'>
          {title}
        </h2>
        <span className='bg-card flex overflow-hidden rounded-[9px] border'>
          {MODES.map((item) => (
            <button
              key={item}
              type='button'
              aria-pressed={mode === item}
              disabled={busy}
              onClick={() => onChange(changesFor(item, kinds))}
              className={cn(
                'text-13 h-[30px] border-l px-3 font-medium first:border-l-0 pointer-coarse:h-11',
                mode === item
                  ? 'bg-tone-blue-surface text-primary'
                  : 'hover:bg-muted/50',
              )}
            >
              {t(`personal.me.notify.mode.${item}`)}
            </button>
          ))}
        </span>
      </div>
      <ul className='bg-card divide-y overflow-hidden rounded-[14px] border'>
        {channels.length > 1 ? (
          <li className='text-muted-foreground text-13 flex items-center justify-end gap-3 px-3.5 py-1.5'>
            {channels.map((channel) => (
              <span key={channel} className='w-[44px] text-center'>
                {t(`personal.me.notify.channel.${channel}`)}
              </span>
            ))}
          </li>
        ) : null}
        {groups.map((group) => {
          const { icon: Icon, tone } = LOOK[group.key];
          const name = t(`personal.me.notify.group.${group.key}.name`);
          const expanded = open.has(group.key);
          return (
            <li key={group.key} data-testid='notification-group'>
              <div className='flex min-h-16 items-center gap-3 px-3.5 py-2 @[640px]:min-h-[54px]'>
                <span
                  aria-hidden
                  className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-[10px] @[640px]:size-[34px]',
                    TONE_CLASSES[tone].soft,
                  )}
                >
                  <Icon className='size-[17px]' />
                </span>
                <span className='flex min-w-0 flex-1 flex-col'>
                  <b className='text-[15.5px] leading-tight font-semibold @[640px]:text-14'>
                    {name}
                  </b>
                  <small className='text-muted-foreground text-[13.5px] leading-[1.4] @[640px]:text-[12.5px]'>
                    {t(`personal.me.notify.group.${group.key}.sub`)}
                  </small>
                </span>
                <Button
                  type='button'
                  variant='ghost'
                  size='icon'
                  aria-expanded={expanded}
                  aria-label={t('personal.me.notify.each', { name })}
                  className='text-muted-foreground size-[32px] pointer-coarse:size-11'
                  onClick={() =>
                    setOpen((now) => {
                      const next = new Set(now);
                      if (!next.delete(group.key)) next.add(group.key);
                      return next;
                    })
                  }
                >
                  {expanded ? (
                    <ChevronUp aria-hidden />
                  ) : (
                    <ChevronDown aria-hidden />
                  )}
                </Button>
                {channels.map((channel) => {
                  const found = switchOf(group.kinds, channel);
                  return found ? (
                    <Toggle
                      key={channel}
                      label={`${name}, ${t(`personal.me.notify.channel.${channel}`)}`}
                      state={found.state}
                      disabled={busy || found.locked}
                      onClick={() =>
                        flip(group.kinds, channel, found.state !== 'on')
                      }
                    />
                  ) : (
                    <span key={channel} className='w-[44px]' />
                  );
                })}
              </div>
              {expanded ? (
                <ul
                  className={cn(
                    'pr-3.5 pb-2 @[640px]:pl-[60px]',
                    channels.length === 1 ? 'pl-[62px]' : 'pl-3.5',
                  )}
                >
                  {group.kinds
                    .filter((kind) =>
                      channels.some((item) => kind.channels[item]),
                    )
                    .map((kind) => (
                      <li
                        key={kind.id}
                        className='flex min-h-11 items-center gap-3 @[640px]:min-h-[38px]'
                      >
                        <span className='text-14 min-w-0 flex-1'>
                          {t(
                            `personal.me.notify.kind.${kind.id.replace(/^erp2\./u, '')}`,
                            { defaultValue: text(kind.name) },
                          )}
                          {channels.some(
                            (item) => kind.channels[item]?.required,
                          ) ? (
                            <span className='text-muted-foreground text-13 ml-2'>
                              {t('personal.me.notify.always')}
                            </span>
                          ) : null}
                        </span>
                        {channels.map((channel) => {
                          const state = kind.channels[channel];
                          return state ? (
                            <Toggle
                              key={channel}
                              label={`${text(kind.name)}, ${t(`personal.me.notify.channel.${channel}`)}`}
                              state={state.enabled ? 'on' : 'off'}
                              disabled={busy || state.required}
                              onClick={() =>
                                flip([kind], channel, !state.enabled)
                              }
                            />
                          ) : (
                            <span key={channel} className='w-[44px]' />
                          );
                        })}
                      </li>
                    ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A switch with a third look: some of a group on, some off. The touch area is 44px wide and tall on a phone. */
function Toggle({
  label,
  state,
  disabled,
  onClick,
}: {
  readonly label: string;
  readonly state: SwitchState;
  readonly disabled: boolean;
  readonly onClick: () => void;
}): ReactElement {
  return (
    <button
      type='button'
      role='checkbox'
      aria-label={label}
      aria-checked={state === 'mixed' ? 'mixed' : state === 'on'}
      disabled={disabled}
      onClick={onClick}
      className='flex h-[32px] w-[44px] shrink-0 items-center justify-center disabled:opacity-60 pointer-coarse:h-11'
    >
      <span
        aria-hidden
        className={cn(
          'relative h-[22px] w-[38px] rounded-full',
          state === 'on'
            ? 'bg-primary'
            : state === 'mixed'
              ? 'bg-primary/45'
              : 'bg-input',
        )}
      >
        <span
          className={cn(
            'absolute top-[3px] size-4 rounded-full bg-white',
            state === 'on'
              ? 'left-[19px]'
              : state === 'mixed'
                ? 'left-[11px]'
                : 'left-[3px]',
          )}
        />
      </span>
    </button>
  );
}
