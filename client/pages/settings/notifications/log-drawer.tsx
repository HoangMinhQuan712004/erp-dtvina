import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FlaskConical, RotateCw } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useOutletContext, useParams } from 'react-router';

import { PendingButton } from '#components/pending-button';
import { RouteDrawer } from '#components/route-drawer';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Label } from '#components/ui/label';
import { Skeleton } from '#components/ui/skeleton';
import { Textarea } from '#components/ui/textarea';
import { useListData } from '#hooks/use-list-data';

import { SettingsError } from '../shared.js';
import { useNotificationCan } from './data.js';
import {
  channelOfDelivery,
  DELIVERY_TONES,
  LOG_TONES,
  paths,
  reasonOf,
  sourceOf,
  statusOf,
  type ChannelKey,
  type NotificationDelivery,
  type NotificationLog,
  type SourceLabel,
} from './model.js';
import { ChannelName } from './parts.js';
import {
  useDateTime,
  useSourceText,
  type NotificationHistoryOutlet,
} from './history-words.js';

export function SourceName({
  label,
}: {
  readonly label: SourceLabel;
}): ReactElement {
  const { t } = useTranslation();
  const text = useSourceText()(label);
  return (
    <span className='inline-flex min-w-0 items-center gap-1.5'>
      {label.kind === 'test' ? (
        <FlaskConical
          aria-hidden
          className='size-3.5 shrink-0 text-tone-violet-foreground'
        />
      ) : null}
      <span className='min-w-0 break-words'>{text}</span>
      {label.kind === 'group' ? (
        <span className='shrink-0 text-xs text-muted-foreground'>
          {t('notificationSettings.history.older')}
        </span>
      ) : null}
    </span>
  );
}

/**
 * "Gửi lại" for one failed delivery (`POST …/deliveries/:id/retry`): an optional reason for the audit trail, then the
 * plugin queues the delivery again. A delivery that is no longer failed (409), gone (404) or not the person's to
 * retry (403) says so and the log is read again.
 */
