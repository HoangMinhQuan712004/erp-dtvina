import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { useReportFormat } from '#components/accounting-report/format';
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
import { Textarea } from '#components/ui/textarea';
import { MoneyInput } from '../../catalogs/money-input.js';

import type { VatIndicator } from './model.js';

/**
 * The adjustment of an indicator the invoices give (docs 7.3 and note 3): what is added to the figure (a minus takes away) and
 * the reason, which is required. The figure after the change is shown, so the person sees the result before saving.
 */
export function AdjustDialog({
  indicator,
  onSave,
  onClose,
}: {
  readonly indicator: VatIndicator;
  readonly onSave: (amount: number, reason: string) => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const base = indicator.computed ?? indicator.value - indicator.adjustment;
  const [amount, setAmount] = useState(
    indicator.adjustment ? String(indicator.adjustment) : '',
  );
  const [reason, setReason] = useState(indicator.reason ?? '');
  const [touched, setTouched] = useState(false);
  const number = Number(amount || 0);
  const valid = Number.isFinite(number);
  const needsReason = valid && number !== 0 && !reason.trim();
  const after = base + (valid ? number : 0);
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent data-slot='vat-adjust-dialog'>
        <DialogHeader>
          <DialogTitle>
            {t('vatReturn.adjust.title', { code: indicator.code })}
          </DialogTitle>
          <DialogDescription>{t(`vatReturn.label.${indicator.key}`)}</DialogDescription>
        </DialogHeader>
        <dl className='grid grid-cols-2 gap-x-4 gap-y-1 text-sm'>
          <dt className='text-muted-foreground'>{t('vatReturn.adjust.computed')}</dt>
          <dd className='text-end tabular-nums'>{format.money(base)}</dd>
          <dt className='text-muted-foreground'>{t('vatReturn.adjust.after')}</dt>
          <dd className='text-end font-semibold tabular-nums'>{format.money(after)}</dd>
        </dl>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor='vat-adjust-amount'>{t('vatReturn.adjust.amount')}</Label>
          <MoneyInput
            id='vat-adjust-amount'
            value={amount}
            onChange={setAmount}
            invalid={!valid}
            autoFocus
          />
          <p className='text-xs text-muted-foreground'>{t('vatReturn.adjust.amountHint')}</p>
        </div>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor='vat-adjust-reason'>{t('vatReturn.adjust.reason')}</Label>
          <Textarea
            id='vat-adjust-reason'
            value={reason}
            rows={3}
            maxLength={500}
            aria-invalid={(touched && needsReason) || undefined}
            aria-describedby={touched && needsReason ? 'vat-adjust-reason-problem' : undefined}
            onChange={(event) => setReason(event.target.value)}
            onBlur={() => setTouched(true)}
          />
          {touched && needsReason ? (
            <p id='vat-adjust-reason-problem' role='alert' className='text-xs text-destructive'>
              {t('vatReturn.adjust.reasonRequired')}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          {indicator.adjustment !== 0 ? (
            <Button
              type='button'
              variant='outline'
              className='pointer-coarse:min-h-11 sm:me-auto'
              onClick={() => onSave(0, '')}
            >
              {t('vatReturn.adjust.remove')}
            </Button>
          ) : null}
          <Button type='button' variant='outline' className='pointer-coarse:min-h-11' onClick={onClose}>
            {t('vatReturn.cancel')}
          </Button>
          <Button
            type='button'
            className='pointer-coarse:min-h-11'
            disabled={!valid}
            onClick={() => {
              setTouched(true);
              if (needsReason) return;
              onSave(number, reason.trim());
            }}
          >
            {t('vatReturn.adjust.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
