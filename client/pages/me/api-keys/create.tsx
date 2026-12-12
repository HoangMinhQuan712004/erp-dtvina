import { ApiClientError, useApiClient } from '@nocobase/app-client';
import { loadKeyPermissionEditor } from '@nocobase/app-plugin-authorization/client/settings';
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
  useState,
  type ReactElement,
} from 'react';
import { useNavigate, useOutletContext } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { ConfirmDialog, TileLead } from '#components/overlay';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Skeleton } from '#components/ui/skeleton';
import { Textarea } from '#components/ui/textarea';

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

interface Template {
  readonly id: string;
  readonly expiresInDays: number | null;
  readonly permissions: { readonly grants: readonly PermissionGrant[] };
}
type GrantableAction = KeyPermissionCeilingAction & {
  /** A composite action keeps the records the person holds now, so the key does not widen with their roles later. */
  readonly policy?: unknown;
};
interface Grantable extends Omit<KeyPermissionCeiling, 'grants'> {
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

const EXPIRY_DAYS = [30, 90, 180, 365];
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
  const navigate = useNavigate();
  const outlet = useOutletContext<{ reload?: () => void } | null>();
  const [grantable, setGrantable] = useState<Grantable>();
  const [failed, setFailed] = useState(false);
  const [created, setCreated] = useState<CreatedKey>();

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

  const back = (): void => {
    outlet?.reload?.();
    void navigate('..', { relative: 'path' });
  };

  return (
    <PageContainer className='max-w-4xl'>
      <PageHeader
        title={
          created
            ? t('personal.apiKeys.createdTitle')
            : t('personal.apiKeys.newTitle')
        }
      />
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
    <section className='flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-6'>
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

function CreateForm({
  grantable,
  onCreated,
  onCancel,
}: {
  readonly grantable: Grantable;
  readonly onCreated: (created: CreatedKey) => void;
  readonly onCancel: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const formId = useId();
  const max = grantable.maxScopedKeyDays;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<'custom' | 'sameAsMe'>('custom');
  const [expiry, setExpiry] = useState<number | typeof NEVER>(
    grantable.defaultExpiresInDays,
  );
  // A new key starts with nothing: the person opens each right themselves ("Chọn tất cả" and "Chỉ xem" are one click).
  const [grants, setGrants] = useState<readonly PermissionGrant[]>([]);
  const [risky, setRisky] = useState<ReadonlySet<string>>(() => new Set());
  const [confirming, setConfirming] = useState<Template>();
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  const scoped = mode === 'custom';
  const choices = EXPIRY_DAYS.filter((days) => max === null || days <= max);
  const neverAllowed = !scoped || max === null;
  // A choice no longer offered, such as Never after switching to Custom, falls back to the default.
  const shown =
    expiry === NEVER && !neverAllowed ? grantable.defaultExpiresInDays : expiry;
  const readOnly = grantable.templates.find((item) => item.id === 'read-only');

  /** A template's high-risk actions by the server's marks and the table's: applying one asks first. */
  const riskyIn = (template: Template): number =>
    template.permissions.grants.reduce((total, grant) => {
      const offered = grantable.grants.find(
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
            offered?.actions.some(
              (entry) => entry.action === action && entry.risk === 'high',
            ),
        ).length
      );
    }, 0);
  const applyTemplate = (template: Template): void => {
    setGrants(template.permissions.grants);
    if (template.expiresInDays !== null)
      setExpiry(
        max === null
          ? template.expiresInDays
          : Math.min(template.expiresInDays, max),
      );
  };

  /** Everything the person may give, without the actions marked risky. */
  const everythingSafe = (): PermissionGrant[] =>
    everything(grantable).flatMap((grant) => {
      const actions = grant.actions.filter(
        (item) =>
          !risky.has(
            `${grant.resource.type}:${grant.resource.id}/${item.action}`,
          ),
      );
      return actions.length ? [{ ...grant, actions }] : [];
    });

  const submit = async (): Promise<void> => {
    setError(undefined);
    if (!name.trim()) {
      setError(t('personal.apiKeys.nameRequired'));
      return;
    }
    if (scoped && !grants.length) {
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
          permissions: scoped ? { grants } : null,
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

  return (
    <form
      noValidate
      className='flex flex-col gap-4'
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <section className='grid gap-4 rounded-lg border bg-card p-4 sm:p-6 md:grid-cols-2'>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor={`${formId}-name`} className='text-[13px] leading-5'>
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
          <Label htmlFor={`${formId}-expiry`} className='text-[13px] leading-5'>
            {t('personal.apiKeys.expiry')}
          </Label>
          <Select
            items={[
              ...choices.map((days) => ({
                value: String(days),
                label: t('personal.apiKeys.days', { count: days }),
              })),
              ...(neverAllowed
                ? [{ value: NEVER, label: t('personal.apiKeys.neverExpires') }]
                : []),
            ]}
            value={String(shown)}
            onValueChange={(next) => {
              if (next) setExpiry(next === NEVER ? NEVER : Number(next));
            }}
          >
            <SelectTrigger id={`${formId}-expiry`} className='w-full'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {choices.map((days) => (
                  <SelectItem key={days} value={String(days)}>
                    {t('personal.apiKeys.days', { count: days })}
                  </SelectItem>
                ))}
                {neverAllowed ? (
                  <SelectItem value={NEVER}>
                    {t('personal.apiKeys.neverExpires')}
                  </SelectItem>
                ) : null}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <div className='flex flex-col gap-1.5 md:col-span-2'>
          <Label htmlFor={`${formId}-note`} className='text-[13px] leading-5'>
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

      <section className='flex flex-col gap-3 rounded-lg border bg-card p-4 sm:p-6'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <h2 className='text-sm font-semibold'>
            {t('personal.apiKeys.canDo')}
          </h2>
          {grantable.allowSameAsMe ? (
            <SegmentedButtons
              ariaLabel={t('personal.apiKeys.canDo')}
              value={mode}
              onChange={setMode}
              options={[
                { value: 'custom', label: t('personal.apiKeys.pick') },
                { value: 'sameAsMe', label: t('personal.apiKeys.sameAsMe') },
              ]}
            />
          ) : null}
        </div>
        {scoped ? (
          <Suspense fallback={<Skeleton className='h-64 w-full' />}>
            <Editor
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
        ) : (
          <p className='rounded-lg bg-tone-amber-surface px-3 py-2 text-sm text-tone-amber-foreground'>
            {t('personal.apiKeys.sameAsMeWarning')}
          </p>
        )}
      </section>

      <div className='sticky bottom-3 z-10 flex flex-wrap items-center justify-end gap-2 rounded-lg border bg-card px-4 py-2.5'>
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
