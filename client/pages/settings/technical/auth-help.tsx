import { copyText, useApiClient, useToaster } from '@nocobase/app-client';
import { UsersClient } from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  CheckIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  ChevronRightIcon,
  ClockIcon,
  MailIcon,
  TriangleAlertIcon,
  UserRoundXIcon,
  XIcon,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';

import { CellStack, DataTable, PersonCell } from '#components/data-table';
import { PendingButton } from '#components/pending-button';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import type { SystemStatus } from '#hooks/use-system-status';
import { cn } from 'cn';

import { useUserPermission } from '../hooks.js';
import {
  conditionsOf,
  helpRows,
  NO_SUMMARY,
  recoveryBroken,
  recoveryWhy,
  resetMissing,
  stuckCount,
  usersLink,
  type AuthSettings,
  type AuthSummary,
  type Condition,
  type ExpiredInvitation,
  type HelpKind,
  type HelpRow,
} from './auth-model.js';
import { PersonSuggest } from './auth-person-search.js';
import { clockText } from './format.js';

const SEND_LINK = (id: string) =>
  `/erp/users/${encodeURIComponent(id)}/sendResetLink`;
const UNLOCK = (id: string) => `/erp/users/${encodeURIComponent(id)}/unlock`;

type Level = 'ok' | 'warn';

const LEVEL = {
  ok: {
    icon: CircleCheckIcon,
    box: 'border-(--status-success)/25',
    head: 'bg-(--status-success-background)',
    tint: 'text-(--status-success)',
  },
  warn: {
    icon: TriangleAlertIcon,
    box: 'border-(--status-warning)/25',
    head: 'bg-(--status-warning-background)',
    tint: 'text-(--status-warning)',
  },
} as const;

/** One of the conditions of getting a password back, as a small chip: a tick, a cross or a question mark. */
function ConditionChip({
  condition,
}: {
  readonly condition: Condition;
}): ReactElement {
  const { t } = useTranslation();
  const Icon =
    condition.state === 'yes'
      ? CheckIcon
      : condition.state === 'missing'
        ? XIcon
        : CircleHelpIcon;
  return (
    <li className='inline-flex items-center gap-1.5 rounded-md border bg-background/70 px-2 py-1 text-xs'>
      <Icon
        aria-hidden
        className={cn(
          'size-3.5 shrink-0',
          condition.state === 'yes'
            ? 'text-(--status-success)'
            : condition.state === 'missing'
              ? 'text-destructive'
              : 'text-(--status-warning)',
        )}
      />
      <span className='font-medium'>
        {t(`technical.auth.recovery.${condition.key}`)}:
      </span>
      <span className='text-muted-foreground'>
        {t(`technical.auth.recovery.state.${condition.state}`)}
      </span>
    </li>
  );
}

/** A count that leads to the Users list already filtered; a number the server did not give is not drawn. */
function Shortcut({
  to,
  icon: Icon,
  label,
  count,
}: {
  readonly to: string;
  readonly icon: typeof MailIcon;
  readonly label: string;
  readonly count: number | undefined;
}): ReactElement | null {
  if (count === undefined) return null;
  return (
    <Link
      to={to}
      className='inline-flex min-h-8 items-center gap-1.5 rounded-md border bg-card px-2.5 text-sm whitespace-nowrap outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
    >
      <Icon aria-hidden className='size-4 text-muted-foreground' />
      {label}
      <b className='tabular-nums'>{count}</b>
      <ChevronRightIcon aria-hidden className='size-4 text-muted-foreground' />
    </Link>
  );
}

/** "Giúp một người đăng nhập": the search that opens the Users list on one person, and the three counted shortcuts. */
function HelpTool({
  summary,
}: {
  readonly summary: AuthSummary | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        event.key !== '/' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        target?.closest('input, textarea, select, [contenteditable]')
      )
        return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className='flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5'>
      <PersonSuggest
        inputRef={inputRef}
        label={t('technical.auth.head.tool')}
        placeholder={t('technical.auth.head.searchPlaceholder')}
      />
      <div className='flex flex-wrap gap-1.5 md:ml-auto max-md:w-full max-md:flex-col'>
        <Shortcut
          to={usersLink('pendingInvitations')}
          icon={MailIcon}
          label={t('technical.auth.head.pendingInvitations')}
          count={summary?.invitations?.pending}
        />
        <Shortcut
          to={usersLink('neverSignedIn')}
          icon={ClockIcon}
          label={t('technical.auth.head.neverSignedIn')}
          count={summary?.neverSignedIn}
        />
        <Shortcut
          to={usersLink('disabled')}
          icon={UserRoundXIcon}
          label={t('technical.auth.head.disabled')}
          count={summary?.disabled}
        />
      </div>
    </div>
  );
}

