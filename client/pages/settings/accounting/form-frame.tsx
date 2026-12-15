import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { SaveBar } from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import {
  SettingsSkeleton,
  focusSetting,
  useSettingTarget,
} from '#components/settings-form';
import { Button } from '#components/ui/button';
import { Kbd } from '#components/ui/kbd';

import { SettingsError } from '../shared.js';
import type { useAccountingForm } from './use-form.js';

/**
 * The frame of a settings tab's form (docs/design/accounting-ui.md, "Dòng đã sửa và thanh lưu"): the loading skeleton in
 * the page's own shape, the error state, the body, a refusal that belongs to no field, and the floating `SaveBar` inside
 * the 70rem frame while something is unsaved. The bar says how many fields changed and in which groups; after a refused
 * save the page scrolls to the first refused field, puts the caret in it, and the bar's "N ô cần sửa" goes to the next one.
 * The page keeps the bar's height free at its foot, so the last row is never covered. Ctrl+S saves from anywhere,
 * a `#<id>` in the address reveals that setting once the data is in.
 */
export function FormFrame({
  form,
  children,
  before,
  confirm,
  disabled,
  invalid = [],
  onRefuse,
  skeleton,
  barTitle,
  barText,
}: {
  readonly form: ReturnType<typeof useAccountingForm>;
  readonly children: ReactNode;
  /** Whatever stands above the form and is not part of it. */
  readonly before?: ReactNode;
  /** Asks something before the save goes out; resolves false to stop it (reopening a closed period). */
  readonly confirm?: () => Promise<boolean>;
  /** Blocks the save while a value is wrong in the browser; Lưu then goes to `invalid` instead of sending. */
  readonly disabled?: boolean;
  /** The fields the browser already knows are wrong, by setting id, for "N ô cần sửa" to walk through. */
  readonly invalid?: readonly string[];
  /** Called when Lưu is pressed while `disabled`, so the page can show the rows the browser already knows are wrong. */
  readonly onRefuse?: () => void;
  /** The loading state when it is not the generic one. */
  readonly skeleton?: ReactNode;
  /** Says what saving does in the tab's own words (Khoá sổ: "Khoá thêm tháng 11/2026") in place of "Đã sửa N ô". */
  readonly barTitle?: ReactNode;
  /** The sentence under `barTitle`, before the group names. */
  readonly barText?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const { request, current, canUpdate, dirty, saving, problems, general } =
    form;
  // Going to a refused field: the first after a save, then the next one each time the bar's button is used.
  const cursorRef = useRef(0);
  const focusInvalid = () => {
    const fields = problems.length
      ? problems.map((problem) => problem.field)
      : invalid;
    const field = fields[cursorRef.current % Math.max(fields.length, 1)];
    cursorRef.current += 1;
    if (field) focusSetting(field);
  };
  const run = async () => {
    if (!dirty || !canUpdate || saving) return;
    // What the browser already knows is wrong goes where a refusal would: the bar's button scrolls to it.
    if (disabled) {
      onRefuse?.();
      focusInvalid();
      return;
    }
    if (confirm && !(await confirm())) return;
    await form.save();
  };
  const runRef = useRef(run);
  useLayoutEffect(() => {
    runRef.current = run;
  });
  const canSave = canUpdate && dirty && !saving;
  useEffect(() => {
    if (!canSave) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      void runRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canSave]);
  // Esc drops the changes, as the hint on "Bỏ thay đổi" says; a dialog or list that is open takes the key first.
  const discardRef = useRef(form.discard);
  useLayoutEffect(() => {
    discardRef.current = form.discard;
  });
  const canDiscard = canUpdate && dirty && !saving;
  useEffect(() => {
    if (!canDiscard) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('[role=dialog],[role=menu],[role=listbox]'))
        return;
      discardRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canDiscard]);
  useSettingTarget(Boolean(current));

  useEffect(() => {
    cursorRef.current = 0;
    if (form.refusals === 0) return;
    const first = problems[0]?.field;
    if (first) {
      cursorRef.current = 1;
      // The refusal's message is in the rows by now.
      const frame = requestAnimationFrame(() => focusSetting(first));
      return () => cancelAnimationFrame(frame);
    }
    // `problems` belongs to the refusal counted by `refusals`.
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps
  }, [form.refusals]);

  // The bar's height, kept free at the page's foot while it shows.
  const barRef = useRef<HTMLDivElement>(null);
  const [barHeight, setBarHeight] = useState(0);
  const showBar = canUpdate && dirty;
  useLayoutEffect(() => {
    const element = barRef.current;
    if (!showBar || !element) {
      setBarHeight(0);
      return;
    }
    setBarHeight(element.offsetHeight);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() =>
      setBarHeight(element.offsetHeight),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [showBar]);

  const mac =
    typeof navigator !== 'undefined' &&
    /Mac|iP(hone|ad)/u.test(navigator.platform);
  const refused = problems.length || (disabled ? invalid.length : 0);
  return (
    <>
      <SettingsError error={request.error} retry={request.reload} />
      {!current && !request.error ? (skeleton ?? <SettingsSkeleton />) : null}
      {current ? (
        <div
          data-slot='form-frame'
          className='flex flex-col gap-5'
          style={{ paddingBottom: barHeight ? barHeight + 16 : undefined }}
        >
          {before}
          <form
            id={`${id}-form`}
            className='flex flex-col gap-5'
            onSubmit={(event) => {
              event.preventDefault();
              void run();
            }}
          >
            {children}
            {general ? (
              <p role='alert' className='text-sm text-destructive'>
                {general}
              </p>
            ) : null}
          </form>
        </div>
      ) : null}
      {showBar ? (
        <div
          ref={barRef}
          style={{ marginTop: barHeight ? -barHeight : undefined }}
          className='sticky bottom-4 z-20 -mx-3 md:-mx-5'
        >
          <SaveBar
            title={
              barTitle ??
              t('accounting.form.changed', {
                count: form.changedFields.length,
              })
            }
            status={
              <span className='flex flex-wrap items-baseline gap-x-3'>
                {barText ? <span>{barText}</span> : null}
                {!barText && form.groupNames.length ? (
                  <span>{form.groupNames.join(', ')}</span>
                ) : null}
                {refused > 0 ? (
                  <>
                    <button
                      type='button'
                      data-slot='next-error'
                      className='font-medium text-destructive underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
                      onClick={focusInvalid}
                    >
                      {t('accounting.form.fix', { count: refused })}
                    </button>
                  </>
                ) : null}
                {general ? (
                  <span className='font-medium text-destructive'>
                    {general}
                  </span>
                ) : null}
              </span>
            }
            end={
              <>
                <Button
                  variant='secondary'
                  className='pointer-coarse:h-10'
                  disabled={saving}
                  onClick={form.discard}
                >
                  {t('settingsForm.leave.discard')}
                  <Kbd className='pointer-coarse:hidden'>Esc</Kbd>
                </Button>
                <PendingButton
                  type='submit'
                  form={`${id}-form`}
                  busy={saving}
                  pendingLabel={t('accounting.form.saving')}
                  className='pointer-coarse:h-10'
                >
                  {t('accounting.save')}
                  <Kbd className='ml-1 bg-primary-foreground/20 text-primary-foreground pointer-coarse:hidden'>
                    {mac ? '⌘S' : 'Ctrl S'}
                  </Kbd>
                </PendingButton>
              </>
            }
          />
        </div>
      ) : null}
      {form.leave.dialog}
    </>
  );
}
