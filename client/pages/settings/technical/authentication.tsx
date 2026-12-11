import { copyText, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  CheckIcon,
  CircleHelpIcon,
  ShieldCheckIcon,
  XIcon,
} from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import { CellStack, DataTable } from '#components/data-table';
import { Loading } from '#components/loading';
import { StatusBadge } from '#components/status-badge';
import { Button, buttonVariants } from '#components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';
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
  configPieces,
  daysOf,
  GUIDE_PATHS,
  recoveryBroken,
  type AuthSettings,
  type Condition,
  type Method,
  type Origin,
} from './auth-model.js';
import { DetailSheet, Facts } from './detail-sheet.js';
import { Verdict } from './verdict.js';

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
      description={t('technical.auth.description')}
      icon={ShieldCheckIcon}
      layout='form'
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
          <TechnicalList settings={settings} />
        </div>
      ) : null}
    </SettingsModulePage>
  );
}

function ConditionLine({
  condition,
  statusKnown,
}: {
  readonly condition: Condition;
  readonly statusKnown: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const Icon =
    condition.state === 'yes'
      ? CheckIcon
      : condition.state === 'missing'
        ? XIcon
        : CircleHelpIcon;
  const note =
    condition.state === 'doubt'
      ? t(`technical.auth.recovery.doubt.${condition.why}`)
      : condition.key === 'sender' && condition.state === 'yes' && !statusKnown
        ? t('technical.auth.recovery.unverified')
        : undefined;
  return (
    <li className='flex items-start gap-2'>
      <Icon
        aria-hidden
        className={cn(
          'mt-0.5 size-4 shrink-0',
          condition.state === 'yes'
            ? 'text-(--status-success)'
            : condition.state === 'missing'
              ? 'text-destructive'
              : 'text-(--status-warning)',
        )}
      />
      <span>
        <span className='font-medium'>
          {t(`technical.auth.recovery.${condition.key}`)}
        </span>{' '}
        <span className='text-muted-foreground'>
          {t(`technical.auth.recovery.state.${condition.state}`)}
        </span>
        {note ? (
          <span className='block text-muted-foreground'>{note}</span>
        ) : null}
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
      <Verdict
        level={settings.issues.length ? 'warn' : 'ok'}
        title={t(
          settings.issues.length
            ? 'technical.auth.verdict.look'
            : 'technical.auth.verdict.ok',
        )}
      >
        {t(
          settings.issues.length
            ? 'technical.auth.verdict.lookHint'
            : 'technical.auth.verdict.okHint',
        )}
      </Verdict>
    );
  const missing = conditions
    .filter((c) => c.state !== 'yes')
    .map((c) => t(`technical.auth.recovery.${c.key}`))
    .join(', ');
  const message = t('technical.auth.recovery.message', { missing });
  return (
    <Verdict
      level='warn'
      title={t('technical.auth.recovery.title')}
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
      <p>{t('technical.auth.recovery.body')}</p>
      <ul className='mt-2 flex flex-col gap-1'>
        {conditions.map((condition) => (
          <ConditionLine
            key={condition.key}
            condition={condition}
            statusKnown={statusKnown}
          />
        ))}
      </ul>
    </Verdict>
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
  const columns: ColumnDef<Method>[] = [
    {
      id: 'name',
      header: t('technical.auth.method'),
      accessorFn: (m) => words(m.title),
      cell: ({ row }) => (
        <CellStack
          wrap
          primary={words(row.original.title)}
          secondary={words(row.original.description)}
        />
      ),
    },
    {
      id: 'status',
      header: t('technical.auth.status'),
      accessorFn: (m) => m.status,
      cell: ({ row }) => (
        <StatusBadge
          tone={row.original.status === 'enabled' ? 'success' : 'neutral'}
          size='sm'
        >
          {t(`technical.auth.statuses.${row.original.status}`)}
        </StatusBadge>
      ),
    },
  ];
  return (
    <section className='flex flex-col gap-2'>
      <h2 className='text-sm font-semibold'>{t('technical.auth.methods')}</h2>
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
            className='flex w-full flex-col gap-1 rounded-lg border bg-card p-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
          >
            <span className='flex items-center justify-between gap-2'>
              <span className='font-semibold'>{words(row.original.title)}</span>
              <StatusBadge
                tone={row.original.status === 'enabled' ? 'success' : 'neutral'}
                size='sm'
              >
                {t(`technical.auth.statuses.${row.original.status}`)}
              </StatusBadge>
            </span>
            <span className='text-muted-foreground'>
              {words(row.original.description)}
            </span>
          </button>
        )}
      />
      <MethodSheet
        method={selected}
        onClose={() => select(null)}
        words={words}
      />
    </section>
  );
}

