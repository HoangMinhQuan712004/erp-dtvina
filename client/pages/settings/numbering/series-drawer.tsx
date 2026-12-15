import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { HistoryIcon, LockIcon, PencilIcon } from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import {
  Navigate,
  useNavigate,
  useOutletContext,
  useParams,
  useResolvedPath,
  useSearchParams,
} from 'react-router';

import { FeedbackForm } from '#components/feedback-form';
import {
  ConditionSentences,
  type SentenceCondition,
  type SentenceField,
  type SentenceOp,
} from '#components/condition-sentences';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { DrawerActions, FieldError } from '#components/overlay';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { RouteDrawer } from '#components/route-drawer';
import { SegmentedButtons } from '#components/segmented-buttons';
import { TouchSwitch } from '#components/touch-switch';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { UserPicker } from '../organization/user-picker.js';
import { buildListPath, useListData } from '#hooks/use-list-data';
import {
  useNumberingHistory,
  useValueLabels,
  type ConditionField,
} from './data.js';
import type { NumberingOutlet } from './index.js';
import { ConditionSummary } from './parts.js';
import {
  buildPattern,
  conditionValue,
  COUNTER_DIGITS,
  countsPerUnit,
  DEFAULT_PIECES,
  listOf,
  NUMBERING_RESETS,
  PARAM,
  parsePieces,
  PATTERN_CODES,
  refusalOf,
  resetOfPieces,
  samplePattern,
  seriesPath,
  today,
  typePath,
  valueText,
  type ConditionOp,
  type NumberingReset,
  type NumberingSeries,
  type Pieces,
} from './model.js';

/** A row of the conditions editor; `key` only tells rows apart while editing and is never sent. */
let nextConditionKey = 0;
const conditionKey = () => `condition-${(nextConditionKey += 1)}`;

interface ConditionDraft {
  readonly key: string;
  readonly field: string;
  readonly op: ConditionOp;
  readonly text: string;
}

/** What the drawer edits: the pattern's text and, beside it, the pieces and mode that make it. */
interface Work {
  readonly pattern: string;
  readonly reset: NumberingReset;
  readonly conditions: readonly ConditionDraft[];
  readonly active: boolean;
  readonly pieces: Pieces;
  /** "Gõ mẫu": the pattern is typed as text, not built from pieces. */
  readonly typed: boolean;
}

const MAX_CONDITIONS = 10;

const SEP_NAMES = {
  '-': 'dash',
  '/': 'slash',
  '.': 'dot',
  '': 'none',
} as const;
type SepName = (typeof SEP_NAMES)[keyof typeof SEP_NAMES];
const sepOf = (name: SepName): string =>
  Object.entries(SEP_NAMES).find(([, value]) => value === name)?.[0] ?? '-';

function workOf(
  series: NumberingSeries | undefined,
  replacing?: NumberingSeries,
  preferredField = '',
): Work {
  // "Đổi mẫu số": a new pattern that takes the place of a used one, with its conditions and reset to start from
  // (docs/design/lam-lai-chung-tu.md, mục 3.2). The old one is turned off when this one is saved.
  if (!series && replacing) {
    const base = workOf(replacing);
    return {
      ...base,
      pattern: '',
      pieces: DEFAULT_PIECES,
      typed: false,
      active: true,
    };
  }
  if (!series)
    return {
      pattern: buildPattern(DEFAULT_PIECES),
      reset: resetOfPieces(DEFAULT_PIECES),
      conditions: [
        { key: 'condition-0', field: preferredField, op: 'eq', text: '' },
      ],
      active: true,
      pieces: DEFAULT_PIECES,
      typed: false,
    };
  const pieces = parsePieces(series.pattern);
  return {
    pattern: series.pattern,
    reset: series.reset,
    conditions: series.conditions.map((condition, index) => ({
      key: `condition-${index}`,
      field: condition.field,
      op: condition.op,
      text: valueText(condition.value),
    })),
    active: series.active,
    pieces: pieces ?? DEFAULT_PIECES,
    typed: !pieces,
  };
}

type Preview =
  | { readonly status: 'idle' }
  | { readonly status: 'checking' }
  | { readonly status: 'needsUnit' }
  | { readonly status: 'ready'; readonly number: string }
  | {
      readonly status: 'refused';
      readonly key: string;
      readonly field?: string;
    };

/**
 * The drawer's shape while its type is still read (brief-2, Lỗi 2): the fields on the left and the "Số tiếp theo sẽ cấp"
 * block on the right, in the same grid as the loaded form, so nothing jumps and the panel is never empty.
 */
