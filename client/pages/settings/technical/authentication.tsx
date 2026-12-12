import { copyText, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  CheckIcon,
  CircleHelpIcon,
  ClockIcon,
  FingerprintIcon,
  KeyRoundIcon,
  LandmarkIcon,
  ShieldCheckIcon,
  SquareTerminalIcon,
  UsersRoundIcon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import { CellStack, DataTable } from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';
import { Loading } from '#components/loading';
import { StatusBadge } from '#components/status-badge';
import { Button, buttonVariants } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { usePageSearchParams } from '#hooks/use-page-search';
import {
  SYSTEM_STATUS_PATH,
  type SystemStatus,
} from '#hooks/use-system-status';
import { cn } from 'cn';

import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import {
  AUTH_SETTINGS_PATH,
  conditionsOf,
  daysOf,
  GUIDE_PATHS,
  recoveryBroken,
  type AuthSettings,
  type Condition,
  type Method,
} from './auth-model.js';
import { DetailSheet, Facts } from './detail-sheet.js';
import { StatusLine } from './status-line.js';

/**
 * System settings → Xác thực (docs/design/lam-lai-ky-thuat.md, mục 5). Replaces the plugin's page through
 * `authentication({ settingsComponentLoader })`, reading the plugin's own `GET /api/authentication/settings`. It saves
 * nothing, like the page it replaces: sign-in is configuration set when the application is deployed. What it adds is the
 * answer to "why can people not get their password back", with the three conditions and a message to hand to whoever
 * deploys. The guides for single sign-on, two-factor and passkeys stay the plugin's pages.
 */
export default function AuthenticationSettingsPage(): ReactElement {
  const { t } = useTranslation();
  const read = useListData<{ data: AuthSettings }>(AUTH_SETTINGS_PATH, {
    keepPreviousData: true,
  });
  // The application's own mail measurement; a viewer who may not read it gets the plugin's word and a note.
  const status = useListData<{ data: SystemStatus }>(SYSTEM_STATUS_PATH, {
    keepPreviousData: true,
  });
  const settings = read.data?.data;
  const email = status.data?.data.checks.find((c) => c.key === 'email');
  return (
    <SettingsModulePage
      title={t('technical.auth.title')}
      icon={ShieldCheckIcon}
      ownPage
    >
      <SettingsError error={read.error} retry={read.reload} />
      {!settings && !read.error ? <Loading /> : null}
      {settings ? (
        <div className='flex flex-col gap-5'>
          <AuthVerdict
            settings={settings}
            email={email}
            statusKnown={Boolean(status.data)}
          />
          <MethodsTable settings={settings} />
          <Rows settings={settings} />
        </div>
      ) : null}
    </SettingsModulePage>
  );
}

/** One icon and one hue per way of signing in, so the seven rows are told apart at a glance. */
const METHOD_LOOK: Readonly<Record<string, { icon: LucideIcon; tone: Tone }>> =
  {
    password: { icon: KeyRoundIcon, tone: 'blue' },
    device: { icon: SquareTerminalIcon, tone: 'teal' },
    'api-key': { icon: KeyRoundIcon, tone: 'orange' },
    sso: { icon: LandmarkIcon, tone: 'violet' },
    social: { icon: UsersRoundIcon, tone: 'magenta' },
    twoFactor: { icon: ShieldCheckIcon, tone: 'green' },
    passkey: { icon: FingerprintIcon, tone: 'cyan' },
  };
const FALLBACK_LOOK = { icon: KeyRoundIcon, tone: 'slate' } as const;

/** One of the three conditions of getting a password back, as a small chip: a tick, a cross or a question mark. */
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
        {t(`technical.auth.recovery.${condition.key}`)}
      </span>
      <span className='text-muted-foreground'>
        {t(`technical.auth.recovery.state.${condition.state}`)}
      </span>
    </li>
  );
}

