import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { KeyRound, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { Link, Outlet, useLocation, useOutlet } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { ConfirmDialog, TileLead } from '#components/overlay';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { cn } from 'cn';

import { daysUntil } from '../../settings/technical/format.js';
import { RotatedDialog } from './rotated-dialog.js';
import {
  countPermissions,
  keyState,
  lastUsedText,
  useKeysApi,
  type CreatedKey,
  type KeyState,
  type PersonalKey,
} from './shared.js';

/**
 * Personal settings › API key (docs/design/vong-2-ca-nhan.md). It replaces the API keys plugin's personal list at the
 * same route (`API_KEY_ROUTES.personal`, `client/route-overrides.ts`) and reads the same `/api/apiKeys` routes. The
 * create and detail pages are the list's child routes and take its place while open, so this page renders only the
 * outlet then. What a person does here: give a tool a new key, see which keys need a look, replace or revoke one.
 */

const STATE_TONE: Record<KeyState, Tone> = {
  ok: 'blue',
  expiresSoon: 'amber',
  idle: 'amber',
  expired: 'rose',
};

export default function PersonalKeysPage(): ReactElement {
  const outlet = useOutlet();
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  if (outlet) return <Outlet context={{ reload }} />;
  return <KeyList revision={revision} />;
}

function KeyList({ revision }: { readonly revision: number }): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useKeysApi();
  const toaster = useToaster();
  const location = useLocation();
  const [state, setState] = useState<{
    readonly keys: PersonalKey[];
    readonly mayCreate: boolean;
  }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [local, setLocal] = useState(0);
  const [revoking, setRevoking] = useState<PersonalKey | undefined>();
  const [rotating, setRotating] = useState<PersonalKey | undefined>();
  const [rotated, setRotated] = useState<CreatedKey | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api.list().then(
      (result) => {
        if (active) {
          setFailed(false);
          setState({ keys: result.data, mayCreate: result.meta.mayCreate });
        }
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [api, revision, attempt, local, location.key]);

  if (failed && !state)
    return (
      <PageContainer className='max-w-4xl'>
        <PageHeader title={t('personal.apiKeys.title')} />
        <EmptyState
          icon={KeyRound}
          tone='slate'
          title={t('personal.apiKeys.loadFailed')}
          action={
            <Button
              variant='outline'
              onClick={() => setAttempt((value) => value + 1)}
            >
              {t('personal.apiKeys.retry')}
            </Button>
          }
        />
      </PageContainer>
    );
  if (!state) return <Loading />;

  const { keys, mayCreate } = state;
  // Keys that need their owner first, then the rest in the order the server gave.
  const rank = (key: PersonalKey): number => (keyState(key) === 'ok' ? 1 : 0);
  const sorted = [...keys].sort((a, b) => rank(a) - rank(b));

  const confirmRevoke = async (): Promise<void> => {
    if (!revoking) return;
    setBusy(true);
    try {
      await api.revoke(revoking.id);
      toaster.show({ type: 'success', title: t('personal.apiKeys.revoked') });
      setRevoking(undefined);
      setLocal((value) => value + 1);
    } catch {
      toaster.show({ type: 'error', title: t('personal.apiKeys.failed') });
    } finally {
      setBusy(false);
    }
  };
  const confirmRotate = async (): Promise<void> => {
    if (!rotating) return;
    setBusy(true);
    try {
      setRotated(await api.rotate(rotating.id));
      setRotating(undefined);
      setLocal((value) => value + 1);
    } catch {
      toaster.show({ type: 'error', title: t('personal.apiKeys.failed') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageContainer className='max-w-4xl'>
      <PageHeader
        title={t('personal.apiKeys.title')}
        primaryAction={
          mayCreate
            ? {
                label: t('personal.apiKeys.new'),
                icon: Plus,
                render: <Link to='create' />,
              }
            : undefined
        }
      />
      {keys.length === 0 ? (
        <EmptyState
          icon={KeyRound}
          tone='blue'
          title={
            mayCreate
              ? t('personal.apiKeys.empty')
              : t('personal.apiKeys.emptyCannotCreate')
          }
        />
      ) : (
        <ul className='overflow-hidden rounded-lg border bg-card'>
          {sorted.map((key) => (
            <KeyRow
              key={key.id}
              item={key}
              language={i18n.language}
              mayRotate={mayCreate}
              onRotate={() => setRotating(key)}
              onRevoke={() => setRevoking(key)}
            />
          ))}
        </ul>
      )}
      {!mayCreate && keys.length > 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('personal.apiKeys.cannotCreate')}
        </p>
      ) : null}

      <ConfirmDialog
        open={revoking !== undefined}
        onClose={() => setRevoking(undefined)}
        title={t('personal.apiKeys.revokeTitle', {
          name: revoking?.name ?? '',
        })}
        lead={<TileLead icon={Trash2} tone='rose' />}
        description={t('personal.apiKeys.revokeText')}
        confirmLabel={t('personal.apiKeys.revoke')}
        pendingLabel={t('personal.apiKeys.revoking')}
        busy={busy}
        onConfirm={() => void confirmRevoke()}
        note={t('personal.apiKeys.cannotUndo')}
      />
      <ConfirmDialog
        open={rotating !== undefined}
        onClose={() => setRotating(undefined)}
        title={t('personal.apiKeys.rotateTitle', {
          name: rotating?.name ?? '',
        })}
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

function KeyRow({
  item,
  language,
  mayRotate,
  onRotate,
  onRevoke,
}: {
  readonly item: PersonalKey;
  readonly language: string;
  readonly mayRotate: boolean;
  readonly onRotate: () => void;
  readonly onRevoke: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const state = keyState(item);
  const left = daysUntil(item.expiresAt);
  const counts = item.permissions ? countPermissions(item.permissions) : null;
  return (
    <li
      data-testid='api-key-row'
      className='flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3 last:border-b-0'
    >
      <IconTile icon={KeyRound} tone={STATE_TONE[state]} size={40} />
      <div className='flex min-w-48 flex-1 flex-col gap-1'>
        <span className='flex flex-wrap items-baseline gap-x-3'>
          <Link
            to={encodeURIComponent(item.id)}
            className='text-sm font-semibold break-words hover:underline'
          >
            {item.name}
          </Link>
          <code className='font-mono text-xs text-muted-foreground'>
            {item.start ?? ''}...
          </code>
        </span>
        <span className='flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground'>
          <span
            className={cn(
              item.permissions === null &&
                'font-semibold text-tone-amber-foreground',
            )}
          >
            {counts
              ? t('personal.apiKeys.permissionCount', { count: counts.actions })
              : t('personal.apiKeys.sameAsMe')}
          </span>
          <span
            className={cn(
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
          <span
            className={cn(
              state === 'idle' && 'font-semibold text-tone-amber-foreground',
            )}
          >
            {item.lastUsedAt
              ? t('personal.apiKeys.lastUsed', {
                  when: lastUsedText(item, language, ''),
                })
              : t('personal.apiKeys.neverUsedShort')}
          </span>
        </span>
      </div>
      <div className='flex flex-wrap gap-2 max-sm:w-full'>
        {mayRotate ? (
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='pointer-coarse:min-h-11 max-sm:flex-1'
            onClick={onRotate}
          >
            {t('personal.apiKeys.rotate')}
          </Button>
        ) : null}
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='text-destructive pointer-coarse:min-h-11 max-sm:flex-1'
          onClick={onRevoke}
        >
          {t('personal.apiKeys.revoke')}
        </Button>
      </div>
    </li>
  );
}
