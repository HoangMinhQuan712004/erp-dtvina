import { useCan } from '@nocobase/app-plugin-authorization/client';
import { loadKeyPermissionEditor } from '@nocobase/app-plugin-authorization/client/settings';
import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { KeyRound, RefreshCw, Trash2 } from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
  type ReactElement,
} from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { ConfirmDialog, TileLead } from '#components/overlay';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { cn } from 'cn';

import { daysUntil } from '../../settings/technical/format.js';
import { useFigure } from '../use-figure.js';
import type { AccessModule } from './create-model.js';
import { declareKeyObjects } from './key-objects.js';
import { RotatedDialog } from './rotated-dialog.js';
import {
  countPermissions,
  keyState,
  lastUsedText,
  useKeysApi,
  type CreatedKey,
  type PersonalKey,
  STATUS_TONE,
  useKeyUsage,
} from './shared.js';

/**
 * Personal settings › API key › one key (docs/design/vong-2-ca-nhan.md). It replaces the plugin's detail page at the same
 * route (`API_KEY_ROUTES.personalDetail`). A personal key's permissions never change, so the page only reads them: what
 * the key is, what it may do (the authorization plugin's read-only `KeyPermissionEditor`; permissions its owner has
 * lost show struck through), and replace or revoke.
 */

const Editor = lazy(() =>
  loadKeyPermissionEditor().then((module) => ({
    default: module.KeyPermissionEditor,
  })),
);