export function RetryDialog({
  delivery,
  onOpenChange,
  onDone,
}: {
  readonly delivery:
    | (Pick<
        NotificationDelivery['delivery'],
        'id' | 'channelName' | 'channelType'
      > & { readonly channel?: ChannelKey | null })
    | null;
  readonly onOpenChange: (open: boolean) => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<unknown>();
  const channel = delivery ? channelOfDelivery(delivery) : null;
  const close = (open: boolean) => {
    if (open) return;
    setReason('');
    setError(undefined);
    onOpenChange(false);
  };
  const send = async () => {
    if (!delivery) return;
    setError(undefined);
    try {
      const result = await submission.run(
        { id: delivery.id, reason: reason.trim() },
        (key, signal, input) =>
          api
            .request<{ data: { deliveryId: string; status: string } }>({
              path: paths.retry(input.id),
              method: 'POST',
              headers: { 'Idempotency-Key': key },
              json: input.reason ? { reason: input.reason } : {},
              signal,
            })
            .then(({ data }) => data),
      );
      if (!result) return;
      toaster.show({
        type: 'success',
        title: t('notificationSettings.retry.done'),
      });
      close(false);
      onDone();
    } catch (failure) {
      setError(failure);
      if (statusOf(failure) === 409 || statusOf(failure) === 404) onDone();
    }
  };
  const message =
    error === undefined
      ? null
      : reasonOf(error) === 'DELIVERY_NOT_RETRYABLE' || statusOf(error) === 409
        ? t('notificationSettings.retry.notRetryable')
        : statusOf(error) === 404
          ? t('notificationSettings.retry.missing')
          : statusOf(error) === 403
            ? t('notificationSettings.retry.denied')
            : t('notificationSettings.retry.failed');
  return (
    <Dialog open={delivery !== null} onOpenChange={close}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('notificationSettings.retry.title')}</DialogTitle>
          <DialogDescription>
            {t('notificationSettings.retry.description', {
              channel: channel
                ? t(`notificationSettings.channel.${channel}`)
                : (delivery?.channelName ?? ''),
            })}
          </DialogDescription>
        </DialogHeader>
        <div className='grid gap-1.5'>
          <Label htmlFor='notification-retry-reason'>
            {t('notificationSettings.retry.reason')}
          </Label>
          <Textarea
            id='notification-retry-reason'
            value={reason}
            maxLength={200}
            rows={2}
            onChange={(event) => setReason(event.target.value)}
          />
          <span className='text-xs text-muted-foreground'>
            {t('notificationSettings.retry.reasonHint')}
          </span>
        </div>
        {message ? (
          <Alert variant='destructive' role='alert'>
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button variant='outline' onClick={() => close(false)}>
            {t('notificationSettings.retry.cancel')}
          </Button>
          <PendingButton
            busy={submission.submitting}
            onClick={() => void send()}
          >
            <RotateCw aria-hidden />
            {t('notificationSettings.retry.confirm')}
          </PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One notification of the history (`/settings/notifications/history/:logId`): what it was about, and each channel's
 * delivery with every attempt and its cleaned error, as the plugin's log keeps them (never the recipients or the
 * words). A failed delivery can be sent again; one whose outcome is unknown cannot, and the drawer says why.
 */
export default function NotificationLogDrawer(): ReactElement {
  const { t } = useTranslation();
  const { logId = '' } = useParams();
  const outlet = useOutletContext<NotificationHistoryOutlet | undefined>();
  const request = useListData<{ data: NotificationLog }>(paths.log(logId));
  const sourceText = useSourceText();
  const log = request.data?.data;
  const label = log
    ? sourceOf(log.log, outlet?.scenarios ?? new Map())
    : undefined;
  return (
    <RouteDrawer
      title={label ? sourceText(label) : t('notificationSettings.log.title')}
      description={
        log ? (
          <StatusBadge tone={LOG_TONES[log.log.status]} size='sm'>
            {t(`notificationSettings.logStatus.${log.log.status}`)}
          </StatusBadge>
        ) : undefined
      }
      className='sm:max-w-xl'
    >
      {request.error && !log ? (
        statusOf(request.error) === 404 ? (
          <p role='alert' className='text-sm text-muted-foreground'>
            {t('notificationSettings.log.missing')}
          </p>
        ) : (
          <SettingsError error={request.error} retry={request.reload} />
        )
      ) : !log ? (
        <div className='grid gap-3'>
          <Skeleton className='h-6 w-1/2' />
          <Skeleton className='h-32 w-full' />
        </div>
      ) : (
        <LogDetail
          log={log}
          onChanged={() => {
            request.reload();
            outlet?.reload();
          }}
        />
      )}
    </RouteDrawer>
  );
}

function LogDetail({
  log,
  onChanged,
}: {
  readonly log: NotificationLog;
  readonly onChanged: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const can = useNotificationCan();
  const time = useDateTime();
  const [retrying, setRetrying] = useState<
    NotificationDelivery['delivery'] | null
  >(null);
  return (
    <div className='grid gap-5'>
      <dl className='grid gap-2 text-sm @md/drawer:grid-cols-[8rem_minmax(0,1fr)]'>
        <dt className='text-muted-foreground'>
          {t('notificationSettings.log.createdAt')}
        </dt>
        <dd className='tabular-nums'>{time(log.log.createdAt)}</dd>
        <dt className='text-muted-foreground'>
          {t('notificationSettings.log.updatedAt')}
        </dt>
        <dd className='tabular-nums'>{time(log.log.updatedAt)}</dd>
        <dt className='text-muted-foreground'>
          {t('notificationSettings.log.id')}
        </dt>
        <dd className='font-mono text-xs break-all'>{log.log.id}</dd>
      </dl>
      {log.deliveries.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('notificationSettings.log.noDeliveries')}
        </p>
      ) : (
        <ul className='grid gap-3'>
          {log.deliveries.map(({ delivery, attempts }) => {
            const channel = channelOfDelivery(delivery);
            return (
              <li
                key={delivery.id}
                className='grid gap-3 rounded-xl border bg-card p-3'
              >
                <span className='flex flex-wrap items-center justify-between gap-2'>
                  {channel ? (
                    <ChannelName channel={channel} />
                  ) : (
                    <span className='text-sm font-medium'>
                      {delivery.channelName}
                    </span>
                  )}
                  <StatusBadge tone={DELIVERY_TONES[delivery.status]} size='sm'>
                    {t(`notificationSettings.delivery.${delivery.status}`)}
                  </StatusBadge>
                </span>
                {delivery.status === 'unknown' ? (
                  <p className='text-sm text-muted-foreground'>
                    {t('notificationSettings.log.unknownExplain')}
                  </p>
                ) : delivery.status === 'retrying' && delivery.nextRunAt ? (
                  <p className='text-sm text-muted-foreground'>
                    {t('notificationSettings.log.nextRun', {
                      when: time(delivery.nextRunAt),
                    })}
                  </p>
                ) : null}
                {delivery.lastError && delivery.status !== 'accepted' ? (
                  <p className='text-sm break-words text-destructive'>
                    {delivery.lastError.message}
                  </p>
                ) : null}
                {attempts.length ? (
                  <ol
                    className='grid gap-1.5'
                    aria-label={t('notificationSettings.log.attempts', {
                      count: attempts.length,
                    })}
                  >
                    {attempts.map((attempt) => (
                      <li
                        key={attempt.id}
                        className='grid gap-0.5 rounded-lg bg-muted px-3 py-2 text-xs'
                      >
                        <span className='flex flex-wrap items-center justify-between gap-2'>
                          <span className='font-medium'>
                            {t('notificationSettings.log.attempt', {
                              count: attempt.sequence,
                            })}
                          </span>
                          <span className='text-muted-foreground tabular-nums'>
                            {time(attempt.startedAt)}
                          </span>
                        </span>
                        <span>
                          {t(`notificationSettings.attempt.${attempt.status}`)}
                        </span>
                        {attempt.error ? (
                          <span className='break-words text-destructive'>
                            {attempt.error.message}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                ) : null}
                {can.update && delivery.status === 'failed' ? (
                  <Button
                    variant='outline'
                    className='justify-self-start'
                    onClick={() => setRetrying(delivery)}
                  >
                    <RotateCw aria-hidden />
                    {t('notificationSettings.retry.open')}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <RetryDialog
        delivery={retrying}
        onOpenChange={() => setRetrying(null)}
        onDone={onChanged}
      />
    </div>
  );
}
