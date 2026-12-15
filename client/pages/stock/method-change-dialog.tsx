import { useTranslation } from '@nocobase/i18n/client';
import { Info, Lock } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import {
  FormDialog,
  FormField,
  FormSection,
  OverlayFooter,
  OverlayHeader,
} from '#components/overlay';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { dayText } from '#lib/day-text';

import {
  METHOD_KEY,
  isRefusal,
  useStockWrite,
  type MethodDates,
} from './data.js';

/**
 * "Đổi từ 01/01/…" (docs/design/kho-ui.md, mục 6 và 8; k1-phuong-phap.md 4.9): the one way the valuation method of an item, and the
 * inventory accounting method of the company, change once the ledger has rows. The date is the first day of a fiscal year that has begun
 * (the server's `dates`); a change from a day that already has stock vouchers is refused by the server, in words shown under the form.
 */
export interface MethodChangeProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDone: () => void;
  readonly scope: 'item' | 'company' | 'companyValuation';
  /** The item's name, or the company's: the small line above the title. */
  readonly subject: string;
  readonly itemCode?: string;
  readonly fromValue: string;
  /** The choices of the new method: stored names (an item) or `perpetual` and `periodic` (the company). */
  readonly choices: readonly string[];
  readonly dates: MethodDates | undefined;
  /** An item: its quantity and value now, for "Tồn hiện nay". */
  readonly stock?: {
    readonly qty: number;
    readonly value: string;
    readonly qtyText: string;
  };
}

