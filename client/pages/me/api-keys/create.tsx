import {
  ApiClientError,
  useApiClient,
  useClientApplication,
} from '@nocobase/app-client';
import {
  authorizationSettingsToken,
  loadKeyPermissionEditor,
} from '@nocobase/app-plugin-authorization/client/settings';
import type {
  KeyPermissionCeiling,
  KeyPermissionCeilingAction,
} from '@nocobase/app-plugin-authorization/client/settings';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, KeyRound } from 'lucide-react';
import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactElement,
} from 'react';
import { useNavigate, useOutletContext } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { ConfirmDialog, TileLead } from '#components/overlay';
import { PageContainer } from '#components/page-container';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { Skeleton } from '#components/ui/skeleton';
import { Textarea } from '#components/ui/textarea';

import { MODULE_MAP } from '../../../lib/module-map.js';
import { apiBase } from '../../../lib/brand-theme.js';
import { useFigure } from '../use-figure.js';
import {
  defaultExpiry,
  endsOn,
  expiryChoices,
  summarize,
  trialCommand,
  viewableTypes,
  viewGrants,
  type AccessModule,
} from './create-model.js';
import { declareKeyObjects, onlyShown, shownResources } from './key-objects.js';
import { SecretPanel } from './secret-panel.js';
import type { CreatedKey, PermissionGrant } from './shared.js';

/**
 * Personal settings › API key › Khoá mới (docs/design/vong-2-ca-nhan.md). It replaces the plugin's create page at the
 * same route (`API_KEY_ROUTES.personalCreate`) and posts to the same `/api/apiKeys`. The permission table is the
 * authorization plugin's own `KeyPermissionEditor`, which the plugin page also uses. What a person does here: name the
 * key, choose what it may do (nothing to start with; one click gives everything but the risky actions, or only reading), choose how long it
 * lasts, then copy the key once.
 */

const Editor = lazy(() =>
  loadKeyPermissionEditor().then((module) => ({
    default: module.KeyPermissionEditor,
  })),
);

export interface Template {
  readonly id: string;
  readonly expiresInDays: number | null;
  readonly permissions: { readonly grants: readonly PermissionGrant[] };
}
export type GrantableAction = KeyPermissionCeilingAction & {
  /** A composite action keeps the records the person holds now, so the key does not widen with their roles later. */
  readonly policy?: unknown;
};
export interface Grantable extends Omit<KeyPermissionCeiling, 'grants'> {
  readonly mayCreate: boolean;
  readonly allowSameAsMe: boolean;
  readonly maxScopedKeyDays: number | null;
  readonly defaultExpiresInDays: number;
  readonly templates: readonly Template[];
  readonly grants: readonly {
    readonly resource: { readonly type: string; readonly id: string };
    readonly actions: readonly GrantableAction[];
  }[];
}

const NEVER = 'never';

/** Everything the person holds, without the actions only a person may do or the server calls high risk. */
function everything(grantable: Grantable): PermissionGrant[] {
  return grantable.grants.flatMap((grant) => {
    const actions = grant.actions
      .filter((action) => action.humanOnly === null && action.risk !== 'high')
      .map((action) =>
        action.policy
          ? { action: action.action, policy: action.policy }
          : { action: action.action },
      );
    return actions.length
      ? [{ resource: grant.resource, actions } as PermissionGrant]
      : [];
  });
}

