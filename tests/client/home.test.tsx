import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import packageMetadata from '../../package.json' with { type: 'json' };
import enUS from '../../client/locales/en-US.js';
import HomePage from '../../client/pages/home/index.js';
import { guideContent } from '@nocobase/app-plugin-foundation/capability-guide';

function renderHome() {
  return renderWithApp(<HomePage />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(() => new Response(null, { status: 404 })),
  });
}

describe('home page', () => {
  it('opens on its own header with the day', async () => {
    await renderHome();
    expect(
      screen.getByRole('heading', { level: 1, name: enUS.navigation.home }),
    ).toBeInTheDocument();
  });

  // Removed at the owner's request (2026-11-22): both speak to whoever builds the application, not to its users.
  it('has neither the template introduction to building with an agent nor the featured capabilities', async () => {
    await renderHome();
    expect(
      screen.queryByRole('heading', { name: enUS.home.title }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: enUS.home.prompt.copy }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: guideContent('en-US').home.title }),
    ).not.toBeInTheDocument();
  });
});