export function MethodChangeDialog({
  open,
  onClose,
  onDone,
  scope,
  subject,
  itemCode,
  fromValue,
  choices,
  dates,
  stock,
}: MethodChangeProps): ReactElement {
  const { t } = useTranslation();
  const write = useStockWrite();
  // The inventory accounting method (perpetual or periodic) changes only from a year that has begun; the others may wait for a day to come.
  const list = (dates?.dates ?? []).filter(
    (item) => scope !== 'company' || item.future !== true,
  );
  const [picked, setPicked] = useState<string>();
  const [toValue, setToValue] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  // The day to come first: a method set for it waits (Q12); the begun years follow, newest first.
  const day =
    picked ??
    list.find((item) => item.future)?.startDate ??
    list[0]?.startDate ??
    '';
  const chosen = list.find((item) => item.startDate === day);
  const name = (value: string): string =>
    scope === 'company'
      ? t(`stockUi.inventoryMethods.${value}.label`)
      : t(`stockUi.methods.${METHOD_KEY[value] ?? value}.label`);
  const submit = async (): Promise<void> => {
    if (!toValue || !day) return;
    setBusy(true);
    setProblem(undefined);
    try {
      await write(
        'POST',
        scope === 'company'
          ? 'stock/valuation/method-changes/company'
          : scope === 'companyValuation'
            ? 'stock/valuation/method-changes/company-valuation'
            : 'stock/valuation/method-changes/item',
        scope === 'item'
          ? { itemCode, toMethod: toValue, effectiveDate: day }
          : { toMethod: toValue, effectiveDate: day },
        ['stock/method-changes', 'documents/item', 'stock/panel'],
      );
      onDone();
      onClose();
    } catch (error) {
      setProblem(
        isRefusal(error) &&
          error.reason &&
          t(`accounting.errors.${error.reason}`, { defaultValue: '' })
          ? t(`accounting.errors.${error.reason}`)
          : t('stockUi.change.failed'),
      );
    } finally {
      setBusy(false);
    }
  };
  const yearOf = (start: string): string => start.slice(0, 4);
  // "Đến hết": the day before the change takes effect.
  const untilOf = (start: string): string => {
    const before = new Date(`${start}T00:00:00Z`);
    before.setUTCDate(before.getUTCDate() - 1);
    return before.toISOString().slice(0, 10);
  };
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      size='md'
      busy={busy}
      header={
        <OverlayHeader
          eyebrow={subject}
          title={t(
            scope === 'company'
              ? 'stockUi.change.titleCompany'
              : scope === 'companyValuation'
                ? 'stockUi.change.titleValuation'
                : 'stockUi.change.titleItem',
          )}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t(
              chosen?.future
                ? 'stockUi.change.schedule'
                : 'stockUi.change.apply',
            ),
            onClick: () => void submit(),
            disabled: !toValue || !day,
            busy,
          }}
          cleanText={<span aria-hidden />}
          cancelLabel={t('actions.cancel')}
          onCancel={onClose}
        />
      }
    >
      <FormSection columns={2}>
        <FormField label={t('stockUi.change.from')} id='stock-change-from'>
          {list.length > 1 ? (
            <Select
              value={day}
              onValueChange={(next) => setPicked(String(next))}
              items={list.map((item) => ({
                value: item.startDate,
                label: dayText(item.startDate),
              }))}
            >
              <SelectTrigger
                id='stock-change-from'
                className='w-full pointer-coarse:min-h-11'
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {list.slice(0, 7).map((item) => (
                  <SelectItem key={item.startDate} value={item.startDate}>
                    {t('stockUi.change.dayYear', {
                      day: dayText(item.startDate),
                      year: yearOf(item.startDate),
                    })}
                    {item.future ? ` (${t('stockUi.change.futureTag')})` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div
              id='stock-change-from'
              data-slot='locked-value'
              className='flex min-h-8 items-center gap-2 rounded-md border border-dashed px-2.5 text-sm pointer-coarse:min-h-11'
            >
              <Lock aria-hidden className='size-3.5 text-muted-foreground' />
              {day
                ? t('stockUi.change.dayYear', {
                    day: dayText(day),
                    year: yearOf(day),
                  })
                : t('stockUi.change.noDay')}
            </div>
          )}
        </FormField>
        <FormField label={t('stockUi.change.to')} id='stock-change-to' required>
          <Select
            value={toValue ?? null}
            items={choices
              .filter((value) => value !== fromValue)
              .map((value) => ({ value, label: name(value) }))}
            onValueChange={(next) =>
              setToValue(next ? String(next) : undefined)
            }
          >
            <SelectTrigger
              id='stock-change-to'
              className='w-full pointer-coarse:min-h-11'
            >
              <SelectValue placeholder={t('stockUi.change.toPlaceholder')} />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {choices
                .filter((value) => value !== fromValue)
                .map((value) => (
                  <SelectItem key={value} value={value}>
                    {name(value)}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </FormField>
      </FormSection>
      <FormSection title={t('stockUi.change.whenChanged')}>
        <dl className='grid gap-2 text-sm'>
          <div className='flex items-baseline justify-between gap-4'>
            <dt className='text-muted-foreground'>
              {t('stockUi.change.untilEnd', {
                day: chosen ? dayText(untilOf(chosen.startDate)) : '',
              })}
            </dt>
            <dd className='text-right font-medium'>
              {t('stockUi.change.stillUses', { method: name(fromValue) })}
            </dd>
          </div>
          <div className='flex items-baseline justify-between gap-4'>
            <dt className='text-muted-foreground'>
              {t('stockUi.change.opening', {
                day: chosen ? dayText(untilOf(chosen.startDate)) : '',
              })}
            </dt>
            <dd className='text-right font-medium'>
              {t('stockUi.change.keepsValue')}
            </dd>
          </div>
          {stock ? (
            <div className='flex items-baseline justify-between gap-4'>
              <dt className='text-muted-foreground'>
                {t('stockUi.change.nowStock')}
              </dt>
              <dd className='text-right font-medium'>
                {stock.qtyText}, {stock.value}
              </dd>
            </div>
          ) : null}
        </dl>
        <p
          data-slot='change-note'
          className='flex gap-2 rounded-lg border p-3 text-sm text-muted-foreground'
        >
          <Info aria-hidden className='mt-0.5 size-4 shrink-0 text-primary' />
          <span>
            {t(
              scope === 'company'
                ? 'stockUi.change.noteCompany'
                : scope === 'companyValuation'
                  ? 'stockUi.change.noteValuation'
                  : 'stockUi.change.noteItem',
              { day: chosen ? dayText(chosen.startDate) : '' },
            )}
          </span>
        </p>
        {problem ? (
          <p
            role='alert'
            data-slot='change-problem'
            className='text-sm text-destructive'
          >
            {problem}
          </p>
        ) : null}
      </FormSection>
    </FormDialog>
  );
}
