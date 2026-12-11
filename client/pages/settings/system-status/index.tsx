import { useTranslation } from '@nocobase/i18n/client';
import {
  Bot,
  ChevronRight,
  CircleCheck,
  CircleX,
  DatabaseBackup,
  HardDrive,
  HeartPulse,
  ListChecks,
  Mail,
  RefreshCw,
  Files,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { StatusBadge } from '#components/status-badge';
import type { Tone } from '#components/tone';
import { buttonVariants } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import {
  SYSTEM_STATUS_PATH,
  type SystemCheck,
  type SystemCheckKey,
  type SystemLevel,
  type SystemStatus,
} from '#hooks/use-system-status';

import { useRouteAccess, useRouteTree } from '../../../routing/route-context.js';
import {
  buildSettingsCatalog,
  routeKey,
} from '../../../routing/route-navigation.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import { actionOf, TECHNICAL_PAGES } from './model.js';

interface TimeFormat {
  format(date: Date): string;
}

const CHECK_ICONS: Readonly<Record<SystemCheckKey, LucideIcon>> = {
  backup: DatabaseBackup,
  email: Mail,
  jobs: ListChecks,
  storage: Files,
  ai: Bot,
  disk: HardDrive,
};

const LEVEL_LOOK: Readonly<
  Record<
    SystemLevel,
    {
      badge: 'success' | 'warning' | 'danger';
      tone: Tone;
      icon: LucideIcon;
    }
  >
> = {
  ok: { badge: 'success', tone: 'green', icon: CircleCheck },
  warn: { badge: 'warning', tone: 'amber', icon: TriangleAlert },
  down: { badge: 'danger', tone: 'rose', icon: CircleX },
};

/**
 * System settings → Tình trạng hệ thống (docs/design/cai-dat-gon.md, mục 5): one sentence, then the six checks with the
 * broken ones first (the server's order), each with the screen to deal with it when there is one, and below them the
 * technical screens the viewer may open.
 */
export default function SystemStatusPage(): ReactElement {
  const { t, i18n } = useTranslation();
  // "Kiểm lại" asks the server for a new run instead of the one it remembers.
  const [fresh, setFresh] = useState(false);
  const read = useListData<{ data: SystemStatus }>(
    fresh ? `${SYSTEM_STATUS_PATH}?refresh=true` : SYSTEM_STATUS_PATH,
    { keepPreviousData: true },
  );
  const status = read.data?.data;
  const checking = read.loading;
  const recheck = () => {
    if (fresh) read.reload();
    else setFresh(true);
  };
  // "01:42 12/12": the hour first, then the day, whatever the language's own pattern would put first.
  const time = useMemo(() => {
    const parts = new Intl.DateTimeFormat(i18n.language, {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      hourCycle: 'h23',
    });
    return {
      format(date: Date): string {
        const at = Object.fromEntries(
          parts.formatToParts(date).map((part) => [part.type, part.value]),
        );
        return `${at.hour}:${at.minute} ${at.day}/${at.month}`;
      },
    };
  }, [i18n.language]);
  return (
    <SettingsModulePage
      title={t('systemStatus.title')}
      description={t('systemStatus.description')}
      icon={HeartPulse}
      layout='form'
      primaryAction={{
        label: t('systemStatus.recheck'),
        icon: RefreshCw,
        onClick: recheck,
        disabled: checking,
      }}
    >
      <SettingsError error={read.error} retry={read.reload} />
      {!status && !read.error ? <Loading /> : null}
      {status ? (
        <div className='flex flex-col gap-6' aria-busy={checking}>
          <Summary status={status} time={time} />
          <ul
            aria-label={t('systemStatus.list')}
            className='divide-y overflow-hidden rounded-lg border bg-card'
          >
            {status.checks.map((check) => (
              <CheckRow key={check.key} check={check} time={time} />
            ))}
          </ul>
        </div>
      ) : null}
      <TechnicalPages />
    </SettingsModulePage>
  );
}

function Summary({
  status,
  time,
}: {
  readonly status: SystemStatus;
  readonly time: TimeFormat;
}): ReactElement {
  const { t } = useTranslation();
  const look = LEVEL_LOOK[status.level];
  return (
    <div
      role='status'
      data-level={status.level}
      className='flex items-center gap-3'
    >
      <IconTile icon={look.icon} tone={look.tone} size={48} />
      <div className='min-w-0'>
        <h2 className='text-lg font-semibold text-balance'>
          {status.problems
            ? t('systemStatus.problems', { count: status.problems })
            : t('systemStatus.allGood')}
        </h2>
        <p className='text-sm text-muted-foreground'>
          {t('systemStatus.checkedAt', {
            time: time.format(new Date(status.checkedAt)),
          })}
        </p>
      </div>
    </div>
  );
}

function CheckRow({
  check,
  time,
}: {
  readonly check: SystemCheck;
  readonly time: TimeFormat;
}): ReactElement {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const look = LEVEL_LOOK[check.level];
  const at = check.params?.at;
  const sentence = t(`systemStatus.details.${check.key}.${check.code}`, {
    ...check.params,
    ...(typeof at === 'string' ? { at: time.format(new Date(at)) } : {}),
  });
  const action = loading ? undefined : actionOf(check, routes, denied);
  const name = t(`systemStatus.names.${check.key}`);
  return (
    <li
      data-check={check.key}
      data-level={check.level}
      className='flex flex-col gap-3 p-4 sm:flex-row sm:items-center'
    >
      <div className='flex min-w-0 flex-1 items-start gap-3'>
        <IconTile icon={CHECK_ICONS[check.key]} tone={look.tone} size={40} />
        <div className='min-w-0 flex-1'>
          <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
            <h3 className='font-medium'>{name}</h3>
            <StatusBadge tone={look.badge} size='sm'>
              {t(`systemStatus.levels.${check.level}`)}
            </StatusBadge>
          </div>
          <p className='mt-0.5 text-sm text-pretty text-muted-foreground'>
            {sentence}
          </p>
        </div>
      </div>
      {action ? (
        <Link
          to={action.path}
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'self-start pointer-coarse:min-h-11 max-sm:ml-13 sm:self-center',
          )}
        >
          {t(action.label)}
        </Link>
      ) : null}
    </li>
  );
}

