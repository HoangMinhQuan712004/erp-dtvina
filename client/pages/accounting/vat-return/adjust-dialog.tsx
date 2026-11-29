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
 * The adjustment of one row of the form (docs 7.3 and note 3): for each of its figures (the value and the tax) what is added (a minus
 * takes away), and ONE reason, which is required while any figure is changed. The figure after the change is shown, so the person
 * sees the result before saving.
 */
export function AdjustDialog({
  items,
  onSave,
  onClose,
}: {
  /** The calculated figures of the row, each with the word that names its column when the row has two. */
  readonly items: readonly { readonly indicator: VatIndicator; readonly caption: string | null }[];
  /** Every figure of the row with its amount; an amount of 0 takes the adjustment off. */
  readonly onSave: (changes: readonly { readonly key: string; readonly amount: number }[], reason: string) => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const [amounts, setAmounts] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(
      items.map(({ indicator }) => [indicator.key, indicator.adjustment ? String(indicator.adjustment) : '']),
    ),
  );
  const [reason, setReason] = useState(items.find(({ indicator }) => indicator.reason)?.indicator.reason ?? '');
  const [touched, setTouched] = useState(false);
  const numbers = items.map(({ indicator }) => Number(amounts[indicator.key] || 0));
  const valid = numbers.every((number) => Number.isFinite(number));
  const anyChange = valid && numbers.some((number) => number !== 0);
  const needsReason = anyChange && !reason.trim();
  const hadAdjustment = items.some(({ indicator }) => indicator.adjustment !== 0);
  const codes = items.map(({ indicator }) => indicator.code).join(', ');
  const first = items[0]?.indicator;
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent data-slot='vat-adjust-dialog'>
        <DialogHeader>
          <DialogTitle>{t('vatReturn.adjust.title', { code: codes })}</DialogTitle>
          {first ? <DialogDescription>{t(`vatReturn.label.${first.key}`)}</DialogDescription> : null}
        </DialogHeader>
        {items.map(({ indicator, caption }, at) => {
          const base = indicator.computed ?? indicator.value - indicator.adjustment;
          const number = numbers[at] ?? 0;
          const after = base + (Number.isFinite(number) ? number : 0);
          const id = `vat-adjust-amount-${indicator.key}`;
          return (
            <div key={indicator.key} data-slot='vat-adjust-figure' className='flex flex-col gap-1.5'>
              {items.length > 1 ? (
                <p className='text-sm font-medium'>
                  <span className='me-1.5 font-mono text-xs text-muted-foreground'>{indicator.code}</span>
                  {caption}
                </p>
              ) : null}
              <dl className='grid grid-cols-2 gap-x-4 gap-y-1 text-sm'>
                <dt className='text-muted-foreground'>{t('vatReturn.adjust.computed')}</dt>
                <dd className='text-end tabular-nums'>{format.money(base)}</dd>
                <dt className='text-muted-foreground'>{t('vatReturn.adjust.after')}</dt>
                <dd className='text-end font-semibold tabular-nums'>{format.money(after)}</dd>
              </dl>
              <Label htmlFor={id}>
                {items.length > 1
                  ? t('vatReturn.adjust.amountOf', { code: indicator.code })
                  : t('vatReturn.adjust.amount')}
              </Label>
              <MoneyInput
                id={id}
                value={amounts[indicator.key] ?? ''}
                onChange={(next) => setAmounts((was) => ({ ...was, [indicator.key]: next }))}
                invalid={!Number.isFinite(number)}
                autoFocus={at === 0}
              />
            </div>
          );
        })}
        <p className='text-xs text-muted-foreground'>{t('vatReturn.adjust.amountHint')}</p>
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
          {hadAdjustment ? (
            <Button
              type='button'
              variant='outline'
              className='pointer-coarse:min-h-11 sm:me-auto'
              onClick={() => onSave(items.map(({ indicator }) => ({ key: indicator.key, amount: 0 })), '')}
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
              onSave(
                items.map(({ indicator }, at) => ({ key: indicator.key, amount: numbers[at] ?? 0 })),
                reason.trim(),
              );
            }}
          >
            {t('vatReturn.adjust.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
