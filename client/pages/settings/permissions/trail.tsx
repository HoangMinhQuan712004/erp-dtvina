import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight } from 'lucide-react';
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useNavigate, type To } from 'react-router';
import { cn } from 'cn';

import { EmptyLine } from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import { RecordLink } from '#components/record-link';
import { ToneChip } from '#components/tone-chip';
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';

import { SettingsError, SettingsLoading } from '../shared.js';
import {
  HISTORY_TONES,
  historyKindOf,
  queryOf,
  useAdminItems,
  useAdminLabel,
  useCatalog,
  useRoles,
  useTitle,
} from './data.js';
import type { HistoryKind } from './data.js';
import {
  groupTrail,
  memberChangeOf,
  TRAIL_RETURN,
  type LogRow,
  type TrailItem,
} from './trail-groups.js';

export interface TrailQuery {
  readonly role?: string;
  readonly userId?: string;
  readonly actorId?: string;
  /** "Loại" (roles-page-ui.md, mục 5). */
  readonly kind?: HistoryKind;
  readonly from?: string;
  readonly to?: string;
}

const STALE = {
  key: '',
  rows: [] as LogRow[],
  next: null,
  loading: true,
  error: undefined,
};

interface LogPage {
  readonly data: LogRow[];
  readonly meta: { nextCursor: string | null };
}

interface TypeChange {
  readonly type: string;
  readonly before: { actions: string[] };
  readonly after: { actions: string[] };
}

/**
 * Lịch sử quyền (access-redesign.md): the one permission history table, by the same name everywhere: the Vai trò page's
 * own tab, a role's tab (`role`) and the person's history in their profile (`userId`). It names document types and
 * administration items itself, so every place reads the same.
 */
export function PermissionHistory({
  query,
  emptyMessage,
  showRole = false,
  eventTo,
}: {
  readonly query: TrailQuery;
  readonly emptyMessage?: ReactNode;
  /** The Vai trò column of the shared history (mục 5, "Lịch sử chung"). */
  readonly showRole?: boolean;
  /** Where a line opens its "Chi tiết thao tác"; absent for a reader who may not read the audit. */
  readonly eventTo?: (eventId: string) => To;
}): ReactElement {
  const { t } = useTranslation();
  const catalog = useCatalog();
  const adminLabel = useAdminLabel(useAdminItems().items);
  const typeTitle = useMemo(() => {
    const types = new Map(
      (catalog.data?.data.types ?? []).map((type) => [type.key, type.title]),
    );
    return (key: string) => {
      const value = types.get(key);
      return value ? t(value, { defaultValue: value }) : key;
    };
  }, [catalog.data, t]);
  return (
    <TrailList
      query={query}
      typeTitle={typeTitle}
      adminLabel={adminLabel}
      emptyMessage={emptyMessage}
      showRole={showRole}
      eventTo={eventTo}
    />
  );
}

/** Whose history this is: one role's, one person's, or every role's (Lịch sử chung). */
type TrailScope = 'role' | 'user' | 'all';

/**
 * The permission trail, newest first, 30 rows per page (permissions.md, mục 7). Used for one role (Lịch sử), one person
 * (Lịch sử quyền) and the whole log. A bulk change of recipients reads as one line that opens to the names
 * (`groupTrail`, components.md rule 2); inside one role's history a line drops the role it would repeat ("Thêm: Kiều
 * Thị Phương"). The header sticks inside the tab's scroll, and the next page loads when the wide "Tải thêm" at the
 * foot scrolls into view, or when it is pressed. With `eventTo` a line opens the audit's "Chi tiết thao tác" for its
 * row: the whole line is the target, its change words the link; a grouped line only opens and closes with its arrow,
 * and each name under it opens that one row (components.md, "A record's change log is its own Nhật ký tab").
 */
