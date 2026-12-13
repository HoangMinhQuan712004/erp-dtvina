// The warning icons of the /me menu (ca-nhan-v4) come from the figures the /me home already uses to pick its page.
import { describe, expect, it } from 'vitest';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';

import type { RouteNavigationItem } from '../../client/routing/route-navigation.js';
import { workFlags } from '../../client/pages/me/work-flags.js';

const item = (name: string): RouteNavigationItem => ({
  route: { name, id: name, path: `/${name}` } as AppClientRegisteredRoute,
  children: [],
});
const items = [
  item('personalProfile'),
  item('personalSecurity'),
  item('personalDevices'),
  item('@nocobase/app-plugin-api-keys:apiKeysPersonal'),
];
const hint = (page: string): string => `hint ${page}`;

describe('workFlags', () => {
  it('flags exactly the pages that have work, by the name the menu uses, plugin prefix included', () => {
    const flags = workFlags(['security', 'apiKeys'], items, hint);
    expect(Object.keys(flags).sort()).toEqual([
      '@nocobase/app-plugin-api-keys:apiKeysPersonal',
      'personalSecurity',
    ]);
    expect(flags.personalSecurity).toEqual({
      flag: 'warn',
      hint: 'hint security',
    });
  });

  it('flags nothing when there is no work or the answers are still coming', () => {
    expect(workFlags([], items, hint)).toEqual({});
    expect(workFlags(undefined, items, hint)).toEqual({});
  });

  it('skips a page the viewer may not open (not in the menu)', () => {
    expect(workFlags(['devices'], [item('personalProfile')], hint)).toEqual({});
  });
});
