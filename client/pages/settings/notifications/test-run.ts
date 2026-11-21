import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  channelOfDelivery,
  isSettled,
  paths,
  retryAfterOf,
  type Channel,
  type ChannelKey,
  type DeliveryStatus,
  type NotificationLog,
  type Scenario,
  type SkipReason,
  type TestResult,
} from './model.js';

const POLL_MS = 1500;
const POLL_TIMES = 20;

export interface TestRunState {
  readonly result?: TestResult;
  /** The delivery state of each queued channel, read back from the notification's log. */
  readonly deliveries: Partial<
    Record<
      ChannelKey,
      { readonly status: DeliveryStatus; readonly error?: string }
    >
  >;
  /** The log was read for as long as the page waits and some channel had not settled. */
  readonly gaveUp: boolean;
  readonly error?: unknown;
  /** Seconds until a test send is allowed again, after a 429. */
  readonly waitSeconds?: number;
}

/**
 * One test send and its follow-up: `POST …/test` with a fresh `Idempotency-Key`, the per-channel answer, then the
 * notification's log (`GET /api/notifications/logs/{id}`) read every 1.5 seconds until every queued channel has
 * settled or 30 seconds have passed. Without the logs grant the page stops at "queued".
 */
export function useTestRun({ canLogs }: { readonly canLogs: boolean }) {
  const api = useApiClient();
  const submission = useSubmission();
  const [state, setState] = useState<TestRunState>({
    deliveries: {},
    gaveUp: false,
  });
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const generationRef = useRef(0);
  useEffect(
    () => () => {
      generationRef.current += 1;
      clearTimeout(timerRef.current);
    },
    [],
  );
  // Counts a rate limit down so the dialog says how long is left.
  useEffect(() => {
    if (!state.waitSeconds) return;
    const tick = setTimeout(
      () =>
        setState((old) => ({
          ...old,
          waitSeconds: old.waitSeconds ? old.waitSeconds - 1 : undefined,
        })),
      1000,
    );
    return () => clearTimeout(tick);
  }, [state.waitSeconds]);

  // Reads the log every 1.5 s until every queued channel settled, the time is up, or another send or a reset began.
  const follow = useCallback(
    async (id: string, queued: readonly ChannelKey[], ticket: number) => {
      for (let round = 0; round < POLL_TIMES; round += 1) {
        await new Promise((resolve) => {
          timerRef.current = setTimeout(resolve, POLL_MS);
        });
        if (ticket !== generationRef.current) return;
        try {
          const { data } = await api.request<{ data: NotificationLog }>({
            path: paths.log(id),
          });
          if (ticket !== generationRef.current) return;
          const deliveries: TestRunState['deliveries'] = {};
          for (const item of data.deliveries) {
            const channel = channelOfDelivery(item.delivery);
            if (channel)
              deliveries[channel] = {
                status: item.delivery.status,
                error: item.delivery.lastError?.message,
              };
          }
          setState((old) => ({ ...old, deliveries }));
          if (
            queued.every((channel) => {
              const delivery = deliveries[channel];
              return delivery && isSettled(delivery.status);
            })
          )
            return;
        } catch {
          // A log not written yet answers 404 for a moment; keep waiting until the time is up.
          if (ticket !== generationRef.current) return;
        }
      }
      setState((old) => ({ ...old, gaveUp: true }));
    },
    [api],
  );

  const send = useCallback(
    async (path: string, json?: unknown) => {
      generationRef.current += 1;
      clearTimeout(timerRef.current);
      const ticket = generationRef.current;
      setState({ deliveries: {}, gaveUp: false });
      try {
        const result = await submission.run({ path, json }, (key, signal) =>
          api
            .request<{ data: TestResult }>({
              path,
              method: 'POST',
              headers: { 'Idempotency-Key': key },
              json: json ?? {},
              signal,
            })
            .then(({ data }) => data),
        );
        if (!result || ticket !== generationRef.current) return;
        setState({ result, deliveries: {}, gaveUp: false });
        const queued = result.results
          .filter((item) => item.status === 'queued')
          .map((item) => item.channel);
        if (result.notificationId && queued.length && canLogs)
          void follow(result.notificationId, queued, ticket);
      } catch (error) {
        if (ticket !== generationRef.current) return;
        setState({
          deliveries: {},
          gaveUp: false,
          error,
          waitSeconds: retryAfterOf(error),
        });
      }
    },
    [api, canLogs, follow, submission],
  );

  const reset = useCallback(() => {
    generationRef.current += 1;
    clearTimeout(timerRef.current);
    setState({ deliveries: {}, gaveUp: false });
  }, []);

  return { state, send, reset, submitting: submission.submitting };
}

/** Why a channel cannot take a test send for this viewer, before anything is sent. */
export function testBlock(
  scenario: Scenario | undefined,
  channel: ChannelKey,
  global: Channel | undefined,
): SkipReason | null {
  if (scenario && !scenario.channels[channel].supported) return 'NOT_SUPPORTED';
  if (!global) return null;
  if (!global.configured) return 'NOT_CONFIGURED';
  if (channel === 'push' && global.devices && global.devices.mine === 0)
    return 'NO_DEVICE';
  if (channel === 'email' && global.myAddress === false) return 'NO_EMAIL';
  return null;
}
