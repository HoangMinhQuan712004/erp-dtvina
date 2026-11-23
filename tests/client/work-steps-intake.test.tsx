import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { WorkSteps } from '../../client/pages/settings/process/work-steps.js';
import enUS from '../../client/locales/en-US.js';

/** Quy trình › Phân việc (access-redesign.md): each step says how its receiving unit takes work. */
const namespace = '@nocobase/work-steps-intake-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({
      default: {
        ...enUS,
        tests: { job: 'Make the job', lineJobs: 'Make the line jobs' },
      },
    }),
  },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const step = (overrides: object) => ({
  id: 'quote:main',
  sourceType: 'quote',
  partKey: 'main',
  targetType: 'job',
  title: 'tests.job',
  on: 'approved',
  splitLines: false,
  enabled: true,
  targetRule: 'fixed',
  targetUnitId: 'p1',
  targetUnitTitle: 'Unit 1',
  targetUnitIntake: 'pool',
  targetField: null,
  dispatchDueHours: null,
  workDueHours: null,
  version: 1,
  updatedAt: null,
  unitFields: [],
  ...overrides,
});

async function render(grants: readonly string[]) {
  const calls: string[] = [];
  await renderWithApp(<WorkSteps type='quote' />, {
    namespace,
    namespaces,
    services,
    fetch: answerApi((call) => {
      calls.push(call.path);
      if (call.path === 'authorization/permissions')
        return {
          data: {
            unrestricted: false,
            permissions: grants.map((grant) => {
              const [type, id, action] = grant.split(':');
              return { resource: { type, id }, actions: [action] };
            }),
          },
        };
      if (call.path === 'work/steps')
        return {
          data: [
            step({}),
            step({
              id: 'quote:lines',
              partKey: 'lines',
              title: 'tests.lineJobs',
              targetRule: 'sourceUnit',
              targetUnitId: null,
              targetUnitTitle: null,
              targetUnitIntake: null,
            }),
          ],
        };
      return { data: [] };
    }),
  });
  return calls;
}

it('says how a fixed receiving unit takes work, with a link to its intake, and nothing to fetch', async () => {
  const calls = await render([
    'settings:process:read',
    'settings:org.units:read',
  ]);
  expect(
    await screen.findByText('Unit 1 takes work by Shared queue.'),
  ).toBeInTheDocument();
  expect(
    await screen.findByRole('link', { name: 'Open Work intake' }),
  ).toHaveAttribute('href', '/settings/organization?unit=p1&tab=work');
  expect(
    screen.getByText(
      'How the work is taken depends on the unit of each document.',
    ),
  ).toBeInTheDocument();
  // The mode comes with the step; the unit's intake is not read separately.
  expect(calls.some((path) => path.includes('/intake'))).toBe(false);
});

it('keeps the sentence but drops the link for a viewer who cannot open Organisation', async () => {
  await render(['settings:process:read']);
  expect(
    await screen.findByText('Unit 1 takes work by Shared queue.'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'Open Work intake' }),
  ).not.toBeInTheDocument();
});
