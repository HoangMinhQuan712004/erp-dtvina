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
import { PendingButton } from '#components/pending-button';
import { RouteDialog } from '#components/route-dialog';
import { Button } from '#components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '#components/ui/field';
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
  PHONE_FULL_SCREEN,
  TOUCH_BUTTONS,
  orgErrorKey,
  pathTitle,
  unitTone,
  type OrgPerson,
  type OrgTree,
  type OrgUnitRow,
} from './model.js';
import type { UnitActions } from './unit-actions.js';
import { UserPicker } from './user-picker.js';

/** What the Organization page hands its route dialogs. */
export interface OrganizationOutlet {
  readonly tree?: OrgTree;
  readonly reload: () => void;
  readonly select: (id: string) => void;
  /** What a unit's drawer (`units/:unitId`) needs besides; the dialogs ignore it. */
  readonly drawer?: {
    readonly actions: UnitActions;
    readonly canUpdate: boolean;
    readonly canAssignRoles: boolean;
    /** Tells the page which unit's drawer is open, so "Edit" stacks on it and the page leaves its dialogs to it. */
    readonly setOpen: (unitId: string | undefined) => void;
    /** Opens another unit's drawer, such as a sub-unit picked in this one. */
    readonly open: (unitId: string) => void;
  };
}