/** The seven screens technical people use, each shown to those who may open it. */
function TechnicalPages(): ReactElement | null {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const pages = useMemo(() => {
    const modules = new Map(
      buildSettingsCatalog(routes, denied)
        .flatMap((category) => category.modules)
        .map((module) => [module.route.name, module]),
    );
    return TECHNICAL_PAGES.flatMap((name) => {
      const module = modules.get(name);
      return module && !denied.has(routeKey(module.target)) ? [module] : [];
    });
  }, [routes, denied]);
  if (loading || !pages.length) return null;
  return (
    <section aria-labelledby='system-status-technical' className='space-y-3'>
      <h2 id='system-status-technical' className='text-sm font-semibold'>
        {t('systemStatus.technical')}
      </h2>
      <ul className='divide-y overflow-hidden rounded-lg border bg-card'>
        {pages.map(({ route, target }) => {
          const navigation = route.navigation!;
          const Icon = navigation.icon;
          return (
            <li key={route.name}>
              <Link
                to={target.path}
                className='flex min-h-12 items-center gap-3 px-4 py-2.5 outline-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset'
              >
                {Icon ? (
                  <Icon
                    aria-hidden
                    className='size-4 shrink-0 text-muted-foreground'
                  />
                ) : null}
                <span className='min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3'>
                  <span className='block text-sm font-medium sm:w-44 sm:shrink-0'>
                    {t(`systemStatus.technicalNames.${route.name}`)}
                  </span>
                  <span className='block text-sm text-muted-foreground'>
                    {t(`systemStatus.technicalLinks.${route.name}`)}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden
                  className='size-4 shrink-0 text-muted-foreground'
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
