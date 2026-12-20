import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDownIcon } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { RadioGroup, RadioGroupItem } from '#components/ui/radio-group';
import { TouchSwitch } from '#components/touch-switch';

import { useIsSettingTarget } from './target.js';

/** The three parts of "Giải thích": what the setting is for, what changing it does, an example with an amount. */
export interface SettingExplanation {
  readonly use: string;
  readonly change: string;
  readonly example: string;
}

/**
 * One setting as a ruled row (docs/design/accounting-ui.md, "Dòng là đơn vị của nhịp"): the label and a hint on the
 * left, the control in a fixed 26rem column on the right, so account numbers stand in one column down the page. Under
 * 640px of the settings frame (`@container/settings`) the label and hint sit above and the control takes the width.
 * A changed row has an accent ground, "Đã sửa" after the label and the value it had under the control; a refused one has
 * its message under the control. `id` is the setting's id: the anchor `#<id>` and the search both reach it.
 */
export function SettingRow({
  id,
  controlId,
  label,
  hint,
  control,
  changed = false,
  previous,
  error,
  note,
  badge,
  explain,
  className,
  required = false,
}: {
  readonly id?: string;
  /** The row must be filled: a red `*` follows the label (the Công ty page). */
  readonly required?: boolean;
  /** The id of the control, so the label names it. */
  readonly controlId?: string;
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly control: ReactNode;
  readonly changed?: boolean;
  /** What the setting held before it was edited, shown under the control as "Trước khi sửa: …" (struck through). */
  readonly previous?: ReactNode;
  readonly error?: ReactNode;
  /** A line under the control that is neither error nor previous value (an amber "why this is empty"). */
  readonly note?: ReactNode;
  /** A small word after the label that is not about editing ("Vừa điền" after a chart load). */
  readonly badge?: string;
  readonly explain?: SettingExplanation;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const target = useIsSettingTarget(id);
  const [explaining, setExplaining] = useState(false);
  const hintId = controlId ? `${controlId}-hint` : undefined;
  return (
    <div
      data-slot='setting-row'
      data-setting-id={id}
      data-changed={changed || undefined}
      data-invalid={error ? true : undefined}
      data-target={target ? true : undefined}
      className={cn(
        'group/row relative grid scroll-mt-24 gap-x-7 gap-y-2 border-t px-4 py-2.5 first:border-t-0 @[640px]/settings:px-5 @[640px]/settings:grid-cols-[minmax(12rem,1fr)_minmax(0,26rem)]',
        changed && 'bg-accent',
        target && 'z-[1] ring-2 ring-primary ring-inset',
        className,
      )}
    >
      <div className='flex min-w-0 flex-col gap-1'>
        {target ? (
          <span
            data-slot='setting-target-note'
            className='text-xs font-medium text-primary'
          >
            {target.label
              ? t('settingsForm.resultFor', { q: target.label })
              : t('settingsForm.resultHere')}
          </span>
        ) : null}
        {/* Nothing under the label: it stands on the middle line of its control. */}
        <div
          className={cn(
            'flex flex-wrap items-baseline gap-x-2',
            !hint &&
              !explain &&
              '@[640px]/settings:min-h-8 content-center group-has-data-[slot=read-only-value]/row:min-h-0! @[640px]/settings:pointer-coarse:min-h-11',
          )}
        >
          <label
            htmlFor={controlId}
            className='text-sm leading-snug font-medium'
          >
            {label}
            {required ? (
              <span aria-hidden className='ml-1 text-destructive'>
                *
              </span>
            ) : null}
          </label>
          {badge ? (
            <span
              data-slot='filled-chip'
              className='text-xs font-medium text-muted-foreground'
            >
              {badge}
            </span>
          ) : null}
          {changed ? (
            <span
              data-slot='changed-chip'
              className='text-xs font-medium text-accent-foreground'
            >
              {t('settingsForm.changed')}
            </span>
          ) : null}
        </div>
        {hint ? (
          <p id={hintId} className='text-12 leading-snug text-muted-foreground'>
            {hint}
          </p>
        ) : null}
        {explain ? (
          <button
            type='button'
            aria-expanded={explaining}
            className='mt-0.5 inline-flex w-fit items-center gap-0.5 rounded-sm text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
            onClick={() => setExplaining((open) => !open)}
          >
            {t('settingsForm.explain')}
            <ChevronDownIcon
              aria-hidden
              className={cn(
                'size-3.5 transition-transform',
                explaining && 'rotate-180',
              )}
            />
          </button>
        ) : null}
      </div>
      <div className='flex min-w-0 flex-col gap-1.5'>
        <div data-setting-control className='min-w-0'>
          {control}
        </div>
        {error ? (
          <p role='alert' className='text-sm text-destructive'>
            {error}
          </p>
        ) : null}
        {changed && previous !== undefined ? (
          <p
            data-slot='previous-value'
            className='text-xs text-muted-foreground'
          >
            {t('settingsForm.previous')}{' '}
            <s className='break-words'>{previous}</s>
          </p>
        ) : null}
        {note ? (
          <p className='text-xs leading-snug text-tone-amber-foreground'>
            {note}
          </p>
        ) : null}
      </div>
      {explain && explaining ? (
        <dl
          data-slot='explanation'
          className='col-span-full grid gap-2 rounded-lg bg-muted p-3 text-[0.8125rem] leading-snug'
        >
          {(['use', 'change', 'example'] as const).map((part) => (
            <div key={part} className='flex flex-col gap-0.5'>
              <dt className='font-semibold'>
                {t(`settingsForm.explain_${part}`)}
              </dt>
              <dd className='text-muted-foreground'>{explain[part]}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

/** A yes/no setting on one row: label and hint left, the switch with "Có"/"Không" at the right edge, no frame of its own. */
export function SwitchSettingRow({
  id,
  controlId,
  label,
  hint,
  checked,
  onChange,
  disabled,
  readOnly,
  changed,
  previous,
  error,
  explain,
}: {
  readonly id?: string;
  readonly controlId: string;
  readonly label: string;
  readonly hint?: ReactNode;
  readonly checked: boolean;
  /** A reader sees "Có"/"Không" as text, not a switch that cannot be moved. */
  readonly readOnly?: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean;
  readonly changed?: boolean;
  readonly previous?: ReactNode;
  readonly error?: ReactNode;
  readonly explain?: SettingExplanation;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <SettingRow
      {...(id !== undefined ? { id } : {})}
      controlId={controlId}
      label={label}
      {...(hint !== undefined ? { hint } : {})}
      {...(changed !== undefined ? { changed } : {})}
      {...(previous !== undefined ? { previous } : {})}
      {...(error !== undefined ? { error } : {})}
      {...(explain ? { explain } : {})}
      control={
        readOnly === true ? (
          <ReadOnlyValue>
            {checked ? t('settingsForm.yes') : t('settingsForm.no')}
          </ReadOnlyValue>
        ) : (
          <TouchSwitch
            id={controlId}
            checked={checked}
            ariaLabel={label}
            disabled={disabled === true}
            onCheckedChange={onChange}
            className='justify-start'
            label={
              <span className='min-w-11 text-left text-sm text-muted-foreground'>
                {checked ? t('settingsForm.yes') : t('settingsForm.no')}
              </span>
            }
          />
        )
      }
    />
  );
}

/** One of the choices of a `ChoiceSettingRow`, with the sentence that says what it does. */
export interface SettingChoice<V extends string> {
  readonly value: V;
  readonly label: string;
  readonly description?: ReactNode;
}

/**
 * Choose one of a few that are too long for a segmented button: round radios stacked, each with a sentence. Arrow keys
 * move and select, as a radio group does.
 */
export function ChoiceSettingRow<V extends string>({
  id,
  controlId,
  label,
  hint,
  value,
  choices,
  onChange,
  disabled,
  readOnly,
  changed,
  previous,
  error,
  explain,
  note,
}: {
  readonly id?: string;
  readonly controlId: string;
  readonly label: string;
  readonly hint?: ReactNode;
  /** A line under the choices (what the choice means for this company's figures). */
  readonly note?: ReactNode;
  readonly value: V;
  /** A reader sees the chosen option as text. */
  readonly readOnly?: boolean;
  readonly choices: readonly SettingChoice<V>[];
  readonly onChange: (value: V) => void;
  readonly disabled?: boolean;
  readonly changed?: boolean;
  readonly previous?: ReactNode;
  readonly error?: ReactNode;
  readonly explain?: SettingExplanation;
}): ReactElement {
  return (
    <SettingRow
      {...(id !== undefined ? { id } : {})}
      label={label}
      {...(hint !== undefined ? { hint } : {})}
      {...(changed !== undefined ? { changed } : {})}
      {...(previous !== undefined ? { previous } : {})}
      {...(error !== undefined ? { error } : {})}
      {...(explain ? { explain } : {})}
      {...(note ? { note } : {})}
      control={
        readOnly === true ? (
          <ReadOnlyValue>
            {choices.find((choice) => choice.value === value)?.label ?? value}
          </ReadOnlyValue>
        ) : (
          <RadioGroup
            id={controlId}
            aria-label={label}
            value={value}
            disabled={disabled === true}
            onValueChange={(next) => onChange(next as V)}
            className='gap-1'
          >
            {choices.map((choice) => {
              const itemId = `${controlId}-${choice.value}`;
              return (
                <label
                  key={choice.value}
                  htmlFor={itemId}
                  className='flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 hover:bg-muted has-[[aria-checked=true]]:border-primary pointer-coarse:min-h-11'
                >
                  <RadioGroupItem
                    id={itemId}
                    value={choice.value}
                    className='mt-0.5'
                  />
                  <span className='flex min-w-0 flex-col'>
                    <span className='text-sm font-medium'>{choice.label}</span>
                    {choice.description ? (
                      <span className='text-xs text-muted-foreground'>
                        {choice.description}
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </RadioGroup>
        )
      }
    />
  );
}

/**
 * Rows that show because another setting is on: a muted band under the one that controls them, with a small line saying
 * why they are there. Hidden when `open` is false; the values stay where they were.
 */
export function RevealRows({
  caption,
  open,
  children,
}: {
  readonly caption: string;
  readonly open: boolean;
  readonly children: ReactNode;
}): ReactElement | null {
  if (!open) return null;
  return (
    <div data-slot='reveal-rows' className='border-t bg-muted/45'>
      <p className='px-4 pt-2 text-xs text-muted-foreground @[640px]/settings:px-5'>
        {caption}
      </p>
      <div className='flex flex-col [&>[data-slot=setting-row]:first-child]:border-t-0'>
        {children}
      </div>
    </div>
  );
}

/** The value of a setting a reader may not change: text where the control would be. */
export function ReadOnlyValue({
  children,
  empty,
}: {
  readonly children?: ReactNode;
  /** Said when there is no value. */
  readonly empty?: string;
}): ReactElement {
  const has = children !== undefined && children !== null && children !== '';
  return (
    <span
      data-slot='read-only-value'
      className={cn(
        'block text-sm leading-snug break-words',
        !has && 'text-muted-foreground',
      )}
    >
      {has ? children : (empty ?? '')}
    </span>
  );
}
