import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { createCapabilityCatalog } from '@nocobase/app-plugin-foundation/capability-guide';
import { useTranslation } from '@nocobase/i18n/client';
import { CrownIcon, LockIcon, UserXIcon, type LucideIcon } from 'lucide-react';
import {
  useMemo,
  useState,
  type ComponentType,
  type ReactElement,
} from 'react';

import applicationManifest from '../../../package.json' with { type: 'json' };

import { Skeleton } from '#components/ui/skeleton';
import { buildListPath, useListData } from '#hooks/use-list-data';

/**
 * The live figure a System settings card shows under its description (visual-language.md, bước 3; design in
 * `storage/ui-workflow/visual-redo-a1/design.md`): the size of what the module manages and, where it exists, one
 * number that needs attention. Every figure comes from an endpoint the module's own page already reads, called only
 * while its card is shown (so the viewer may open the module); a failed or refused request shows no figure. No
 * endpoint exists for these counts alone.
 */
export interface SettingsFigure {
  /** "23 users". */
  readonly total: string;
  /** "2 locked", with an icon that says what kind of note it is. */
  readonly note?: { readonly icon: LucideIcon; readonly text: string };
}

export type SettingsFigureState =
  | { readonly status: 'none' }
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly figure: SettingsFigure };

const NONE: SettingsFigureState = { status: 'none' };
const LOADING: SettingsFigureState = { status: 'loading' };

interface ListBody<T> {
  readonly data: readonly T[];
  readonly meta?: { readonly total?: number; readonly totalCapped?: boolean };
}

function useCount(path: string): {
  loading: boolean;
  total?: number;
  capped?: boolean;
} {
  const result = useListData<ListBody<unknown>>(path);
  if (result.error) return { loading: false };
  if (result.path !== path || !result.data) return { loading: true };
  return {
    loading: false,
    total: result.data.meta?.total ?? result.data.data.length,
    capped: result.data.meta?.totalCapped,
  };
}

function useNumber(): (value: number) => string {
  const { i18n } = useTranslation();
  const format = useMemo(
    () => new Intl.NumberFormat(i18n.language),
    [i18n.language],
  );
  return (value) => format.format(value);
}

/** Users: how many people, and how many are locked (`GET /api/erp/users`, the Users list's own endpoint). */
function useUsersFigure(): SettingsFigureState {
  const { t } = useTranslation();
  const number = useNumber();
  const all = useCount(buildListPath('erp/users', { pageSize: 1 }));
  const locked = useCount(
    buildListPath('erp/users', { pageSize: 1, status: 'disabled' }),
  );
  if (all.loading) return LOADING;
  if (all.total === undefined) return NONE;
  return {
    status: 'ready',
    figure: {
      total: t('settingsHome.figures.users', {
        count: all.total,
        total: number(all.total),
      }),
      note: locked.total
        ? {
            icon: LockIcon,
            text: t('settingsHome.figures.usersLocked', {
              count: locked.total,
              total: number(locked.total),
            }),
          }
        : undefined,
    },
  };
}

/** Permissions: how many roles, and how many nobody holds (`GET /api/erp/permissions/roles`). */
function useRolesFigure(): SettingsFigureState {
  const { t } = useTranslation();
  const number = useNumber();
  const roles = useListData<{
    data: readonly { readonly assignments?: number }[];
  }>('erp/permissions/roles');
  if (roles.error) return NONE;
  if (!roles.data) return LOADING;
  const list = roles.data.data;
  const unassigned = list.filter(
    (role) => typeof role.assignments === 'number' && role.assignments === 0,
  ).length;
  return {
    status: 'ready',
    figure: {
      total: t('settingsHome.figures.roles', {
        count: list.length,
        total: number(list.length),
      }),
      note: unassigned
        ? {
            icon: UserXIcon,
            text: t('settingsHome.figures.rolesUnassigned', {
              count: unassigned,
              total: number(unassigned),
            }),
          }
        : undefined,
    },
  };
}

