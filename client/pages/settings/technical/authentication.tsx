import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ChevronRightIcon,
  FingerprintIcon,
  KeyRoundIcon,
  LandmarkIcon,
  ShieldCheckIcon,
  SquareTerminalIcon,
  UsersRoundIcon,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import { CellStack, DataTable } from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { StatusBadge } from '#components/status-badge';
import { Button, buttonVariants } from '#components/ui/button';
import type { Tone } from '#components/tone';
import { useListData } from '#hooks/use-list-data';
import { usePageSearchParams } from '#hooks/use-page-search';
import {
  SYSTEM_STATUS_PATH,
  type SystemStatus,
} from '#hooks/use-system-status';
import { cn } from 'cn';

import { useUserPermission } from '../hooks.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { GoogleGuide } from './auth-guide.js';
import { AuthHead } from './auth-help.js';
import { AuthPolicy } from './auth-policy.js';
import {
  API_KEYS_PATH,
  AUTH_SETTINGS_PATH,
  AUTH_SUMMARY_PATH,
  GUIDE_PATHS,
  OWN_GUIDES,
  type AuthSettings,
  type AuthSummary,
  type ExpiredInvitation,
  type Method,
} from './auth-model.js';

/**
 * System settings → Xác thực (xac-thuc/ghi-chu.md, redrawn 2026-12-12). Replaces the plugin's page through
 * `authentication({ settingsComponentLoader })`, reading the plugin's own `GET /api/authentication/settings` and the
 * application's `GET /api/erp/authentication/summary`. Three blocks: the head (is everyone able to sign in, who needs
 * help and what to do for each), the seven ways to sign in and how to turn each on, and the policy strip. The
 * configuration is set when the application is deployed, so nothing here saves a setting; the actions are the three the
 * head offers (unlock, send a reset link, send an invitation again).
 */
