import {
  defineAppRoutes,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';
import { createElement } from 'react';

import { MODULE_MAP, type ModuleKey } from '#lib/module-map';
import { withTone } from '#lib/module-tone';

/**
 * Application change (docs/design/dieu-huong-phan-he.md, "Trang chủ phân hệ"): the home pages of the six subsystems
 * whose pages are declared under another module's address. New addresses only; no page moved.
 */
const HOMES: readonly (readonly [ModuleKey, string])[] = [
  ['funds', '/funds'],
  ['fixedAssets', '/fixed-assets'],
  ['tax', '/tax'],
  ['budget', '/budgeting'],
  ['reports', '/reports'],
  ['catalogs', '/catalogs'],
];

const subsystemHomeRoutes: AppClientRouteContribution = defineAppRoutes(
  HOMES.map(([key, path]) => {
    const module = MODULE_MAP.find((entry) => entry.key === key)!;
    return {
      name: module.home,
      path,
      auth: 'required' as const,
      // The home shows only what the viewer's roles open.
      authz: 'skip' as const,
      navigation: withTone({
        title: module.title,
        icon: module.icon,
        tone: module.tone,
      }),
      breadcrumb: { title: module.title },
      componentLoader: async () => {
        const { SubsystemHomePage } = await import('./home.js');
        return {
          default: function SubsystemRoute() {
            return createElement(SubsystemHomePage, { module: key });
          },
        };
      },
    };
  }),
);

export default subsystemHomeRoutes;