function AuthVerdict({
  settings,
  email,
  statusKnown,
}: {
  readonly settings: AuthSettings;
  readonly email: SystemStatus['checks'][number] | undefined;
  readonly statusKnown: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const toaster = useToaster();
  const conditions = useMemo(
    () => conditionsOf(settings, email),
    [settings, email],
  );
  if (!recoveryBroken(settings))
    return (
      <StatusLine level={settings.issues.length ? 'warn' : 'ok'}>
        {t(
          settings.issues.length
            ? 'technical.auth.verdict.look'
            : 'technical.auth.verdict.ok',
        )}
      </StatusLine>
    );
  const missing = conditions
    .filter((c) => c.state !== 'yes')
    .map((c) => t(`technical.auth.recovery.${c.key}`))
    .join(', ');
  const message = t('technical.auth.recovery.message', { missing });
  // What is only doubtful is said once, under the chips, in the words of the first doubt.
  const doubt = conditions.find((c) => c.state === 'doubt');
  const unverified = conditions.some(
    (c) => c.key === 'sender' && c.state === 'yes' && !statusKnown,
  );
  return (
    <StatusLine
      level='warn'
      detail={
        <>
          <ul className='flex flex-wrap gap-1.5'>
            {conditions.map((condition) => (
              <ConditionChip key={condition.key} condition={condition} />
            ))}
          </ul>
          {doubt || unverified ? (
            <p className='mt-1.5 text-xs text-muted-foreground'>
              {doubt
                ? t(`technical.auth.recovery.doubt.${doubt.why}`)
                : t('technical.auth.recovery.unverified')}
            </p>
          ) : null}
        </>
      }
      actions={
        <>
          <Button
            variant='outline'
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
          <Link
            to='/settings/users'
            className={cn(buttonVariants({ variant: 'outline' }))}
          >
            {t('technical.auth.recovery.openUsers')}
          </Link>
        </>
      }
    >
      {t('technical.auth.recovery.title')}
    </StatusLine>
  );
}

function MethodCell({
  method,
  title,
  description,
}: {
  readonly method: Method;
  readonly title: string;
  readonly description: string;
}): ReactElement {
  const look = METHOD_LOOK[method.id] ?? FALLBACK_LOOK;
  return (
    <span className='flex min-w-0 items-center gap-3'>
      <IconTile icon={look.icon} tone={look.tone} size={32} />
      <CellStack wrap primary={title} secondary={description} />
    </span>
  );
}

function MethodsTable({
  settings,
}: {
  readonly settings: AuthSettings;
}): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = usePageSearchParams();
  const words = (text: Method['title']): string =>
    t(text.key, { ns: text.ns, defaultValue: text.defaultValue ?? text.key });
  const selected = settings.methods.find((m) => m.id === params.get('method'));
  const select = (id: string | null) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (id) next.set('method', id);
      else next.delete('method');
      return next;
    });
  const badge = (method: Method) => (
    <StatusBadge
      dot={false}
      tone={method.status === 'enabled' ? 'success' : 'neutral'}
      size='sm'
    >
      {t(`technical.auth.statuses.${method.status}`)}
    </StatusBadge>
  );
  const columns: ColumnDef<Method>[] = [
    {
      id: 'name',
      header: t('technical.auth.method'),
      accessorFn: (m) => words(m.title),
      cell: ({ row }) => (
        <MethodCell
          method={row.original}
          title={words(row.original.title)}
          description={words(row.original.description)}
        />
      ),
    },
    {
      id: 'status',
      header: t('technical.auth.status'),
      accessorFn: (m) => m.status,
      cell: ({ row }) => badge(row.original),
    },
  ];
  return (
    <>
      <DataTable<Method>
        tableId='settings.authentication.methods'
        columns={columns}
        data={settings.methods}
        getRowId={(m) => m.id}
        pagination={false}
        onRowClick={(row) => select(row.original.id)}
        renderCard={(row) => (
          <button
            type='button'
            onClick={() => select(row.original.id)}
            className='flex w-full items-center justify-between gap-3 rounded-lg border bg-card p-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
          >
            <MethodCell
              method={row.original}
              title={words(row.original.title)}
              description={words(row.original.description)}
            />
            {badge(row.original)}
          </button>
        )}
      />
      <MethodSheet
        method={selected}
        onClose={() => select(null)}
        words={words}
        badge={selected ? badge(selected) : null}
      />
    </>
  );
}

