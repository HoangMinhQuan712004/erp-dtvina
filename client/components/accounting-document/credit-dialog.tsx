import { useTranslation } from '@nocobase/i18n/client';
import { Gauge } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';

import { creditBlocks, type CreditCheck } from './credit-check.js';

export interface CreditApprovalDialogProps {
  readonly open: boolean;
  readonly check: CreditCheck | null;
  /** The invoice's number, named in the title of the question. */
  readonly number: string;
  /** Where the receivable ageing report lies for this viewer, already filtered to the customer; none when they may not open it. */
  readonly onOpenAgeing?: () => void;
  /** "Vẫn duyệt": sends the step. Resolves when it is done; the page shows a refusal. */
  readonly onApprove: () => Promise<void>;
  readonly onClose: () => void;
}

function Figure({
  label,
  value,
  strong,
  danger,
}: {
  readonly label: string;
  readonly value: string;
  readonly strong?: boolean;
  readonly danger?: boolean;
}): ReactElement {
  return (
    <div className='flex min-w-0 items-baseline justify-between gap-3 py-1.5'>
      <dt className='min-w-0 text-sm text-muted-foreground'>{label}</dt>
      <dd
        className={cn(
          'shrink-0 text-sm tabular-nums',
          strong && 'font-medium',
          danger && 'font-semibold text-destructive',
        )}
      >
        {value}
      </dd>
    </div>
  );
}

/**
 * The question before a sales invoice is approved when the customer would go over the credit limit, or owes too much past due
 * (docs/design/accounting-ui.md 5, "Hạn mức công nợ"). A person without the credit controller role reads the figures and is
 * sent to the customer's ageing; they cannot approve. The controller reads the same figures and decides: "Vẫn duyệt".
 */
export function CreditApprovalDialog({
  open,
  check,
  number,
  onOpenAgeing,
  onApprove,
  onClose,
}: CreditApprovalDialogProps): ReactElement {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const money = (value: number) =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      value,
    );
  const blocked = check ? creditBlocks(check) : false;
  const customer = check?.customerName ?? check?.customer ?? '';
  async function approve(): Promise<void> {
    setBusy(true);
    try {
      await onApprove();
    } finally {
      setBusy(false);
      onClose();
    }
  }
  const primary = blocked
    ? onOpenAgeing
      ? {
          label: t('accountingGuards.credit.openAgeing'),
          onClick: onOpenAgeing,
        }
      : { label: t('accountingGuards.credit.close'), onClick: onClose }
    : {
        label: t('accountingGuards.credit.approve'),
        busy,
        onClick: () => void approve(),
      };
  return (
    <FormDialog
      open={open && check !== null}
      onClose={onClose}
      busy={busy}
      size='sm'
      role='alertdialog'
      header={
        <OverlayHeader
          lead={<TileLead icon={Gauge} tone='amber' />}
          eyebrow={t('accountingGuards.credit.eyebrow', { number })}
          title={t(
            check?.credit
              ? 'accountingGuards.credit.titleLimit'
              : 'accountingGuards.credit.titleOverdue',
            { customer },
          )}
        />
      }
      footer={
        <OverlayFooter
          primary={primary}
          hideCancel={blocked && !onOpenAgeing}
          cancelLabel={t('accountingGuards.credit.close')}
          cleanText=' '
        />
      }
    >
      <FormSection>
        <div data-slot='credit-approval' className='flex flex-col gap-3'>
          {check?.credit ? (
            <>
              <p className='text-sm text-muted-foreground'>
                {t('accountingGuards.credit.explain')}
              </p>
              <dl className='flex flex-col divide-y rounded-lg border px-3'>
                <Figure
                  label={t('accountingGuards.credit.limit')}
                  value={money(check.credit.limit)}
                />
                <Figure
                  label={t('accountingGuards.credit.current')}
                  value={money(check.credit.current)}
                />
                <Figure
                  label={t('accountingGuards.credit.after')}
                  value={money(check.credit.after)}
                  strong
                />
                <Figure
                  label={t('accountingGuards.credit.excess')}
                  value={money(check.credit.excess)}
                  danger
                />
              </dl>
            </>
          ) : null}
          {check?.overdue ? (
            <p
              data-slot='credit-overdue'
              className='rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) p-3 text-sm'
            >
              {t('accountingGuards.credit.overdue', {
                overdue: money(check.overdue.overdue),
                threshold: money(check.overdue.threshold),
              })}
            </p>
          ) : null}
          {/* The sentence about what the person may do is body text: in the footer's narrow left column it ran to ten lines. */}
          <p
            data-slot='credit-note'
            className='text-[13px] leading-5 text-muted-foreground'
          >
            {t(
              blocked
                ? 'accountingGuards.credit.blockedNote'
                : 'accountingGuards.credit.allowedNote',
            )}
          </p>
        </div>
      </FormSection>
    </FormDialog>
  );
}
