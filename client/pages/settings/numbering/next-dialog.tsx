import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useId, useState, type ReactElement } from 'react';
import {
  Navigate,
  useNavigate,
  useOutletContext,
  useParams,
  useResolvedPath,
  useSearchParams,
} from 'react-router';

import { DatePicker } from '#components/date-picker';
import { FeedbackForm } from '#components/feedback-form';
import { Loading } from '#components/loading';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { OverlayHeader, TileLead } from '#components/overlay';
import { ListOrdered } from 'lucide-react';
import { RouteDialog } from '#components/route-dialog';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';

import { useNumberingType, usePeriodLabel } from './data.js';
import type { NumberingOutlet } from './index.js';
import { countsPerUnit, PARAM, refusalOf, seriesPath } from './model.js';
import { PatternChips } from './parts.js';

/**
 * Opened without a type (a link to `new` alone, an old bookmark) or on a type that could not be read, the dialog has
 * nothing to work on: it goes back to the page, where the type is chosen or the error explained (owner check,
 * 2026-11-21: it used to spin forever).
 */
export default function NextNumberDialog(): ReactElement {
  const outlet = useOutletContext<NumberingOutlet | undefined>();
  const [params] = useSearchParams();
  const parent = useResolvedPath('..').pathname;
  if (!params.get(PARAM.type) || (outlet?.error && !outlet.state))
    return (
      <Navigate
        replace
        to={{ pathname: parent, search: params.size ? `?${params}` : '' }}
      />
    );
  return <NextNumberForm />;
}

/**
 * Đặt số tiếp theo (`:seriesId/next`): the next number of one period of a pattern, and of one unit when it counts per
 * unit. The period's current next number is read again whenever the day or unit changes, and the new one must not be
 * below it (the server refuses with `NUMBERING_NEXT_TOO_LOW` too).
 */
