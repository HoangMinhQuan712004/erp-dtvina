import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ListOrdered, LockIcon, PlusIcon, XIcon } from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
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
import { Loading } from '#components/loading';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { OverlayHeader, TileLead } from '#components/overlay';
import { ToneChip } from '#components/tone-chip';
import { RouteDialog } from '#components/route-dialog';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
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
import { Switch } from '#components/ui/switch';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { useValueLabels, type ConditionField } from './data.js';
import type { NumberingOutlet } from './index.js';
import {
  CONDITION_OPS,
  conditionValue,
  countsPerUnit,
  listOf,
  NUMBERING_RESETS,
  PARAM,
  PATTERN_CODES,
  refusalOf,
  seriesPath,
  typePath,
  valueText,
  type ConditionOp,
  type NumberingReset,
  type NumberingSeries,
} from './model.js';
import { PatternChips } from './parts.js';

/** A row of the conditions editor; `key` only tells rows apart while editing and is never sent. */
let nextConditionKey = 0;
const conditionKey = () => `condition-${(nextConditionKey += 1)}`;

interface ConditionDraft {
  readonly key: string;
  readonly field: string;
  readonly op: ConditionOp;
  readonly text: string;
}

interface Draft {
  readonly pattern: string;
  readonly reset: NumberingReset;
  readonly conditions: readonly ConditionDraft[];
  readonly active: boolean;
}

const MAX_CONDITIONS = 10;
const COUNTERS = [4, 5, 6] as const;