export default function PersonalKeyDetailPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const { keyId = '' } = useParams();
  const api = useKeysApi();
  const toaster = useToaster();
  const navigate = useNavigate();
  const outlet = useOutletContext<{ reload?: () => void } | null>();
  const { can: mayCheck } = useCan('unrestricted');
  const [key, setKey] = useState<PersonalKey>();
  const [mayRotate, setMayRotate] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [revoking, setRevoking] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [rotated, setRotated] = useState<CreatedKey>();
  const [busy, setBusy] = useState(false);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const calls = useKeyUsage([keyId], revision)?.[keyId]?.total;
  // The business objects of the permission table, the same as the new-key page lists.
  const access = useFigure<{ modules: readonly AccessModule[] }>('me/access');

  useEffect(() => {
    let active = true;
    Promise.all([api.get(keyId), api.list()]).then(
      ([detail, list]) => {
        if (!active) return;
        setKey(detail);
        setMayRotate(list.meta.mayCreate);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [api, keyId, revision]);

  if (failed)
    return (
      <PageContainer>
        <PageHeader title={t('personal.apiKeys.title')} />
        <EmptyState
          icon={KeyRound}
          tone='slate'
          title={t('personal.apiKeys.notFound')}
          action={
            <Button
              variant='outline'
              nativeButton={false}
              render={<Link to='..' relative='path' />}
            >
              {t('personal.apiKeys.backToList')}
            </Button>
          }
        />
      </PageContainer>
    );
  if (!key || access.data === undefined) return <Loading />;
  declareKeyObjects(
    access.data?.modules ?? [],
    (subsystem) =>
      t(`docs.subsystems.${subsystem}`, { defaultValue: subsystem }),
    [...(key.permissions?.grants ?? []), ...(key.lapsed ?? [])],
  );

  const state = keyState(key);
  const left = daysUntil(key.expiresAt);
  const counts = key.permissions ? countPermissions(key.permissions) : null;
  const lapsedCount = (key.lapsed ?? []).reduce(
    (total, grant) => total + grant.actions.length,
    0,
  );

  const confirmRevoke = async (): Promise<void> => {
    setBusy(true);
    try {
      await api.revoke(keyId);
      toaster.show({ type: 'success', title: t('personal.apiKeys.revoked') });
      outlet?.reload?.();
      void navigate('..', { relative: 'path' });
    } catch {
      toaster.show({ type: 'error', title: t('personal.apiKeys.failed') });
      setBusy(false);
    }
  };
  const confirmRotate = async (): Promise<void> => {
    setBusy(true);
    try {
      setRotated(await api.rotate(keyId));
      setRotating(false);
      reload();
      outlet?.reload?.();
    } catch {
      toaster.show({ type: 'error', title: t('personal.apiKeys.failed') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title={key.name ?? ''}
        description={key.description ?? undefined}
        actions={
          <div className='flex flex-wrap gap-2'>
            {mayCheck ? (
              <Button
                variant='outline'
                nativeButton={false}
                className='pointer-coarse:min-h-11'
                render={
                  <Link
                    to={`/settings/permission-check?as=personalKey&subject=${encodeURIComponent(key.id)}`}
                  />
                }
              >
                {t('personal.apiKeys.check')}
              </Button>
            ) : null}
            {mayRotate ? (
              <Button
                variant='outline'
                className='pointer-coarse:min-h-11'
                onClick={() => setRotating(true)}
              >
                {t('personal.apiKeys.rotate')}
              </Button>
            ) : null}
            <Button
              variant='outline'
              className='text-destructive pointer-coarse:min-h-11'
              onClick={() => setRevoking(true)}
            >
              {t('personal.apiKeys.revoke')}
            </Button>
          </div>
        }
      />
      <section className='flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border bg-card px-3 py-2'>
        <IconTile
          icon={KeyRound}
          tone={
            state === 'expired' ? 'rose' : state === 'ok' ? 'blue' : 'amber'
          }
          size={32}
        />
        <Fact label={t('personal.apiKeys.columns.status')}>
          <StatusBadge tone={STATUS_TONE[state]} dot={false}>
            {t(`personal.apiKeys.status.${state}`)}
          </StatusBadge>
        </Fact>
        <Fact label={t('personal.apiKeys.keyStart')}>
          <code className='font-mono text-sm'>{key.start ?? ''}...</code>
        </Fact>
        <Fact label={t('personal.apiKeys.expiry')}>
          <span
            className={cn(
              'text-sm',
              state === 'expired' && 'font-semibold text-tone-rose-foreground',
              state === 'expiresSoon' &&
                'font-semibold text-tone-amber-foreground',
            )}
          >
            {left === undefined
              ? t('personal.apiKeys.never')
              : state === 'expired'
                ? t('personal.apiKeys.expired')
                : t('personal.apiKeys.daysLeft', { count: left })}
          </span>
        </Fact>
        <Fact label={t('personal.apiKeys.lastUsedLabel')}>
          <span
            className={cn(
              'text-sm',
              state === 'idle' && 'font-semibold text-tone-amber-foreground',
            )}
          >
            {lastUsedText(
              key,
              i18n.language,
              t('personal.apiKeys.neverUsedShort'),
            )}
          </span>
        </Fact>
        {calls !== undefined ? (
          <Fact label={t('personal.apiKeys.calls7')}>
            <span className='text-sm' data-testid='api-key-calls'>
              {t('personal.apiKeys.calls', { count: calls })}
            </span>
          </Fact>
        ) : null}
      </section>

      <section className='flex flex-col gap-2 rounded-lg border bg-card p-3'>
        <div className='flex flex-wrap items-baseline justify-between gap-x-4'>
          <h2 className='text-sm font-semibold'>
            {t('personal.apiKeys.canDo')}
          </h2>
          <span
            className={cn(
              'text-sm text-muted-foreground',
              !counts && 'font-semibold text-tone-amber-foreground',
            )}
          >
            {counts
              ? t('personal.apiKeys.permissionCount', {
                  count: counts.actions,
                })
              : t('personal.apiKeys.sameAsMe')}
          </span>
        </div>
        {lapsedCount > 0 ? (
          <p className='rounded-lg bg-tone-amber-surface px-3 py-2 text-sm text-tone-amber-foreground'>
            {t('personal.apiKeys.lapsed', { count: lapsedCount })}
          </p>
        ) : null}
        {key.permissions ? (
          <Suspense fallback={<Skeleton className='h-64 w-full' />}>
            <Editor
              readOnly
              catalogPath={`apiKeys/${encodeURIComponent(keyId)}/catalog`}
              value={key.permissions.grants.flatMap((grant) => {
                const lost = key.lapsed?.find(
                  (entry) =>
                    entry.resource.type === grant.resource.type &&
                    entry.resource.id === grant.resource.id,
                );
                const actions = grant.actions.filter(
                  (entry) =>
                    !lost?.actions.some((item) => item.action === entry.action),
                );
                return actions.length ? [{ ...grant, actions }] : [];
              })}
              {...(key.lapsed ? { lapsed: key.lapsed } : {})}
            />
          </Suspense>
        ) : (
          <p className='rounded-lg bg-tone-amber-surface px-3 py-2 text-sm text-tone-amber-foreground'>
            {t('personal.apiKeys.sameAsMeWarning')}
          </p>
        )}
      </section>

      <ConfirmDialog
        open={revoking}
        onClose={() => setRevoking(false)}
        title={t('personal.apiKeys.revokeTitle', { name: key.name ?? '' })}
        lead={<TileLead icon={Trash2} tone='rose' />}
        description={t('personal.apiKeys.revokeText')}
        confirmLabel={t('personal.apiKeys.revoke')}
        pendingLabel={t('personal.apiKeys.revoking')}
        busy={busy}
        onConfirm={() => void confirmRevoke()}
        note={t('personal.apiKeys.cannotUndo')}
      />
      <ConfirmDialog
        open={rotating}
        onClose={() => setRotating(false)}
        title={t('personal.apiKeys.rotateTitle', { name: key.name ?? '' })}
        lead={<TileLead icon={RefreshCw} tone='blue' />}
        description={t('personal.apiKeys.rotateText')}
        confirmLabel={t('personal.apiKeys.rotate')}
        pendingLabel={t('personal.apiKeys.rotating')}
        tone='neutral'
        busy={busy}
        onConfirm={() => void confirmRotate()}
      />
      <RotatedDialog created={rotated} onClose={() => setRotated(undefined)} />
    </PageContainer>
  );
}

function Fact({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactElement;
}): ReactElement {
  return (
    <div className='flex min-w-0 flex-col gap-0.5'>
      <span className='text-xs text-muted-foreground'>{label}</span>
      {children}
    </div>
  );
}
