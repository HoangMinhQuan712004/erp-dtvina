import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement } from 'react';

import { useAbsentPages } from '../../pages/me/use-absent-pages.js';
import { usePersonalWork } from '../../pages/me/use-personal-work.js';
import { workFlags } from '../../pages/me/work-flags.js';
import type { RouteNavigationItem } from '../../routing/route-navigation.js';
import { NavigationMenu } from './navigation-menu.js';

/**
 * The menu of `/me` in the second column (ca-nhan-v4): the usual menu plus a small warning icon, no number, on each page
 * that has something to do. The figures are the ones the `/me` home uses to pick its page, so no new request is made
 * for the menu; while they load the menu shows no icon, and the icon sits in the room the row keeps, so nothing moves.
 * The settings menu of System settings does not use this and is unchanged.
 */
export function PersonalSettingsMenu({
  items,
  label,
  selectedKey,
}: {
  readonly items: readonly RouteNavigationItem[];
  readonly label: string;
  readonly selectedKey: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const work = usePersonalWork();
  const absent = useAbsentPages().join();
  // One group without headings (25/12/2026): the pages of every category stand in the menu itself.
  const pages = useMemo(
    () =>
      items
        .flatMap((item) =>
          item.route.componentLoader || item.children.length === 0
            ? [item]
            : item.children,
        )
        .filter(
          (item) =>
            !absent
              .split(',')
              .some(
                (name) =>
                  name !== '' &&
                  (item.route.name === name ||
                    item.route.name.endsWith(`:${name}`)),
              ),
        ),
    [items, absent],
  );
  const badges = useMemo(
    () => workFlags(work, pages, (page) => t(`personal.me.menuFlag.${page}`)),
    [work, pages, t],
  );
  return (
    <NavigationMenu
      items={pages}
      label={label}
      selectedKey={selectedKey}
      badges={badges}
    />
  );
}
