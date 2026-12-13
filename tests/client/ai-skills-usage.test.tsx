import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import SkillsPage from '../../client/pages/settings/ai/skills.js';
import UsagePage from '../../client/pages/settings/ai/usage.js';
import { forgetAi } from '../../client/pages/settings/ai/use-load.js';
import packageMetadata from '../../package.json' with { type: 'json' };

// The plugin's permission hook reads the authorization service, which the page harness does not register: an
// administrator holds every setting here, and the permission itself is tested with the real server elsewhere.
vi.mock('@nocobase/app-plugin-agents/client/chat', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useSetting: () => true,
}));

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

/** jsdom has no `matchMedia`: `wide` stands for a screen of 1024px or more, else a phone. */
function screenIs(wide: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: wide && query.includes('min-width: 1024px'),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
}

// The screens remember their last answer for a while; every test starts from nothing.
beforeEach(() => forgetAi());

const seen: string[] = [];
const skill = (
  id: string,
  name: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  slug: name,
  name,
  description: `${name} description`,
  compatibility: null,
  metadata: {},
  version: 2,
  fileCount: 2,
  size: 1200,
  scriptCount: 0,
  scripts: [],
  createdById: null,
  updatedById: 'u1',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-10T08:00:00.000Z',
  ...extra,
});
const detail = (id: string, name: string) => ({
  data: {
    ...skill(id, name),
    content: `---\nname: ${name}\ndescription: x\n---\n\n${Array.from({ length: 10 }, (_, i) => `step ${i + 1}`).join('\n')}\n`,
    files: [
      { path: 'SKILL.md', hash: 'h', size: 10, executable: false, content: '' },
      { path: 'list.md', hash: 'h2', size: 10, executable: false, content: '' },
    ],
    attachments: [],
    canEdit: true,
    canDelete: true,
  },
});

function mount(ui: ReactElement, api: (call: ApiCall) => unknown) {
  return renderWithApp(ui, {
    route: '/settings/skills',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi((call) => {
      seen.push(call.path);
      return api(call);
    }),
  });
}

const row = {
  runs: 10,
  durationMs: 20_000,
  inputTokens: 1000,
  outputTokens: 500,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  reasoningTokens: 0,
  pricedRuns: 6,
};
const usage = (rows: unknown[], daily: unknown[] = []) => ({
  data: {
    from: '2026-12-01',
    to: '2026-12-13',
    groupBy: 'person',
    rows,
    totals: { key: '', name: null, ...row, cost: { USD: 4.2 } },
    daily,
    unpricedModels: [],
  },
});

const skillsApi = ({ path }: ApiCall) => {
  if (path.includes('skillAttachments')) return { data: { skillIds: ['s1'] } };
  if (path.endsWith('/s1')) return detail('s1', 'read-reports');
  if (path.endsWith('/s2')) return detail('s2', 'write-vi');
  if (path.endsWith('skills'))
    return { data: [skill('s1', 'read-reports'), skill('s2', 'write-vi')] };
  if (path.includes('users')) return { data: [{ id: 'u1', name: 'Thu Ha' }] };
  return new Response(null, { status: 404 });
};

it('Skill on a phone: no side panel, a tap on a skill opens it in a bottom sheet', async () => {
  screenIs(false);
  const user = userEvent.setup();
  await mount(<SkillsPage />, skillsApi);
  await screen.findByText('2 Skills, 1 used by every agent');
  expect(screen.queryByTestId('ai-skill-panel')).not.toBeInTheDocument();
  await user.click(await screen.findByText('write-vi description'));
  const sheet = await screen.findByTestId('ai-skill-sheet');
  expect(await within(sheet).findByText(/step 1/)).toBeInTheDocument();
  expect(within(sheet).getByText('Edit')).toBeInTheDocument();
});