export function TrailList({
  query,
  typeTitle,
  adminLabel,
  emptyMessage,
  showRole = false,
  eventTo,
}: {
  readonly query: TrailQuery;
  readonly typeTitle?: (type: string) => string;
  /** The title of an administration item, or of one of its actions when `action` is given. */
  readonly adminLabel?: AdminLabel;
  readonly emptyMessage?: ReactNode;
  readonly showRole?: boolean;
  readonly eventTo?: (eventId: string) => To;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const queryKey = queryOf({ ...query, pageSize: 30 });
  const [raw, setRaw] = useState<{
    key: string;
    rows: LogRow[];
    next: string | null;
    error?: unknown;
    loading: boolean;
  }>({ key: '', rows: [], next: null, loading: true });
  const [revision, setRevision] = useState(0);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const requestKey = `${queryKey}#${revision}`;
  const scope: TrailScope = query.role ? 'role' : query.userId ? 'user' : 'all';

  useEffect(() => {
    const controller = new AbortController();
    api
      .request<LogPage>({
        path: `erp/permissions/log${queryKey}`,
        signal: controller.signal,
      })
      .then(
        (page) =>
          setRaw({
            key: requestKey,
            rows: page.data,
            next: page.meta.nextCursor,
            loading: false,
          }),
        (error: unknown) => {
          if (!controller.signal.aborted)
            setRaw({
              key: requestKey,
              rows: [],
              next: null,
              error,
              loading: false,
            });
        },
      );
    return () => controller.abort();
  }, [api, queryKey, requestKey]);
  // A result of another query or refresh is never shown.
  const state = raw.key === requestKey ? raw : STALE;

  const more = async () => {
    if (!state.next || state.loading) return;
    setRaw((old) => ({ ...old, loading: true }));
    try {
      const page = await api.request<LogPage>({
        path: `erp/permissions/log${queryOf({ ...query, pageSize: 30, cursor: state.next })}`,
      });
      setRaw((old) => ({
        ...old,
        rows: [...old.rows, ...page.data],
        next: page.meta.nextCursor,
        error: undefined,
        loading: false,
      }));
    } catch (error) {
      setRaw((old) => ({ ...old, error, loading: false }));
    }
  };
  // The next page loads when the foot of the trail scrolls into view; after a failure only the button retries.
  const moreRef = useRef(more);
  moreRef.current = more;
  const autoLoad = Boolean(state.next) && !state.loading && !state.error;
  const footRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = footRef.current;
    if (!autoLoad || !element || typeof IntersectionObserver === 'undefined')
      return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void moreRef.current();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [autoLoad]);

  const items = useMemo(
    () =>
      groupTrail(state.rows, {
        role: query.role,
        // A person's own history is about one person: a run there is not "N người".
        group: scope !== 'user',
      }),
    [state.rows, query.role, scope],
  );

  const format = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const { describe, roleOf, roleName } = useDescribe(
    typeTitle,
    adminLabel,
    scope,
    query.role,
  );
  const kindChip = (action: string) => {
    const kind = historyKindOf(action);
    return (
      <ToneChip tone={kind ? HISTORY_TONES[kind] : 'slate'}>
        {kind
          ? t(`permissionAdmin.history.kinds.${kind}`)
          : actionLabel(t, action)}
      </ToneChip>
    );
  };
  const actorOf = (row: LogRow) =>
    row.actorName ?? row.actorId ?? t('permissionAdmin.trail.system');
  const toggle = (id: string) =>
    setOpen((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  /** A line's change words, a link to its details when the reader may open them. */
  const changeOf = (row: LogRow) =>
    eventTo ? (
      <RecordLink
        to={eventTo(row.id)}
        state={TRAIL_RETURN}
        className='inline-block font-normal'
      >
        {describe(row)}
      </RecordLink>
    ) : (
      describe(row)
    );
  /** The rest of a single line opens it too; a click on its link or a button inside does its own thing. */
  const lineProps = (item: TrailItem) =>
    eventTo && item.kind === 'row'
      ? {
          className: 'cursor-pointer',
          onClick: (event: MouseEvent<HTMLElement>) => {
            const target = event.target as HTMLElement;
            if (target.closest('a,button') || window.getSelection()?.toString())
              return;
            void navigate(eventTo(item.row.id), { state: TRAIL_RETURN });
          },
        }
      : {};
  const reasonOf = (reason: string | undefined) =>
    reason
      ? t(`permissionAdmin.trail.reasons.${reason}`, { defaultValue: '' })
      : '';

  /** "Thêm 42 người" (one role's history), "Thêm 42 người vào Thành viên" elsewhere. */
  const summaryOf = (item: Extract<TrailItem, { kind: 'group' }>) => {
    const { change } = item;
    const count = item.rows.length;
    if (scope === 'role')
      return t(
        change.direction === 'remove'
          ? 'permissionAdmin.trail.group.remove'
          : 'permissionAdmin.trail.group.add',
        { count },
      );
    const added = change.added.map(roleName).join(', ');
    const removed = change.removed.map(roleName).join(', ');
    if (change.direction === 'add')
      return t('permissionAdmin.trail.group.addTo', { count, roles: added });
    if (change.direction === 'remove')
      return t('permissionAdmin.trail.group.removeFrom', {
        count,
        roles: removed,
      });
    return t('permissionAdmin.trail.group.change', {
      count,
      changes: [
        t('permissionAdmin.trail.addedRoles', { roles: added }),
        t('permissionAdmin.trail.removedRoles', { roles: removed }),
      ].join('; '),
    });
  };
  const groupButton = (item: Extract<TrailItem, { kind: 'group' }>) => {
    const expanded = open.has(item.id);
    const reason = reasonOf(item.change.reason);
    return (
      <button
        type='button'
        aria-expanded={expanded}
        aria-controls={`trail-group-${item.id}`}
        onClick={() => toggle(item.id)}
        className='-mx-1 inline-flex max-w-full items-center gap-1 rounded-md px-1 text-left pointer-coarse:-my-3 pointer-coarse:py-3 font-medium outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring'
      >
        <ChevronRight
          aria-hidden
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform',
            expanded && 'rotate-90',
          )}
        />
        <span className='min-w-0'>
          {summaryOf(item)}
          {reason ? (
            <span className='ml-1 font-normal text-muted-foreground'>
              ({reason})
            </span>
          ) : null}
        </span>
      </button>
    );
  };
  const names = (item: Extract<TrailItem, { kind: 'group' }>) => (
    <ul
      id={`trail-group-${item.id}`}
      aria-label={summaryOf(item)}
      className='grid grid-cols-1 gap-x-6 gap-y-1 py-1 pl-6 text-sm sm:grid-cols-2 xl:grid-cols-3'
    >
      {item.rows.map((row) => (
        <li key={row.id} className='truncate' title={row.objectLabel ?? ''}>
          {eventTo ? (
            <RecordLink
              to={eventTo(row.id)}
              state={TRAIL_RETURN}
              className='font-normal'
            >
              {row.objectLabel ?? row.objectId ?? '—'}
            </RecordLink>
          ) : (
            (row.objectLabel ?? row.objectId ?? '—')
          )}
        </li>
      ))}
    </ul>
  );

  if (state.error && !state.rows.length)
    return (
      <SettingsError
        error={state.error}
        retry={() => setRevision((v) => v + 1)}
      />
    );
  if (state.loading && !state.rows.length) return <SettingsLoading />;
  if (!state.rows.length)
    return (
      <EmptyLine>{emptyMessage ?? t('permissionAdmin.trail.empty')}</EmptyLine>
    );
  return (
    <div className='flex flex-col gap-3'>
      <ul className='flex flex-col divide-y rounded-lg border md:hidden'>
        {items.map((item) => {
          const row = item.kind === 'row' ? item.row : item.rows[0];
          const role = showRole ? roleOf(row) : '';
          const line = lineProps(item);
          return (
            <li
              key={item.kind === 'row' ? row.id : item.id}
              onClick={line.onClick}
              className={cn(
                'flex flex-col gap-1 px-3 py-2.5 text-sm',
                line.className,
              )}
            >
              <span className='flex flex-wrap items-center gap-2'>
                {kindChip(row.action)}
                {role ? <span className='font-medium'>{role}</span> : null}
              </span>
              {item.kind === 'row' ? (
                <span>{changeOf(row)}</span>
              ) : (
                <>
                  <span>{groupButton(item)}</span>
                  {open.has(item.id) ? names(item) : null}
                </>
              )}
              <span className='flex flex-wrap gap-x-3 text-xs text-muted-foreground'>
                <span className='tabular-nums'>
                  {format.format(new Date(row.occurredAt))}
                </span>
                <span>{actorOf(row)}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {/* A plain table, not `Table`: its overflow wrapper would become the scroll box the header sticks to. */}
      <table className='hidden w-full caption-bottom text-sm md:table'>
        {/* Stuck at the very top of the tab's scroll box: `TabBody` pads by 20px from md, which the rows would show through. */}
        <TableHeader className='sticky -top-5 z-10 bg-background'>
          <TableRow>
            <TableHead className='w-36'>
              {t('permissionAdmin.trail.time')}
            </TableHead>
            {showRole ? (
              <TableHead>{t('permissionAdmin.trail.filterRole')}</TableHead>
            ) : null}
            <TableHead>{t('permissionAdmin.trail.actor')}</TableHead>
            <TableHead>{t('permissionAdmin.history.kind')}</TableHead>
            <TableHead>{t('permissionAdmin.trail.change')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const row = item.kind === 'row' ? item.row : item.rows[0];
            const columns = showRole ? 5 : 4;
            return (
              <Fragment key={item.kind === 'row' ? row.id : item.id}>
                <TableRow {...lineProps(item)}>
                  <TableCell className='align-top whitespace-nowrap text-muted-foreground tabular-nums'>
                    {format.format(new Date(row.occurredAt))}
                  </TableCell>
                  {showRole ? (
                    <TableCell className='align-top whitespace-normal'>
                      {roleOf(row)}
                    </TableCell>
                  ) : null}
                  <TableCell className='align-top'>{actorOf(row)}</TableCell>
                  <TableCell className='align-top whitespace-nowrap'>
                    {kindChip(row.action)}
                  </TableCell>
                  <TableCell className='align-top whitespace-normal'>
                    {item.kind === 'row' ? changeOf(row) : groupButton(item)}
                  </TableCell>
                </TableRow>
                {item.kind === 'group' && open.has(item.id) ? (
                  <TableRow className='hover:bg-transparent'>
                    <TableCell
                      colSpan={columns}
                      className='bg-muted/30 whitespace-normal'
                    >
                      {names(item)}
                    </TableCell>
                  </TableRow>
                ) : null}
              </Fragment>
            );
          })}
        </TableBody>
      </table>
      {state.error ? <SettingsError error={state.error} /> : null}
      {state.next ? (
        <div ref={footRef}>
          <PendingButton
            variant='outline'
            className='w-full'
            busy={state.loading}
            onClick={() => void more()}
          >
            {t('permissionAdmin.trail.loadMore')}
          </PendingButton>
        </div>
      ) : null}
    </div>
  );
}

type T = ReturnType<typeof useTranslation>['t'];

/** A detail value as text; anything but a string or a number reads as empty. */
const str = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

function actionLabel(t: T, action: string): string {
  const name = action.replace(/^permission\./u, '');
  return t(`permissionAdmin.trail.actions.${name}`, { defaultValue: name });
}

/** One line per row: what changed, in words (role names, action names, units), never field values. */
export type AdminLabel = (
  resource: { type: string; id: string },
  action?: string,
) => string | undefined;

function useDescribe(
  typeTitle: ((type: string) => string) | undefined,
  adminLabel: AdminLabel | undefined,
  scope: TrailScope,
  scopeRole: string | undefined,
) {
  const { t } = useTranslation();
  // Role keys in a person's role change read as role names (UX review F20); a role deleted since keeps its key.
  const roles = useRoles();
  const titleOf = useTitle();
  const roleName = (key: string) => {
    const found = roles.data?.data.find((item) => item.key === key);
    return found ? titleOf(found.title, found.key) : key;
  };
  const actionName = (name: string) =>
    t(`docs.actions.${name}`, { defaultValue: name });
  const list = (names: readonly string[]) =>
    names.length
      ? names.map(actionName).join(', ')
      : t('permissionAdmin.trail.none');
  const adminList = (
    resource: { type: string; id: string },
    names: readonly string[],
  ) =>
    names.length
      ? names.map((name) => adminLabel?.(resource, name) ?? name).join(', ')
      : t('permissionAdmin.trail.none');
  const reasonNote = (value: unknown) => {
    const reason = str(value);
    const note = reason
      ? t(`permissionAdmin.trail.reasons.${reason}`, { defaultValue: '' })
      : '';
    return note ? (
      <span className='ml-1 text-muted-foreground'>({note})</span>
    ) : null;
  };
  /** "Gán vai trò Thành viên cho …": the verb in weight, then what it touched, on one line. */
  const verbLine = (row: LogRow, rest: ReactNode, reason?: unknown) => (
    <span>
      <span className='font-medium'>{actionLabel(t, row.action)}</span> {rest}
      {reasonNote(reason)}
    </span>
  );
  /** The role a row is about, by its title while it exists; empty for a person's roles or an organisation change. */
  const roleOf = (row: LogRow): string => {
    const details = row.changes?.details ?? {};
    if (details.roleTitle) return str(details.roleTitle);
    if (details.role) return roleName(str(details.role));
    return row.objectType === 'role'
      ? str(row.objectLabel ?? (row.objectId ? roleName(row.objectId) : ''))
      : '';
  };
  const describe = (row: LogRow): ReactNode => {
    const details = row.changes?.details ?? {};
    // A role named by its key only (older rows) reads as the role's title while the role exists (UX review F17).
    const role = details.roleTitle
      ? str(details.roleTitle)
      : details.role
        ? roleName(str(details.role))
        : str(row.objectLabel ?? row.objectId ?? '');
    const roleLabel = t('permissionAdmin.trail.role', {
      role: row.objectLabel ?? row.objectId,
    });
    switch (row.action) {
      case 'permission.roleCreate': {
        const copy = details.copyFrom
          ? t('permissionAdmin.trail.copyFrom', { role: str(details.copyFrom) })
          : '';
        // Inside the role's own history the role's name is the page's.
        if (scope === 'role') return verbLine(row, copy ? `(${copy})` : null);
        return verbLine(row, copy ? `${roleLabel}. ${copy}` : roleLabel);
      }
      case 'permission.roleUpdate':
      case 'permission.roleDelete': {
        const parts: string[] = [];
        const title = details.title as
          { from?: string; to?: string } | undefined;
        if (title)
          parts.push(
            t('permissionAdmin.trail.title', {
              from: title.from,
              to: title.to,
            }),
          );
        if (details.description)
          parts.push(t('permissionAdmin.trail.description'));
        for (const change of (details.documents as TypeChange[] | undefined) ??
          [])
          parts.push(
            t('permissionAdmin.trail.admin', {
              item: typeTitle?.(change.type) ?? change.type,
              from: list(change.before.actions),
              to: list(change.after.actions),
            }),
          );
        for (const change of (details.admin as
          | {
              resource: { type: string; id: string };
              before: string[];
              after: string[];
            }[]
          | undefined) ?? [])
          parts.push(
            t('permissionAdmin.trail.admin', {
              item: adminLabel?.(change.resource) ?? change.resource.id,
              from: adminList(change.resource, change.before),
              to: adminList(change.resource, change.after),
            }),
          );
        if (row.action === 'permission.roleDelete' && !parts.length)
          return scope === 'role'
            ? verbLine(row, null)
            : verbLine(row, roleLabel);
        // A role's own history names no role; elsewhere the role heads its changes.
        const head = scope === 'role' && parts.length ? null : roleLabel;
        return (
          <span className='flex flex-col gap-0.5'>
            {head ? <span className='font-medium'>{head}</span> : null}
            {parts.map((part) => (
              <span key={part}>{part}</span>
            ))}
          </span>
        );
      }
      case 'permission.assign':
      case 'permission.unassign': {
        const subject = details.subject as
          { type?: string; id?: string } | undefined;
        const who =
          subject?.type === 'user'
            ? (row.objectLabel ?? t('permissionAdmin.trail.subject.user'))
            : subject?.type === 'org.unit'
              ? t('permissionAdmin.trail.subject.unit', {
                  unit: str(details.unitTitle ?? subject.id ?? ''),
                })
              : subject?.type === 'org.head'
                ? t('permissionAdmin.trail.subject.head')
                : subject?.type === 'org.deputy'
                  ? t('permissionAdmin.trail.subject.deputy')
                  : (subject?.id ?? '');
        if (scope === 'role')
          return (
            <span>
              {t(
                row.action === 'permission.assign'
                  ? 'permissionAdmin.trail.addOne'
                  : 'permissionAdmin.trail.removeOne',
                { who },
              )}
              {reasonNote(details.reason)}
            </span>
          );
        // A person's own Nhật ký does not name the person again ("Gán vai trò Thành viên", not "… cho Bùi Thanh Sơn").
        if (scope === 'user' && subject?.type === 'user')
          return verbLine(row, role, details.reason);
        return verbLine(
          row,
          t('permissionAdmin.trail.assignTo', { role, subject: who }),
          details.reason,
        );
      }
      case 'permission.userRoles': {
        const keys = (value: unknown): string[] =>
          (Array.isArray(value) ? value : [value]).map(str).filter(Boolean);
        const added = keys(details.added);
        const removed = keys(details.removed);
        if (scope === 'role') {
          const change = memberChangeOf(row, scopeRole);
          if (change)
            return (
              <span>
                {t(
                  change.direction === 'remove'
                    ? 'permissionAdmin.trail.removeOne'
                    : 'permissionAdmin.trail.addOne',
                  { who: change.person },
                )}
                {reasonNote(details.reason)}
              </span>
            );
        }
        if (added.length || removed.length) {
          const changes = [
            added.length
              ? t(
                  scope === 'user'
                    ? 'permissionAdmin.trail.rolesAdded'
                    : 'permissionAdmin.trail.addedRoles',
                  { roles: added.map(roleName).join(', ') },
                )
              : '',
            removed.length
              ? t(
                  scope === 'user'
                    ? 'permissionAdmin.trail.rolesRemoved'
                    : 'permissionAdmin.trail.removedRoles',
                  { roles: removed.map(roleName).join(', ') },
                )
              : '',
          ]
            .filter(Boolean)
            .join('; ');
          // A person's own history names nobody; elsewhere the person leads the line.
          return scope === 'user' || !row.objectLabel
            ? changes
            : t('permissionAdmin.trail.personRoles', {
                name: row.objectLabel,
                changes,
              });
        }
        const scopes = (details.roleScopes ?? {}) as Record<string, unknown>;
        return Object.values(scopes).flatMap(keys).map(roleName).join(', ');
      }
      case 'permission.orgChange': {
        const change = str(details.change) || 'other';
        return t(`permissionAdmin.trail.org.${change}`, {
          unit: str(details.unitTitle ?? ''),
          defaultValue: t('permissionAdmin.trail.org.other', {
            unit: str(details.unitTitle ?? ''),
          }),
        });
      }
      default:
        return row.objectLabel ?? row.objectId ?? '';
    }
  };
  return { describe, roleOf, roleName };
}
