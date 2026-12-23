/**
 * `/settings/organization`: the table (grid/page.tsx); an address that names a unit, a view or a search of the unit
 * screen (`u`, `v`, `q`, `f` and the older keys) opens that screen as before.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeftIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Button } from '#components/ui/button';

import OrganizationGridPage from './grid/page.js';
import OrganizationPage from './index.js';

const UNIT_SCREEN = ['u', 'v', 'q', 'f', 'unit', 'tab', 'view'];

export default function OrganizationHome(): ReactElement {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  if (!UNIT_SCREEN.some((key) => params.has(key)))
    return <OrganizationGridPage />;
  return (
    <div className='flex h-full min-h-0 flex-col'>
      <div className='px-3 pt-2 md:px-5'>
        <Button
          variant='ghost'
          size='sm'
          className='pointer-coarse:min-h-11'
          render={<Link to='/settings/organization' />}
          nativeButton={false}
        >
          <ArrowLeftIcon aria-hidden />
          {t('orgGrid.table')}
        </Button>
      </div>
      <div className='min-h-0 flex-1'>
        <OrganizationPage />
      </div>
    </div>
  );
}
