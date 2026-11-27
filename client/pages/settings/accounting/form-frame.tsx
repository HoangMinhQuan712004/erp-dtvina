import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode,
} from 'react';

import { SaveBar } from '#components/list-detail';
import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';

import { SettingsError } from '../shared.js';
import type { useAccountingForm } from './use-form.js';

/**
 * The frame of a settings tab's form: the loading and error states, the body, a refusal that belongs to no field, the
 * floating `SaveBar` while something is unsaved (Ctrl+S saves) and the leave question.
 */
export function FormFrame({
  form,
  children,
  before,
  confirm,
  disabled,
}: {
  readonly form: ReturnType<typeof useAccountingForm>;
  readonly children: ReactNode;
  /** Whatever stands above the form and is not part of it. */
  readonly before?: ReactNode;
  /** Asks something before the save goes out; resolves false to stop it (reopening a closed period). */
  readonly confirm?: () => Promise<boolean>;
  /** Blocks the save while a value is wrong in the browser. */
  readonly disabled?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const { request, current, canUpdate, dirty, saving, problem } = form;
  const run = async () => {
    if (!dirty || !canUpdate || saving || disabled) return;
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
  const mac =
    typeof navigator !== 'undefined' &&
    /Mac|iP(hone|ad)/u.test(navigator.platform);
  return (
    <>
      <SettingsError error={request.error} retry={request.reload} />
      {!current && !request.error ? <Loading /> : null}
      {current ? (
        <div className='flex max-w-3xl flex-col gap-8'>
          {before}
          <form
            id={`${id}-form`}
            className='flex flex-col gap-8'
            onSubmit={(event) => {
              event.preventDefault();
              void run();
            }}
          >
            {children}
            {problem && !problem.field ? (
              <p role='alert' className='text-sm text-destructive'>
                {problem.text}
              </p>
            ) : null}
          </form>
        </div>
      ) : null}
      {canUpdate && dirty ? (
        <div className='sticky bottom-0 z-10 -mx-3 pb-1 md:-mx-5 md:pb-2'>
          <SaveBar
            title={t('accounting.unsaved')}
            status={t('accounting.saveShortcut', {
              keys: mac ? '⌘S' : 'Ctrl+S',
            })}
            end={
              <>
                <Button
                  variant='secondary'
                  className='pointer-coarse:h-10'
                  disabled={saving}
                  onClick={form.discard}
                >
                  {t('accounting.discard')}
                </Button>
                <PendingButton
                  type='submit'
                  form={`${id}-form`}
                  busy={saving}
                  disabled={disabled === true}
                  pendingLabel={t('accounting.save')}
                  className='pointer-coarse:h-10'
                >
                  {t('accounting.save')}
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
