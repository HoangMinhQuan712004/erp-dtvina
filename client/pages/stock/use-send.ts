/** "Xác nhận" right after the save of a new voucher; a refusal is said and leaves the person on the saved draft. */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';

import { handRefused } from '#components/approval/send-refused';
import { approverOf, sendWording } from '#components/approval/send-preview';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

export function useSendAfterSave(type: string): (
  id: string,
  /** Other words for a refusal the screen can explain better. */
  refused?: (error: unknown) => string | undefined,
) => Promise<boolean> {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const step = useSubmission();
  return async (id, refused) => {
    const record = `documents/${type}/records/${encodeURIComponent(id)}`;
    try {
      const { data } = await api.request<{
        data: { version: number; submitLabel: 'submit' | 'confirm' };
      }>({ path: `${record}/process` });
      const path = `${record}/transitions/submit`;
      const json = { expectVersion: data.version };
      const asked =
        data.submitLabel === 'submit' ? await approverOf(api, type, id) : null;
      await step.run({ path, body: json }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      announceDataChange({ scopes: [`documents/${type}`] });
      toaster.show({
        type: 'success',
        title: sendWording(t, data.submitLabel, undefined, asked).sent,
      });
      return true;
    } catch (error) {
      settleSubmission(step, error);
      const found = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
        payload?: { error?: { metadata?: Record<string, unknown> } };
      } | null;
      const message =
        refused?.(error) ??
        t(`docs.errors.${found?.reason ?? ''}`, {
          ...(found?.payload?.error?.metadata ?? found?.metadata),
          defaultValue: t('approval.submit.failed'),
        });
      handRefused(id, { error, message, kind: 'confirm' }, () =>
        toaster.show({ type: 'error', title: message }),
      );
      return false;
    }
  };
}