function NextNumberForm(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const periodLabel = usePeriodLabel();
  const outlet = useOutletContext<NumberingOutlet | undefined>();
  const { seriesId } = useParams();
  const [params] = useSearchParams();
  const parent = useResolvedPath('..').pathname;
  const closeTo = { pathname: parent, search: params.size ? `?${params}` : '' };
  const id = useId();
  const formId = `${id}-form`;
  const [date, setDate] = useState(outlet?.date ?? '');
  const [unitId, setUnitId] = useState<string | null>(outlet?.unitId ?? null);
  const [value, setValue] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  const type = outlet?.state?.type ?? null;
  const known = outlet?.state?.series.find((item) => item.id === seriesId);
  const perUnit = known ? countsPerUnit(known.pattern) : false;
  // The pattern's counter for the chosen day and unit.
  const current = useNumberingType(known ? type : null, {
    date: date || undefined,
    unitId: perUnit ? unitId : null,
  });
  const series =
    current.data?.data.series.find((item) => item.id === seriesId) ?? known;
  const min = series?.nextValue ?? 1;
  const number = Number(value);
  const whole = /^\d+$/u.test(value.trim()) && number >= 1;
  const refusal = refusalOf(error);
  const valueMessage = submitted
    ? !whole
      ? t('numbering.admin.next.invalid')
      : number < min
        ? t('numbering.admin.next.tooLow', { min })
        : undefined
    : undefined;
  const nextMessage =
    valueMessage ??
    (refusal.field === 'next' && refusal.key ? t(refusal.key) : undefined);
  const unitMessage =
    refusal.field === 'unitId' && refusal.key ? t(refusal.key) : undefined;

  const save = async () => {
    setSubmitted(true);
    if (!series || !whole || number < min) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.request({
        path: `${seriesPath(series.id)}/next`,
        method: 'PUT',
        json: {
          next: number,
          ...(perUnit && unitId ? { unitId } : {}),
          ...(series.reset !== 'never' && date ? { date } : {}),
        },
      });
      toaster.show({ type: 'success', title: t('numbering.admin.next.saved') });
      outlet?.reload();
      void navigate(closeTo, { replace: true });
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  const dialogTitle = t('numbering.admin.next.title');
  return (
    <RouteDialog
      title={dialogTitle}
      size='md'
      description={
        series
          ? t('numbering.admin.next.description', { pattern: series.pattern })
          : undefined
      }
      header={
        <OverlayHeader
          lead={<TileLead icon={ListOrdered} tone='teal' />}
          title={dialogTitle}
          description={
            series
              ? t('numbering.admin.next.description', {
                  pattern: series.pattern,
                })
              : undefined
          }
        />
      }
      status={{
        primary: {
          label: t('numbering.admin.next.save'),
          form: formId,
          busy,
          disabled: !series,
          pendingLabel: t('settings.saving'),
        },
        changed: value ? [t('numbering.admin.next.value')] : [],
        onUndo: () => setValue(''),
        errorCount: nextMessage ? 1 : 0,
        note: series
          ? t('numbering.admin.next.description', { pattern: series.pattern })
          : undefined,
        onCancel: () => void navigate(closeTo, { replace: true }),
      }}
      closeTo={closeTo}
    >
      {!outlet?.state ? (
        <Loading />
      ) : !series ? (
        <Alert variant='destructive'>
          <AlertDescription className='text-pretty'>
            {t('numbering.errors.NUMBERING_SERIES_NOT_FOUND')}
          </AlertDescription>
        </Alert>
      ) : (
        <FeedbackForm
          id={formId}
          noValidate
          submitting={busy}
          values={() => ({ value })}
          savedValues={{ value: '' }}
          error={error && !refusal.field ? error : undefined}
          errorContent={
            error && !refusal.field
              ? t(refusal.key ?? 'numbering.admin.failed')
              : undefined
          }
          className='flex flex-col gap-4'
          onSubmit={(event) => {
            event.preventDefault();
            return save();
          }}
        >
          <PatternChips pattern={series.pattern} />
          {series.reset !== 'never' ? (
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor={`${id}-date`}>
                {t('numbering.admin.next.date')}
              </Label>
              <DatePicker
                id={`${id}-date`}
                label={t('numbering.admin.next.date')}
                value={date}
                onChange={setDate}
              />
              <span className='text-xs text-muted-foreground'>
                {t('numbering.admin.next.period', {
                  period: periodLabel(series.reset, series.periodKey),
                })}
              </span>
            </div>
          ) : null}
          {perUnit ? (
            <div className='flex flex-col gap-1.5'>
              <Label>{t('numbering.admin.at.unit')}</Label>
              <OrgUnitPicker
                label={t('numbering.admin.at.unit')}
                value={unitId}
                invalid={Boolean(unitMessage)}
                onChange={(unit) => {
                  setUnitId(unit);
                  if (refusal.field === 'unitId') setError(undefined);
                }}
              />
              {unitMessage ? (
                <p className='text-xs text-destructive'>{unitMessage}</p>
              ) : null}
            </div>
          ) : null}
          <div className='flex items-baseline justify-between gap-3 rounded-md border p-3 text-sm'>
            <span className='text-muted-foreground'>
              {t('numbering.admin.next.current')}
            </span>
            <span className='font-mono break-all' aria-live='polite'>
              {current.loading && !current.data
                ? '…'
                : (series.next ?? t('numbering.admin.nextPerUnit'))}
            </span>
          </div>
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor={`${id}-value`}>
              {t('numbering.admin.next.value')}
            </Label>
            <Input
              id={`${id}-value`}
              name='next'
              inputMode='numeric'
              value={value}
              aria-invalid={Boolean(nextMessage) || undefined}
              aria-describedby={`${id}-value-hint`}
              onChange={(event) => {
                setValue(event.target.value);
                if (refusal.field === 'next') setError(undefined);
              }}
            />
            <p
              id={`${id}-value-hint`}
              className={
                nextMessage
                  ? 'text-xs text-destructive'
                  : 'text-xs text-muted-foreground'
              }
            >
              {nextMessage ?? t('numbering.admin.next.valueHint', { min })}
            </p>
          </div>
        </FeedbackForm>
      )}
    </RouteDialog>
  );
}
