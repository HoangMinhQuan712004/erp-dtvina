import { ApiClientError, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { cn } from 'cn';
import {
  useNavigate,
  useOutletContext,
  useParams,
  useSearchParams,
} from 'react-router';

import { FeedbackForm } from '#components/feedback-form';
import { Loading } from '#components/loading';
import { OrgUnitPicker } from '#components/org-unit-picker';
import {
  FormField,
  FormSection,
  OverlayHeader,
  TileLead,
  type OverlayFooterProps,
} from '#components/overlay';
import { ToneChip } from '#components/tone-chip';
import { Building2 } from 'lucide-react';
import { RouteDialog } from '#components/route-dialog';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import {
  IDENTITY_TONES,
  TONE_CLASSES,
  toneOf as hashedTone,
  type IdentityTone,
} from '#components/tone';

import { SettingsError } from '../shared.js';
import {
  codeProblemOf,
  orgErrorKey,
  pathTitle,
  unitTone,
  type OrgTree,
  type OrgUnitRow,
} from './model.js';

/** What the Organization page hands its route dialogs. */
export interface OrganizationOutlet {
  readonly tree?: OrgTree;
  readonly reload: () => void;
  readonly select: (id: string) => void;
}

interface Values {
  readonly title: string;
  readonly code: string;
  readonly parentId: string | null;
  /** The colour picked for a top-level unit; null hashes it from the code. */
  readonly tone: IdentityTone | null;
}

/** The stored tone when it is one of the identity tones, else null. */
const toneValue = (tone: string | null | undefined): IdentityTone | null =>
  IDENTITY_TONES.includes(tone as IdentityTone) ? (tone as IdentityTone) : null;

interface CodeCheck {
  readonly code: string;
  readonly problem:
    'EMPTY' | 'TOO_LONG' | 'BAD_START' | 'BAD_CHARACTERS' | null;
  readonly characters: readonly string[];
  readonly taken: boolean;
}

const DELAY_MS = 300;

/**
 * Add and edit a unit as route dialogs over the Organization page (`units/new?parent=`, `units/:unitId/edit`). Creating
 * suggests the code from the name until the code is typed by hand, checks it as it is typed, and can go on with the
 * same parent ("Create and add another", UX review F8). The parent picker searches without accents and leaves
 * archived units out (F10). Name, code, parent and colour only: the head, deputies and dispatchers are set in the
 * unit's Thành viên (access-redesign.md, "Form đơn vị").
 */
export function UnitForm({
  mode,
}: {
  readonly mode: 'create' | 'edit';
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const outlet = useOutletContext<OrganizationOutlet | undefined>();
  const [params] = useSearchParams();
  const { unitId } = useParams();
  const tree = outlet?.tree;
  const unit = mode === 'edit' && unitId ? tree?.byId.get(unitId) : undefined;
  const id = useId();
  const formId = `${id}-form`;
  const titleRef = useRef<HTMLInputElement>(null);

  // Closing returns to the view it opened over, with its view, filter and selection, minus the dialog's own keys.
  const back = () => {
    const next = new URLSearchParams(params);
    next.delete('parent');
    const text = next.toString();
    // Both dialogs are one route below the page, so ".." is the page (route-relative).
    return { pathname: '..', search: text ? `?${text}` : '' };
  };

  if (mode === 'edit' && !unit)
    return (
      <RouteDialog
        title={t('org.form.editTitle')}
        size='md'
        header={
          <OverlayHeader
            lead={<TileLead icon={Building2} tone='slate' />}
            title={t('org.form.editTitle')}
          />
        }
        closeTo={back()}
      >
        {tree ? <SettingsError error={{ status: 404 }} /> : <Loading />}
      </RouteDialog>
    );
  return (
    <UnitFormBody
      key={unit?.id ?? 'new'}
      mode={mode}
      unit={unit}
      tree={tree}
      initialParent={
        mode === 'create'
          ? params.get('parent') || null
          : (unit?.parentId ?? null)
      }
      formId={formId}
      titleRef={titleRef}
      closeTo={back()}
      onDone={(created) => {
        outlet?.reload();
        if (created) {
          // The new unit opens at once (organization-ui.md, T-C1), on its Tổng quan.
          const next = new URLSearchParams(params);
          for (const key of ['parent', 't', 'v', 'mpos', 'msub', 'all', 'f'])
            next.delete(key);
          next.set('u', created.id);
          void navigate(
            { pathname: '..', search: `?${next.toString()}` },
            { replace: true },
          );
          toaster.show({
            type: 'success',
            title: t('org.form.created', { name: created.title }),
          });
        } else {
          void navigate(back(), { replace: true });
          toaster.show({ type: 'success', title: t('org.form.saved') });
        }
      }}
      onCreatedNext={(created) => {
        outlet?.reload();
        toaster.show({
          type: 'success',
          title: t('org.form.created', { name: created.title }),
        });
      }}
      api={api}
    />
  );
}

function UnitFormBody({
  mode,
  unit,
  tree,
  initialParent,
  formId,
  titleRef,
  closeTo,
  onDone,
  onCreatedNext,
  api,
}: {
  readonly mode: 'create' | 'edit';
  readonly unit?: OrgUnitRow;
  readonly tree?: OrgTree;
  readonly initialParent: string | null;
  readonly formId: string;
  readonly titleRef: React.RefObject<HTMLInputElement | null>;
  readonly closeTo: { pathname: string; search: string };
  readonly onDone: (created?: { id: string; title: string }) => void;
  readonly onCreatedNext: (created: { id: string; title: string }) => void;
  readonly api: ReturnType<typeof useApiClient>;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const blank: Values = {
    title: '',
    code: '',
    parentId: initialParent,
    tone: null,
  };
  const stored: Values = unit
    ? {
        title: unit.title,
        code: unit.id,
        parentId: unit.parentId,
        tone: toneValue(unit.tone),
      }
    : blank;
  const [saved, setSaved] = useState<Values>(stored);
  const [values, setValues] = useState<Values>(stored);
  const [codeEdited, setCodeEdited] = useState(false);
  const [composing, setComposing] = useState(false);
  const [check, setCheck] = useState<CodeCheck>();
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  // Which button submitted: read in the submit handler, which runs before a state update from the click would land.
  const againRef = useRef(false);
  const [refocus, setRefocus] = useState(0);
  const [again, setAgain] = useState(false);
  // On a phone the footer keeps one row (Cancel, Create): "add another" is this tick box above it instead of a button.
  const [keepAdding, setKeepAdding] = useState(false);
  const update = (patch: Partial<Values>) =>
    setValues((current) => ({ ...current, ...patch }));

  useEffect(() => {
    if (refocus && !busy) titleRef.current?.focus();
  }, [busy, refocus, titleRef]);

  // Suggest the code from the name, until the person types a code of their own; not mid-IME.
  useEffect(() => {
    if (mode !== 'create' || codeEdited || composing) return;
    const name = values.title.trim();
    // An emptied name clears the suggestion in the name field's onChange, not here.
    if (!name) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void api
        .request<{ data: { code: string } }>({
          path: 'erp/codes/suggest',
          query: { kind: 'unit', name },
          signal: controller.signal,
        })
        .then(
          (response) =>
            setValues((current) => ({ ...current, code: response.data.code })),
          () => undefined,
        );
    }, DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, codeEdited, composing, mode, values.title]);

  // Check the code against the rule and the codes in use as it changes.
  useEffect(() => {
    if (mode !== 'create' || !values.code) return;
    const local = codeProblemOf(values.code);
    if (local.problem) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void api
        .request<{ data: Omit<CodeCheck, 'code'> }>({
          path: 'erp/codes/check',
          query: { kind: 'unit', code: values.code },
          signal: controller.signal,
        })
        .then(
          (response) => setCheck({ ...response.data, code: values.code }),
          () => undefined,
        );
    }, DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, mode, values.code]);

  const local = codeProblemOf(values.code);
  const serverError = error instanceof ApiClientError ? error : undefined;
  const reason = serverError?.reason;
  const taken =
    reason === 'UNIT_EXISTS' ||
    (check?.code === values.code && check.taken && !local.problem);
  const codeProblem = mode === 'create' ? local.problem : null;
  const showCodeError =
    mode === 'create' &&
    (taken || (codeProblem !== null && (codeProblem !== 'EMPTY' || submitted)));
  const titleMissing = submitted && !values.title.trim();
  const characterList = local.characters
    .map((character) =>
      character === ' ' ? t('org.code.space') : `"${character}"`,
    )
    .join(', ');
  // One wording with the server and every other code field: the rule as the hint, the broken part as the error (F9).
  const codeMessage = taken
    ? t('codes.taken')
    : codeProblem === 'BAD_CHARACTERS'
      ? t('codes.problems.BAD_CHARACTERS', { characters: characterList })
      : codeProblem
        ? t(`codes.problems.${codeProblem}`)
        : undefined;
  const fieldReasons = new Set(['UNIT_EXISTS', 'INVALID_UNIT_CODE']);
  const formError = reason && fieldReasons.has(reason) ? undefined : error;
  const formMessage = orgErrorKey(formError);

  const submit = async () => {
    setSubmitted(true);
    if (!values.title.trim()) return;
    if (mode === 'create' && (local.problem || taken)) return;
    setBusy(true);
    setError(undefined);
    try {
      if (mode === 'create') {
        await api.request({
          path: 'org/units',
          method: 'POST',
          json: {
            id: values.code,
            title: values.title.trim(),
            parentId: values.parentId,
            ...(values.parentId === null && values.tone
              ? { tone: values.tone }
              : {}),
          },
        });
        const created = { id: values.code, title: values.title.trim() };
        if (againRef.current) {
          // Keep the parent, start the next name: siblings, never a staircase (F8).
          const next = { ...blank, parentId: values.parentId };
          setSaved(next);
          setValues(next);
          setCodeEdited(false);
          setCheck(undefined);
          setSubmitted(false);
          onCreatedNext(created);
          // The form is disabled while it submits; the name takes focus once it is enabled again.
          setRefocus((count) => count + 1);
        } else onDone(created);
      } else if (unit) {
        await api.request({
          path: `org/units/${encodeURIComponent(unit.id)}`,
          method: 'PATCH',
          json: {
            ...(values.title.trim() !== saved.title
              ? { title: values.title.trim() }
              : {}),
            ...(values.parentId !== saved.parentId
              ? { parentId: values.parentId }
              : {}),
            ...(values.tone !== saved.tone ? { tone: values.tone } : {}),
          },
        });
        onDone();
      }
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  const toneOf = tree
    ? (unitIdValue: string) => unitTone(tree, unitIdValue)
    : undefined;
  // What differs from the stored unit (edit) or what was typed or picked (create), named for the footer.
  const changedFields =
    mode === 'edit'
      ? [
          ...(values.title.trim() !== saved.title.trim()
            ? [t('org.form.title')]
            : []),
          ...(values.parentId !== saved.parentId ? [t('org.form.parent')] : []),
          ...(values.tone !== saved.tone ? [t('org.form.tone')] : []),
        ]
      : [
          ...(values.title.trim() ? [t('org.form.title')] : []),
          ...(codeEdited && values.code ? [t('org.form.code')] : []),
        ];
  const errorCount =
    (titleMissing ? 1 : 0) + (showCodeError && codeMessage ? 1 : 0);
  const headTone = unit && tree ? unitTone(tree, unit.id) : 'slate';
  const header = (
    <OverlayHeader
      lead={<TileLead icon={Building2} tone={headTone} />}
      eyebrow={mode === 'create' ? undefined : t('org.dialog.edit')}
      title={
        mode === 'create' ? t('org.form.createTitle') : (unit?.title ?? '')
      }
      description={
        mode === 'create' ? t('org.form.createDescription') : undefined
      }
      meta={
        values.parentId && tree ? (
          <ToneChip tone={unitTone(tree, values.parentId)} icon={Building2}>
            {pathTitle(tree, values.parentId)}
          </ToneChip>
        ) : undefined
      }
    />
  );
  const status: OverlayFooterProps = {
    primary: {
      label: mode === 'create' ? t('org.form.create') : t('org.form.save'),
      form: formId,
      busy: busy && (!again || keepAdding),
      disabled: busy || (mode === 'edit' && changedFields.length === 0),
      pendingLabel: t('settings.saving'),
    },
    changed: changedFields,
    onUndo: () => {
      setValues(saved);
      setCodeEdited(false);
      setSubmitted(false);
      setError(undefined);
    },
    errorCount,
    onCancel: () => void navigate(closeTo, { replace: true }),
    extra:
      mode === 'create' ? (
        <button
          type='button'
          disabled={busy}
          className='w-fit rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-sm:hidden'
          onClick={() => {
            // A plain button, so Enter in a field still means "Create"; it submits the same form.
            againRef.current = true;
            setAgain(true);
            (
              document.getElementById(formId) as HTMLFormElement | null
            )?.requestSubmit();
          }}
        >
          {t('org.form.createAndNext')}
        </button>
      ) : undefined,
  };
  return (
    <RouteDialog
      title={
        mode === 'create'
          ? t('org.form.createTitle')
          : t('org.form.editTitleFor', { name: unit?.title ?? '' })
      }
      size='md'
      header={header}
      status={status}
      closeTo={closeTo}
    >
      <FeedbackForm
        id={formId}
        noValidate
        submitting={busy}
        values={() => values}
        savedValues={saved}
        error={formError}
        errorContent={
          formError ? (
            formMessage ? (
              t(formMessage)
            ) : (
              <SettingsError error={formError} inline />
            )
          ) : undefined
        }
        className='flex flex-col gap-5'
        onSubmit={(event) => {
          event.preventDefault();
          return submit();
        }}
      >
        <FormSection>
          <FormField
            id={`${formId}-title`}
            label={t('org.form.title')}
            error={titleMissing ? t('org.form.titleRequired') : undefined}
          >
            <Input
              ref={titleRef}
              id={`${formId}-title`}
              value={values.title}
              maxLength={200}
              autoFocus
              data-changed={
                mode === 'edit' && values.title.trim() !== saved.title.trim()
                  ? 'true'
                  : undefined
              }
              aria-invalid={titleMissing || undefined}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={() => setComposing(false)}
              onChange={(event) =>
                update(
                  !event.target.value.trim() && !codeEdited && mode === 'create'
                    ? { title: event.target.value, code: '' }
                    : { title: event.target.value },
                )
              }
            />
          </FormField>
          <FormField
            id={`${formId}-code`}
            label={t('org.form.code')}
            error={showCodeError && codeMessage ? codeMessage : undefined}
            hint={
              mode === 'create'
                ? codeEdited || !values.code
                  ? t('codes.rule')
                  : `${t('org.code.suggested')} ${t('codes.rule')}`
                : t('org.form.codeFixed')
            }
          >
            <Input
              id={`${formId}-code`}
              value={values.code}
              maxLength={80}
              readOnly={mode === 'edit'}
              autoComplete='off'
              autoCapitalize='none'
              spellCheck={false}
              className='font-mono'
              aria-invalid={showCodeError || undefined}
              onChange={(event) => {
                setCodeEdited(true);
                if (reason === 'UNIT_EXISTS' || reason === 'INVALID_UNIT_CODE')
                  setError(undefined);
                update({ code: event.target.value });
              }}
            />
          </FormField>
        </FormSection>
        <FormSection>
          <FormField
            id={`${formId}-parent`}
            label={t('org.form.parent')}
            hint={t('org.form.parentHint')}
          >
            <OrgUnitPicker
              id={`${formId}-parent`}
              label={t('org.form.parent')}
              value={values.parentId}
              valueLabel={
                values.parentId && tree
                  ? pathTitle(tree, values.parentId)
                  : undefined
              }
              rootLabel={t('org.form.topLevel')}
              excludeSubtreeOf={unit?.id}
              toneOf={toneOf}
              onChange={(parentId) => update({ parentId })}
            />
          </FormField>
          {values.parentId === null ? (
            // Only a top-level unit has a colour of its own; its sub-units take it (visual-language.md step 5).
            <FormField
              id={`${formId}-tone`}
              label={t('org.form.tone')}
              hint={t('org.form.toneHint')}
            >
              <Select
                items={[
                  { value: 'auto', label: t('org.form.toneAuto') },
                  ...IDENTITY_TONES.map((tone) => ({
                    value: tone,
                    label: t(`org.form.tones.${tone}`),
                  })),
                ]}
                value={values.tone ?? 'auto'}
                onValueChange={(next) =>
                  update({ tone: toneValue(next ? String(next) : null) })
                }
              >
                <SelectTrigger id={`${formId}-tone`} className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value='auto'>
                    <ToneSwatch
                      tone={hashedTone(values.code || unit?.id || '')}
                    />
                    {t('org.form.toneAuto')}
                  </SelectItem>
                  {IDENTITY_TONES.map((tone) => (
                    <SelectItem key={tone} value={tone}>
                      <ToneSwatch tone={tone} />
                      {t(`org.form.tones.${tone}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          ) : null}
        </FormSection>
        {mode === 'create' ? (
          <div className='flex min-h-11 items-center gap-2 sm:hidden'>
            <Checkbox
              id={`${formId}-keep-adding`}
              checked={keepAdding}
              onCheckedChange={(checked) => setKeepAdding(checked === true)}
            />
            <Label
              htmlFor={`${formId}-keep-adding`}
              className='flex min-h-11 flex-1 items-center font-normal'
            >
              {t('org.form.keepAdding')}
            </Label>
          </div>
        ) : null}
      </FeedbackForm>
    </RouteDialog>
  );
}

export default function UnitCreateDialog(): ReactElement {
  return <UnitForm mode='create' />;
}

/** A small square of a tone beside its name; the name carries the meaning. */
function ToneSwatch({ tone }: { readonly tone: IdentityTone }): ReactElement {
  return (
    <span
      aria-hidden
      className={cn('size-3.5 shrink-0 rounded-sm', TONE_CLASSES[tone].strong)}
    />
  );
}
