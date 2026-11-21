import type { ReactElement } from 'react';
import { TooltipProvider } from '#components/ui/tooltip';

import { UserMenu } from './user-menu.js';

/**
 * The header's right-hand actions, shared by every authenticated page. Application change (docs/design/sidebar.md):
 * the account avatar sits in the header's top-right corner; System settings is on the module rail.
 */
export function HeaderActions(): ReactElement {
  return (
    <TooltipProvider>
      <div className='flex shrink-0 items-center gap-2'>
        <UserMenu />
      </div>
    </TooltipProvider>
  );
}
