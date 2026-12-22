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
      aria-label={t('navigation.brandHome', {
        defaultValue: 'Quốc Thắng ERP home',
      })}
      className='flex min-w-0 items-center text-foreground'
      to='/'
    >
      {brand.hasLogo ? (
        <BrandLogo size={compact ? 'rail' : 'bar'} />
      ) : compact ? (
        <span className='h-[27px] w-[46px] shrink-0 overflow-hidden'>
          <BrandMark className='size-full' />
        </span>
      ) : (
        <span className='h-8 min-w-0 overflow-hidden'>
          <img
            src={resolveAssetUrl('/assets/logo.png')}
            alt='Quốc Thắng ERP'
            className='h-full w-auto object-contain dark:hidden'
          />
          <img
            src={resolveAssetUrl('/assets/logo-dark.png')}
            alt='Quốc Thắng ERP'
            className='hidden h-full w-auto object-contain dark:block'
          />
        </span>
      )}
    </Link>
  );
}
