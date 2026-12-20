import { useTranslation } from '@nocobase/i18n/client';
import { CheckIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from 'cn';

import { UserMenu } from '../../../layouts/components/user-menu.js';

export type StepNumber = 0 | 1 | 2 | 3;
const STEPS = ['industry', 'scale', 'company'] as const;

/**
 * The frame of the setup (z-[45]: above the shell header and rail at z-40, below popovers at z-50) (docs/design/mockups/loai-cong-ty/thiet-lap.html): it covers the application shell, because a company that
 * has no modules yet has nothing to put in a rail. The top line names the steps and carries the account menu (so the person can
 * sign out or change the language here); the foot line holds the buttons. Step 3 (the loading screen) has the three steps all done.
 */
export function WizardFrame({
  at,
  children,
  foot,
  labelledBy = 'company-setup-title',
}: {
  readonly at: StepNumber;
  readonly children: ReactNode;
  readonly foot?: ReactNode;
  readonly labelledBy?: string;
}): ReactElement {
  const { t } = useTranslation();
  // In the body, not in the page: the page sits inside the shell's own stacking context, under its rail and header.
  return createPortal(
    <div
      data-slot='company-setup'
      role='region'
      aria-labelledby={labelledBy}
      className='fixed inset-0 z-[45] flex flex-col bg-background text-foreground'
    >
      <header className='flex h-12 shrink-0 items-center gap-3 border-b border-border px-4 sm:px-6'>
        <span className='hidden text-sm font-semibold sm:block'>
          {t('companySetup.title')}
        </span>
        <nav
          aria-label={t('companySetup.nav.steps')}
          className='flex min-w-0 flex-1 items-center justify-start gap-2 sm:justify-center sm:gap-3'
        >
          {STEPS.map((key, index) => {
            const state = index === at ? 'current' : index < at ? 'done' : 'todo';
            return (
              <div key={key} className='flex items-center gap-2 sm:gap-3'>
                {index ? (
                  <span aria-hidden className='h-px w-3 bg-border sm:w-7' />
                ) : null}
                <span
                  data-step={state}
                  aria-current={state === 'current' ? 'step' : undefined}
                  className={cn(
                    'flex items-center gap-2 text-13',
                    state === 'current' ? 'font-semibold' : 'text-muted-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-full border text-[0.6875rem] font-semibold tabular-nums',
                      state === 'current' &&
                        'border-primary bg-primary text-primary-foreground',
                      state === 'done' && 'border-primary text-primary',
                    )}
                  >
                    {state === 'done' ? (
                      <CheckIcon aria-hidden className='size-3' />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <span className={cn(state === 'current' ? '' : 'hidden sm:inline')}>
                    {t(`companySetup.steps.${key}`)}
                  </span>
                </span>
              </div>
            );
          })}
        </nav>
        <UserMenu />
      </header>
      <main className='min-h-0 flex-1 overflow-y-auto'>
        <div className='mx-auto w-full max-w-[67rem] px-4 pt-6 pb-8 sm:px-8 sm:pt-8'>
          {children}
        </div>
      </main>
      {foot ? (
        <footer className='shrink-0 border-t border-border bg-background px-4 py-3 sm:px-8'>
          <div className='mx-auto flex w-full max-w-[67rem] flex-col gap-3 sm:flex-row sm:items-center sm:gap-4'>
            {foot}
          </div>
        </footer>
      ) : null}
    </div>,
    document.body,
  );
}
