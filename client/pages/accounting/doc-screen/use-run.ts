import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, useState } from 'react';

import { operationKey } from '#lib/server-clock';
import { announceDataChange } from '#hooks/use-data-changes';
import { refusalData } from '#lib/refusal-metadata';

/**
 * The "Chạy" / "Thử lại" button of a job document (`start_repost`, `start_merge`): POSTs the route that runs it, says what the
 * server refused in the person's words (`docs.errors.<reason>`: a repost that already ended, a merge that is running, a closed
 * period), tells the lists and the page to read the record again. The job runs in the request, so the answer is its status.
 */
export function useRunJob(options: {
  readonly path: string;
  readonly scope: string;
  readonly onDone: () => void;
  /** The key of the sentence said when the server gave no reason of its own. */
  readonly failedKey: string;
}): { readonly run: () => Promise<void>; readonly busy: boolean } {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const liveRef = useRef(true);
  useEffect(() => {
    liveRef.current = true;
    return () => {
      liveRef.current = false;
    };
  }, []);
  async function run(): Promise<void> {
    setBusy(true);
    try {
      await api.request({
        path: options.path,
        method: 'POST',
        json: {},
        headers: { 'Idempotency-Key': operationKey() },
      });
    } catch (error) {
      const reason = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, { ...refusalData(error),
          defaultValue: t(options.failedKey),
        }),
      });
    } finally {
      announceDataChange({ scopes: [options.scope] });
      options.onDone();
      if (liveRef.current) setBusy(false);
    }
  }
  return { run, busy };
}

/**
 * Reads the record again every few seconds while a job is running and the tab is in view (the server has no topic for these jobs;
 * realtime waits). `running` false stops it.
 */
export function useWhileRunning(running: boolean, reload: () => void): void {
  const reloadRef = useRef(reload);
  useEffect(() => {
    reloadRef.current = reload;
  });
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden)
        reloadRef.current();
    }, 3000);
    return () => clearInterval(timer);
  }, [running]);
}
