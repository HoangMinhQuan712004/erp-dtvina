import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FilePenLine } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useLocation, useNavigate } from 'react-router';

import type { RecordPageContextValue } from '#components/record-page/context';
import { Button } from '#components/ui/button';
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
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

import { BUDGET_KEY } from './model.js';

/**
 * "Sửa đổi" of an approved budget (`Revise Budget` of budget.js, `POST /api/accounting/budgets/:id/revise`): the approved budget is
 * cancelled and a copy of it opens as a draft. ERPNext asks first, so the button asks; the answer is the draft's id, which the
 * drawer then shows. The operation key comes from the submission provider, so a second tap makes no second revision.
 */
export function ReviseButton({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const record = page.bundle.record;
  // `permissions.update` is false for every approved document, so the server's answer (a refusal on revise) is the gate.
  if (record.status !== 'approved') return null;
  const id = String(record.id ?? '');

  async function revise(): Promise<void> {
    setBusy(true);
    const path = `accounting/budgets/${encodeURIComponent(id)}/revise`;
    try {
      const made = await submission.run({ path, body: {} }, (key, signal) =>
        api
          .request<{ data: { id: string } }>({
            path,
            method: 'POST',
            json: {},
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then((response) => response.data),
      );
      if (!made) return;
      toaster.show({ type: 'success', title: t('accounting.budgetScreen.revised') });
      announceDataChange({ scopes: [`documents/${BUDGET_KEY}`] });
      // The draft opens in the same drawer: the address is this one with the new id.
      const here = pathname.replace(/\/[^/]+\/?$/u, '');
      void navigate({ pathname: `${here}/${encodeURIComponent(made.id)}`, search });
    } catch (error) {
      settleSubmission(submission, error);
      toaster.show({ type: 'error', title: t('accounting.budgetScreen.reviseFailed') });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  }

  return (
    <>
      <Button
        type='button'
        variant='ghost'
        data-action='budget-revise'
        // In a narrow drawer the head has the number, the status, this button and the menu: the word would push the menu
        // onto a second line at 390, so there the icon stands for it (its name stays for a screen reader and a long press).
        aria-label={t('accounting.budgetScreen.revise')}
        title={t('accounting.budgetScreen.revise')}
        className='pointer-coarse:min-h-11 pointer-coarse:min-w-11'
        onClick={() => setAsking(true)}
      >
        <FilePenLine aria-hidden />
        <span className='@max-xl/record:sr-only'>{t('accounting.budgetScreen.revise')}</span>
      </Button>
      <AlertDialog open={asking} onOpenChange={(open) => !busy && setAsking(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('accounting.budgetScreen.reviseTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('accounting.budgetScreen.reviseText')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className='pointer-coarse:min-h-11'>
              {t('accounting.budgetScreen.reviseKeep')}
            </AlertDialogCancel>
            <AlertDialogAction
              className='pointer-coarse:min-h-11'
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void revise();
              }}
            >
              {t('accounting.budgetScreen.reviseConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
