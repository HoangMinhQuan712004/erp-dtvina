import { useTranslation } from '@nocobase/i18n/client';
import {
  AlertTriangle,
  Building2,
  ChevronRight,
  CircleCheck,
  RefreshCw,
  Settings,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { IconTile } from '#components/icon-tile';
import { Button, buttonVariants } from '#components/ui/button';
import { cn } from 'cn';
import type { SettingsEntry, SettingsGroup } from '#lib/settings-arrangement';
import { openState } from '#lib/subsystem';

import { routeKey } from '../../routing/route-navigation.js';
import { useNotificationCan } from './notifications/data.js';
import { PushReminderButton } from './notifications/push-reminder.js';
import type { AttentionItem, Sentence } from './settings-attention.js';
import { routeText } from './settings-search-model.js';

/** The parts of the System settings page that say what needs a look: the block at the top and the rows of the groups. */

export const BLOCK =
  'rounded-xl border border-border bg-card p-2 text-card-foreground';
const ROW =
  'flex items-center rounded-lg px-2 py-1 outline-none transition-colors hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50';
/** A row of a group block runs from edge to edge of the block, a line between rows (the drawing's list). */
const GROUP_ROW = 'rounded-none px-3';
/** A result row with its line under the name, and a row of the list, both a finger's size under a finger. */
export const TWO_LINES = `${ROW} min-h-[48px] gap-3`;

function sentence(
  t: ReturnType<typeof useTranslation>['t'],
  value: Sentence,
): string {
  return t(value.key, value.params);
}

/**
 * The one block that says what is stuck or missing (cai-dat-5-man-v2, "00-trang-dau"), or that nothing is, or that the
 * page does not know. The sentence names the consequence; the button goes where it is dealt with.
 */
export function Attention({
  lead,
  extra,
  calm,
  unknown,
  onRetry,
  onPostpone,
}: {
  readonly lead?: AttentionItem;
  readonly extra: number;
  readonly calm: boolean;
  readonly unknown: boolean;
  readonly onRetry: () => void;
  readonly onPostpone: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (unknown)
    return (
      <p
        role='status'
        data-slot='settings-unknown'
        className='flex max-w-220 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground'
      >
        <AlertTriangle aria-hidden className='size-4 shrink-0' />
        <span>{t('settingsAttention.unknown')}</span>
        <Button
          variant='ghost'
          size='sm'
          className='pointer-coarse:h-11'
          onClick={onRetry}
        >
          <RefreshCw aria-hidden />
          {t('settingsAttention.retry')}
        </Button>
      </p>
    );
  if (lead?.lead) {
    // "todo" is the first step of a new installation, not a fault: a neutral information block with the module's tile
    // and no warning triangle (cai-dat-5-man-v2, 00-trang-dau-moi). "warn" is something stuck or missing.
    const todo = lead.kind === 'todo';
    return (
      <section
        aria-label={t(lead.lead.label)}
        data-slot='settings-lead'
        data-kind={lead.kind}
        className={cn(
          'flex max-w-220 gap-3 rounded-xl border p-4',
          todo
            ? 'border-[color-mix(in_oklch,var(--primary)_18%,var(--border))] bg-[color-mix(in_oklch,var(--primary)_6%,var(--card))]'
            : 'border-(--status-warning)/30 bg-(--status-warning-background)',
        )}
      >
        {todo ? (
          <IconTile icon={Building2} tone='violet' size={40} />
        ) : (
          <AlertTriangle
            aria-hidden
            className='mt-0.5 size-5 shrink-0 text-(--status-warning)'
          />
        )}
        <div className='flex min-w-0 flex-1 flex-col gap-1'>
          <p
            className={cn(
              'text-xs font-medium',
              todo ? 'text-primary' : 'text-(--status-warning)',
            )}
          >
            {t(lead.lead.label)}
          </p>
          <h2 className='text-16 font-semibold'>
            {sentence(t, lead.lead.title)}
          </h2>
          <p className='text-sm text-muted-foreground'>
            {sentence(t, lead.lead.effect)}
            {lead.lead.extra ? ` ${sentence(t, lead.lead.extra)}` : ''}
          </p>
          <div className='mt-2 flex flex-wrap items-center gap-2 max-sm:*:flex-1'>
            {/* A link that looks like a button: Button with nativeButton={false} would give the link role="button". */}
            <Link
              to={lead.to}
              state={openState(null)}
              className={cn(buttonVariants(), 'pointer-coarse:h-11')}
            >
              {t(lead.button)}
            </Link>
            {todo ? null : (
              <Button
                variant='outline'
                className='pointer-coarse:h-11'
                onClick={onPostpone}
              >
                {t('settingsAttention.later')}
              </Button>
            )}
            {extra > 0 ? (
              <span className='text-sm text-muted-foreground'>
                {t('settingsAttention.more', { count: extra })}
              </span>
            ) : null}
          </div>
        </div>
      </section>
    );
  }
  if (calm)
    return (
      <p
        role='status'
        data-slot='settings-calm'
        className='flex max-w-220 items-center gap-2 text-sm'
      >
        <CircleCheck
          aria-hidden
          className='size-4 shrink-0 text-(--status-success)'
        />
        {t('settingsAttention.calm')}
      </p>
    );
  return null;
}

/** One block: a row for each page. A row that needs a look says so in one sentence and has one button. */
export function GroupBlock({
  group,
  rows,
}: {
  readonly group: SettingsGroup;
  readonly rows: ReadonlyMap<string, AttentionItem>;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t(group.title)}
      data-group={group.key}
      className='max-w-220 overflow-hidden rounded-xl border border-border bg-card text-card-foreground'
    >
      <ul className='flex flex-col divide-y divide-border'>
        {group.entries.map((entry) => (
          <li key={routeKey(entry.route)} className='min-w-0'>
            <EntryRow entry={entry} item={rows.get(entry.key)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The name opens the module; a row with something to do has its sentence and button beside the name (under it on a phone). */
function EntryRow({
  entry,
  item,
}: {
  readonly entry: SettingsEntry;
  readonly item?: AttentionItem;
}): ReactElement {
  const { t } = useTranslation();
  const name = (
    <>
      <IconTile
        icon={entry.route.navigation?.icon ?? Settings}
        tone={entry.tone}
        size={32}
      />
      <span className='min-w-0 text-sm font-semibold sm:w-44 sm:flex-none'>
        {routeText(t, entry.route)}
      </span>
    </>
  );
  if (!item)
    return (
      <Link
        to={entry.route.path}
        state={openState(null)}
        data-slot='settings-link'
        className={`${ROW} ${GROUP_ROW} min-h-[44px] gap-3`}
      >
        {name}
        <ChevronRight
          aria-hidden
          className='ml-auto size-4 shrink-0 text-muted-foreground'
        />
      </Link>
    );
  return (
    <div
      data-slot='settings-issue'
      data-kind={item.kind}
      className={`${ROW} ${GROUP_ROW} flex-wrap gap-x-3 gap-y-1 py-2 hover:bg-transparent ${item.kind === 'warn' ? 'bg-(--status-warning-background)' : ''}`}
    >
      <Link
        to={entry.route.path}
        state={openState(null)}
        data-slot='settings-link'
        className='flex min-h-[44px] min-w-0 items-center gap-3 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:flex-1'
      >
        {name}
      </Link>
      <span
        className={`min-w-0 text-sm max-sm:order-3 max-sm:basis-full max-sm:pl-10 sm:flex-1 ${item.kind === 'warn' ? 'text-(--status-warning)' : 'text-muted-foreground'}`}
      >
        {sentence(t, item.say)}
      </span>
      {item.action === 'pushReminder' ? (
        <PushReminderRowButton item={item} />
      ) : (
        <Link
          to={item.to}
          state={openState(null)}
          className={cn(
            buttonVariants({ variant: 'outline', size: 'sm' }),
            'pointer-coarse:h-11 max-sm:order-4 max-sm:ml-10',
            item.kind === 'todo' && 'border-primary text-primary',
          )}
        >
          {t(item.button)}
        </Link>
      )}
    </div>
  );
}

/** "Gửi lời nhắc" does it here; someone who may only read the notification settings is taken to the channels instead. */
function PushReminderRowButton({
  item,
}: {
  readonly item: AttentionItem;
}): ReactElement {
  const { t } = useTranslation();
  const can = useNotificationCan();
  // Wait for the answer: showing "Xem kênh" first and swapping it for the button moves the row and misleads.
  if (can.updatePending) return <></>;
  if (can.update)
    return (
      <PushReminderButton
        variant='outline'
        size='sm'
        className='pointer-coarse:h-11 max-sm:order-4 max-sm:ml-10'
      />
    );
  return (
    <Link
      to={item.to}
      state={openState(null)}
      className={cn(
        buttonVariants({ variant: 'outline', size: 'sm' }),
        'pointer-coarse:h-11 max-sm:order-4 max-sm:ml-10',
      )}
    >
      {t('settingsAttention.push.view')}
    </Link>
  );
}
