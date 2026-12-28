import { useTranslation } from '@nocobase/i18n/client';
import { BrandLogo } from '#components/brand-logo';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

export interface AppBrandProps {
  readonly compact?: boolean;
}

export function AppBrand(inputProps: AppBrandProps): ReactElement {
  const { t } = useTranslation();
  const { compact = false } = inputProps;

  return (
    <Link
      aria-label={t('navigation.brandHome', {
        defaultValue: 'DT Vina ERP home',
      })}
      className='flex min-w-0 items-center text-foreground'
      to='/'
    >
      <BrandLogo
        size={compact ? 'rail' : 'bar'}
        fallbackName={t('loginPage.brand')}
      />
    </Link>
  );
}