function draftOf(
  series: NumberingSeries | undefined,
  replacing?: NumberingSeries,
): Draft {
  // "Đổi mẫu số": a new pattern that takes the place of a used one, with its conditions and reset to start from
  // (docs/design/lam-lai-chung-tu.md, mục 3.2). The old one is turned off when this one is saved.
  if (!series && replacing)
    return { ...draftOf(replacing), pattern: '', active: true };
  if (!series)
    return {
      pattern: '',
      reset: 'year',
      conditions: [{ key: 'condition-0', field: '', op: 'eq', text: '' }],
      active: true,
    };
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
 * Opened without a type (a link to `new` alone, an old bookmark) or on a type that could not be read, the dialog has
 * nothing to work on: it goes back to the page, where the type is chosen or the error explained (owner check,
 * 2026-11-21: it used to spin forever).
 */
/** `2026-12-12` as `12/12/2026`: no machine date on a screen (docs/design/lam-lai-chung-tu.md, mục 3.1). */
const displayDate = (iso: string): string => {
  const [year, month, day] = iso.split('-');
  return year && month && day ? `${day}/${month}/${year}` : iso;
};

export default function SeriesDialog(): ReactElement {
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
 * Thêm mẫu and Sửa mẫu (`new`, `:seriesId/edit`): a route dialog over the type. The pattern is typed or built with the
 * code buttons, read back as chips, and checked by the server's preview as it changes; a pattern that issued numbers
 * keeps its text and reset, and the dialog says why. Every refusal is shown under the field it concerns.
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

  const replacing = !seriesId
    ? state?.series.find((item) => item.id === params.get(PARAM.replace))
    : undefined;
  const saved = draftOf(series, replacing);
  const [edited, setEdited] = useState<{ source: unknown; draft: Draft }>();
  const draft =
    edited && edited.source === (series ?? replacing ?? 'new')
      ? edited.draft
      : saved;
  const setDraft = (next: Draft) =>
    setEdited({ source: series ?? replacing ?? 'new', draft: next });

  const [submitted, setSubmitted] = useState(false);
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
  const preview = usePreview(
    state?.type,
    draft.pattern,
    draft.reset,
    previewUnit,
    outlet?.date,
  );

  // Client checks, before anything is sent; the server checks again.
  const patternMissing = submitted && !draft.pattern.trim();
  const conditionsNeeded = !isDefault;
  const noCondition =
    submitted && conditionsNeeded && draft.conditions.length === 0;
  const incomplete =
    submitted &&
    conditionsNeeded &&
    draft.conditions.some(
      (condition) =>
        !condition.field.trim() ||
        (condition.op === 'in'
          ? !listOf(condition.text).length
          : !condition.text.trim()),
    );

  const fieldMessage = (field: string): ReactNode => {
    if (refusal.field === field && refusal.key) return t(refusal.key);
    if (
      field === preview.field &&
      preview.status === 'refused' &&
      !locked &&
      draft.pattern.trim()
    )
      return t(preview.key);
    return undefined;
  };
  const patternMessage = patternMissing
    ? t('numbering.admin.editor.patternRequired')
    : fieldMessage('pattern');
  const resetMessage = fieldMessage('reset');
  const conditionsMessage = noCondition
    ? t('numbering.admin.editor.conditionRequired')
    : incomplete
      ? t('numbering.admin.editor.conditionIncomplete')
      : fieldMessage('conditions');

  const insert = (code: string) => {
    if (locked) return;
    const input = patternRef.current;
    const start = input?.selectionStart ?? draft.pattern.length;
    const end = input?.selectionEnd ?? draft.pattern.length;
    const next =
      draft.pattern.slice(0, start) + code + draft.pattern.slice(end);
    setDraft({ ...draft, pattern: next });
    if (refusal.field === 'pattern') setError(undefined);
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + code.length, start + code.length);
    });
  };

  const save = async () => {
    setSubmitted(true);
    if (!state) return;
    if (!draft.pattern.trim()) {
      patternRef.current?.focus();
      return;
    }
    const conditions = draft.conditions.map((condition) => ({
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
        if (!locked && draft.pattern.trim() !== series.pattern)
          changes.pattern = draft.pattern.trim();
        if (!locked && draft.reset !== series.reset)
          changes.reset = draft.reset;
        if (!isDefault) {
          changes.conditions = conditions;
          if (draft.active !== series.active) changes.active = draft.active;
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
          pattern: draft.pattern.trim(),
          reset: draft.reset,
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

  const typeName = outlet?.title ?? '';
  const dialogTitle = t(
    editing
      ? 'numbering.admin.editor.editTitle'
      : replacing
        ? 'chungTu.numbering.replaceTitle'
        : 'numbering.admin.editor.createTitle',
  );
  const dialogDescription = t(
    editing
      ? 'numbering.admin.editor.editDescription'
      : 'numbering.admin.editor.createDescription',
    { type: typeName },
  );
  return (
    <RouteDialog
      title={dialogTitle}
      size='lg'
      description={dialogDescription}
      header={
        <OverlayHeader
          lead={<TileLead icon={ListOrdered} tone='teal' />}
          title={dialogTitle}
          description={dialogDescription}
          meta={
            typeName ? <ToneChip tone='teal'>{typeName}</ToneChip> : undefined
          }
        />
      }
      status={{
        primary: {
          label: t('numbering.admin.editor.save'),
          form: formId,
          busy,
          disabled: !state || missing,
          pendingLabel: t('settings.saving'),
        },
        note: dialogDescription,
        onCancel: () => void navigate(closeTo, { replace: true }),
      }}
      closeTo={closeTo}
    >
      {!state ? (
        <Loading />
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
          values={() => draft}
          savedValues={saved}
          error={error && !refusal.field ? error : undefined}
          errorContent={
            error && !refusal.field
              ? t(
                  isPendingSubmission(error)
                    ? PENDING_SUBMISSION_MESSAGE
                    : (refusal.key ?? 'numbering.admin.failed'),
                )
              : undefined
          }
          className='flex flex-col gap-5'
          onSubmit={(event) => {
            event.preventDefault();
            return save();
          }}
        >
          {replacing ? (
            <Alert>
              <ListOrdered aria-hidden />
              <AlertTitle>
                {t('chungTu.numbering.replaceNoteTitle', {
                  pattern: replacing.pattern,
                })}
              </AlertTitle>
              <AlertDescription className='text-pretty'>
                {t('chungTu.numbering.replaceNote')}
              </AlertDescription>
            </Alert>
          ) : null}
          {locked ? (
            <Alert>
              <LockIcon aria-hidden />
              <AlertTitle>{t('numbering.admin.editor.lockedTitle')}</AlertTitle>
              <AlertDescription className='text-pretty'>
                {t('numbering.admin.editor.lockedDescription')}
              </AlertDescription>
            </Alert>
          ) : null}
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor={`${id}-pattern`}>
              {t('numbering.admin.editor.pattern')}
            </Label>
            <Input
              id={`${id}-pattern`}
              ref={patternRef}
              name='pattern'
              value={draft.pattern}
              maxLength={100}
              readOnly={locked}
              autoCapitalize='characters'
              spellCheck={false}
              className='font-mono'
              placeholder='HD-{YYYY}-{#####}'
              aria-invalid={Boolean(patternMessage) || undefined}
              aria-describedby={`${id}-pattern-hint`}
              onChange={(event) => {
                setDraft({ ...draft, pattern: event.target.value });
                if (refusal.field === 'pattern') setError(undefined);
              }}
            />
            <p
              id={`${id}-pattern-hint`}
              className={
                patternMessage
                  ? 'text-xs text-destructive'
                  : 'text-xs text-muted-foreground'
              }
            >
              {patternMessage ?? t('numbering.admin.editor.patternHint')}
            </p>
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
                {COUNTERS.map((digits) => (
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
            {draft.pattern ? (
              <div className='flex flex-col gap-1 rounded-md border bg-muted/40 p-3'>
                <span className='text-xs text-muted-foreground'>
                  {t('numbering.admin.editor.parts')}
                </span>
                <PatternChips pattern={draft.pattern} explain />
              </div>
            ) : null}
          </div>
          <div className='grid gap-4 sm:grid-cols-2'>
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor={`${id}-reset`}>
                {t('numbering.admin.columns.reset')}
              </Label>
              <Select
                items={NUMBERING_RESETS.map((reset) => ({
                  value: reset,
                  label: t(`numbering.admin.reset.${reset}`),
                }))}
                value={draft.reset}
                disabled={locked}
                onValueChange={(value) => {
                  setDraft({ ...draft, reset: value as NumberingReset });
                  if (refusal.field === 'reset') setError(undefined);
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
                <p
                  id={`${id}-reset-error`}
                  className='text-xs text-destructive'
                >
                  {resetMessage}
                </p>
              ) : null}
            </div>
            <div
              className='flex flex-col gap-1.5'
              aria-live='polite'
              data-slot='numbering-preview'
            >
              <span className='text-sm font-medium'>
                {t('numbering.admin.editor.preview')}
              </span>
              <span className='flex min-h-9 items-center rounded-md border px-3 font-mono text-sm break-all'>
                {preview.status === 'ready'
                  ? preview.number
                  : preview.status === 'checking'
                    ? t('numbering.admin.editor.previewChecking')
                    : '–'}
              </span>
              <span className='text-xs text-muted-foreground'>
                {preview.status === 'needsUnit'
                  ? t('numbering.admin.editor.previewNeedsUnit')
                  : t('numbering.admin.editor.previewHint', {
                      date: displayDate(outlet?.date ?? ''),
                    })}
              </span>
            </div>
          </div>
          {countsPerUnit(draft.pattern) ? (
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
          {isDefault ? (
            <p className='rounded-md border p-3 text-sm text-muted-foreground'>
              {t('numbering.admin.editor.defaultNote')}
            </p>
          ) : (
            <ConditionsEditor
              id={id}
              type={state.type}
              conditions={draft.conditions}
              fields={outlet?.fields}
              message={conditionsMessage}
              onChange={(conditions) => {
                setDraft({ ...draft, conditions });
                if (refusal.field === 'conditions') setError(undefined);
              }}
            />
          )}
          {series && !isDefault ? (
            <div className='flex items-start justify-between gap-4 rounded-md border p-3'>
              <div className='flex flex-col gap-0.5'>
                <Label htmlFor={`${id}-active`}>
                  {t('numbering.admin.status.active')}
                </Label>
                <span className='text-xs text-muted-foreground'>
                  {t('numbering.admin.editor.activeHint')}
                </span>
              </div>
              <Switch
                id={`${id}-active`}
                checked={draft.active}
                onCheckedChange={(active) => setDraft({ ...draft, active })}
              />
            </div>
          ) : null}
        </FeedbackForm>
      )}
    </RouteDialog>
  );
}

function ConditionsEditor({
  id,
  type,
  conditions,
  fields,
  message,
  onChange,
}: {
  readonly id: string;
  readonly type: string;
  readonly conditions: readonly ConditionDraft[];
  readonly fields: readonly ConditionField[] | undefined;
  readonly message: ReactNode;
  readonly onChange: (conditions: readonly ConditionDraft[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  // The values as the type names them: a unit's or person's name for their ids, Yes or No.
  const typed = useMemo(
    () =>
      conditions.map((condition) => ({
        field: condition.field,
        value: conditionValue(condition.op, condition.text),
      })),
    [conditions],
  );
  const valueLabel = useValueLabels(type, fields, typed);
  const fieldOf = (name: string) =>
    fields?.find((field) => field.name === name);
  const update = (index: number, change: Partial<ConditionDraft>) =>
    onChange(
      conditions.map((condition, at) =>
        at === index ? { ...condition, ...change } : condition,
      ),
    );
  return (
    <fieldset
      className='flex flex-col gap-2'
      aria-describedby={`${id}-conditions-hint`}
      aria-invalid={Boolean(message) || undefined}
    >
      <legend className='mb-1 text-sm font-medium'>
        {t('numbering.admin.columns.appliesWhen')}
      </legend>
      <p
        id={`${id}-conditions-hint`}
        className={
          message ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'
        }
      >
        {message ?? t('numbering.admin.editor.conditionsHint')}
      </p>
      <ol className='flex flex-col gap-2'>
        {conditions.map((condition, index) => (
          <li
            key={condition.key}
            className='grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-md border p-2 sm:grid-cols-[minmax(0,1.2fr)_9rem_minmax(0,1.2fr)_auto] sm:border-0 sm:p-0'
          >
            {fields?.length ? (
              <Select
                items={fields.map((field) => ({
                  value: field.name,
                  label: field.title,
                }))}
                value={condition.field || null}
                onValueChange={(value) =>
                  update(index, { field: String(value ?? '') })
                }
              >
                <SelectTrigger
                  className='w-full'
                  aria-label={`${t('numbering.admin.editor.field')} ${index + 1}`}
                >
                  <SelectValue
                    placeholder={t('numbering.admin.editor.field')}
                  />
                </SelectTrigger>
                <SelectContent>
                  {fields.map((field) => (
                    <SelectItem key={field.name} value={field.name}>
                      {field.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                value={condition.field}
                spellCheck={false}
                className='font-mono'
                placeholder={t('numbering.admin.editor.fieldName')}
                aria-label={`${t('numbering.admin.editor.fieldName')} ${index + 1}`}
                onChange={(event) =>
                  update(index, { field: event.target.value })
                }
              />
            )}
            <Button
              type='button'
              variant='ghost'
              size='icon-sm'
              className='self-center sm:order-last'
              aria-label={t('numbering.admin.editor.removeCondition', {
                index: index + 1,
              })}
              onClick={() =>
                onChange(conditions.filter((_, at) => at !== index))
              }
            >
              <XIcon aria-hidden />
            </Button>
            <Select
              items={CONDITION_OPS.map((op) => ({
                value: op,
                label: t(`numbering.admin.ops.${op}`),
              }))}
              value={condition.op}
              onValueChange={(value) =>
                update(index, { op: value as ConditionOp })
              }
            >
              <SelectTrigger
                className='w-full'
                aria-label={`${t('numbering.admin.editor.op')} ${index + 1}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CONDITION_OPS.map((op) => (
                  <SelectItem key={op} value={op}>
                    {t(`numbering.admin.ops.${op}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {(() => {
              const field = fieldOf(condition.field);
              const label = `${t('numbering.admin.editor.value')} ${index + 1}`;
              // A unit compared with one value is picked from the tree; a boolean is Yes or No.
              if (field?.ref === 'unit' && condition.op !== 'in')
                return (
                  <div className='col-span-2 min-w-0 sm:col-span-1'>
                    <OrgUnitPicker
                      label={label}
                      value={condition.text || null}
                      onChange={(unit) => update(index, { text: unit ?? '' })}
                    />
                  </div>
                );
              if (field?.type === 'boolean')
                return (
                  <Select
                    items={['true', 'false'].map((value) => ({
                      value,
                      label: t(`numbering.admin.values.${value}`),
                    }))}
                    value={condition.text || null}
                    onValueChange={(value) =>
                      update(index, { text: String(value ?? '') })
                    }
                  >
                    <SelectTrigger
                      className='col-span-2 w-full sm:col-span-1'
                      aria-label={label}
                    >
                      <SelectValue
                        placeholder={t('numbering.admin.editor.value')}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {['true', 'false'].map((value) => (
                        <SelectItem key={value} value={value}>
                          {t(`numbering.admin.values.${value}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                );
              if (field?.options?.length && condition.op !== 'in')
                return (
                  <Select
                    items={field.options.map((option) => ({
                      value: option.value,
                      label: option.title,
                    }))}
                    value={condition.text || null}
                    onValueChange={(value) =>
                      update(index, { text: String(value ?? '') })
                    }
                  >
                    <SelectTrigger
                      className='col-span-2 w-full sm:col-span-1'
                      aria-label={label}
                    >
                      <SelectValue
                        placeholder={t('numbering.admin.editor.value')}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {field.options.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                );
              const named = field?.ref
                ? listOf(condition.text)
                    .map((value) => valueLabel(condition.field, value))
                    .filter((name, at) => name !== listOf(condition.text)[at])
                : [];
              return (
                <div className='col-span-2 flex min-w-0 flex-col gap-1 sm:col-span-1'>
                  <Input
                    value={condition.text}
                    placeholder={
                      condition.op === 'in'
                        ? t('numbering.admin.editor.valueList')
                        : t('numbering.admin.editor.value')
                    }
                    aria-label={`${t('numbering.admin.editor.value')} ${index + 1}`}
                    onChange={(event) =>
                      update(index, { text: event.target.value })
                    }
                  />
                  {named.length ? (
                    <span className='text-xs text-muted-foreground'>
                      {t('numbering.admin.editor.named', {
                        names: named.join(', '),
                      })}
                    </span>
                  ) : null}
                </div>
              );
            })()}
          </li>
        ))}
      </ol>
      <div>
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={conditions.length >= MAX_CONDITIONS}
          onClick={() =>
            onChange([
              ...conditions,
              { key: conditionKey(), field: '', op: 'eq', text: '' },
            ])
          }
        >
          <PlusIcon aria-hidden />
          {t('numbering.admin.editor.addCondition')}
        </Button>
      </div>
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