export default function AuthenticationSettingsPage(): ReactElement {
  const read = useListData<{ data: AuthSettings }>(AUTH_SETTINGS_PATH, {
    keepPreviousData: true,
  });
  // The application's own mail measurement; a viewer who may not read it gets the plugin's word and a note.
  const status = useListData<{ data: SystemStatus }>(SYSTEM_STATUS_PATH, {
    keepPreviousData: true,
  });
  const summary = useListData<{ data: AuthSummary }>(AUTH_SUMMARY_PATH, {
    keepPreviousData: true,
  });
  const canInvite = useUserPermission('invite');
  const expiredCount = summary.data?.data.invitations?.expired ?? 0;
  // The person behind each lapsed invitation comes from the Users list's own route; read only when there is one.
  const invitations = useListData<{
    data: readonly (ExpiredInvitation & { status: string })[];
  }>('erp/users/invitations', { active: canInvite && expiredCount > 0 });
  const expired = useMemo(
    () =>
      (expiredCount > 0 ? (invitations.data?.data ?? []) : [])
        .filter((row) => row.status === 'expired')
        .slice(0, summary.data?.data.limits.listLimit ?? 20),
    [expiredCount, invitations.data, summary.data],
  );
  const settings = read.data?.data;
  const email = status.data?.data.checks.find((c) => c.key === 'email');
  const { t } = useTranslation();
  return (
    <SettingsModulePage
      title={t('technical.auth.title')}
      icon={ShieldCheckIcon}
      ownPage
    >
      <SettingsError error={read.error} retry={read.reload} />
      {!settings && !read.error ? <Loading /> : null}
      {settings ? (
        <div className='flex flex-col gap-4'>
          <AuthHead
            settings={settings}
            email={email}
            statusKnown={Boolean(status.data)}
            summary={summary.data?.data}
            expired={expired}
            reload={() => {
              summary.reload();
              invitations.reload();
            }}
          />
          <MethodsTable settings={settings} />
          <AuthPolicy settings={settings} summary={summary.data?.data} />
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
/** The order of the approved sketch (`xac-thuc/xt1-binh-thuong-1440.png`): the ways in use first, then the others. */
const METHOD_ORDER = [
  'password',
  'device',
  'api-key',
  'social',
  'sso',
  'twoFactor',
  'passkey',
];
const FALLBACK_LOOK = { icon: KeyRoundIcon, tone: 'slate' } as const;

function MethodCell({
  method,
  title,
  description,
}: {
  readonly method: Method;
  readonly title: string;
  readonly description: string;
}): ReactElement {
  return (
    <span className='flex min-w-0 items-center gap-3'>
      <MethodIcon method={method} />
      <CellStack wrap='full' primary={title} secondary={description} />
    </span>
  );
}

/** The way into a method that is not on: its own drawer, the plugin's guide, or nothing (it needs a person to deploy). */
function HowCell({
  method,
  onGuide,
}: {
  readonly method: Method;
  readonly onGuide: (id: string) => void;
}): ReactElement | string {
  const { t } = useTranslation();
  if (method.id === 'api-key')
    return (
      <Link
        to={API_KEYS_PATH}
        className={cn(
          buttonVariants({ variant: 'link', size: 'sm' }),
          'h-6 px-0',
        )}
      >
        {t('technical.auth.table.openKeys')}
        <ChevronRightIcon aria-hidden className='size-4' />
      </Link>
    );
  if (method.status === 'enabled') return t('technical.auth.table.done');
  const own = method.guide && OWN_GUIDES.includes(method.guide);
  const guide = method.guide ? GUIDE_PATHS[method.guide] : undefined;
  if (own)
    return (
      <Button
        variant='link'
        size='sm'
        className='h-6 px-0 pointer-coarse:min-h-11'
        onClick={() => onGuide(method.guide!)}
      >
        {t('technical.auth.howToTurnOn')}
        <ChevronRightIcon aria-hidden className='size-4' />
      </Button>
    );
  if (guide)
    return (
      <Link
        to={guide}
        className={cn(
          buttonVariants({ variant: 'link', size: 'sm' }),
          'h-6 px-0',
        )}
      >
        {t('technical.auth.howToTurnOn')}
        <ChevronRightIcon aria-hidden className='size-4' />
      </Link>
    );
  return t('technical.auth.table.byInstaller');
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
  // The Google drawer opens by the address (`?guide=social`), so a link or a reload brings it back.
  const guide = params.get('guide');
  const openGuide = (id: string | null) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (id) next.set('guide', id);
      else next.delete('guide');
      return next;
    });
  const on = settings.methods.filter((m) => m.status === 'enabled').length;
  const methodsInOrder = useMemo(
    () =>
      [...settings.methods].sort(
        (a, b) =>
          (METHOD_ORDER.indexOf(a.id) + 1 || 99) -
          (METHOD_ORDER.indexOf(b.id) + 1 || 99),
      ),
    [settings.methods],
  );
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
        <span className='flex min-w-0 items-center gap-3'>
          {/* 24px, not 32: a 32px tile made every one-line row 35px (rule 22 wants 32px). The card keeps 32px. */}
          <MethodIcon method={row.original} size={24} />
          <span className='min-w-0 font-medium break-words whitespace-normal'>
            {words(row.original.title)}
          </span>
        </span>
      ),
      meta: { wrap: true, minWidth: 220 },
    },
    {
      id: 'about',
      header: t('technical.auth.table.about'),
      accessorFn: (m) => words(m.description),
      // A squeezed column wraps its own text: the cell is `nowrap` unless the content says otherwise (audit 2026-12-13: text touched the column line at 768 and 1024).
      cell: ({ row }) => (
        <span className='break-words whitespace-normal'>
          {words(row.original.description)}
        </span>
      ),
      meta: { wrap: true, minWidth: 260 },
    },
    {
      id: 'status',
      header: t('technical.auth.status'),
      accessorFn: (m) => m.status,
      cell: ({ row }) => badge(row.original),
      meta: { fitWidth: 110 },
    },
    {
      id: 'how',
      header: t('technical.auth.table.how'),
      enableSorting: false,
      cell: ({ row }) => <HowCell method={row.original} onGuide={openGuide} />,
      meta: { fitWidth: 150 },
    },
  ];
  return (
    <section className='flex flex-col gap-2'>
      <h2 className='flex flex-wrap items-baseline gap-x-3 text-sm font-semibold'>
        {t('technical.auth.methods')}
        <span className='text-sm font-normal text-muted-foreground'>
          {t('technical.auth.table.count', {
            on,
            total: settings.methods.length,
          })}
        </span>
      </h2>
      <DataTable<Method>
        tableId='settings.authentication.methods'
        columns={columns}
        data={methodsInOrder}
        getRowId={(m) => m.id}
        pagination={false}
        renderCard={(row) => (
          <div className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm'>
            <div className='flex items-start justify-between gap-2'>
              <MethodCell
                method={row.original}
                title={words(row.original.title)}
                description={words(row.original.description)}
              />
              {badge(row.original)}
            </div>
            <HowCell method={row.original} onGuide={openGuide} />
          </div>
        )}
      />
      <GoogleGuide open={guide === 'social'} onClose={() => openGuide(null)} />
    </section>
  );
}

function MethodIcon({
  method,
  size = 32,
}: {
  readonly method: Method;
  readonly size?: 24 | 32;
}): ReactElement {
  const look = METHOD_LOOK[method.id] ?? FALLBACK_LOOK;
  return <IconTile icon={look.icon} tone={look.tone} size={size} />;
}
