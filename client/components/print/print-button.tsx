import { useTranslation } from '@nocobase/i18n/client';
import { PrinterIcon } from 'lucide-react';
import type { ReactElement } from 'react';

import { Button } from '#components/ui/button';

import type { PrintTarget } from './model.js';
import { usePrint } from './use-print.js';

/** The "In" button of a report's toolbar or a record's header. Nothing for someone who may not print. */
export function PrintButton({
  target,
  title,
  className,
  label,
}: {
  readonly target: PrintTarget;
  readonly title: string;
  readonly className?: string;
  /** What the button says when it is more than "In" ("In biên bản"). */
  readonly label?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const print = usePrint();
  if (!print.can) return null;
  return (
    <>
      <Button
        type='button'
        variant='outline'
        className={
          className ??
          // A named button ("In biên bản") sits in the head from 1024px; below it the head has no room and the "…" menu's own "In" serves.
          (label
            ? 'max-lg:hidden pointer-coarse:min-h-11'
            : 'max-sm:size-11 max-sm:px-0 pointer-coarse:min-h-11')
        }
        aria-label={label ?? t('print.button')}
        onClick={() => print.start(target, title)}
      >
        <PrinterIcon aria-hidden />
        <span className={label ? undefined : 'max-sm:sr-only'}>{label ?? t('print.button')}</span>
      </Button>
      {print.dialog}
    </>
  );
}