function MethodSheet({
  method,
  onClose,
  words,
  badge,
}: {
  readonly method: Method | undefined;
  readonly onClose: () => void;
  readonly words: (text: Method['title']) => string;
  readonly badge: ReactElement | null;
}): ReactElement {
  const { t } = useTranslation();
  const guide = method?.guide ? GUIDE_PATHS[method.guide] : undefined;
  return (
    <DetailSheet
      open={Boolean(method)}
      onClose={onClose}
      title={method ? words(method.title) : ''}
      badge={badge}
      actions={
        method && method.status !== 'enabled' && guide ? (
          <Link to={guide} className={cn(buttonVariants())}>
            {t('technical.auth.howToTurnOn')}
          </Link>
        ) : null
      }
    >
      {method ? (
        <>
          <p>{words(method.description)}</p>
          {method.status !== 'enabled' ? (
            <p className='text-muted-foreground'>
              {t('technical.auth.offHint')}
            </p>
          ) : null}
        </>
      ) : null}
    </DetailSheet>
  );
}

function Rows({ settings }: { readonly settings: AuthSettings }): ReactElement {
  const { t } = useTranslation();
  const yes = (value: boolean) =>
    t(value ? 'technical.common.yes' : 'technical.common.no');
  const days = (seconds: number) =>
    t('technical.auth.days', { count: daysOf(seconds) });
  const groups: readonly {
    readonly title: string;
    readonly icon: LucideIcon;
    readonly tone: Tone;
    readonly items: readonly (readonly [string, string])[];
  }[] = [
    {
      title: t('technical.auth.passwords'),
      icon: KeyRoundIcon,
      tone: 'blue',
      items: [
        [
          t('technical.auth.rows.passwordLength'),
          t('technical.auth.rows.range', {
            min: settings.password.minLength.value,
            max: settings.password.maxLength.value,
          }),
        ],
        [
          t('technical.auth.rows.username'),
          t('technical.auth.rows.range', {
            min: settings.password.username.minLength,
            max: settings.password.username.maxLength,
          }),
        ],
        [
          t('technical.auth.rows.selfSignUp'),
          t(
            settings.registration.selfSignUp.value
              ? 'technical.auth.rows.selfSignUpOn'
              : 'technical.auth.rows.selfSignUpOff',
          ),
        ],
        [
          t('technical.auth.rows.verifyEmail'),
          yes(settings.registration.requireEmailVerification.value),
        ],
        [
          t('technical.auth.rows.forgot'),
          t(
            settings.passwordReset.available
              ? 'technical.auth.rows.forgotOn'
              : 'technical.auth.rows.forgotOff',
          ),
        ],
      ],
    },
    {
      title: t('technical.auth.sessions'),
      icon: ClockIcon,
      tone: 'teal',
      items: [
        [
          t('technical.auth.rows.keepSignedIn'),
          days(settings.session.expiresIn.value),
        ],
        [
          t('technical.auth.rows.renew'),
          t('technical.auth.rows.renewValue', {
            count: daysOf(settings.session.updateAge.value),
          }),
        ],
        [
          t('technical.auth.rows.otherDevices'),
          t('technical.auth.rows.otherDevicesValue'),
        ],
        [
          t('technical.auth.rows.httpsOnly'),
          yes(settings.session.cookie.secure),
        ],
        [
          t('technical.auth.rows.rateLimit'),
          t(
            settings.security.rateLimit.enabled
              ? 'technical.auth.rows.rateLimitOn'
              : 'technical.auth.rows.rateLimitOff',
          ),
        ],
      ],
    },
  ];
  return (
    <section className='grid gap-x-10 gap-y-6 rounded-lg border bg-card p-4 lg:grid-cols-2'>
      {groups.map((group) => (
        <div key={group.title} className='flex min-w-0 flex-col gap-3'>
          <h2 className='flex items-center gap-2 text-sm font-semibold'>
            <IconTile icon={group.icon} tone={group.tone} size={24} />
            {group.title}
          </h2>
          <Facts items={group.items} />
        </div>
      ))}
    </section>
  );
}
