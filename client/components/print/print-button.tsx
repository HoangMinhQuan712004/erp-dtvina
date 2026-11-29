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
}: {
  readonly target: PrintTarget;
  readonly title: string;
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const print = usePrint();
  if (!print.can) return null;
  return (
    <>
      <Button
        type='button'
        variant='outline'
        className={className ?? 'max-sm:size-11 max-sm:px-0 pointer-coarse:min-h-11'}
        aria-label={t('print.button')}
        onClick={() => print.start(target, title)}
      >
        <PrinterIcon aria-hidden />
        <span className='max-sm:sr-only'>{t('print.button')}</span>
      </Button>
      {print.dialog}
    </>
  );
}