const KIND_BADGE: Readonly<
  Record<HelpKind, 'danger' | 'warning' | 'info' | 'neutral'>
> = {
  blocked: 'danger',
  expiredInvitation: 'warning',
  manyFailures: 'warning',
  initialPassword: 'neutral',
};

/**
 * The sign-in head block (xac-thuc/ghi-chu.md): one sentence that says whether people can sign in, the tool to help one
 * person, and, when someone is stuck, the table of who and what to do for each. The three actions are the application's
 * own routes: unlock, send a reset link, and the Users plugin's resend of an invitation. A reset link answers 200 once the
 * request is handed to the plugin, so the toast says that and never claims the mail reached an inbox.
 */
export function AuthHead({
  settings,
  email,
  statusKnown,
  summary,
  expired,
  reload,
}: {
  readonly settings: AuthSettings;
  readonly email: SystemStatus['checks'][number] | undefined;
  readonly statusKnown: boolean;
  /** Undefined while it loads or when the viewer may not read it: the head then only has the sign-in settings to go by. */
  readonly summary: AuthSummary | undefined;
  readonly expired: readonly ExpiredInvitation[];
  readonly reload: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const usersClient = useMemo(() => new UsersClient(api), [api]);
  const canUnlock = useUserPermission('update');
  const canLink = useUserPermission('reset-password');
  const canInvite = useUserPermission('invite');
  const [busy, setBusy] = useState<string | null>(null);
  const [showLater, setShowLater] = useState(false);

  const conditions = useMemo(
    () => conditionsOf(settings, email),
    [settings, email],
  );
  const broken = recoveryBroken(settings);
  const linkReady = settings.passwordReset.available;
  const known = summary ?? NO_SUMMARY;
  const { now, later } = useMemo(
    () => helpRows(known, expired),
    [known, expired],
  );
  const stuck = stuckCount(known, expired.length);
  const rows = showLater || now.length === 0 ? [...now, ...later] : now;
  const hours = known.limits.windowHours;

  const why = recoveryWhy(conditions)
    .map((key) => t(`technical.auth.recovery.why.${key}`))
    .join(', ');
  const recoveryTitle = t('technical.auth.recovery.titleWhy', { why });

  // The one sentence: what stops people from working comes first, then recovery, then the quiet findings.
  let level: Level = 'warn';
  let title: string;
  if (stuck > 0) title = t('technical.auth.head.stuck', { count: stuck });
  else if (known.manyFailures.total > 0)
    title = t('technical.auth.head.struggling', {
      count: known.manyFailures.total,
      hours,
    });
  else if (broken) title = recoveryTitle;
  else if (known.initialPassword.total > 0)
    title = t('technical.auth.head.initial', {
      count: known.initialPassword.total,
    });
  else if (settings.issues.length) title = t('technical.auth.verdict.look');
  else {
    level = 'ok';
    title = t('technical.auth.verdict.ok');
  }
  const look = LEVEL[level];
  const Icon = look.icon;
  const titleIsRecovery = title === recoveryTitle;

  const message = t('technical.auth.recovery.message', {
    missing: conditions
      .filter((c) => c.state !== 'yes')
      .map((c) => t(`technical.auth.recovery.${c.key}`))
      .join(', '),
    // Configuration keys, not words: they stay as written in every language.
    enabledKey: 'auth.passwordReset.enabled',
    mailerKey: 'auth.passwordReset.mailer',
    defaultMailerKey: 'mailers.default',
    originKey: 'app.publicOrigin',
  });
  const doubt = conditions.find((c) => c.state === 'doubt');
  const unverified = conditions.some(
    (c) => c.key === 'sender' && c.state === 'yes' && !statusKnown,
  );

  const fail = (error: unknown) => {
    const missing = resetMissing(error);
    toaster.show({
      type: 'error',
      title: missing
        ? t('technical.auth.head.toast.linkUnavailable', {
            missing: missing
              .map((key) => t(`technical.auth.recovery.${key}`))
              .join(', '),
          })
        : t('technical.auth.head.toast.failed'),
    });
  };
  const run = async (
    row: HelpRow,
    action: 'unlock' | 'unlockAndLink' | 'link' | 'invite',
  ) => {
    setBusy(row.key);
    let unlocked = false;
    try {
      if (action === 'invite') {
        const result = await usersClient.resendInvitation(
          row.invitationId!,
          true,
        );
        const sent = result.outcome === 'invited' && result.emailSent;
        toaster.show({
          type: sent ? 'success' : 'warning',
          title: t(
            sent
              ? 'technical.auth.head.toast.invited'
              : 'technical.auth.head.toast.inviteNotSent',
            { name: row.email },
          ),
        });
      } else {
        if (action === 'unlock' || action === 'unlockAndLink') {
          await api.request({
            path: UNLOCK(row.userId!),
            method: 'POST',
            json: {},
          });
          unlocked = true;
        }
        if (action === 'link' || action === 'unlockAndLink')
          await api.request({
            path: SEND_LINK(row.userId!),
            method: 'POST',
            json: {},
          });
        // 200 means the request went to the sign-in plugin, not that mail arrived.
        toaster.show({
          type: 'success',
          title: t(
            action === 'unlock'
              ? 'technical.auth.head.toast.unlocked'
              : action === 'link'
                ? 'technical.auth.head.toast.linkRequested'
                : 'technical.auth.head.toast.unlockedAndRequested',
            { name: row.name },
          ),
        });
      }
    } catch (error) {
      if (unlocked) reload();
      fail(error);
      return;
    } finally {
      setBusy(null);
    }
    reload();
  };

  /** The action this row's kind offers the viewer, or what stops it. */
  const actionOf = (
    row: HelpRow,
  ): {
    action: 'unlock' | 'unlockAndLink' | 'link' | 'invite';
    label: string;
  } | null => {
    if (row.kind === 'expiredInvitation')
      return canInvite
        ? {
            action: 'invite',
            label: t('technical.auth.head.actions.invite'),
          }
        : null;
    if (row.kind === 'blocked') {
      if (canUnlock && canLink && linkReady)
        return {
          action: 'unlockAndLink',
          label: t('technical.auth.head.actions.unlockAndLink'),
        };
      return canUnlock
        ? { action: 'unlock', label: t('technical.auth.head.actions.unlock') }
        : null;
    }
    return canLink && linkReady
      ? { action: 'link', label: t('technical.auth.head.actions.link') }
      : null;
  };
  const doAction = (row: HelpRow) => {
    const act = actionOf(row);
    return act ? (
      <PendingButton
        variant='outline'
        size='sm'
        // 24px, not the 28px of `sm`: a 28px button made the row 35px where rule 22 wants 32px (kc4).
        className='h-6 whitespace-nowrap pointer-coarse:min-h-11'
        busy={busy === row.key}
        disabled={busy !== null}
        onClick={() => void run(row, act.action)}
      >
        {act.label}
      </PendingButton>
    ) : (
      <span className='text-muted-foreground'>
        {t('technical.auth.head.noAction')}
      </span>
    );
  };
  const whyText = (row: HelpRow) =>
    row.kind === 'blocked'
      ? t('technical.auth.head.why.blocked', {
          count: row.failedCount,
          time: clockText(row.until, i18n.language),
        })
      : row.kind === 'manyFailures'
        ? t('technical.auth.head.why.manyFailures', {
            count: row.failedCount,
            hours,
          })
        : t(`technical.auth.head.why.${row.kind}`);
  const status = (row: HelpRow) => (
    <StatusBadge dot={false} size='sm' tone={KIND_BADGE[row.kind]}>
      {t(`technical.auth.head.kind.${row.kind}`)}
    </StatusBadge>
  );

  const columns: ColumnDef<HelpRow>[] = [
    {
      id: 'person',
      header: t('technical.auth.head.columns.person'),
      accessorFn: (row) => row.name,
      cell: ({ row }) => (
        <PersonCell
          wrap='full'
          id={row.original.userId ?? row.original.email}
          name={row.original.name}
          secondary={
            row.original.name === row.original.email
              ? undefined
              : row.original.email
          }
        />
      ),
      meta: { wrap: true, minWidth: 220 },
    },
    {
      id: 'state',
      header: t('technical.auth.head.columns.state'),
      accessorFn: (row) => row.kind,
      cell: ({ row }) => status(row.original),
      meta: { fitWidth: 130 },
    },
    {
      id: 'why',
      header: t('technical.auth.head.columns.why'),
      accessorFn: (row) => whyText(row),
      cell: ({ row }) => (
        <span className='break-words whitespace-normal'>
          {whyText(row.original)}
        </span>
      ),
      meta: { wrap: true, minWidth: 240 },
    },
    {
      id: 'since',
      header: t('technical.auth.head.columns.since'),
      accessorFn: (row) => row.since ?? '',
      cell: ({ row }) => clockText(row.original.since, i18n.language),
      meta: { fitWidth: 120 },
    },
    {
      id: 'action',
      header: t('technical.auth.head.columns.action'),
      enableSorting: false,
      cell: ({ row }) => doAction(row.original),
      meta: { fitWidth: 220, wrap: true },
    },
  ];

  return (
    <section
      aria-label={t('technical.auth.head.label')}
      className={cn('overflow-hidden rounded-lg border bg-card', look.box)}
    >
      <div
        role='status'
        data-level={level}
        className={cn(
          'flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2.5',
          look.head,
        )}
      >
        <Icon aria-hidden className={cn('size-5 shrink-0', look.tint)} />
        <p className='min-w-0 flex-1 basis-60 text-sm font-semibold text-pretty'>
          {title}
        </p>
        {titleIsRecovery ? (
          <Button
            variant='outline'
            size='sm'
            className='pointer-coarse:min-h-11'
            onClick={() => {
              void copyText(message).then((ok) =>
                toaster.show({
                  type: ok ? 'success' : 'error',
                  title: ok
                    ? t('technical.auth.recovery.copied')
                    : t('technical.common.copyFailed'),
                }),
              );
            }}
          >
            {t('technical.auth.recovery.copy')}
          </Button>
        ) : null}
        {!titleIsRecovery && later.length > 0 && now.length > 0 ? (
          <Button
            variant='link'
            size='sm'
            className='pointer-coarse:min-h-11'
            aria-expanded={showLater}
            onClick={() => setShowLater((open) => !open)}
          >
            {t('technical.auth.head.later', {
              count: known.initialPassword.total,
            })}
          </Button>
        ) : null}
      </div>
      {broken ? (
        <div className='flex flex-col gap-1.5 border-t px-3.5 py-2.5 text-sm'>
          {titleIsRecovery ? null : (
            <p className='font-medium'>{recoveryTitle}</p>
          )}
          <ul className='flex flex-wrap gap-1.5'>
            {conditions.map((condition) => (
              <ConditionChip key={condition.key} condition={condition} />
            ))}
          </ul>
          <p className='text-xs text-muted-foreground'>
            {doubt
              ? t(`technical.auth.recovery.doubt.${doubt.why}`)
              : unverified
                ? t('technical.auth.recovery.unverified')
                : t('technical.auth.recovery.meanwhile')}
          </p>
          {titleIsRecovery ? null : (
            <div>
              <Button
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                onClick={() => {
                  void copyText(message).then((ok) =>
                    toaster.show({
                      type: ok ? 'success' : 'error',
                      title: ok
                        ? t('technical.auth.recovery.copied')
                        : t('technical.common.copyFailed'),
                    }),
                  );
                }}
              >
                {t('technical.auth.recovery.copy')}
              </Button>
            </div>
          )}
        </div>
      ) : null}
      {rows.length > 0 ? (
        <div className='border-t'>
          <DataTable<HelpRow>
            tableId='settings.authentication.help'
            columns={columns}
            data={rows}
            getRowId={(row) => row.key}
            pagination={false}
            className='rounded-none border-0'
            renderCard={(row) => (
              <HelpCard
                row={row.original}
                status={status(row.original)}
                why={whyText(row.original)}
                action={doAction(row.original)}
              />
            )}
          />
        </div>
      ) : null}
      <div className='border-t'>
        <HelpTool summary={summary} />
      </div>
    </section>
  );
}

function HelpCard({
  row,
  status,
  why,
  action,
}: {
  readonly row: HelpRow;
  readonly status: ReactNode;
  readonly why: string;
  readonly action: ReactNode;
}): ReactElement {
  return (
    <div className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm'>
      <div className='flex items-start justify-between gap-2'>
        {/* wrap='full': an email is shown whole on a phone, never cut with "…" and no tooltip (rule 22, audit 2026-12-13) */}
        <PersonCell
          wrap='full'
          id={row.userId ?? row.email}
          name={row.name}
          secondary={row.name === row.email ? undefined : row.email}
        />
        {status}
      </div>
      <CellStack primary={why} wrap='full' />
      <div className='[&>button]:w-full'>{action}</div>
    </div>
  );
}
