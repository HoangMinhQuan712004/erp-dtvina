import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

/**
 * A material that is the product itself. ERPNext allows it (a row with no BOM of its own, `check_recursion`): old goods are
 * worked again. It is said at the row, for it is far more often a wrong pick.
 */
export function SameItemNote({
  same,
  children,
}: {
  readonly same: boolean;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  if (!same) return <>{children}</>;
  return (
    <div className='grid w-full min-w-0 gap-0.5'>
      {children}
      <span
        data-slot='same-item-note'
        className='text-xs font-semibold whitespace-normal text-tone-amber-foreground'
      >
        {t('manufacturingScreens.bom.sameAsProduct')}
      </span>
    </div>
  );
}