function SeriesSkeleton(): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-slot='series-skeleton'
      aria-busy='true'
      className='grid gap-4 md:grid-cols-[minmax(0,1fr)_15.5rem] md:gap-0'
    >
      <div className='flex min-w-0 flex-col gap-4 md:pr-5'>
        {[0, 1, 2].map((index) => (
          <div key={index} className='flex flex-col gap-1.5'>
            <Skeleton className='h-4 w-28' />
            <Skeleton className='h-9 w-full' />
          </div>
        ))}
      </div>
      <aside className='order-first flex min-w-0 flex-col gap-3 md:order-none md:border-l md:pl-5'>
        <div className='bg-muted/60 flex flex-col gap-2 rounded-lg border p-3'>
          <span className='text-center text-xs text-muted-foreground'>
            {t('numberingRedo.nextLabel')}
          </span>
          <Skeleton className='mx-auto h-7 w-40' />
        </div>
      </aside>
    </div>
  );
}

/**
 * Opened without a type (a link to `new` alone, an old bookmark) or on a type that could not be read, the drawer has
 * nothing to work on: it goes back to the page, where the type is chosen or the error explained.
 */
export default function SeriesDrawer(): ReactElement {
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
  return <SeriesForm />;
}

/**
 * Thêm mẫu and Sửa mẫu (`new`, `edit/:seriesId`): a drawer over the type (docs/design/lam-lai-5-module.md, "Đánh số
 * chứng từ"). The number is built from pieces (prefix, date parts, unit, running number, separator) with the number it
 * makes shown large at the top and changing as a piece is pressed; "Gõ mẫu" types the pattern as text. The server's
 * preview checks it, and every refusal shows under the field it concerns, after the field was left or on save.
 */
