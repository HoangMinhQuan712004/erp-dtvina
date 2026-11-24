import { AppClientRoot, resolveAppBase } from '@nocobase/app-client';
import { defineAppRoutes } from '@nocobase/app-client/plugins';
import { resolveAppRuntime } from '@nocobase/app-client/runtime';
import { createRoot } from 'react-dom/client';

import { createApp } from '../../client/app';
import { focusPanelsOpenedByTouch } from '../../client/lib/touch-dialog-focus';
import { createApplicationRoutes } from '../../client/routes';
import appRuntime from '../../client/runtime';
import '../../client/styles.css';
import { initializeTheme } from '../../client/theme/theme-preferences';
import { themePresets } from '../../client/theme/theme-presets';
import {
  fixtureIntake,
  fixtureMembers,
  fixtureOverview,
  fixtureSteps,
  fixtureUnitList,
} from './org-chart-data';

// Browser fixture for the whole-tree chart of Tổ chức (.agents/rules/org-chart.md): the real application shell and a
// signed-in session, plus one test-only route `/fixture/org-chart` that mounts `OrgChart` the way the page shell does.
// `?data=big` (default) answers `GET /api/org/units`, the overview and a unit's members in the browser with the generated 436-unit tree;
// `?data=real` reads the running server. Nothing is written either way.
// Open /main/tests/fixtures/org-chart.html?data=big (signed in); it moves itself to the fixture path.
const params = new URLSearchParams(location.search);
const big = (params.get('data') ?? 'big') === 'big';
const base = resolveAppBase().replace(/\/$/, '');
params.delete('data');
history.replaceState(
  null,
  '',
  `${base}/fixture/org-chart${params.size ? `?${params.toString()}` : ''}`,
);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const realFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  const path = url.pathname.replace(/^.*?\/api\//, '');
  if (big && request.method === 'GET') {
    if (path === 'org/units')
      return Promise.resolve(
        json({
          data: fixtureUnitList(url.searchParams.get('issues') === 'true'),
        }),
      );
    const work = /^work\/units\/([^/]+)\/(intake|steps)$/u.exec(path);
    if (work?.[1]) {
      const id = decodeURIComponent(work[1]);
      return Promise.resolve(
        json({
          data: work[2] === 'intake' ? fixtureIntake(id) : fixtureSteps(id),
        }),
      );
    }
    const members = /^org\/units\/([^/]+)\/members$/u.exec(path);
    if (members?.[1])
      return Promise.resolve(
        json(
          fixtureMembers(
            decodeURIComponent(members[1]),
            Number(url.searchParams.get('limit') ?? 50),
            Number(url.searchParams.get('offset') ?? 0),
          ),
        ),
      );
    const overview = /^org\/units\/([^/]+)\/overview$/u.exec(path);
    if (overview?.[1])
      return Promise.resolve(
        json({ data: fixtureOverview(decodeURIComponent(overview[1])) }),
      );
  }
  return realFetch(request);
};

document.documentElement.dataset.theme = 'default';
initializeTheme(
  resolveAppBase(),
  themePresets.map((preset) => preset.id),
);
focusPanelsOpenedByTouch();
const runtime = await resolveAppRuntime({
  ...appRuntime,
  routes: () => [
    ...createApplicationRoutes(),
    defineAppRoutes([
      {
        authz: 'skip',
        auth: 'required',
        breadcrumb: { title: 'orgChart.chart.title' },
        componentLoader: () => import('./org-chart-host'),
        name: 'fixtureOrgChart',
        path: '/fixture/org-chart',
      },
    ]),
  ],
});
const app = createApp(runtime);
await app.start();
createRoot(document.getElementById('root')!).render(
  <AppClientRoot app={app} />,
);
