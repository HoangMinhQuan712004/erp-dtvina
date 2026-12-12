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
import { DrawerActions, FieldError } from '#components/overlay';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';

import { useNumberingType } from './data.js';
import type { NumberingOutlet } from './index.js';
import { countsPerUnit, PARAM, refusalOf, seriesPath } from './model.js';

/**
 * Opened without a type (a link to `next/:id` alone, an old bookmark) or on a type that could not be read, the drawer
 * has nothing to work on: it goes back to the page, where the type is chosen or the error explained.
 */
export default function NextNumberDrawer(): ReactElement {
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
 * Đặt số tiếp theo (`next/:seriesId`): the next number of one period of a pattern, and of one unit when it counts per
 * unit. The period's current next number is read again whenever the day or unit changes, and the new one must not be
 * below it (the server refuses with `NUMBERING_NEXT_TOO_LOW` too); that lowest number is the hint in the box.
 */
function NextNumberForm(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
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
  const [left, setLeft] = useState(false);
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
  const valueMessage =
    submitted || (left && value)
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

  return (
    <RouteDrawer
      title={t('numbering.admin.next.title')}
      closeTo={closeTo}
      resizeKey='numbering.next'
      footer={
        <DrawerActions
          primary={t('numbering.admin.next.save')}
          form={formId}
          busy={busy}
          disabled={!series}
          error={
            error && !refusal.field
              ? t(refusal.key ?? 'numbering.admin.failed')
              : undefined
          }
        />
      }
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
          className='flex flex-col gap-4'
          onSubmit={(event) => {
            event.preventDefault();
            return save();
          }}
        >
          <div className='flex items-baseline justify-between gap-3 rounded-md bg-muted/60 px-4 py-3'>
            <span className='text-sm text-muted-foreground'>
              {t('numbering.admin.next.current')}
            </span>
            <span
              className='font-mono text-lg font-semibold break-all'
              aria-live='polite'
            >
              {current.loading && !current.data
                ? '…'
                : (series.next ?? '–')}
            </span>
          </div>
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
              {unitMessage ? <FieldError>{unitMessage}</FieldError> : null}
            </div>
          ) : null}
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor={`${id}-value`}>
              {t('numbering.admin.next.value')}
            </Label>
            <Input
              id={`${id}-value`}
              name='next'
              inputMode='numeric'
              value={value}
              placeholder={String(min)}
              className='w-40 tabular-nums'
              aria-invalid={Boolean(nextMessage) || undefined}
              aria-describedby={nextMessage ? `${id}-value-error` : undefined}
              onBlur={() => setLeft(true)}
              onChange={(event) => {
                setValue(event.target.value);
                if (refusal.field === 'next') setError(undefined);
              }}
            />
            {nextMessage ? (
              <FieldError id={`${id}-value-error`}>{nextMessage}</FieldError>
            ) : null}
          </div>
        </FeedbackForm>
      )}
    </RouteDrawer>
  );
}