interface Values {
  readonly title: string;
  readonly code: string;
  readonly parentId: string | null;
  readonly head: OrgPerson | null;
  readonly deputies: readonly OrgPerson[];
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
const sameIds = (a: readonly OrgPerson[], b: readonly OrgPerson[]) =>
  a.length === b.length &&
  a.every((person, index) => person.id === b[index]?.id);

/**
 * Add and edit a unit as route dialogs over the Organization page (`units/new?parent=`, `units/:unitId/edit`). Creating
 * suggests the code from the name until the code is typed by hand, checks it as it is typed, and can go on with the
 * same parent ("Create and add another", UX review F8). Head and deputy exclude each other (F12); the parent picker
 * searches without accents and leaves archived units out (F10).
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
    next.delete('focus');
    const text = next.toString();
    // Both dialogs are one route below the page, so ".." is the page (route-relative).
    return { pathname: '..', search: text ? `?${text}` : '' };
  };

  if (mode === 'edit' && !unit)
    return (
      <RouteDialog
        title={t('org.form.editTitle')}
        closeTo={back()}
        className={cn(PHONE_FULL_SCREEN, TOUCH_BUTTONS)}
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
      focusHead={params.get('focus') === 'head'}
      formId={formId}
      titleRef={titleRef}
      closeTo={back()}
      onDone={(created) => {
        outlet?.reload();
        void navigate(back(), { replace: true });
        if (created)
          toaster.show({
            type: 'success',
            title: t('org.form.created', { name: created.title }),
            action: {
              label: t('org.actions.open'),
              onClick: () => outlet?.select(created.id),
            },
          });
        else toaster.show({ type: 'success', title: t('org.form.saved') });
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
  focusHead,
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
  readonly focusHead: boolean;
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
    head: null,
    deputies: [],
    tone: null,
  };
  const stored: Values = unit
    ? {
        title: unit.title,
        code: unit.id,
        parentId: unit.parentId,
        head: unit.head,
        deputies: unit.deputies,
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
  const headIsDeputy =
    values.head !== null &&
    values.deputies.some((person) => person.id === values.head?.id);
  const deputyError = headIsDeputy || reason === 'HEAD_IS_DEPUTY';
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
  const fieldReasons = new Set([
    'UNIT_EXISTS',
    'INVALID_UNIT_CODE',
    'HEAD_IS_DEPUTY',
  ]);
  const formError = reason && fieldReasons.has(reason) ? undefined : error;
  const formMessage = orgErrorKey(formError);

  const submit = async () => {
    setSubmitted(true);
    if (!values.title.trim() || headIsDeputy) return;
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
            ...(values.head ? { headId: values.head.id } : {}),
            ...(values.parentId === null && values.tone
              ? { tone: values.tone }
              : {}),
            ...(values.deputies.length
              ? { deputyIds: values.deputies.map((person) => person.id) }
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
            ...((values.head?.id ?? null) !== (saved.head?.id ?? null)
              ? { headId: values.head?.id ?? null }
              : {}),
            ...(!sameIds(values.deputies, saved.deputies)
              ? { deputyIds: values.deputies.map((person) => person.id) }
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
  return (
    <RouteDialog
      className={cn(PHONE_FULL_SCREEN, TOUCH_BUTTONS)}
      title={
        mode === 'create'
          ? t('org.form.createTitle')
          : t('org.form.editTitleFor', { name: unit?.title ?? '' })
      }
      description={
        mode === 'create' ? t('org.form.createDescription') : undefined
      }
      closeTo={closeTo}
      footer={
        <>
          <Button
            variant='outline'
            disabled={busy}
            onClick={() => void navigate(closeTo, { replace: true })}
          >
            {t('settings.cancel')}
          </Button>
          {mode === 'create' ? (
            <PendingButton
              variant='outline'
              className='max-sm:hidden'
              busy={busy && again}
              disabled={busy}
              type='button'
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
            </PendingButton>
          ) : null}
          <PendingButton
            busy={busy && (!again || keepAdding)}
            disabled={busy}
            type='submit'
            form={formId}
            onClick={() => {
              againRef.current = mode === 'create' && keepAdding;
              setAgain(againRef.current);
            }}
          >
            {mode === 'create' ? t('org.form.create') : t('org.form.save')}
          </PendingButton>
        </>
      }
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
        className='flex flex-col gap-4'
        onSubmit={(event) => {
          event.preventDefault();
          return submit();
        }}
      >
        <div className='grid gap-4 sm:grid-cols-2'>
          <Field data-invalid={titleMissing || undefined}>
            <FieldLabel htmlFor={`${formId}-title`}>
              {t('org.form.title')}
            </FieldLabel>
            <Input
              ref={titleRef}
              id={`${formId}-title`}
              value={values.title}
              maxLength={200}
              autoFocus={!focusHead}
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
            {titleMissing ? (
              <FieldError>{t('org.form.titleRequired')}</FieldError>
            ) : null}
          </Field>
          <Field data-invalid={showCodeError || undefined}>
            <FieldLabel htmlFor={`${formId}-code`}>
              {t('org.form.code')}
            </FieldLabel>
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
              aria-describedby={`${formId}-code-rule`}
              onChange={(event) => {
                setCodeEdited(true);
                if (reason === 'UNIT_EXISTS' || reason === 'INVALID_UNIT_CODE')
                  setError(undefined);
                update({ code: event.target.value });
              }}
            />
            {showCodeError && codeMessage ? (
              <FieldError>{codeMessage}</FieldError>
            ) : null}
            <FieldDescription id={`${formId}-code-rule`}>
              {mode === 'create'
                ? codeEdited || !values.code
                  ? t('codes.rule')
                  : `${t('org.code.suggested')} ${t('codes.rule')}`
                : t('org.form.codeFixed')}
            </FieldDescription>
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor={`${formId}-parent`}>
            {t('org.form.parent')}
          </FieldLabel>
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
          <FieldDescription>{t('org.form.parentHint')}</FieldDescription>
        </Field>
        {values.parentId === null ? (
          // Only a top-level unit has a colour of its own; its sub-units take it (visual-language.md step 5).
          <Field>
            <FieldLabel htmlFor={`${formId}-tone`}>
              {t('org.form.tone')}
            </FieldLabel>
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
            <FieldDescription>{t('org.form.toneHint')}</FieldDescription>
          </Field>
        ) : null}
        <div className='grid gap-4 sm:grid-cols-2'>
          <Field>
            <FieldLabel htmlFor={`${formId}-head`}>
              {t('org.form.head')}
            </FieldLabel>
            <UserPicker
              id={`${formId}-head`}
              label={t('org.form.head')}
              placeholder={t('org.form.noHead')}
              value={values.head ? [values.head] : []}
              exclude={values.deputies.map((person) => person.id)}
              purpose={unit ? 'head' : undefined}
              unitId={unit?.id}
              clearLabel={t('org.form.clearHead')}
              onChange={(people) => update({ head: people[0] ?? null })}
            />
            {focusHead ? <AutoFocus target={`${formId}-head`} /> : null}
            <FieldDescription>{t('org.form.headHint')}</FieldDescription>
          </Field>
          <Field data-invalid={deputyError || undefined}>
            <FieldLabel htmlFor={`${formId}-deputies`}>
              {t('org.form.deputies')}
            </FieldLabel>
            <UserPicker
              id={`${formId}-deputies`}
              label={t('org.form.deputies')}
              placeholder={t('org.form.noDeputies')}
              multiple
              value={values.deputies}
              exclude={values.head ? [values.head.id] : []}
              purpose={unit ? 'deputy' : undefined}
              unitId={unit?.id}
              invalid={deputyError}
              onChange={(people) => {
                if (reason === 'HEAD_IS_DEPUTY') setError(undefined);
                update({ deputies: people });
              }}
            />
            {deputyError ? (
              <FieldError>{t('org.errors.HEAD_IS_DEPUTY')}</FieldError>
            ) : (
              <FieldDescription>{t('org.form.deputiesHint')}</FieldDescription>
            )}
          </Field>
        </div>
        {mode === 'create' ? (
          <div className='flex items-center gap-2 sm:hidden'>
            <Checkbox
              id={`${formId}-keep-adding`}
              checked={keepAdding}
              onCheckedChange={(checked) => setKeepAdding(checked === true)}
            />
            <Label htmlFor={`${formId}-keep-adding`} className='font-normal'>
              {t('org.form.keepAdding')}
            </Label>
          </div>
        ) : null}
      </FeedbackForm>
    </RouteDialog>
  );
}

/** Puts focus on the head picker when the dialog was opened by "Pick a head". */
function AutoFocus({ target }: { readonly target: string }): null {
  useEffect(() => {
    const timer = setTimeout(
      () => document.getElementById(target)?.focus(),
      50,
    );
    return () => clearTimeout(timer);
  }, [target]);
  return null;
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
