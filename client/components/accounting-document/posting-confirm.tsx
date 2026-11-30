import { useTranslation } from '@nocobase/i18n/client';
import { BookCheck, TriangleAlert } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Skeleton } from '#components/ui/skeleton';

export interface PostingConfirmProps {
  /** Open while the person is asked; null otherwise. */
  readonly open: boolean;
  /** The document's number, named in the question. */
  readonly number: string;
  /** What the server cautions about (it refuses nothing): `null` while they are being read. */
  readonly warnings?: readonly ReactNode[] | null;
  /** Sends the step; resolves when it is done, throws nothing (a refusal is shown by the page). */
  readonly onConfirm: () => Promise<void>;
  readonly onClose: () => void;
}

/**
 * "Permanently Submit <số>?" before the submit step of an accounting document (frappe's `frappe.confirm` of the form's Submit): the
 * person is asked once. Whatever else the document cautions about (the credit limit of an invoice, the advance account of a
 * journal entry) is listed and does not block the button. A budget is not here: it is told after the step, to the person who
 * pressed it, and is not kept (budget_controller.py:293-299,377).
 */
export function PostingConfirmDialog({
  open,
  number,
  warnings = [],
  onConfirm,
  onClose,
}: PostingConfirmProps): ReactElement {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  async function confirm(): Promise<void> {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      onClose();
    }
  }
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      busy={busy}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={BookCheck} tone='green' />}
          eyebrow={t('accountingDocument.confirm.eyebrow')}
          title={t('accountingDocument.confirm.title', { number })}
        />
      }
      footer={
        <OverlayFooter
          cleanText={t('accountingDocument.confirm.irreversible')}
          primary={{
            label: t('accountingDocument.confirm.action'),
            busy,
            onClick: () => void confirm(),
          }}
        />
      }
    >
      <FormSection>
        {warnings === null ? (
          <div aria-busy='true' className='flex flex-col gap-2'>
            <Skeleton className='h-5 w-full' />
            <Skeleton className='h-5 w-2/3' />
          </div>
        ) : warnings.length ? (
          <div
            role='status'
            data-slot='posting-warnings'
            className='flex flex-col gap-2 rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) p-3 text-sm'
          >
            <p className='flex items-center gap-2 font-medium'>
              <TriangleAlert aria-hidden className='size-4 shrink-0' />
              {t('accountingDocument.confirm.warnings')}
            </p>
            <ul className='flex flex-col gap-1 pl-6 [&>li]:list-disc'>
              {warnings.map((warning, index) => (
                <li key={index} className='break-words'>
                  {warning}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </FormSection>
    </FormDialog>
  );
}