function MethodSheet({
  method,
  onClose,
  words,
}: {
  readonly method: Method | undefined;
  readonly onClose: () => void;
  readonly words: (text: Method['title']) => string;
}): ReactElement {
  const { t } = useTranslation();
  const guide = method?.guide ? GUIDE_PATHS[method.guide] : undefined;
  return (
    <DetailSheet
      open={Boolean(method)}
      onClose={onClose}
      title={method ? words(method.title) : ''}
      badge={
        method ? (
          <StatusBadge
            tone={method.status === 'enabled' ? 'success' : 'neutral'}
            size='sm'
          >
            {t(`technical.auth.statuses.${method.status}`)}
          </StatusBadge>
        ) : null
      }
      description={method ? words(method.description) : undefined}
      technical={
        method ? (
          <Facts
            items={[
              [t('technical.auth.tech.config'), configPieces(method.config)],
              ...(method.origin
                ? ([
                    [t('technical.auth.tech.setting'), method.origin.path],
                    [
                      t('technical.auth.tech.source'),
                      t(`technical.auth.sources.${method.origin.source}`, {
                        defaultValue: method.origin.source,
                      }),
                    ],
                  ] as const)
                : []),
            ]}
          />
        ) : null
      }
    >
      {method ? (
        <>
          <p>
            {t(
              method.status === 'enabled'
                ? 'technical.auth.onHint'
                : 'technical.auth.offHint',
            )}
          </p>
          {method.status !== 'enabled' && guide ? (
            <Link
              to={guide}
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'self-start',
              )}
            >
              {t('technical.auth.howToTurnOn')}
            </Link>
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
  return (
    <section className='grid gap-5 lg:grid-cols-2'>
      <div className='flex flex-col gap-2'>
        <h2 className='text-sm font-semibold'>
          {t('technical.auth.passwords')}
        </h2>
        <div className='rounded-lg border bg-card p-4'>
          <Facts
            items={[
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
            ]}
          />
        </div>
      </div>
      <div className='flex flex-col gap-2'>
        <h2 className='text-sm font-semibold'>
          {t('technical.auth.sessions')}
        </h2>
        <div className='rounded-lg border bg-card p-4'>
          <Facts
            items={[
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
            ]}
          />
        </div>
      </div>
      <p className='text-sm text-muted-foreground lg:col-span-2'>
        {t('technical.auth.readOnly')}
      </p>
    </section>
  );
}

/** Where each value is set: the technician's list, folded. */
function TechnicalList({
  settings,
}: {
  readonly settings: AuthSettings;
}): ReactElement {
  const { t } = useTranslation();
  const rows: readonly (readonly [string, Origin])[] = [
    [
      t('technical.auth.rows.passwordLength'),
      settings.password.minLength.origin,
    ],
    [
      t('technical.auth.rows.selfSignUp'),
      settings.registration.selfSignUp.origin,
    ],
    [t('technical.auth.rows.forgot'), settings.passwordReset.enabled.origin],
    [t('technical.auth.rows.keepSignedIn'), settings.session.expiresIn.origin],
    [t('technical.auth.rows.renew'), settings.session.updateAge.origin],
    [t('technical.auth.tech.sender'), settings.passwordReset.sender.origin],
  ];
  return (
    <Collapsible className='rounded-lg border'>
      <CollapsibleTrigger className='flex min-h-11 w-full items-center px-3 text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring'>
        {t('technical.common.technical')}
      </CollapsibleTrigger>
      <CollapsibleContent className='border-t p-3 text-sm'>
        <Facts
          items={rows.map(([label, origin]) => [
            label,
            `${origin.path}, ${t(`technical.auth.sources.${origin.source}`, { defaultValue: origin.source })}`,
          ])}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}
