/** "Xác nhận" right after the save of a new voucher; a refusal is said and leaves the person on the saved draft. */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';

import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

export function useSendAfterSave(
  type: string,
): (id: string) => Promise<boolean> {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const step = useSubmission();
  return async (id) => {
    const record = `documents/${type}/records/${encodeURIComponent(id)}`;
    try {
      const { data } = await api.request<{
        data: { version: number; submitLabel: 'submit' | 'confirm' };
      }>({ path: `${record}/process` });
      const path = `${record}/transitions/submit`;
      const json = { expectVersion: data.version };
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
        title: t(
          data.submitLabel === 'confirm'
            ? 'approval.submit.confirmed'
            : 'approval.submit.submitted',
        ),
      });
      return true;
    } catch (error) {
      settleSubmission(step, error);
      const found = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
      } | null;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${found?.reason ?? ''}`, {
          ...found?.metadata,
          defaultValue: t('approval.submit.failed'),
        }),
      });
      return false;
    }
  };
}