/** Organisation: how many units, and how many have no head (`GET /api/org/units`). */
function useUnitsFigure(): SettingsFigureState {
  const { t } = useTranslation();
  const number = useNumber();
  const units = useListData<{
    data: readonly { readonly head: unknown; readonly active?: boolean }[];
  }>('org/units');
  if (units.error) return NONE;
  if (!units.data) return LOADING;
  const list = units.data.data;
  const headless = list.filter(
    (unit) => unit.active !== false && !unit.head,
  ).length;
  return {
    status: 'ready',
    figure: {
      total: t('settingsHome.figures.units', {
        count: list.length,
        total: number(list.length),
      }),
      note: headless
        ? {
            icon: CrownIcon,
            text: t('settingsHome.figures.unitsWithoutHead', {
              count: headless,
              total: number(headless),
            }),
          }
        : undefined,
    },
  };
}

/** Audit: how many events in the last 24 hours (`GET /api/audit/events`, which counts up to 1 000). */
function useAuditFigure(): SettingsFigureState {
  const { t } = useTranslation();
  const number = useNumber();
  // Fixed when the card mounts, so the request path stays the same while the page is open.
  const [since] = useState(() =>
    new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  );
  const events = useCount(
    buildListPath('audit/events', { pageSize: 1, from: since }),
  );
  if (events.loading) return LOADING;
  if (events.total === undefined) return NONE;
  return {
    status: 'ready',
    figure: {
      total: t(
        events.capped
          ? 'settingsHome.figures.auditCapped'
          : 'settingsHome.figures.audit',
        { count: events.total, total: number(events.total) },
      ),
    },
  };
}

const capabilityCount =
  createCapabilityCatalog(applicationManifest).entries.length;

/** The capability guide: how many capabilities the application declares, counted here without a request. */
function useCapabilitiesFigure(): SettingsFigureState {
  const { t } = useTranslation();
  const number = useNumber();
  return {
    status: 'ready',
    figure: {
      total: t('settingsHome.figures.capabilities', {
        count: capabilityCount,
        total: number(capabilityCount),
      }),
    },
  };
}

/**
 * The figure line: the total in the foreground, then the note after its icon (an icon, not a "·", separates them).
 * Loading keeps the line's height so the card does not grow when the figure arrives.
 */
function FigureLine({
  state,
}: {
  readonly state: SettingsFigureState;
}): ReactElement | null {
  if (state.status === 'none') return null;
  if (state.status === 'loading')
    return <Skeleton data-slot='settings-figure' className='h-5 w-28' />;
  const { total, note } = state.figure;
  const NoteIcon = note?.icon;
  return (
    <span
      data-slot='settings-figure'
      className='flex flex-wrap items-center gap-x-3 gap-y-1 text-sm'
    >
      <span className='font-medium text-foreground tabular-nums'>{total}</span>
      {note && NoteIcon ? (
        <span className='inline-flex items-center gap-1 text-muted-foreground tabular-nums'>
          <NoteIcon aria-hidden className='size-3.5 shrink-0' />
          {note.text}
        </span>
      ) : null}
    </span>
  );
}

function UsersFigure(): ReactElement | null {
  return <FigureLine state={useUsersFigure()} />;
}
function RolesFigure(): ReactElement | null {
  return <FigureLine state={useRolesFigure()} />;
}
function UnitsFigure(): ReactElement | null {
  return <FigureLine state={useUnitsFigure()} />;
}
function AuditFigure(): ReactElement | null {
  return <FigureLine state={useAuditFigure()} />;
}
function CapabilitiesFigure(): ReactElement | null {
  return <FigureLine state={useCapabilitiesFigure()} />;
}

/** The application's modules with a figure, by route name; a module without one shows its description only. */
const APPLICATION_FIGURES: Readonly<Record<string, ComponentType>> = {
  settingsUsers: UsersFigure,
  settingsPermissions: RolesFigure,
  settingsOrganization: UnitsFigure,
  auditManagement: AuditFigure,
};

/** Plugins' modules with a figure, by route id (`<package>:<name>`). */
const PLUGIN_FIGURES: Readonly<Record<string, ComponentType>> = {
  '@nocobase/app-plugin-foundation:capabilityGuide': CapabilitiesFigure,
};

/** The live figure of a settings module's card, or nothing for a module without one. */
export function SettingsModuleFigure({
  route,
}: {
  readonly route: Pick<AppClientRegisteredRoute, 'id' | 'name' | 'source'>;
}): ReactElement | null {
  const Figure =
    route.source === 'application'
      ? APPLICATION_FIGURES[route.name]
      : PLUGIN_FIGURES[route.id];
  return Figure ? <Figure /> : null;
}