function SeriesForm(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const outlet = useOutletContext<NumberingOutlet | undefined>();
  const { seriesId } = useParams();
  const [params] = useSearchParams();
  const parent = useResolvedPath('..').pathname;
  const closeTo = { pathname: parent, search: params.size ? `?${params}` : '' };
  const state = outlet?.state;
  const series = seriesId
    ? state?.series.find((item) => item.id === seriesId)
    : undefined;
  const id = useId();
  const formId = `${id}-form`;
  const editing = Boolean(seriesId);
  const missing = editing && state !== undefined && !series;
  const valueLabel = useValueLabels(
    state?.type ?? null,
    outlet?.fields,
    series?.conditions ?? [],
  );
  const history = useNumberingHistory(editing ? state?.type : undefined);

  const replacing = !seriesId
    ? state?.series.find((item) => item.id === params.get(PARAM.replace))
    : undefined;
  const source = series ?? replacing ?? 'new';
  // A new pattern starts on the field the type's patterns already use most, so its value is one tap away.
  const preferredField = useMemo(() => {
    const uses = new Map<string, number>();
    for (const item of state?.series ?? [])
      for (const condition of item.conditions)
        uses.set(condition.field, (uses.get(condition.field) ?? 0) + 1);
    const known = outlet?.fields;
    return (
      [...uses.entries()]
        .filter(
          ([field]) =>
            !known?.length || known.some((item) => item.name === field),
        )
        .sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
    );
  }, [state, outlet?.fields]);
  const initial = useMemo(
    () => workOf(series, replacing, preferredField),
    [series, replacing, preferredField],
  );
  const [edited, setEdited] = useState<{ source: unknown; work: Work }>();
  const work = edited && edited.source === source ? edited.work : initial;
  const setWork = (next: Work) => setEdited({ source, work: next });

  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  // Thêm mẫu retried after a lost answer adds one pattern (submission.md; numbering.md, "Submission keys").
  const submission = useSubmission();
  const [error, setError] = useState<unknown>();
  const [previewUnit, setPreviewUnit] = useState<string | null>(
    outlet?.unitId ?? null,
  );
  const patternRef = useRef<HTMLInputElement>(null);

  const locked = Boolean(series?.used);
  const isDefault = Boolean(series?.isDefault);
  const refusal = refusalOf(error);
  const canPieces = work.typed ? Boolean(parsePieces(work.pattern)) : true;

  // Client checks, before anything is sent; the server checks again.
  const prefixMissing = work.typed
    ? !work.pattern.trim()
    : !work.pieces.prefix.trim();
  // Nothing is asked of the server until there is a prefix to ask about: a pattern without one is refused (400).
  const preview = usePreview(
    state?.type,
    prefixMissing ? '' : work.pattern,
    work.reset,
    previewUnit,
    outlet?.date,
  );
  const patternMissing = submitted && prefixMissing;
  const conditionsNeeded = !isDefault;
  const noCondition =
    submitted && conditionsNeeded && work.conditions.length === 0;
  const incomplete =
    submitted &&
    conditionsNeeded &&
    work.conditions.some(
      (condition) =>
        !condition.field.trim() ||
        (condition.op === 'in'
          ? !listOf(condition.text).length
          : !condition.text.trim()),
    );

  const fieldMessage = (field: string): ReactNode => {
    if (refusal.field === field && refusal.key) return t(refusal.key);
    if (
      (touched || submitted) &&
      field === preview.field &&
      preview.status === 'refused' &&
      !locked &&
      !prefixMissing
    )
      return t(preview.key);
    return undefined;
  };
  const patternMessage = patternMissing
    ? t(
        work.typed
          ? 'numbering.admin.editor.patternRequired'
          : 'numberingRedo.prefixRequired',
      )
    : fieldMessage('pattern');
  const resetMessage = fieldMessage('reset');
  const conditionsMessage = noCondition
    ? t('numbering.admin.editor.conditionRequired')
    : incomplete
      ? t('numbering.admin.editor.conditionIncomplete')
      : fieldMessage('conditions');

  const clearRefusal = (field: string) => {
    if (refusal.field === field) setError(undefined);
  };
  /** A piece pressed: the pattern follows, and so does when it starts again, until the person sets that. */
  const setPieces = (pieces: Pieces) => {
    if (locked) return;
    setWork({
      ...work,
      pieces,
      pattern: buildPattern(pieces),
      reset: resetOfPieces(pieces),
    });
    clearRefusal('pattern');
    clearRefusal('reset');
  };
  const setTyped = (typed: boolean) => {
    if (typed) setWork({ ...work, typed });
    else {
      const pieces = parsePieces(work.pattern);
      if (pieces) setWork({ ...work, typed, pieces });
    }
  };

  const insert = (code: string) => {
    if (locked) return;
    const input = patternRef.current;
    const start = input?.selectionStart ?? work.pattern.length;
    const end = input?.selectionEnd ?? work.pattern.length;
    const next = work.pattern.slice(0, start) + code + work.pattern.slice(end);
    setWork({ ...work, pattern: next });
    clearRefusal('pattern');
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + code.length, start + code.length);
    });
  };

  const save = async () => {
    setSubmitted(true);
    if (!state) return;
    if (prefixMissing) {
      patternRef.current?.focus();
      return;
    }
    const conditions = work.conditions.map((condition) => ({
      field: condition.field.trim(),
      op: condition.op,
      value: conditionValue(condition.op, condition.text),
    }));
    if (
      conditionsNeeded &&
      (!conditions.length ||
        conditions.some(
          (condition) =>
            !condition.field ||
            (Array.isArray(condition.value)
              ? !condition.value.length
              : !condition.value),
        ))
    )
      return;
    setBusy(true);
    setError(undefined);
    try {
      if (series) {
        const changes: Record<string, unknown> = {};
        if (!locked && work.pattern.trim() !== series.pattern)
          changes.pattern = work.pattern.trim();
        if (!locked && work.reset !== series.reset) changes.reset = work.reset;
        if (!isDefault) {
          changes.conditions = conditions;
          if (work.active !== series.active) changes.active = work.active;
        }
        await api.request({
          path: seriesPath(series.id),
          method: 'PATCH',
          json: changes,
        });
        toaster.show({
          type: 'success',
          title: t('numbering.admin.editor.saved'),
        });
      } else {
        const path = `${typePath(state.type)}/series`;
        const json = {
          pattern: work.pattern.trim(),
          reset: work.reset,
          conditions,
        };
        // The server's prefix rule counts turned-off patterns too (their numbers stay in the registry), so the new pattern
        // must start with other fixed text whatever happens to the old one; the old one is turned off only after the new
        // one was kept, so a refused pattern changes nothing.
        const retire = replacing?.active ? replacing : undefined;
        const added = await submission.run({ path, json }, (key, signal) =>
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
        if (!added) return;
        if (retire)
          await api.request({
            path: seriesPath(retire.id),
            method: 'PATCH',
            json: { active: false },
          });
        toaster.show({
          type: 'success',
          title: t('numbering.admin.editor.created'),
        });
      }
      outlet?.reload();
      void navigate(closeTo, { replace: true });
    } catch (next) {
      settleSubmission(submission, next);
      setError(next);
      const field = refusalOf(next).field;
      if (field === 'pattern') patternRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  /** "Ngừng dùng mẫu" / "Dùng lại mẫu": the same switch the row's ⋯ menu has, kept at the foot of the drawer. */
  const toggleActive = async () => {
    if (!series) return;
    setBusy(true);
    try {
      await api.request({
        path: seriesPath(series.id),
        method: 'PATCH',
        json: { active: !series.active },
      });
      toaster.show({
        type: 'success',
        title: t('numbering.admin.saved'),
      });
      outlet?.reload();
      void navigate(closeTo, { replace: true });
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  const title = t(
    editing
      ? 'numbering.admin.editor.editTitle'
      : replacing
        ? 'chungTu.numbering.replaceTitle'
        : 'numbering.admin.editor.createTitle',
  );
  // "Sửa mẫu số: Thu tiền": the pattern is named by what it applies to, and the line under says which type and case.
  const named = series
    ? series.isDefault || !series.conditions.length
      ? t('numberingRedo.defaultName')
      : series.conditions
          .map((condition) =>
            (Array.isArray(condition.value)
              ? (condition.value as readonly string[])
              : [valueText(condition.value)]
            )
              .map((value) => valueLabel(condition.field, value))
              .join(', '),
          )
          .join(', ')
    : '';
  const drawerTitle = series
    ? t('numberingRedo.editTitleNamed', { name: named })
    : title;
  const subtitle = series ? (
    <span>
      {outlet?.title ? `${outlet.title}: ` : ''}
      <ConditionSummary
        conditions={series.conditions}
        isDefault={series.isDefault}
        kind={state?.kind ?? 'document'}
        fields={outlet?.fields}
        valueLabel={valueLabel}
        loading={outlet?.fieldsLoading ?? false}
      />
    </span>
  ) : undefined;
  const generalError =
    error && !refusal.field
      ? t(
          isPendingSubmission(error)
            ? PENDING_SUBMISSION_MESSAGE
            : (refusal.key ?? 'numbering.admin.failed'),
        )
      : undefined;
  // The number a person will see first: the server's answer once it came, the pattern written out here until then.
  const shown =
    // An existing pattern left as it is shows the number it issues next, not the first number it ever issued.
    series?.next &&
    work.pattern.trim() === series.pattern &&
    work.reset === series.reset
      ? series.next
      : preview.status === 'ready'
        ? preview.number
        : samplePattern(
            work.typed || work.pieces.prefix
              ? work.pattern
              : buildPattern({ ...work.pieces, prefix: 'PT' }),
            outlet?.date ?? today(),
          );

  return (
    <RouteDrawer
      title={drawerTitle}
      description={subtitle}
      closeTo={closeTo}
      className={DRAWER_WIDTH.numberingSeries}
      resizeKey='numbering.series'
      footer={
        <DrawerActions
          primary={t('numbering.admin.editor.save')}
          form={formId}
          busy={busy}
          disabled={!state || missing}
          error={generalError}
          extra={
            series && !isDefault ? (
              <Button
                type='button'
                variant='ghost'
                disabled={busy}
                data-testid='numbering-stop'
                className='text-destructive hover:text-destructive pointer-coarse:min-h-11 mr-auto'
                onClick={() => void toggleActive()}
              >
                {t(
                  series.active
                    ? 'numberingRedo.stopSeries'
                    : 'numberingRedo.resumeSeries',
                )}
              </Button>
            ) : undefined
          }
        />
      }
    >
      {!state ? (
        <SeriesSkeleton />
      ) : missing ? (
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
          values={() => ({
            pattern: work.pattern,
            reset: work.reset,
            conditions: work.conditions,
            active: work.active,
          })}
          savedValues={{
            pattern: initial.pattern,
            reset: initial.reset,
            conditions: initial.conditions,
            active: initial.active,
          }}
          className='grid gap-4 md:grid-cols-[minmax(0,1fr)_15.5rem] md:gap-0'
          onSubmit={(event) => {
            event.preventDefault();
            return save();
          }}
        >
          <div className='flex min-w-0 flex-col gap-4 md:pr-5'>
            {replacing ? (
              <p className='text-sm text-muted-foreground'>
                {t('numberingRedo.replaceNote')}
              </p>
            ) : null}
            {locked ? (
              <p className='flex items-start gap-2 text-sm text-muted-foreground'>
                <LockIcon className='mt-0.5 size-4 shrink-0' aria-hidden />
                {t('numbering.admin.usedHint')}
              </p>
            ) : null}
            <div className='flex flex-col gap-3'>
              {work.typed ? (
                <div className='flex flex-col gap-1.5'>
                  <Label htmlFor={`${id}-pattern`}>
                    {t('numbering.admin.editor.pattern')}
                  </Label>
                  <Input
                    id={`${id}-pattern`}
                    ref={patternRef}
                    name='pattern'
                    value={work.pattern}
                    maxLength={100}
                    readOnly={locked}
                    autoCapitalize='characters'
                    spellCheck={false}
                    className='font-mono'
                    placeholder='HD-{YYYY}-{#####}'
                    aria-invalid={Boolean(patternMessage) || undefined}
                    aria-describedby={
                      patternMessage ? `${id}-pattern-error` : undefined
                    }
                    onBlur={() => setTouched(true)}
                    onChange={(event) => {
                      setWork({ ...work, pattern: event.target.value });
                      clearRefusal('pattern');
                    }}
                  />
                  {patternMessage ? (
                    <FieldError id={`${id}-pattern-error`}>
                      {patternMessage}
                    </FieldError>
                  ) : null}
                  {!locked ? (
                    <div
                      role='group'
                      aria-label={t('numbering.admin.editor.insert')}
                      className='grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap'
                    >
                      {PATTERN_CODES.map((code) => (
                        <Button
                          key={code}
                          type='button'
                          variant='outline'
                          size='sm'
                          className='px-1.5 font-mono text-xs sm:px-2.5 sm:text-sm'
                          title={t(`numbering.admin.editor.codes.${code}`)}
                          aria-label={`${t('numbering.admin.editor.insert')}: ${t(`numbering.admin.editor.codes.${code}`)}`}
                          onClick={() => insert(`{${code}}`)}
                        >
                          {`{${code}}`}
                        </Button>
                      ))}
                      {[4, 5, 6].map((digits) => (
                        <Button
                          key={digits}
                          type='button'
                          variant='outline'
                          size='sm'
                          className='px-1.5 font-mono text-xs sm:px-2.5 sm:text-sm'
                          title={t('numbering.admin.editor.codes.counter', {
                            digits,
                          })}
                          aria-label={`${t('numbering.admin.editor.insert')}: ${t('numbering.admin.editor.codes.counter', { digits })}`}
                          onClick={() => insert(`{${'#'.repeat(digits)}}`)}
                        >
                          {`{${'#'.repeat(digits)}}`}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <PiecesEditor
                  id={id}
                  pieces={work.pieces}
                  locked={locked}
                  message={patternMessage}
                  inputRef={patternRef}
                  onBlur={() => setTouched(true)}
                  onChange={setPieces}
                />
              )}
              <TouchSwitch
                id={`${id}-typed`}
                checked={work.typed}
                disabled={locked || !canPieces}
                onCheckedChange={setTyped}
                label={t('numberingRedo.typed')}
              />
            </div>
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor={`${id}-reset`}>
                {t('numberingRedo.columns.reset')}
              </Label>
              <Select
                items={NUMBERING_RESETS.map((reset) => ({
                  value: reset,
                  label: t(`numbering.admin.reset.${reset}`),
                }))}
                value={work.reset}
                disabled={locked}
                onValueChange={(value) => {
                  setWork({ ...work, reset: value as NumberingReset });
                  clearRefusal('reset');
                }}
              >
                <SelectTrigger
                  id={`${id}-reset`}
                  className='w-full'
                  aria-invalid={Boolean(resetMessage) || undefined}
                  aria-describedby={
                    resetMessage ? `${id}-reset-error` : undefined
                  }
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NUMBERING_RESETS.map((reset) => (
                    <SelectItem key={reset} value={reset}>
                      {t(`numbering.admin.reset.${reset}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {resetMessage ? (
                <FieldError id={`${id}-reset-error`}>{resetMessage}</FieldError>
              ) : null}
            </div>
            {countsPerUnit(work.pattern) ? (
              <div className='flex flex-col gap-1.5'>
                <Label>{t('numbering.admin.editor.previewUnit')}</Label>
                <OrgUnitPicker
                  label={t('numbering.admin.editor.previewUnit')}
                  value={previewUnit}
                  clearable
                  onChange={(unit) => setPreviewUnit(unit)}
                />
              </div>
            ) : null}
            {isDefault ? null : (
              <ConditionsEditor
                id={id}
                type={state.type}
                conditions={work.conditions}
                fields={outlet?.fields}
                loading={outlet?.fieldsLoading ?? false}
                message={conditionsMessage}
                onChange={(conditions) => {
                  setWork({ ...work, conditions });
                  clearRefusal('conditions');
                }}
              />
            )}
          </div>
          <ResultColumn
            shown={shown}
            muted={!work.typed && !work.pieces.prefix}
            series={series}
            date={outlet?.date ?? today()}
            unitId={previewUnit}
            historyCount={history.data?.length}
            canHistory={!history.isError}
            onNext={() =>
              series
                ? void navigate({
                    pathname: `${parent}/next/${series.id}`,
                    search: closeTo.search,
                  })
                : undefined
            }
            onHistory={() =>
              void navigate({
                pathname: `${parent}/history`,
                search: closeTo.search,
              })
            }
          />
        </FeedbackForm>
      )}
    </RouteDrawer>
  );
}

/**
 * The right column of the drawer (owner's sketch 10): the number the pattern issues next, big, with the two that
 * follow it (`GET numbering/series/:id/nextNumbers`, read only); how many it issued in the current period and the last
 * one; "Đặt số tiếp theo" and the change log. A new pattern has only the number it would start with. On a phone the
 * column comes first, above the form. A pattern that counts per unit shows the facts once a unit is chosen.
 */
function ResultColumn({
  shown,
  muted,
  series,
  date,
  unitId,
  historyCount,
  canHistory,
  onNext,
  onHistory,
}: {
  readonly shown: string;
  readonly muted: boolean;
  readonly series: NumberingSeries | undefined;
  readonly date: string;
  readonly unitId: string | null;
  readonly historyCount: number | undefined;
  readonly canHistory: boolean;
  readonly onNext: () => void;
  readonly onHistory: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const perUnit = series ? countsPerUnit(series.pattern) : false;
  const next = useListData<{ data: { numbers: readonly string[] } }>(
    buildListPath(
      `${series ? seriesPath(series.id) : 'numbering/series/none'}/nextNumbers`,
      {
        count: 3,
        date,
        unitId: unitId ?? undefined,
      },
    ),
    {
      active: Boolean(series) && (!perUnit || Boolean(unitId)),
      keepPreviousData: true,
    },
  );
  // The first of the three is the big number; the other two are the ones that follow it.
  const numbers = series ? (next.data?.data.numbers ?? []).slice(1) : [];
  const left =
    series && series.capacity !== null
      ? series.capacity - series.usedInPeriod
      : null;
  const when = (iso: string): string =>
    new Intl.DateTimeFormat(i18n.language, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(iso));
  return (
    <aside
      data-testid='numbering-facts'
      className='order-first flex min-w-0 flex-col gap-3 md:order-none md:border-l md:pl-5'
    >
      <div
        aria-live='polite'
        data-slot='numbering-preview'
        className='bg-muted/60 flex flex-col gap-2 rounded-lg border p-3'
      >
        <span className='text-muted-foreground text-center text-xs'>
          {t('numberingRedo.nextLabel')}
        </span>
        <span
          className={
            'text-center font-mono text-xl font-semibold break-all ' +
            (muted ? 'text-muted-foreground' : '')
          }
        >
          {shown}
        </span>
        {numbers.map((number) => (
          <div
            key={number}
            className='bg-card flex min-h-8 items-center justify-between gap-2 rounded-md border px-2 text-xs'
          >
            <code className='font-mono'>{number}</code>
            <span className='text-muted-foreground'>
              {t('numberingRedo.followUp')}
            </span>
          </div>
        ))}
      </div>
      {series && !(perUnit && !unitId) ? (
        <div className='bg-card flex flex-col gap-1 rounded-lg border p-3 text-[13px]'>
          <span className='text-muted-foreground text-xs'>
            {t('numberingRedo.usedLabel')}
          </span>
          <span className='text-16 font-semibold tabular-nums'>
            {t('numberingRedo.usedCount', { count: series.usedInPeriod })}
          </span>
          {series.lastIssued ? (
            <span className='text-muted-foreground'>
              {t('numberingRedo.lastIssuedAt', {
                number: series.lastIssued.number,
                when: when(series.lastIssued.at),
              })}
            </span>
          ) : null}
          {series.nearlyFull && left !== null ? (
            <span className='bg-tone-amber-surface text-tone-amber-foreground mt-1 rounded-md px-2 py-1'>
              {t('numberingRedo.nearlyFullHint', { count: Math.max(left, 0) })}
            </span>
          ) : null}
        </div>
      ) : null}
      {series ? (
        <Button
          type='button'
          variant='outline'
          className='pointer-coarse:min-h-11 justify-center'
          data-testid='numbering-set-next'
          onClick={onNext}
        >
          <PencilIcon aria-hidden />
          {t('numbering.admin.menu.next')}
        </Button>
      ) : null}
      {series && canHistory ? (
        <button
          type='button'
          data-testid='numbering-history-link'
          className='text-primary flex min-h-8 items-center gap-1.5 self-start text-sm hover:underline pointer-coarse:min-h-11'
          onClick={onHistory}
        >
          <HistoryIcon className='size-4' aria-hidden />
          {historyCount === undefined
            ? t('numbering.admin.history')
            : t('numberingRedo.historyCount', { count: historyCount })}
        </button>
      ) : null}
    </aside>
  );
}

/** The pieces a number is built from: a prefix, the date parts and unit to add, the running number, the separator. */
function PiecesEditor({
  id,
  pieces,
  locked,
  message,
  inputRef,
  onBlur,
  onChange,
}: {
  readonly id: string;
  readonly pieces: Pieces;
  readonly locked: boolean;
  readonly message: ReactNode;
  readonly inputRef: Ref<HTMLInputElement>;
  readonly onBlur: () => void;
  readonly onChange: (pieces: Pieces) => void;
}): ReactElement {
  const { t } = useTranslation();
  const on = [
    ...(pieces.year === 'none' ? [] : [pieces.year]),
    ...(pieces.month ? ['MM'] : []),
    ...(pieces.day ? ['DD'] : []),
    ...(pieces.unit ? ['DV'] : []),
  ];
  const toggled = (next: readonly string[]): Pieces => {
    // The two years are one choice: the one just pressed replaces the other.
    const added = next.find((item) => !on.includes(item));
    const year =
      added === 'YYYY' || added === 'YY'
        ? added
        : next.includes('YYYY')
          ? 'YYYY'
          : next.includes('YY')
            ? 'YY'
            : 'none';
    return {
      ...pieces,
      year,
      month: next.includes('MM'),
      day: next.includes('DD'),
      unit: next.includes('DV'),
    };
  };
  return (
    <div className='flex flex-col gap-4'>
      <div className='grid grid-cols-2 gap-3'>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor={`${id}-prefix`}>{t('numberingRedo.prefix')}</Label>
          <Input
            id={`${id}-prefix`}
            ref={inputRef}
            name='pattern'
            value={pieces.prefix}
            maxLength={20}
            readOnly={locked}
            autoCapitalize='characters'
            spellCheck={false}
            className='font-mono'
            placeholder='PT'
            aria-invalid={Boolean(message) || undefined}
            aria-describedby={message ? `${id}-pattern-error` : undefined}
            onBlur={onBlur}
            onChange={(event) =>
              onChange({ ...pieces, prefix: event.target.value })
            }
          />
        </div>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor={`${id}-digits`}>{t('numberingRedo.counter')}</Label>
          <Select
            items={COUNTER_DIGITS.map((digits) => ({
              value: String(digits),
              label: t('numberingRedo.digits', { count: digits }),
            }))}
            value={String(pieces.digits)}
            disabled={locked}
            onValueChange={(value) =>
              onChange({ ...pieces, digits: Number(value) })
            }
          >
            <SelectTrigger id={`${id}-digits`} className='w-full'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COUNTER_DIGITS.map((digits) => (
                <SelectItem key={digits} value={String(digits)}>
                  {t('numberingRedo.digits', { count: digits })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {message ? (
        <FieldError id={`${id}-pattern-error`} className='-mt-2'>
          {message}
        </FieldError>
      ) : null}
      <div className='flex flex-col gap-1.5'>
        <span className='text-sm font-medium'>{t('numberingRedo.add')}</span>
        <ToggleGroup
          multiple
          value={on}
          variant='outline'
          size='sm'
          spacing={0}
          disabled={locked}
          className='w-full flex-wrap'
          aria-label={t('numberingRedo.add')}
          onValueChange={(next) => onChange(toggled(next))}
        >
          {(
            [
              ['YYYY', 'numberingRedo.pieces.YYYY'],
              ['YY', 'numberingRedo.pieces.YY'],
              ['MM', 'numberingRedo.pieces.MM'],
              ['DD', 'numberingRedo.pieces.DD'],
              ['DV', 'numberingRedo.pieces.DV'],
            ] as const
          ).map(([value, label]) => (
            <ToggleGroupItem
              key={value}
              value={value}
              className='min-h-9 flex-1 gap-1.5 px-2 data-pressed:z-10 data-pressed:border-primary data-pressed:bg-primary/10 data-pressed:text-primary pointer-coarse:min-h-11'
            >
              {t(label)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className='flex flex-col gap-1.5'>
        <span className='text-sm font-medium'>{t('numberingRedo.join')}</span>
        <SegmentedButtons
          ariaLabel={t('numberingRedo.join')}
          value={SEP_NAMES[pieces.sep as keyof typeof SEP_NAMES] ?? 'dash'}
          disabled={locked}
          options={(['dash', 'slash', 'dot', 'none'] as const).map((name) => ({
            value: name,
            label: name === 'none' ? t('numberingRedo.joinNone') : sepOf(name),
          }))}
          onChange={(name) => onChange({ ...pieces, sep: sepOf(name) })}
        />
      </div>
    </div>
  );
}

/** The tests numbering understands: equal, not equal, one of a list (the server compares as text). */
function numberingOps(field: SentenceField | undefined): readonly SentenceOp[] {
  if (field?.family === 'bool') return ['eq'];
  if (field?.ref === 'unit') return ['eq', 'ne'];
  return ['eq', 'ne', 'in'];
}

/**
 * "Áp dụng khi": the shared sentence editor (`#components/condition-sentences`) over the drawer's drafts. A series
 * that is not the default needs at least one condition, so there is no "Luôn" here; the refusal shows under the rows.
 */
function ConditionsEditor({
  id,
  type,
  conditions,
  fields,
  loading,
  message,
  onChange,
}: {
  readonly id: string;
  readonly type: string;
  readonly conditions: readonly ConditionDraft[];
  readonly fields: readonly ConditionField[] | undefined;
  /** The type's fields are still being read: the sentences wait for their names rather than show codes. */
  readonly loading: boolean;
  readonly message: ReactNode;
  readonly onChange: (conditions: readonly ConditionDraft[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  // The values as the type names them: a unit's or person's name for their ids.
  const typed = useMemo(
    () =>
      conditions.map((condition) => ({
        field: condition.field,
        value: conditionValue(condition.op, condition.text),
      })),
    [conditions],
  );
  const valueLabel = useValueLabels(type, fields, typed);
  const [learnedUsers, setLearnedUsers] = useState<Record<string, string>>({});
  const [learnedUnits, setLearnedUnits] = useState<Record<string, string>>({});
  const sentenceFields = useMemo<readonly SentenceField[]>(
    () =>
      (fields ?? []).map((field): SentenceField => ({
        name: field.name,
        title: field.title,
        // Every value is compared as text, so no field takes "trên" or "dưới" here.
        family: field.type === 'boolean' ? 'bool' : 'text',
        ref: field.ref,
        options: field.options,
      })),
    [fields],
  );
  const names = useMemo(() => {
    const users: Record<string, string> = {};
    for (const condition of conditions) {
      if (fields?.find((item) => item.name === condition.field)?.ref !== 'user')
        continue;
      for (const value of listOf(condition.text))
        users[value] = valueLabel(condition.field, value);
    }
    return {
      users: { ...users, ...learnedUsers },
      units: learnedUnits,
      learnUsers: (people: readonly { id: string; name: string }[]) =>
        setLearnedUsers((old) => ({
          ...old,
          ...Object.fromEntries(people.map((p) => [p.id, p.name])),
        })),
      learnUnit: (unit: string, title: string) =>
        setLearnedUnits((old) => ({ ...old, [unit]: title })),
    };
  }, [conditions, fields, learnedUnits, learnedUsers, valueLabel]);
  const sentences = useMemo(
    () =>
      conditions.map((condition): SentenceCondition => ({
        field: condition.field,
        op: condition.op,
        value: conditionValue(condition.op, condition.text) ?? undefined,
      })),
    [conditions],
  );
  if (loading)
    return (
      <fieldset className='flex flex-col gap-2'>
        <legend className='mb-1 text-sm font-medium'>
          {t('numbering.admin.columns.appliesWhen')}
        </legend>
        <Skeleton
          data-slot='conditions-loading'
          aria-hidden='true'
          className='h-9 w-full'
        />
      </fieldset>
    );
  return (
    <fieldset
      className='flex flex-col gap-2'
      aria-describedby={message ? `${id}-conditions-error` : undefined}
      aria-invalid={Boolean(message) || undefined}
    >
      <legend className='mb-1 text-sm font-medium'>
        {t('numbering.admin.columns.appliesWhen')}
      </legend>
      <ConditionSentences
        conditions={sentences}
        fields={sentenceFields}
        names={names}
        path='conditions'
        maxConditions={MAX_CONDITIONS}
        opsFor={numberingOps}
        freeField={!fields?.length}
        renderPeople={(props) => (
          <UserPicker source='approvals/userOptions' {...props} />
        )}
        onChange={(next) =>
          onChange(
            next.map((condition, index) => ({
              key: conditions[index]?.key ?? conditionKey(),
              field: condition.field,
              op: condition.op as ConditionOp,
              text: Array.isArray(condition.value)
                ? condition.value.join(', ')
                : valueText((condition.value ?? null) as string),
            })),
          )
        }
      />
      {message ? (
        <FieldError id={`${id}-conditions-error`}>{message}</FieldError>
      ) : null}
    </fieldset>
  );
}

/** The first number the pattern would issue, asked of the server 300 ms after the last change. */
function usePreview(
  type: string | undefined,
  pattern: string,
  reset: NumberingReset,
  unitId: string | null,
  date: string | undefined,
): Preview & { readonly field?: string } {
  const api = useApiClient();
  const [result, setResult] = useState<{ key: string; preview: Preview }>();
  const trimmed = pattern.trim();
  const needsUnit = countsPerUnit(trimmed) && !unitId;
  const key = JSON.stringify([type, trimmed, reset, unitId, date]);
  useEffect(() => {
    if (!type || !trimmed || needsUnit) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api
        .request<{ data: { number: string } }>({
          path: `${typePath(type)}/preview`,
          method: 'POST',
          json: {
            pattern: trimmed,
            reset,
            ...(unitId ? { unitId } : {}),
            ...(date ? { date } : {}),
          },
          signal: controller.signal,
        })
        .then(
          (response) =>
            setResult({
              key,
              preview: { status: 'ready', number: response.data.number },
            }),
          (error: unknown) => {
            if (controller.signal.aborted) return;
            const refusal = refusalOf(error);
            setResult({
              key,
              preview: {
                status: 'refused',
                key: refusal.key ?? 'numbering.admin.failed',
                field: refusal.field ?? 'pattern',
              },
            });
          },
        );
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, key, type, trimmed, reset, unitId, date, needsUnit]);
  if (!trimmed) return { status: 'idle' };
  if (needsUnit) return { status: 'needsUnit' };
  if (result?.key !== key) return { status: 'checking' };
  return {
    ...result.preview,
    field:
      result.preview.status === 'refused' ? result.preview.field : undefined,
  };
}
