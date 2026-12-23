import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { DangerDialog, PersonLead } from '#components/overlay';
import { useFeatureOff } from '#lib/features';
import { buildListPath } from '#hooks/use-list-data';

import { useSettingsData } from '../hooks.js';
import { SettingsError } from '../shared.js';
import { HandoverDialog } from './handover-dialog.js';

/** `GET /erp/settingsFigures/lockPreview` (M4): what the lock would do to what waits for the person. */
interface LockPreview {
  readonly approvals: {
    readonly total: number;
    readonly destinations: readonly {
      readonly kind: 'delegate' | 'head' | 'none';
      readonly user: { readonly id: string; readonly name: string } | null;
      readonly count: number;
    }[];
    readonly samples: readonly { readonly number: string | null }[];
  };
  readonly work: {
    readonly assigned: number;
    readonly units: readonly {
      readonly title: string | null;
      readonly count: number;
    }[];
  };
}

/** `POST /erp/users/:userId/lock`: what the lock moved. */
interface LockResult {
  readonly moved: { readonly total: number };
  readonly kept: number;
}

/**
 * "Khoá tài khoản" (03-khoa-1440.png): says before locking how many devices are signed out and where each approval
 * task waiting for the person goes, from the one rule the lock itself follows (`lockPlan`, shared by the preview and
 * `POST /erp/users/:userId/lock`). Tasks nobody takes are named as staying. The lock moves the tasks in the same call.
 * Rendered while open only, so the preview is read when the dialog opens and never for a closed one.
 */
export function LockAccountDialog(props: {
  readonly user: { readonly id: string; readonly name: string };
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const short = useFeatureOff('fullEntry');
  const canReadOrg = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'read',
  }).can;
  return short && canReadOrg ? (
    <HandoverDialog
      people={[props.user]}
      onClose={props.onClose}
      onDone={props.onDone}
    />
  ) : (
    <ConsequencesDialog {...props} />
  );
}

function ConsequencesDialog({
  user,
  onClose,
  onDone,
}: {
  readonly user: { readonly id: string; readonly name: string };
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const preview = useSettingsData<{ data: LockPreview }>(
    buildListPath('erp/settingsFigures/lockPreview', { userId: user.id }),
    true,
  );
  const sessions = useSettingsData<{ data: readonly unknown[] }>(
    `erp/users/${encodeURIComponent(user.id)}/sessions`,
    true,
  );
  const name = user.name;
  const plan = preview.data?.data;

  const consequences: string[] = [];
  if (sessions.data)
    consequences.push(
      sessions.data.data.length
        ? t('usersRedo.lock.sessions', { count: sessions.data.data.length })
        : t('usersRedo.lock.noSessions'),
    );
  if (plan) {
    if (!plan.approvals.total)
      consequences.push(t('usersRedo.lock.noApprovals', { name }));
    for (const row of plan.approvals.destinations)
      consequences.push(
        row.kind === 'none' || !row.user
          ? t('usersRedo.lock.toNobody', { count: row.count, name })
          : t(
              row.kind === 'delegate'
                ? 'usersRedo.lock.toDelegate'
                : 'usersRedo.lock.toHead',
              { count: row.count, name, to: row.user.name },
            ),
      );
    const numbers = plan.approvals.samples
      .map((sample) => sample.number)
      .filter((number): number is string => Boolean(number));
    if (numbers.length)
      consequences.push(
        t('usersRedo.lock.samples', { numbers: numbers.join(', ') }),
      );
    if (plan.work.assigned)
      consequences.push(
        t('usersRedo.lock.work', {
          count: plan.work.assigned,
          name,
          units:
            plan.work.units
              .map((unit) => unit.title)
              .filter(Boolean)
              .join(', ') || t('usersRedo.lock.anyUnit'),
        }),
      );
  }
  const loading = !preview.data && !preview.error;

  const run = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const result = await submission.run(
        { action: 'lock', id: user.id },
        async (key) =>
          (
            await api.request<{ data: LockResult }>({
              path: `erp/users/${encodeURIComponent(user.id)}/lock`,
              method: 'POST',
              headers: { 'Idempotency-Key': key },
            })
          ).data,
      );
      if (!result) return;
      toaster.show({
        type: 'success',
        title:
          (result.moved.total
            ? t('usersRedo.lock.doneMoved', {
                name,
                count: result.moved.total,
              })
            : t('usersRedo.lock.done', { name })) +
          (result.kept
            ? t('usersRedo.lock.doneKept', { name, count: result.kept })
            : ''),
      });
      onDone();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  return (
    <DangerDialog
      open
      tone='danger'
      lead={<PersonLead id={user.id} name={name} />}
      title={t('usersRedo.lock.title', { name })}
      meta={
        <p className='text-sm text-muted-foreground'>
          {t('usersRedo.lock.description')}
        </p>
      }
      disabled={loading}
      consequences={loading ? [t('usersRedo.lock.checking')] : consequences}
      error={
        error ? (
          <SettingsError error={error} inline />
        ) : preview.error ? (
          <p role='alert' className='text-sm text-destructive'>
            {t('usersRedo.lock.previewFailed')}
          </p>
        ) : undefined
      }
      options={[
        { value: 'lock', action: t('usersRedo.lock.confirm'), label: '' },
      ]}
      busy={busy || submission.submitting}
      onClose={onClose}
      onConfirm={() => void run()}
    />
  );
}
