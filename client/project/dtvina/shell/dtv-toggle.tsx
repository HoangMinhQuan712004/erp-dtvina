import { useTranslation } from '@nocobase/i18n/client';
import { PanelLeft } from 'lucide-react';
import type { ComponentProps, ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { useSidebar } from '#components/ui/sidebar';

import {
  AppSidebarToggle,
  useModuleDrawer,
} from '../../../layouts/components/app-sidebar.js';

/**
 * The button of the header that opens the menu. On a page that takes the whole width (`wide`) the menu is a sheet at every width,
 * while the core's button would put away the column of the other pages.
 */
export function DtvToggle({
  wide = false,
  ...props
}: ComponentProps<typeof AppSidebarToggle> & {
  readonly wide?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { isMobile } = useSidebar();
  const { docked, open, setOpen } = useModuleDrawer();
  if (!wide || !docked || isMobile) return <AppSidebarToggle {...props} />;
  return (
    <>
      <Button
        aria-label={t('navigation.open')}
        aria-expanded={open}
        className='size-8 text-muted-foreground hover:text-foreground pointer-coarse:size-11'
        onClick={() => setOpen(true)}
        size='icon'
        variant='ghost'
      >
        <PanelLeft />
      </Button>
      <div className='h-4 w-px shrink-0 bg-border' />
    </>
  );
}
