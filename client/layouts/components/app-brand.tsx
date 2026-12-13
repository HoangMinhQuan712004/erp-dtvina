import { useTranslation } from '@nocobase/i18n/client';
import { resolveAssetUrl } from '@nocobase/app-client';
import { BrandLogo } from '#components/brand-logo';
import { useBrand } from '../../lib/brand-theme.js';
import { BrandMark } from '../../pages/auth/brand-mark.js';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

export interface AppBrandProps {
  readonly compact?: boolean;
}

export function AppBrand(inputProps: AppBrandProps): ReactElement {
  const { t } = useTranslation();
  const { compact = false } = inputProps;
  const brand = useBrand();

  return (
    <Link
      aria-label={t('navigation.brandHome', { defaultValue: 'Superbase home' })}
      className='flex min-w-0 items-center text-foreground'
      to='/'
    >
      {brand.hasLogo ? (
        <BrandLogo size={compact ? 'rail' : 'bar'} />
      ) : compact ? (
        <span className='size-9 shrink-0 overflow-hidden'>
          <BrandMark className='size-full' />
        </span>
      ) : (
        <span className='h-8 min-w-0 overflow-hidden'>
          <img
            src={resolveAssetUrl('/assets/logo.png')}
            alt='Superbase'
            className='h-full w-auto object-contain dark:hidden'
          />
          <img
            src={resolveAssetUrl('/assets/logo-dark.png')}
            alt='Superbase'
            className='hidden h-full w-auto object-contain dark:block'
          />
        </span>
      )}
    </Link>
  );
}
