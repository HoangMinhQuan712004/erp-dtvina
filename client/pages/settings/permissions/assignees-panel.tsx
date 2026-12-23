import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { PaginationState } from '@tanstack/react-table';
import { Building2, Lock, Plus, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';

import {
  InfoTip,
  SegmentedFilter,
  TabBody,
  TabToolbar,
  useMediaQuery,
} from '#components/list-detail';
import { ToneChip } from '#components/tone-chip';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { useSettingsData } from '../hooks.js';
import {
  RECIPIENT_VIAS,
  rolePath,
  type RecipientPageWithCounts,
  type RecipientVia,
} from './data.js';
import type { Go } from './index.js';
import {
  errorKey,
  isAssignmentsChanged,
  type EveryoneSource,
  type RoleAssignments,
  type RoleRecipient,
  type UnitRef,
} from './model.js';
import { RecipientsTable } from './recipients-table.js';
import { AddRecipientsDialog } from './role-assign.js';
import { UnitPicker, UnitsDialog } from './role-units.js';
import { useUndoableChange } from './undo-change.js';

const PAGE_SIZE = 50;
/** The short edition shows the search and filters once the holders are more than this. */
const SEARCH_FROM = 10;

/**
 * One change of `PUT …/assignments`: only the kind of holder the screen changed. A field left out keeps what the role
 * has, so a list read earlier is never written back over someone else's change.
 */
type HoldingChange =
  | { readonly units: readonly string[] }
  | { readonly heads: boolean }
  | { readonly deputies: boolean };

/**
 * Người nhận (roles-page-ui.md, mục 5): one table of everyone who receives the role, each with how (a chip per way),
 * filtered by way with counts and searched by the server; above it the "Cấp cho nhóm" row of the sources that are
 * not people (units, every head, every deputy, every signed-in person); "Thêm người nhận" picks people and, in the
 * same dialog, the units it is held at, saved once. Every change saves at once with Hoàn tác. A role that skips every
 * check has no "Cấp cho nhóm" row and only a system administrator adds to it; anyone else sees the button off with ⓘ.
 */
export function AssigneesPanel({
  roleKey,
  roleName,
  canAssign,
  locked,
  params,
  safeGo,
  onSaved,
}: {
  readonly roleKey: string;
  readonly roleName: string;
  readonly canAssign: boolean;
  /** Why nothing can be changed here although the viewer may assign roles (a role with every permission). */
  readonly locked?: string;
  /** `rq` (the search) and `via` (the filter). */
  readonly params: URLSearchParams;
  readonly safeGo: Go;
  readonly onSaved: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const change = useUndoableChange();
  const request = useSettingsData<{ data: RoleAssignments }>(
    `${rolePath(roleKey)}/assignments`,
  );
  const editable = canAssign && !locked;
  const everyone = useSettingsData<{ data: EveryoneSource }>(
    `${rolePath(roleKey)}/everyone`,
  );
  const loaded = request.data?.data;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [adding, setAdding] = useState(false);
  const [unitsOf, setUnitsOf] = useState<{
    id: string;
    name: string;
    units: readonly UnitRef[];
  } | null>(null);
  // The latest answer, so a change and its Hoàn tác start from what is stored now rather than from an older render.
  const latestRef = useRef(loaded);
  useEffect(() => {
    latestRef.current = loaded;
  }, [loaded]);

  // The table: search and filter in the address, the page here (back to the first on a new search or filter).
  const search = params.get('rq') ?? '';
  const via = RECIPIENT_VIAS.find((item) => item === params.get('via'));
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });
  const queryKey = `${search}\u0000${via ?? ''}`;
  const [seenQuery, setSeenQuery] = useState(queryKey);
  if (seenQuery !== queryKey) {
    setSeenQuery(queryKey);
    setPagination((old) => ({ ...old, pageIndex: 0 }));
  }
  const query = new URLSearchParams({
    page: String(pagination.pageIndex + 1),
    pageSize: String(pagination.pageSize),
  });
  if (search) query.set('search', search);
  if (via) query.set('via', via);
  const recipientsPath = `${rolePath(roleKey)}/recipients?${query}`;
  const recipients = useListData<{ data: RecipientPageWithCounts }>(
    recipientsPath,
    { keepPreviousData: true },
  );
  const page = recipients.data?.data;
  const counts = page?.counts;

  const reloadAssignments = request.reload;
  const reloadEveryone = everyone.reload;
  const reloadRecipients = recipients.reload;
  const done = useCallback(() => {
    reloadAssignments();
    reloadEveryone();
    reloadRecipients();
    onSaved();
  }, [onSaved, reloadAssignments, reloadEveryone, reloadRecipients]);
  /** A refusal is said; when the holders changed meanwhile (409) the list is read again and nothing is retried. */
  const fail = useCallback(
    (failure: unknown) => {
      setError(failure);
      if (isAssignmentsChanged(failure)) done();
    },
    [done],
  );
  const keep = useCallback(
    (data: RoleAssignments) => {
      latestRef.current = data;
      request.replaceData({ data });
    },
    [request],
  );
  const run = useCallback(
    async (
      apply: () => Promise<void>,
      undo: () => Promise<void>,
      title: string,
      undone: string,
    ) => {
      setBusy(true);
      setError(undefined);
      try {
        await change({
          apply,
          undo,
          title,
          undone,
          onDone: done,
          onUndoError: fail,
        });
      } catch (failure) {
        fail(failure);
      } finally {
        setBusy(false);
      }
    },
    [change, done, fail],
  );
  const people = useCallback(
    (json: {
      add?: (string | { userId: string; units: readonly string[] })[];
      remove?: string[];
    }) =>
      async () => {
        const result = await api.request<{ data: RoleAssignments }>({
          path: `${rolePath(roleKey)}/users`,
          method: 'POST',
          json,
        });
        if (Array.isArray(result?.data?.users)) keep(result.data);
      },
    [api, keep, roleKey],
  );
  /** One person's direct assignment at these units (empty: every unit); gives the role when they lack it. */
  const heldAt = useCallback(
    (userId: string, units: readonly string[]) => async () => {
      await api.request({
        path: `${rolePath(roleKey)}/users/${encodeURIComponent(userId)}`,
        method: 'PUT',
        json: { units },
      });
    },
    [api, roleKey],
  );

  const onRemove = useCallback(
    (person: RoleRecipient, units: readonly UnitRef[]) =>
      void run(
        people({ remove: [person.userId] }),
        // Hoàn tác gives the role back at the units it was held at.
        heldAt(
          person.userId,
          units.map((unit) => unit.id),
        ),
        t('permissionAdmin.assign.removed', {
          role: roleName,
          name: person.name,
        }),
        t('permissionAdmin.assign.removeUndone', {
          role: roleName,
          name: person.name,
        }),
      ),
    [heldAt, people, roleName, run, t],
  );
  const onEditUnits = useCallback(
    (person: RoleRecipient, units: readonly UnitRef[]) =>
      setUnitsOf({ id: person.userId, name: person.name, units }),
    [],
  );
  const actions = useMemo(
    () => ({ editable, busy, onRemove, onEditUnits }),
    [busy, editable, onEditUnits, onRemove],
  );

  // The short edition's tab is the list itself (mo-vt-9-nguoi): "Thêm người" stands in the role's header, the search
  // and filters come only with a list long enough to need them, and the groups sit under the table.
  const short = useFeatureOff('fullEntry');
  const bare = short && !search && !via && (counts?.all ?? 0) <= SEARCH_FROM;
  const groups =
    loaded && !loaded.unrestricted ? (
      <GroupGrants
        roleKey={roleKey}
        roleName={roleName}
        loaded={loaded}
        everyone={everyone.data?.data}
        everyoneError={everyone.error}
        onRetryEveryone={everyone.reload}
        editable={editable}
        busy={busy}
        run={run}
        latest={() => latestRef.current ?? loaded}
        keep={keep}
        onEveryone={(data) => everyone.replaceData({ data })}
      />
    ) : null;

  const why =
    locked ?? (canAssign ? undefined : t('permissionAdmin.assignees.readOnly'));
  // Below 1280px the filters leave no room for the button's words beside them (1024px with the role list, 768px
  // without it): it becomes "+" with a tooltip instead of wrapping onto a line of its own.
  const roomy = useMediaQuery('(min-width: 1280px)');
  const filterOptions = [
    {
      value: 'all' as const,
      label: t('permissionAdmin.recipients.filter.all'),
      count: counts?.all,
    },
    ...RECIPIENT_VIAS.filter(
      // "Mọi người" only when someone receives the role that way.
      (item) =>
        item !== 'everyone' || (counts?.everyone ?? 0) > 0 || via === item,
    ).map((item) => ({
      value: item,
      label: t(`permissionAdmin.recipients.filter.${item}`),
      count: counts?.[item],
    })),
  ];

  return (
    <>
      {bare ? null : (
        <TabToolbar
          search={{
            value: search,
            onSearch: (next) => safeGo({ rq: next || undefined }),
            label: t('permissionAdmin.assignees.searchRecipients'),
            debounceMs: 300,
          }}
          end={
            <>
              <AddButton
                iconOnly={!roomy}
                label={t('permissionAdmin.recipients.add')}
                disabled={!editable || busy || !loaded}
                onClick={() => setAdding(true)}
              />
              {why ? (
                <InfoTip label={t('permissionAdmin.recipients.whyLocked')}>
                  {why}
                </InfoTip>
              ) : null}
            </>
          }
        >
          <SegmentedFilter<'all' | RecipientVia>
            label={t('permissionAdmin.recipients.filterLabel')}
            value={via ?? 'all'}
            options={filterOptions}
            onChange={(next) =>
              safeGo({ via: next === 'all' ? undefined : next })
            }
          />
        </TabToolbar>
      )}
      <TabBody className='flex flex-col gap-4'>
        {error ? (
          <Alert variant='destructive'>
            <AlertDescription>
              {t(errorKey(error) ?? 'settings.failed')}
            </AlertDescription>
          </Alert>
        ) : null}
        {short ? null : groups}
        <RecipientsTable
          rows={page?.items ?? []}
          total={page?.total ?? 0}
          pagination={pagination}
          onPaginationChange={setPagination}
          loading={recipients.loading}
          loadingIdentity={recipientsPath}
          error={recipients.error}
          onRetry={recipients.reload}
          filtered={Boolean(search || via)}
          onClearFilters={() => safeGo({ rq: undefined, via: undefined })}
          actions={actions}
        />
        {short ? groups : null}
      </TabBody>
      {/* `add=1`: the role page's "Thêm người" opens the dialog from its header. */}
      {(adding || (editable && params.get('add') === '1')) && loaded ? (
        <AddRecipientsDialog
          roleName={roleName}
          exclude={loaded.users.map((user) => user.id)}
          unitScoped={Boolean(loaded.unitScoped)}
          onClose={() => {
            setAdding(false);
            if (params.get('add')) safeGo({ add: undefined });
          }}
          onAdd={async (picked, units) => {
            setError(undefined);
            // The server gives the role only to those who lack it now, whatever the list read earlier said, and names
            // the rest in `alreadyHeld`, left as they are: Hoàn tác takes back only the people this save added.
            const result = await api.request<{
              data: RoleAssignments & { alreadyHeld?: readonly string[] };
            }>({
              path: `${rolePath(roleKey)}/users`,
              method: 'POST',
              json: {
                add: picked.map((person) => ({
                  userId: person.id,
                  units: units.map((unit) => unit.id),
                })),
              },
            });
            if (Array.isArray(result?.data?.users)) keep(result.data);
            const held = new Set(result?.data?.alreadyHeld ?? []);
            const added = picked.filter((person) => !held.has(person.id));
            const kept = picked.filter((person) => held.has(person.id));
            const keptNote = kept.length
              ? t('permissionAdmin.recipients.alreadyHeld', {
                  role: roleName,
                  names: kept.map((person) => person.name).join(', '),
                })
              : undefined;
            if (!added.length) {
              done();
              toaster.show({ type: 'success', title: keptNote ?? '' });
              return;
            }
            const names = added.map((person) => person.name).join(', ');
            await change({
              // Already saved above; the shared Hoàn tác toast only reverses it.
              apply: async () => {},
              undo: people({ remove: added.map((person) => person.id) }),
              title: t('permissionAdmin.assign.added', {
                role: roleName,
                name: names,
              }),
              description: keptNote,
              undone: t('permissionAdmin.assign.addUndone', {
                role: roleName,
                name: names,
              }),
              onDone: done,
              onUndoError: fail,
            });
          }}
        />
      ) : null}
      {unitsOf && loaded ? (
        <UnitsDialog
          open
          roleName={roleName}
          personName={unitsOf.name}
          userId={unitsOf.id}
          units={unitsOf.units}
          unitScoped={loaded.unitScoped}
          onClose={() => setUnitsOf(null)}
          onSave={async (next) => {
            const before = unitsOf.units.map((unit) => unit.id);
            await change({
              apply: heldAt(
                unitsOf.id,
                next.map((unit) => unit.id),
              ),
              undo: heldAt(unitsOf.id, before),
              title: t('permissionAdmin.assign.unitsSaved', {
                role: roleName,
                name: unitsOf.name,
              }),
              undone: t('permissionAdmin.assign.undone'),
              onDone: done,
              onUndoError: fail,
            });
          }}
        />
      ) : null}
    </>
  );
}