it('Skill: says how many skills, lists them in the table and shows the first one in the side panel', async () => {
  const user = userEvent.setup();
  screenIs(true);
  await mount(<SkillsPage />, skillsApi);
  expect(
    await screen.findByText('2 Skills, 1 used by every agent'),
  ).toBeInTheDocument();
  const panel = await screen.findByTestId('ai-skill-panel');
  expect(await within(panel).findByText(/step 1/)).toBeInTheDocument();
  // 10 lines, 7 shown: the rest is counted, never hidden silently.
  expect(within(panel).getByText('... 3 more lines')).toBeInTheDocument();
  expect(within(panel).getByText('list.md')).toBeInTheDocument();
  // The plugin records no use of a skill, so no usage row or column shows at all.
  expect(within(panel).queryByText('Not recorded yet')).toBeNull();
  await user.click(await screen.findByText('write-vi description'));
  expect(await within(panel).findByText('write-vi')).toBeInTheDocument();
  expect(seen.some((path) => path.endsWith('/s2'))).toBe(true);
});

it('Usage: the toolbar offers three ranges and three views, and the totals say what the service knows', async () => {
  await mount(<UsagePage />, ({ path }) => {
    if (path.endsWith('usage/models')) return { data: { rows: [] } };
    if (path.includes('usage'))
      return usage([{ key: 'u1', name: 'Thu Ha', ...row, cost: { USD: 4.2 } }]);
    if (path.includes('prices'))
      return { data: { items: [], subscriptions: [], seen: [] } };
    if (path.includes('agentNames')) return { data: [] };
    if (path.includes('users')) return { data: [] };
    return new Response(null, { status: 404 });
  });
  const toolbar = await screen.findByTestId('ai-usage-toolbar');
  expect(within(toolbar).getByText('This month')).toBeInTheDocument();
  expect(within(toolbar).getByText('3 months')).toBeInTheDocument();
  expect(within(toolbar).getByText('Model')).toBeInTheDocument();
  const totals = await screen.findByTestId('ai-usage-totals');
  expect(within(totals).getByText('Questions')).toBeInTheDocument();
  // 10 runs, 6 priced: the cost card says how many were not charged instead of guessing.
  expect(
    within(totals).getByText('4 runs without a price'),
  ).toBeInTheDocument();
  expect(within(totals).getByText('in 1,000, out 500')).toBeInTheDocument();
  // The table is the app's DataTable with the person's name whole.
  expect(await screen.findByText('Thu Ha')).toBeInTheDocument();
});

it('Usage: the chart is split by agent, the two busiest named and the rest as "Other agents"', async () => {
  const today = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-01`;
  const part = (key: string, input: number) => ({
    key,
    inputTokens: input,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    cost: { USD: input / 10 },
  });
  await mount(<UsagePage />, ({ path }) => {
    if (path.endsWith('usage/models')) return { data: { rows: [] } };
    if (path.includes('usage'))
      return usage(
        [
          { key: 'a', name: 'Agent A', ...row, runs: 5 },
          { key: 'b', name: 'Agent B', ...row, runs: 50 },
          { key: 'c', name: 'Agent C', ...row, runs: 20 },
        ],
        [
          {
            day,
            inputTokens: 60,
            outputTokens: 0,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
            cost: { USD: 6 },
            series: [part('a', 10), part('b', 30), part('c', 20)],
          },
        ],
      );
    if (path.includes('prices'))
      return { data: { items: [], subscriptions: [], seen: [] } };
    if (path.includes('agentNames') || path.includes('users'))
      return { data: [] };
    return new Response(null, { status: 404 });
  });
  const chart = await screen.findByTestId('ai-usage-chart');
  const legend = await within(chart).findByRole('list');
  expect(within(legend).getByText('Agent B')).toBeInTheDocument();
  expect(within(legend).getByText('Agent C')).toBeInTheDocument();
  expect(within(legend).queryByText('Agent A')).not.toBeInTheDocument();
  expect(within(legend).getByText('Other agents')).toBeInTheDocument();
  expect(within(chart).getByText('Cost per day')).toBeInTheDocument();
});