export default function PersonalKeyCreatePage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const app = useClientApplication();
  const navigate = useNavigate();
  const outlet = useOutletContext<{ reload?: () => void } | null>();
  const [grantable, setGrantable] = useState<Grantable>();
  const [failed, setFailed] = useState(false);
  const [created, setCreated] = useState<CreatedKey>();
  // The modules the person holds, for "Chỉ xem". `undefined` while it loads, `null` when it cannot be read.
  const access = useFigure<{
    modules: readonly AccessModule[];
    keys: { resources: number };
  }>('me/access');

  useEffect(() => {
    let active = true;
    api.request<{ data: Grantable }>({ path: 'apiKeys/grantable' }).then(
      (result) => {
        if (active) setGrantable(result.data);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [api]);

  const shown = useMemo(
    () =>
      access.data
        ? shownResources(
            access.data.modules,
            app.container
              .resolve(authorizationSettingsToken)
              .pageCatalog(app.runtime.routes),
          )
        : undefined,
    [access.data, app],
  );

  const back = (): void => {
    outlet?.reload?.();
    void navigate('..', { relative: 'path' });
  };

  return (
    <PageContainer>
      <h1 className='sr-only'>
        {created
          ? t('personal.apiKeys.createdTitle')
          : t('personal.apiKeys.newTitle')}
      </h1>
      {failed ? (
        <EmptyState
          icon={KeyRound}
          tone='slate'
          title={t('personal.apiKeys.loadFailed')}
        />
      ) : !grantable ? (
        <Loading />
      ) : created ? (
        <Created created={created} onDone={back} />
      ) : !grantable.mayCreate ? (
        <EmptyState
          icon={KeyRound}
          tone='slate'
          title={t('personal.apiKeys.cannotCreateTitle')}
        />
      ) : (
        <CreateForm
          grantable={grantable}
          modules={
            access.data === undefined ? undefined : (access.data?.modules ?? [])
          }
          held={access.data?.keys.resources}
          shown={shown}
          onCreated={setCreated}
          onCancel={() => void navigate('..', { relative: 'path' })}
        />
      )}
    </PageContainer>
  );
}

function Created({
  created,
  onDone,
}: {
  readonly created: CreatedKey;
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section className='flex flex-col gap-3 rounded-lg border bg-card p-3'>
      <div className='flex items-center gap-3'>
        <IconTile icon={Check} tone='green' size={40} />
        <div className='flex min-w-0 flex-col'>
          <h2 className='text-sm font-semibold break-words'>
            {created.key.name}
          </h2>
          <span className='text-sm text-tone-amber-foreground'>
            {t('personal.apiKeys.onceOnly')}
          </span>
        </div>
      </div>
      <SecretPanel secret={created.secret} />
      <div className='flex justify-end'>
        <Button className='pointer-coarse:min-h-11' onClick={onDone}>
          {t('personal.apiKeys.done')}
        </Button>
      </div>
    </section>
  );
}

type Mode = 'view' | 'custom' | 'sameAsMe';

export function CreateForm({
  grantable,
  modules,
  held,
  shown: onTable,
  onCreated,
  onCancel,
}: {
  readonly grantable: Grantable;
  /** The person's modules (`me/access`); `undefined` while they load. */
  readonly modules: readonly AccessModule[] | undefined;
  /** How many things a key of theirs may reach, the switched-off parts left out. */
  readonly held?: number;
  /** What the permission table shows, as `type:id` (`shownResources`). */
  readonly shown?: ReadonlySet<string>;
  readonly onCreated: (created: CreatedKey) => void;
  readonly onCancel: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const formId = useId();
  const max = grantable.maxScopedKeyDays;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  // A new key starts at "Chỉ xem": the read-only template, on the modules the person ticks (ca-nhan-v4, 04-tao-khoa).
  const [mode, setMode] = useState<Mode>('view');
  const [expiry, setExpiry] = useState<number | typeof NEVER>(() =>
    defaultExpiry(max, grantable.defaultExpiresInDays),
  );
  const [chosen, setChosen] = useState<ReadonlySet<string> | undefined>();
  const [grants, setGrants] = useState<readonly PermissionGrant[]>([]);
  const [risky, setRisky] = useState<ReadonlySet<string>>(() => new Set());
  const [confirming, setConfirming] = useState<Template>();
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  // The business objects the permission table lists, set before it is drawn.
  if (modules)
    declareKeyObjects(modules, (subsystem) =>
      t(`docs.subsystems.${subsystem}`, { defaultValue: subsystem }),
    );

  // Modules that hold at least one type a key may look at; the first is ticked until the person chooses.
  const offered = useMemo(
    () =>
      (modules ?? []).filter(
        (module) => viewableTypes(module, grantable.grants).length > 0,
      ),
    [modules, grantable.grants],
  );
  const ticked = useMemo(
    () => chosen ?? new Set(offered.slice(0, 1).map((m) => m.subsystem)),
    [chosen, offered],
  );
  const lookGrants = useMemo(
    () => viewGrants(offered, ticked, grantable.grants),
    [offered, ticked, grantable.grants],
  );

  const scoped = mode !== 'sameAsMe';
  const effective = mode === 'view' ? lookGrants : grants;
  const neverAllowed = !scoped || max === null;
  const choices = expiryChoices(max, neverAllowed);
  // A choice no longer offered, such as Never after switching to Custom, falls back to the longest one allowed.
  const picked = expiry === NEVER ? null : expiry;
  const stillOffered = choices.some(
    (choice) => choice.days === picked && !choice.disabled,
  );
  const shown: number | typeof NEVER = stillOffered
    ? expiry
    : defaultExpiry(max, grantable.defaultExpiresInDays);
  const readOnly = grantable.templates.find((item) => item.id === 'read-only');

  /** A template's high-risk actions by the server's marks and the table's: applying one asks first. */
  const riskyIn = (template: Template): number =>
    template.permissions.grants.reduce((total, grant) => {
      const offeredEntry = grantable.grants.find(
        (entry) =>
          entry.resource.type === grant.resource.type &&
          entry.resource.id === grant.resource.id,
      );
      return (
        total +
        grant.actions.filter(
          ({ action }) =>
            risky.has(
              `${grant.resource.type}:${grant.resource.id}/${action}`,
            ) ||
            offeredEntry?.actions.some(
              (entry) => entry.action === action && entry.risk === 'high',
            ),
        ).length
      );
    }, 0);
  const applyTemplate = (template: Template): void => {
    setGrants(onlyShown(template.permissions.grants, onTable));
    if (template.expiresInDays !== null)
      setExpiry(
        max === null
          ? template.expiresInDays
          : Math.min(template.expiresInDays, max),
      );
  };

  /** Everything the person may give, without the actions marked risky. */
  const everythingSafe = (): PermissionGrant[] =>
    onlyShown(everything(grantable), onTable).flatMap((grant) => {
      const actions = grant.actions.filter(
        (item) =>
          !risky.has(
            `${grant.resource.type}:${grant.resource.id}/${item.action}`,
          ),
      );
      return actions.length ? [{ ...grant, actions }] : [];
    });

  const changeMode = (next: Mode): void => {
    // Picking by hand starts from what "Chỉ xem" had chosen, so nothing the person ticked is lost.
    if (next === 'custom' && mode === 'view') setGrants(lookGrants);
    setMode(next);
    setError(undefined);
  };

  const submit = async (): Promise<void> => {
    setError(undefined);
    if (!name.trim()) {
      setError(t('personal.apiKeys.nameRequired'));
      return;
    }
    if (scoped && !effective.length) {
      setError(t('personal.apiKeys.nothingSelected'));
      return;
    }
    setSubmitting(true);
    try {
      const result = await api.request<{ data: CreatedKey }>({
        path: 'apiKeys',
        method: 'POST',
        json: {
          name: name.trim(),
          description: description.trim() || null,
          expiresInDays: shown === NEVER ? null : shown,
          permissions: scoped ? { grants: effective } : null,
        },
      });
      onCreated(result.data);
    } catch (failure) {
      const reason =
        failure instanceof ApiClientError ? failure.reason : undefined;
      setError(
        reason === 'INVALID_NAME'
          ? t('personal.apiKeys.nameRequired')
          : t('personal.apiKeys.createFailed'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const modeOptions: { value: Mode; label: string }[] = [
    { value: 'view', label: t('personal.me.apiKeys.create.modeView') },
    { value: 'custom', label: t('personal.apiKeys.pick') },
    ...(grantable.allowSameAsMe
      ? [{ value: 'sameAsMe' as const, label: t('personal.apiKeys.sameAsMe') }]
      : []),
  ];

  return (
    <form
      noValidate
      className='flex flex-col gap-3'
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className='grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]'>
        <div className='flex min-w-0 flex-col gap-3'>
          <section className='grid gap-3 rounded-lg border bg-card p-3'>
            <div className='flex flex-col gap-1.5'>
              <Label
                htmlFor={`${formId}-name`}
                className='text-[13px] leading-5'
              >
                {t('personal.apiKeys.name')}
              </Label>
              <Input
                id={`${formId}-name`}
                value={name}
                maxLength={100}
                placeholder={t('personal.apiKeys.namePlaceholder')}
                aria-invalid={error && !name.trim() ? true : undefined}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className='flex flex-col gap-1.5'>
              <Label
                htmlFor={`${formId}-note`}
                className='text-[13px] leading-5'
              >
                {t('personal.apiKeys.note')}
              </Label>
              <Textarea
                id={`${formId}-note`}
                value={description}
                maxLength={500}
                rows={2}
                placeholder={t('personal.apiKeys.notePlaceholder')}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
          </section>

          <section className='flex flex-col gap-3 rounded-lg border bg-card p-3'>
            <div className='flex flex-col gap-1.5'>
              <h2 className='text-[13px] leading-5 font-medium'>
                {t('personal.apiKeys.canDo')}
              </h2>
              <SegmentedButtons
                ariaLabel={t('personal.apiKeys.canDo')}
                value={mode}
                onChange={changeMode}
                options={modeOptions}
              />
            </div>
            {mode === 'view' ? (
              modules === undefined ? (
                <Skeleton className='h-16 w-full' />
              ) : offered.length === 0 ? (
                <p className='text-sm text-muted-foreground'>
                  {t('personal.me.apiKeys.create.noModules')}
                </p>
              ) : (
                <div
                  role='group'
                  aria-label={t('personal.me.apiKeys.create.modules')}
                  className='grid gap-2 sm:grid-cols-2'
                >
                  {offered.map((module) => (
                    <ModuleCard
                      key={module.subsystem}
                      module={module}
                      count={viewableTypes(module, grantable.grants).length}
                      checked={ticked.has(module.subsystem)}
                      onChange={(on) => {
                        const next = new Set(ticked);
                        if (on) next.add(module.subsystem);
                        else next.delete(module.subsystem);
                        setChosen(next);
                      }}
                    />
                  ))}
                </div>
              )
            ) : mode === 'custom' ? (
              modules === undefined ? (
                <Skeleton className='h-64 w-full' />
              ) : (
                <Suspense fallback={<Skeleton className='h-64 w-full' />}>
                  <Editor
                    catalogPath='erp/permissions/grantableOptions'
                    value={grants}
                    onChange={(next) => {
                      setGrants(next);
                    }}
                    ceiling={grantable}
                    onRisky={(actions) => {
                      const next = new Set(
                        actions.map(
                          (entry) =>
                            `${entry.resource.type}:${entry.resource.id}/${entry.action}`,
                        ),
                      );
                      setRisky(next);
                    }}
                    header={
                      <div className='flex flex-wrap items-center gap-2'>
                        <Button
                          type='button'
                          variant='outline'
                          className='pointer-coarse:min-h-11'
                          onClick={() => {
                            setGrants(everythingSafe());
                          }}
                        >
                          {t('personal.apiKeys.everything')}
                        </Button>
                        {readOnly ? (
                          <Button
                            type='button'
                            variant='outline'
                            className='pointer-coarse:min-h-11'
                            onClick={() =>
                              riskyIn(readOnly)
                                ? setConfirming(readOnly)
                                : applyTemplate(readOnly)
                            }
                          >
                            {t('personal.apiKeys.readOnly')}
                          </Button>
                        ) : null}
                        <Button
                          type='button'
                          variant='outline'
                          className='pointer-coarse:min-h-11'
                          onClick={() => setGrants([])}
                        >
                          {t('personal.apiKeys.clear')}
                        </Button>
                        <span className='ml-auto text-xs text-muted-foreground'>
                          {t('personal.apiKeys.selected', {
                            count: grants.reduce(
                              (total, grant) => total + grant.actions.length,
                              0,
                            ),
                          })}
                        </span>
                      </div>
                    }
                  />
                </Suspense>
              )
            ) : (
              <p className='rounded-lg bg-tone-amber-surface px-3 py-2 text-sm text-tone-amber-foreground'>
                {t('personal.apiKeys.sameAsMeWarning')}
              </p>
            )}
          </section>

          <section className='flex flex-col gap-1.5 rounded-lg border bg-card p-3'>
            <h2 className='text-[13px] leading-5 font-medium'>
              {t('personal.apiKeys.expiry')}
            </h2>
            <SegmentedButtons
              ariaLabel={t('personal.apiKeys.expiry')}
              value={String(shown === NEVER ? NEVER : shown)}
              onChange={(next) =>
                setExpiry(next === NEVER ? NEVER : Number(next))
              }
              options={choices.map((choice) => ({
                value: choice.days === null ? NEVER : String(choice.days),
                label:
                  choice.days === null
                    ? t('personal.apiKeys.neverExpires')
                    : t('personal.apiKeys.days', { count: choice.days }),
                disabled: choice.disabled,
              }))}
            />
            <p className='text-xs text-muted-foreground'>
              {max === null
                ? t('personal.me.apiKeys.create.noLimit')
                : t('personal.me.apiKeys.create.limit', { count: max })}
            </p>
          </section>
        </div>

        <Outcome
          mode={mode}
          grants={effective}
          held={held ?? grantable.grants.length}
          modules={offered}
          ticked={ticked}
          days={shown === NEVER ? null : shown}
          language={i18n.language}
        />
      </div>

      <div className='sticky bottom-3 z-10 flex flex-wrap items-center justify-end gap-2 rounded-lg border bg-card px-3 py-2'>
        {error ? (
          <p role='alert' className='mr-auto text-sm text-destructive'>
            {error}
          </p>
        ) : null}
        <Button
          type='button'
          variant='outline'
          className='pointer-coarse:min-h-11'
          onClick={onCancel}
        >
          {t('settings.cancel')}
        </Button>
        <Button
          type='submit'
          disabled={submitting}
          className='pointer-coarse:min-h-11'
        >
          {submitting
            ? t('personal.apiKeys.creating')
            : t('personal.apiKeys.create')}
        </Button>
      </div>

      <ConfirmDialog
        open={confirming !== undefined}
        onClose={() => setConfirming(undefined)}
        title={t('personal.apiKeys.riskyTitle')}
        description={t('personal.apiKeys.riskyText')}
        confirmLabel={t('personal.apiKeys.riskyApply')}
        lead={<TileLead icon={KeyRound} tone='amber' />}
        onConfirm={() => {
          if (confirming) applyTemplate(confirming);
          setConfirming(undefined);
        }}
      />
    </form>
  );
}

function ModuleCard({
  module,
  count,
  checked,
  onChange,
}: {
  readonly module: AccessModule;
  readonly count: number;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const definition = MODULE_MAP.find((entry) => entry.key === module.subsystem);
  const title = t(`docs.subsystems.${module.subsystem}`, {
    defaultValue: module.subsystem,
  });
  return (
    <label
      data-slot='module-card'
      className={`flex cursor-pointer items-center gap-3 rounded-lg border p-2.5 pointer-coarse:min-h-11 ${checked ? 'border-primary bg-primary/10' : 'bg-card hover:bg-hover'}`}
    >
      <Checkbox
        checked={checked}
        onCheckedChange={(next) => onChange(next === true)}
        aria-label={title}
      />
      <IconTile
        icon={definition?.icon ?? KeyRound}
        tone={definition?.tone ?? 'slate'}
        size={32}
      />
      <span className='flex min-w-0 flex-col'>
        <b className='truncate text-sm font-semibold'>{title}</b>
        <span className='text-xs text-muted-foreground'>
          {t('personal.me.apiKeys.create.types', { count })}
        </span>
      </span>
    </label>
  );
}

/**
 * The right column: what the key made now would do, from the choices on the left, drawn again on every change.
 * It states only what the choices decide (counts of objects by kind of action, the end date, the command); it never
 * lists a thing the server did not say.
 */
function Outcome({
  mode,
  grants,
  held,
  modules,
  ticked,
  days,
  language,
}: {
  readonly mode: Mode;
  readonly grants: readonly PermissionGrant[];
  readonly held: number;
  readonly modules: readonly AccessModule[];
  readonly ticked: ReadonlySet<string>;
  readonly days: number | null;
  readonly language: string;
}): ReactElement {
  const { t } = useTranslation();
  const summary = summarize(grants, held);
  const end = endsOn(days);
  const can: string[] = [];
  const cannot: string[] = [];
  if (mode === 'sameAsMe') {
    can.push(t('personal.me.apiKeys.create.canSame'));
    cannot.push(t('personal.me.apiKeys.create.cannotSame'));
  } else {
    const names = modules
      .filter((module) => ticked.has(module.subsystem))
      .map((module) =>
        t(`docs.subsystems.${module.subsystem}`, {
          defaultValue: module.subsystem,
        }),
      );
    if (mode === 'view' && names.length > 0 && summary.objects.view > 0)
      can.push(
        t('personal.me.apiKeys.create.canViewIn', {
          count: summary.objects.view,
          modules: names.join(', '),
        }),
      );
    else if (summary.objects.view > 0)
      can.push(
        t('personal.me.apiKeys.create.canView', {
          count: summary.objects.view,
        }),
      );
    if (summary.objects.write > 0)
      can.push(
        t('personal.me.apiKeys.create.canWrite', {
          count: summary.objects.write,
        }),
      );
    if (summary.objects.delete > 0)
      can.push(
        t('personal.me.apiKeys.create.canDelete', {
          count: summary.objects.delete,
        }),
      );
    if (summary.objects.other > 0)
      can.push(
        t('personal.me.apiKeys.create.canOther', {
          count: summary.objects.other,
        }),
      );
    if (summary.total === 0)
      can.push(t('personal.me.apiKeys.create.canNothing'));
    if (summary.total > 0 && summary.objects.write === 0)
      cannot.push(t('personal.me.apiKeys.create.cannotWrite'));
    if (summary.total > 0 && summary.objects.delete === 0)
      cannot.push(t('personal.me.apiKeys.create.cannotDelete'));
    if (summary.total < held)
      cannot.push(
        t('personal.me.apiKeys.create.cannotRest', {
          count: held - summary.total,
        }),
      );
  }
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  return (
    <aside
      aria-label={t('personal.me.apiKeys.create.outcome')}
      data-slot='key-outcome'
      className='flex flex-col gap-2 rounded-lg bg-muted p-3 text-sm lg:sticky lg:top-3'
    >
      <h3 className='text-[13px] font-semibold'>
        {t('personal.me.apiKeys.create.canTitle')}
      </h3>
      <ul className='ml-4 flex list-disc flex-col gap-1'>
        {can.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <h3 className='text-[13px] font-semibold'>
        {t('personal.me.apiKeys.create.cannotTitle')}
      </h3>
      <ul className='ml-4 flex list-disc flex-col gap-1'>
        {cannot.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p>
        {end ? (
          <>
            {t('personal.me.apiKeys.create.endsOn')}{' '}
            <b data-testid='key-ends'>
              {new Intl.DateTimeFormat(language, {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              }).format(end)}
            </b>
          </>
        ) : (
          <b data-testid='key-ends'>{t('personal.apiKeys.never')}</b>
        )}
      </p>
      <h3 className='text-[13px] font-semibold'>
        {t('personal.me.apiKeys.create.trial')}
      </h3>
      <pre
        data-testid='key-command'
        className='overflow-x-auto rounded-md border bg-card p-2 font-mono text-xs whitespace-pre'
      >
        {trialCommand(origin, apiBase())}
      </pre>
    </aside>
  );
}