/**
 * "Cấp cho nhóm" (mục 5): the four sources that are not people on one row, each saved at once with Hoàn tác: units
 * (a chip with ✕ each, "+ Đơn vị"), every head, every deputy, and every signed-in person, which only a system
 * administrator changes (the switch is off with 🔒 and ⓘ for anyone else). Explanations sit behind ⓘ.
 */
function GroupGrants({
  roleKey,
  roleName,
  loaded,
  everyone,
  everyoneError,
  onRetryEveryone,
  editable,
  busy,
  run,
  latest,
  keep,
  onEveryone,
}: {
  readonly roleKey: string;
  readonly roleName: string;
  readonly loaded: RoleAssignments;
  readonly everyone: EveryoneSource | undefined;
  readonly everyoneError: unknown;
  readonly onRetryEveryone: () => void;
  readonly editable: boolean;
  readonly busy: boolean;
  readonly run: (
    apply: () => Promise<void>,
    undo: () => Promise<void>,
    title: string,
    undone: string,
  ) => Promise<void>;
  readonly latest: () => RoleAssignments;
  readonly keep: (data: RoleAssignments) => void;
  readonly onEveryone: (data: EveryoneSource) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const id = useId();
  const viewerUnrestricted = useCan('unrestricted').can;
  // The short edition keeps one row, of whole rooms. A source already switched on stays, so it can be switched off.
  const short = useFeatureOff('fullEntry');
  const units = useSettingsData<{
    data: { id: string; title: string; path: string }[];
  }>('erp/permissions/units', { active: editable });
  const unitTitles = new Map<string, string>([
    ...loaded.units.map((unit) => [unit.id, unit.title] as const),
    ...(units.data?.data ?? []).map((unit) => [unit.id, unit.path] as const),
  ]);

  /**
   * Units and positions: only the field changed is sent, worked out from the latest answer when the change runs (so
   * Hoàn tác starts from what is stored then), with that answer's revision; a change made since answers 409.
   */
  const holding =
    (edit: (current: RoleAssignments) => HoldingChange) => async () => {
      const current = latest();
      const result = await api.request<{ data: RoleAssignments }>({
        path: `${rolePath(roleKey)}/assignments`,
        method: 'PUT',
        json: {
          ...edit(current),
          ...(current.revision ? { expectedRevision: current.revision } : {}),
        },
      });
      keep(result.data);
    };
  const unitIds = (current: RoleAssignments) =>
    current.units.map((unit) => unit.id);
  const setEveryone = (enabled: boolean) => async () => {
    const result = await api.request<{ data: EveryoneSource }>({
      path: `${rolePath(roleKey)}/everyone`,
      method: 'PUT',
      json: { enabled },
    });
    onEveryone(result.data);
  };
  const addUnit = (unit: { id: string; path: string }) =>
    void run(
      holding((current) => ({
        units: [...new Set([...unitIds(current), unit.id])],
      })),
      holding((current) => ({
        units: unitIds(current).filter((item) => item !== unit.id),
      })),
      t('permissionAdmin.assign.added', { role: roleName, name: unit.path }),
      t('permissionAdmin.assign.addUndone', {
        role: roleName,
        name: unit.path,
      }),
    );
  const removeUnit = (unit: { id: string; title: string }) =>
    void run(
      holding((current) => ({
        units: unitIds(current).filter((item) => item !== unit.id),
      })),
      holding((current) => ({
        units: [...new Set([...unitIds(current), unit.id])],
      })),
      t('permissionAdmin.assign.removed', {
        role: roleName,
        name: unit.title,
      }),
      t('permissionAdmin.assign.removeUndone', {
        role: roleName,
        name: unit.title,
      }),
    );
  const position = (field: 'heads' | 'deputies', checked: boolean) => {
    const label = t(`permissionAdmin.assignees.${field}Short`);
    void run(
      holding(() =>
        field === 'heads' ? { heads: checked } : { deputies: checked },
      ),
      holding(() =>
        field === 'heads' ? { heads: !checked } : { deputies: !checked },
      ),
      t(
        checked
          ? 'permissionAdmin.assign.added'
          : 'permissionAdmin.assign.removed',
        { role: roleName, name: label },
      ),
      t(
        checked
          ? 'permissionAdmin.assign.addUndone'
          : 'permissionAdmin.assign.removeUndone',
        { role: roleName, name: label },
      ),
    );
  };
  const everyoneLocked = everyone ? !everyone.editable : false;

  // One ⓘ beside the title explains the whole row; the three groups are set apart by thin rules (components.md
  // rule 1, owner's review of 2026-11-24: two ⓘ and even gaps made the row read as one run of words). The rules show
  // only while the row is wide enough to hold every group on one line; a wrapped row would end a line on a rule.
  const rule = (
    <span
      aria-hidden='true'
      className='hidden h-5 w-px bg-border @min-[52rem]:block'
    />
  );
  return (
    <section
      aria-labelledby={`${id}-title`}
      className='@container flex flex-wrap items-center gap-x-5 gap-y-2.5 rounded-lg border px-3 py-2'
    >
      <div className='flex items-center gap-1'>
        <h3 id={`${id}-title`} className='text-sm font-medium'>
          {t(
            short
              ? 'shortForms.rolePage.wholeRoom'
              : 'permissionAdmin.recipients.group',
          )}
        </h3>
        {short ? null : (
        <InfoTip label={t('permissionAdmin.recipients.groupInfo')}>
          <span className='flex flex-col gap-1.5'>
            <span>{t('permissionAdmin.assignees.unitsHint')}</span>
            <span>{t('permissionAdmin.recipients.positionsHint')}</span>
            {everyone ? (
              <span>
                {t('permissionAdmin.assignees.everyoneHint', {
                  count: everyone.recipientCount,
                })}
                {everyoneLocked ? (
                  <>
                    {' '}
                    {t(
                      // A system administrator who still cannot change it is looking at a role the system manages.
                      viewerUnrestricted
                        ? 'permissionAdmin.assignees.everyoneProtected'
                        : 'permissionAdmin.assignees.everyoneOnlyAdmin',
                    )}
                  </>
                ) : null}
              </span>
            ) : null}
          </span>
        </InfoTip>
        )}
      </div>
      {rule}
      <div className='flex flex-wrap items-center gap-1.5'>
        {/* With nothing chosen, "+ Đơn vị" names the row by itself. */}
        {!short && (loaded.units.length || !editable) ? (
          <span className='text-sm text-muted-foreground'>
            {t('permissionAdmin.assignees.units')}
          </span>
        ) : null}
        {loaded.units.map((unit) => {
          const title = unitTitles.get(unit.id) ?? unit.title;
          return (
            <ToneChip key={unit.id} tone='blue' icon={Building2}>
              <span className='inline-flex items-center gap-1'>
                {title}
                {unit.active
                  ? null
                  : ` (${t('permissionAdmin.assignees.unitDisabled')})`}
                {editable ? (
                  <button
                    type='button'
                    disabled={busy}
                    aria-label={t('permissionAdmin.assign.remove', {
                      name: title,
                    })}
                    title={t('permissionAdmin.assign.remove', { name: title })}
                    className='-mr-1 inline-flex size-4 items-center justify-center rounded-sm outline-none hover:bg-background/60 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 pointer-coarse:after:absolute pointer-coarse:after:size-11'
                    onClick={() => removeUnit({ id: unit.id, title })}
                  >
                    <X aria-hidden='true' className='size-3' />
                  </button>
                ) : null}
              </span>
            </ToneChip>
          );
        })}
        {editable ? (
          <UnitPicker
            compact
            label={t(
              short
                ? 'shortForms.units.unit'
                : 'permissionAdmin.recipients.addUnit',
            )}
            options={(units.data?.data ?? []).filter(
              (unit) => !loaded.units.some((item) => item.id === unit.id),
            )}
            disabled={busy}
            onPick={addUnit}
          />
        ) : loaded.units.length ? null : (
          <span className='text-sm text-muted-foreground'>
            {t('permissionAdmin.recipients.none')}
          </span>
        )}
      </div>
      {short ? null : rule}
      <div className='flex flex-wrap items-center gap-x-5 gap-y-2'>
        {(['heads', 'deputies'] as const)
          .filter((field) => !short || loaded[field])
          .map((field) => (
          <div key={field} className='flex items-center gap-2'>
            <Label htmlFor={`${id}-${field}`} className='font-normal'>
              {t(`permissionAdmin.recipients.${field}`)}
            </Label>
            <Switch
              id={`${id}-${field}`}
              checked={loaded[field]}
              disabled={!editable || busy}
              onCheckedChange={(checked) => position(field, checked)}
            />
          </div>
        ))}
      </div>
      {short ? null : rule}
      {short && !everyone?.enabled ? null : (
      <div className='flex items-center gap-2'>
        <Label
          htmlFor={`${id}-everyone`}
          className='font-normal data-[locked=true]:text-muted-foreground'
          data-locked={everyoneLocked || undefined}
        >
          {t('permissionAdmin.assignees.everyoneTitle')}
        </Label>
        {everyoneError ? (
          <Button variant='link' size='sm' onClick={onRetryEveryone}>
            {t('settings.retry')}
          </Button>
        ) : (
          <Switch
            id={`${id}-everyone`}
            checked={Boolean(everyone?.enabled)}
            disabled={!everyone || everyoneLocked || busy}
            onCheckedChange={(checked) =>
              void run(
                setEveryone(checked),
                setEveryone(!checked),
                t(
                  checked
                    ? 'permissionAdmin.assign.everyoneOn'
                    : 'permissionAdmin.assign.everyoneOff',
                  { role: roleName },
                ),
                t('permissionAdmin.assign.undone'),
              )
            }
          />
        )}
        {everyoneLocked ? (
          <Lock aria-hidden='true' className='size-3.5 text-muted-foreground' />
        ) : null}
      </div>
      )}
    </section>
  );
}

/** "Thêm người nhận": with its words when there is room, else "+" named by its aria-label and a tooltip. */
function AddButton({
  iconOnly,
  label,
  disabled,
  onClick,
}: {
  readonly iconOnly: boolean;
  readonly label: string;
  readonly disabled: boolean;
  readonly onClick: () => void;
}): ReactElement {
  if (!iconOnly)
    return (
      <Button disabled={disabled} onClick={onClick}>
        <Plus />
        {label}
      </Button>
    );
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              size='icon'
              aria-label={label}
              disabled={disabled}
              onClick={onClick}
            />
          }
        >
          <Plus />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
