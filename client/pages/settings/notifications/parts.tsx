import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { CheckIcon, LockIcon, MinusIcon } from 'lucide-react';
import { useId, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Switch } from '#components/ui/switch';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '#components/ui/tooltip';

import { cellKey, type ScenarioSwitches } from './switches.js';
import {
  CHANNELS_PATH,
  CHANNEL_LOOK,
  lockedReason,
  textOf,
  type Channel,
  type ChannelKey,
  type Scenario,
} from './model.js';
import { TOUCH_SWITCH } from './touch.js';

/**
 * A short explanation that opens on hover, keyboard focus and a tap (a tooltip alone never opens under a finger),
 * as the permission editor's scope hints do.
 */
export function Hint({
  label,
  children,
  content,
  className,
}: {
  /** The trigger's accessible name. */
  readonly label: string;
  /** What the trigger shows. */
  readonly children: ReactNode;
  readonly content: ReactNode;
  readonly className?: string;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <TooltipProvider>
      <Tooltip open={open} onOpenChange={setOpen} triggerId={id}>
        <TooltipTrigger
          id={id}
          closeOnClick={false}
          render={
            <Button
              type='button'
              variant='ghost'
              size='icon'
              className={cn('size-7 shrink-0 text-muted-foreground', className)}
              aria-label={label}
              aria-describedby={open ? `${id}-content` : undefined}
              onClick={() => setOpen(true)}
            />
          }
        >
          {children}
        </TooltipTrigger>
        <TooltipContent role='tooltip' id={`${id}-content`}>
          {content}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** A channel's name with its icon tile, as a column header, a card row or a drawer row shows it. */
export function ChannelName({
  channel,
  size = 24,
  className,
}: {
  readonly channel: ChannelKey;
  /** 16 is a bare icon, for a table heading (rule 22: a heading row is 30px). */
  readonly size?: 16 | 24 | 32;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const look = CHANNEL_LOOK[channel];
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      {size === 16 ? (
        <look.icon aria-hidden className='size-4 shrink-0' />
      ) : (
        <IconTile icon={look.icon} tone={look.tone} size={size} />
      )}
      <span className='min-w-0 break-words'>
        {t(`notificationSettings.channel.${channel}`)}
      </span>
    </span>
  );
}

/** A channel that is off for everyone or has no server configuration, as a status pill (the notes link to the tab). */
export function ChannelStateBadge({
  channel,
}: {
  readonly channel: Channel | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!channel || (channel.configured && channel.enabled)) return null;
  return (
    <StatusBadge tone={channel.configured ? 'neutral' : 'warning'} size='sm'>
      {t(
        channel.configured
          ? 'notificationSettings.channelState.off'
          : 'notificationSettings.channelState.notConfigured',
      )}
    </StatusBadge>
  );
}

/**
 * The channels that do not send for anyone, said once above the matrix with a link to the Channels tab, where the
 * switch and the reason are. The column headers and the phone cards under it do not repeat the status (#168).
 */
export function ChannelNotes({
  channels,
}: {
  readonly channels: readonly Channel[] | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const off = (channels ?? []).filter(
    (item) => !item.enabled || !item.configured,
  );
  if (!off.length) return null;
  return (
    <ul className='grid gap-2'>
      {off.map((item) => (
        <li
          key={item.channel}
          className='flex min-h-8 pointer-coarse:min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-card px-3 py-2 text-sm'
        >
          <ChannelName channel={item.channel} />
          <ChannelStateBadge channel={item} />
          <span className='min-w-0 flex-1 basis-56 text-muted-foreground'>
            {t(
              item.configured
                ? 'notificationSettings.channelState.offNote'
                : 'notificationSettings.channelState.notConfiguredNote',
            )}
          </span>
          <Link
            to={CHANNELS_PATH}
            className='inline-flex items-center font-medium text-primary underline-offset-4 hover:underline pointer-coarse:min-h-11'
          >
            {t('notificationSettings.channelState.open')}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * One scenario × channel cell: a switch, "—" when the scenario never sends there, a locked switch with a padlock when
 * the channel is required, a locked switch when the channel is off for everyone or not configured. Without `update`
 * the cell says "On" or "Off" instead of a switch.
 */
export function ChannelCell({
  scenario,
  channel,
  global,
  canUpdate,
  switches,
  showLabel = false,
  noted = false,
}: {
  readonly scenario: Scenario;
  readonly channel: ChannelKey;
  readonly global: Channel | undefined;
  readonly canUpdate: boolean;
  readonly switches: ScenarioSwitches;
  /** The phone card and the drawer write the channel's name beside the switch. */
  readonly showLabel?: boolean;
  /** The channel's status is already said above the list, so the cell does not repeat it. */
  readonly noted?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const state = scenario.channels[channel];
  const locked = lockedReason(scenario, channel, global);
  const channelName = t(`notificationSettings.channel.${channel}`);
  const name = textOf(t, scenario.name);
  const label = t('notificationSettings.cell.label', {
    channel: channelName,
    name,
  });
  const dimmed = locked === 'off' || locked === 'notConfigured';
  const labelled = (control: ReactElement): ReactElement =>
    showLabel ? (
      <span className='flex min-h-11 w-full items-center justify-between gap-3 md:min-h-9 pointer-coarse:min-h-11'>
        <ChannelName channel={channel} className={cn(dimmed && 'opacity-60')} />
        <span className='flex items-center gap-1'>
          {dimmed && !noted ? <ChannelStateBadge channel={global} /> : null}
          {locked === 'unsupported' ? (
            <span className='text-xs text-muted-foreground'>
              {t('notificationSettings.cell.unsupportedShort')}
            </span>
          ) : locked === 'required' ? (
            <span className='text-xs text-muted-foreground'>
              {t('notificationSettings.cell.requiredShort')}
            </span>
          ) : null}
          {control}
        </span>
      </span>
    ) : (
      control
    );
  if (locked === 'unsupported')
    return labelled(
      <Hint
        label={t('notificationSettings.cell.unsupportedLabel', {
          channel: channelName,
        })}
        content={t('notificationSettings.cell.unsupported')}
      >
        <MinusIcon aria-hidden className='size-4' />
      </Hint>,
    );
  if (!canUpdate)
    return labelled(
      <span
        className={cn(
          'inline-flex items-center gap-1 text-xs text-muted-foreground',
          dimmed && 'opacity-60',
        )}
        aria-label={`${label}: ${t(state.enabled ? 'notificationSettings.cell.on' : 'notificationSettings.cell.off')}`}
      >
        {state.enabled ? (
          <CheckIcon aria-hidden className='size-4 text-foreground' />
        ) : (
          <MinusIcon aria-hidden className='size-4' />
        )}
        <span aria-hidden>
          {t(
            state.enabled
              ? 'notificationSettings.cell.on'
              : 'notificationSettings.cell.off',
          )}
        </span>
        {state.required ? <LockIcon aria-hidden className='size-3.5' /> : null}
      </span>,
    );
  const busy = switches.busy.has(cellKey(scenario.id, channel));
  return labelled(
    <span
      className={cn('inline-flex items-center gap-1', dimmed && 'opacity-60')}
    >
      <Switch
        className={TOUCH_SWITCH}
        checked={state.enabled}
        disabled={locked !== null || busy}
        aria-busy={busy || undefined}
        aria-label={label}
        onCheckedChange={(checked) =>
          switches.change(scenario, channel, checked)
        }
      />
      {locked === 'required' ? (
        <Hint
          label={t('notificationSettings.cell.requiredLabel', {
            channel: channelName,
          })}
          content={t('notificationSettings.cell.required')}
        >
          <LockIcon aria-hidden className='size-3.5' />
        </Hint>
      ) : null}
    </span>,
  );
}
