import { pluginsRoute } from '@nocobase/app-plugin-foundation/client/routes';
import { lazy, Suspense, type ReactElement } from 'react';

import { Loading } from '#components/loading';

const FoundationPlugins = lazy(async () => {
  const module = (await pluginsRoute.componentLoader()) as {
    default: () => ReactElement;
  };
  return { default: module.default };
});

/**
 * System settings › Plugins, the Foundation plugin's own page inside the tab strip of Tình trạng hệ thống
 * (docs/design/tinh-trang-2.md, mục 1). The page's logic, its commands dialog and its texts stay the plugin's; this wrapper
 * only brings it under the application's rules without copying it (owner 2026-12-12):
 *  - no head block of its own (the strip names the screen) and no explanation under it;
 *  - square filter buttons, never pills;
 *  - a thin vertical line between the columns of the list, as every table has.
 * If the plugin's markup changes, the selectors below stop matching and the page falls back to its own look; check this
 * page after raising the plugin's version (`.agents/rules/technical-screens.md`).
 */
export default function PluginsScreen(): ReactElement {
  return (
    <div
      data-plugins-screen
      className={[
        // The plugin's own head (title and description); its padding stays.
        '[&>section>header]:hidden max-sm:[&>section]:p-4',
        // Filter buttons: square, not pills.
        '[&_[role=group]>button]:rounded-md',
        // Column lines: header row and every row share one grid; each cell but the last has a line on its right.
        'sm:[&_div[aria-hidden]]:gap-x-0 sm:[&_div[aria-hidden]]:px-0 sm:[&_div[aria-hidden]]:py-0',
        'sm:[&_div[aria-hidden]>*]:px-3 sm:[&_div[aria-hidden]>*]:py-2',
        'sm:[&_div[aria-hidden]>*:not(:last-child)]:border-r',
        'sm:[&_li]:gap-x-0 sm:[&_li]:px-0 sm:[&_li]:py-0 sm:[&_li]:items-stretch',
        'sm:[&_li>*]:px-3 sm:[&_li>*]:py-3',
        'sm:[&_li>*:not(:last-child)]:border-r',
        'sm:[&_li>*]:flex sm:[&_li>*]:flex-col sm:[&_li>*]:justify-center',
      ].join(' ')}
    >
      <Suspense fallback={<Loading />}>
        <FoundationPlugins />
      </Suspense>
    </div>
  );
}
