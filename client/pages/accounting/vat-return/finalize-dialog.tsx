import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useRef, useState, type ReactElement } from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import { failureOf } from '../reports/use-report.js';
import { operationKey } from '../financial/operation-key.js';

import { periodKey, type Period } from './model.js';

/**
 * "Chốt tờ khai": says what the seal means (the return can no longer be changed; its [43] is the [22] of the next period; a
 * correction is a supplementary return) and sends the finalize with one `Idempotency-Key` for this dialog, so a second press is the
 * same operation. The server's refusal (an invoice at a rate the form cannot declare, a return filed already) is shown here.
 */
export function FinalizeDialog({
  period,
  amendment,
  body,
  onDone,
  onClose,
}: {
  readonly period: Period;
  readonly amendment: number;
  readonly body: Record<string, unknown>;
  readonly onDone: (id: string) => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const key = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const confirm = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    key.current ??= operationKey();
    try {
      const { data } = await api.request<{ data: { id: string } }>({
        path: 'accounting/reports/vatReturn/finalize',
        method: 'POST',
        json: body,
        headers: { 'Idempotency-Key': key.current },
      });
      toaster.show({ type: 'success', title: t('vatReturn.finalize.done') });
      onDone(data.id);
    } catch (error) {
      const failure = failureOf(error);
      setProblem(
        t(`docs.errors.${failure.reason}`, {
          defaultValue: t('vatReturn.finalize.failed'),
        }),
      );
      // A new attempt after a refusal is a new operation.
      key.current = null;
    } finally {
      setBusy(false);
    }
  };
  return (
    <AlertDialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <AlertDialogContent data-slot='vat-finalize-dialog'>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('vatReturn.finalize.title', {
              name: t(`vatReturn.period.${period.kind}`, {
                period: period.period,
                year: period.year,
              }),
              amendment: amendment
                ? t('vatReturn.amendment.nth', { n: amendment })
                : t('vatReturn.amendment.official'),
              key: periodKey(period),
            })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('vatReturn.finalize.body')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className='flex list-disc flex-col gap-1 ps-5 text-sm'>
          <li>{t('vatReturn.finalize.lock')}</li>
          <li>{t('vatReturn.finalize.carry')}</li>
          <li>{t('vatReturn.finalize.amend')}</li>
        </ul>
        {problem ? (
          <p role='alert' data-slot='vat-finalize-problem' className='text-sm text-destructive'>
            {problem}
          </p>
        ) : null}
        <AlertDialogFooter>
          {/* The safe answer has the focus: Enter never seals a return by accident. */}
          <AlertDialogCancel autoFocus disabled={busy} className='pointer-coarse:min-h-11'>
            {t('vatReturn.finalize.keep')}
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            className='pointer-coarse:min-h-11'
            onClick={(event) => {
              // The dialog stays open while the request runs and shows what the server said.
              event.preventDefault();
              void confirm();
            }}
          >
            {t('vatReturn.finalize.confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
