import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { History, Send } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { PendingButton } from '#components/pending-button';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Spinner } from '#components/ui/spinner';

import {
  CHANNEL_KEYS,
  DELIVERY_TONES,
  HISTORY_PATH,
  paths,
  reasonOf,
  statusOf,
  textOf,
  type Channel,
  type ChannelKey,
  type Scenario,
} from './model.js';
import { ChannelName } from './parts.js';
import { testBlock, useTestRun, type TestRunState } from './test-run.js';

/** What each channel did with a test send. */
export function TestResults({
  state,
  canLogs,
  onOpenHistory,
}: {
  readonly state: TestRunState;
  readonly canLogs: boolean;
  /** Closes the dialog that shows the results before the history opens. */
  readonly onOpenHistory?: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (state.error !== undefined) {
    const reason = reasonOf(state.error);
    return (
      <Alert variant='destructive' role='alert'>
        <AlertDescription>
          {state.waitSeconds !== undefined || statusOf(state.error) === 429
            ? state.waitSeconds
              ? t('notificationSettings.test.rateLimited', {
                  count: state.waitSeconds,
                })
              : t('notificationSettings.test.rateLimitOver')
            : reason === 'INVALID_CONTENT'
              ? t('notificationSettings.test.invalidDraft')
              : statusOf(state.error) === 403
                ? t('notificationSettings.test.denied')
                : t('notificationSettings.test.failed')}
        </AlertDescription>
      </Alert>
    );
  }
  if (!state.result) return null;
  const { result } = state;
  return (
    <div className='grid gap-2' aria-live='polite'>
      <h3 className='text-sm font-medium'>
        {t('notificationSettings.test.resultTitle')}
      </h3>
      <ul className='grid gap-1.5'>
        {result.results.map((item) => {
          const delivery = state.deliveries[item.channel];
          return (
            <li
              key={item.channel}
              className='grid gap-1 rounded-lg border bg-card px-3 py-2'
            >
              <span className='flex flex-wrap items-center justify-between gap-2 text-sm'>
                <ChannelName channel={item.channel} />
                {item.status === 'skipped' ? (
                  <StatusBadge tone='neutral' size='sm'>
                    {t('notificationSettings.test.skipped')}
                  </StatusBadge>
                ) : delivery ? (
                  <StatusBadge tone={DELIVERY_TONES[delivery.status]} size='sm'>
                    {t(`notificationSettings.delivery.${delivery.status}`)}
                  </StatusBadge>
                ) : canLogs && !state.gaveUp ? (
                  <span className='inline-flex items-center gap-1.5 text-xs text-muted-foreground'>
                    <Spinner className='size-3.5' />
                    {t('notificationSettings.test.sending')}
                  </span>
                ) : (
                  <StatusBadge tone='info' size='sm'>
                    {t('notificationSettings.test.queued')}
                  </StatusBadge>
                )}
              </span>
              {item.status === 'skipped' && item.reason ? (
                <span className='text-xs text-muted-foreground'>
                  {t(`notificationSettings.test.reason.${item.reason}`)}
                </span>
              ) : delivery?.error && delivery.status === 'failed' ? (
                <span className='text-xs break-words text-destructive'>
                  {delivery.error}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {!canLogs && result.results.some((item) => item.status === 'queued') ? (
        <p className='text-xs text-muted-foreground'>
          {t('notificationSettings.test.noLogs')}
        </p>
      ) : null}
      {state.gaveUp ? (
        <p className='text-xs text-muted-foreground'>
          {t('notificationSettings.test.stillWaiting')}
        </p>
      ) : null}
      {result.notificationId && canLogs ? (
        <Button
          variant='link'
          className='h-auto justify-self-start px-0 pointer-coarse:min-h-11'
          nativeButton={false}
          render={
            <Link
              to={`${HISTORY_PATH}/${encodeURIComponent(result.notificationId)}`}
              onClick={onOpenHistory}
            />
          }
        >
          <History aria-hidden />
          {t('notificationSettings.test.openHistory')}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * "Gửi thử cho tôi" (docs/design/notification-settings.md, "Gửi thử"): pick the channels, send to oneself only, see
 * what each channel did. The scenario's channels that send now are chosen at first; a channel the viewer cannot
 * receive on is shown with the reason and cannot be picked. While the content is being edited the unsaved draft is
 * sent, so it can be tried before it is saved.
 */
export function TestSendDialog({
  open,
  onOpenChange,
  scenario,
  channels,
  draft,
  draftInvalid,
  canLogs,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly scenario: Scenario;
  readonly channels: readonly Channel[] | undefined;
  readonly draft?: { readonly title: string; readonly body: string };
  /** The draft fails the content checks: it cannot be sent until it is corrected. */
  readonly draftInvalid?: boolean;
  readonly canLogs: boolean;
}): ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-md'>
        {/* Mounted per opening: the choice starts afresh and closing stops following the last send. */}
        {open ? (
          <TestSendBody
            onOpenChange={onOpenChange}
            scenario={scenario}
            channels={channels}
            draft={draft}
            draftInvalid={draftInvalid}
            canLogs={canLogs}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function TestSendBody({
  onOpenChange,
  scenario,
  channels,
  draft,
  draftInvalid,
  canLogs,
}: {
  readonly onOpenChange: (open: boolean) => void;
  readonly scenario: Scenario;
  readonly channels: readonly Channel[] | undefined;
  readonly draft?: { readonly title: string; readonly body: string };
  readonly draftInvalid?: boolean;
  readonly canLogs: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const run = useTestRun({ canLogs });
  const globalOf = (key: ChannelKey) =>
    channels?.find((item) => item.channel === key);
  const available = CHANNEL_KEYS.filter(
    (key) => testBlock(scenario, key, globalOf(key)) === null,
  );
  // The channels that send now are chosen at first; later switch changes do not move the person's choice.
  const [picked, setPicked] = useState<ReadonlySet<ChannelKey>>(
    () =>
      new Set(
        CHANNEL_KEYS.filter(
          (key) =>
            scenario.channels[key].effective &&
            testBlock(scenario, key, globalOf(key)) === null,
        ),
      ),
  );
  const waiting = Boolean(run.state.waitSeconds);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('notificationSettings.test.title')}</DialogTitle>
        <DialogDescription>
          {t(
            draft
              ? 'notificationSettings.test.descriptionDraft'
              : 'notificationSettings.test.description',
            { name: textOf(t, scenario.name) },
          )}
        </DialogDescription>
      </DialogHeader>
      <fieldset className='grid gap-1'>
        <legend className='mb-1 text-sm font-medium'>
          {t('notificationSettings.test.channels')}
        </legend>
        {CHANNEL_KEYS.filter((key) => scenario.channels[key].supported).map(
          (key) => {
            const block = testBlock(scenario, key, globalOf(key));
            const id = `notification-test-${key}`;
            return (
              <div key={key} className='grid gap-0.5'>
                <label
                  htmlFor={id}
                  className={cn(
                    'flex min-h-11 items-center gap-3 rounded-md px-1 text-sm md:min-h-9 pointer-coarse:min-h-11',
                    block ? 'cursor-not-allowed' : 'cursor-pointer',
                  )}
                >
                  <Checkbox
                    id={id}
                    checked={picked.has(key)}
                    disabled={block !== null}
                    onCheckedChange={(checked) =>
                      setPicked((old) => {
                        const next = new Set(old);
                        if (checked) next.add(key);
                        else next.delete(key);
                        return next;
                      })
                    }
                  />
                  <ChannelName
                    channel={key}
                    className={cn(block && 'opacity-60')}
                  />
                </label>
                {block ? (
                  <p className='pl-8 text-xs text-muted-foreground'>
                    {t(`notificationSettings.test.reason.${block}`)}
                    {block === 'NO_DEVICE' ? (
                      <>
                        {' '}
                        <Link
                          to='/account/push-devices'
                          className='font-medium text-primary underline-offset-4 hover:underline'
                        >
                          {t('notificationSettings.test.myDevices')}
                        </Link>
                      </>
                    ) : null}
                  </p>
                ) : null}
              </div>
            );
          },
        )}
      </fieldset>
      {draftInvalid ? (
        <p role='alert' className='text-sm text-destructive'>
          {t('notificationSettings.test.fixDraft')}
        </p>
      ) : null}
      <TestResults
        state={run.state}
        canLogs={canLogs}
        onOpenHistory={() => onOpenChange(false)}
      />
      <DialogFooter>
        <Button variant='outline' onClick={() => onOpenChange(false)}>
          {t('notificationSettings.test.close')}
        </Button>
        <PendingButton
          busy={run.submitting}
          disabled={
            picked.size === 0 ||
            available.length === 0 ||
            waiting ||
            draftInvalid
          }
          onClick={() =>
            void run.send(paths.scenarioTest(scenario.id), {
              channels: CHANNEL_KEYS.filter((key) => picked.has(key)),
              ...(draft ? { draft } : {}),
            })
          }
        >
          <Send aria-hidden />
          {t('notificationSettings.test.send')}
        </PendingButton>
      </DialogFooter>
    </>
  );
}
