import { useCallback } from 'react';
import type { To } from 'react-router';

import { usePageSearch } from '#hooks/use-page-search';

import { usePagePathname } from '../../../routing/page-route-scope.js';

/**
 * Where a name on a settings page opens the person's profile: the same drawer over this page
 * (`<page>/users/:userId`, declared under Vai trò and Tổ chức), with the page's own address kept, so closing returns
 * to it as it was (overlay.md: an overlay opens over the view the user is on). `userTab` picks the drawer's tab.
 */
export function useProfileLink(): (userId: string, userTab?: string) => To {
  const pathname = usePagePathname();
  const search = usePageSearch();
  return useCallback(
    (userId, userTab) => {
      const next = new URLSearchParams(search);
      next.delete('userTab');
      if (userTab) next.set('userTab', userTab);
      const query = next.toString();
      return {
        pathname: `${pathname.replace(/\/$/u, '')}/users/${encodeURIComponent(userId)}`,
        search: query ? `?${query}` : '',
      };
    },
    [pathname, search],
  );
}
