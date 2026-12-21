// Chạy thử qt-mold mục 6: with Kế toán outside the edition the console filled with 404 on `GET accounting/financial/framework`,
// once per page load. The path of a part that is off answers 404 even to a stranger, so the hook must not ask while the person is
// not signed in, nor when the answer about the switches says Kế toán is off. With the books on and a person in, it asks once.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAccountingStatements } from '../../client/hooks/use-accounting-framework.js';
import enUS from '../../client/locales/en-US.js';
import {
  FeaturesContext,
  type FeaturesState,
} from '../../client/lib/features.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

function Probe() {
  const statements = useAccountingStatements();
  return <p data-testid='regime'>{statements?.framework ?? 'none'}</p>;
}

async function show(state: Partial<FeaturesState>) {
  const paths: string[] = [];
  const value: FeaturesState = {
    status: 'ready',
    answer: { disabled: [] },
    reload: () => Promise.resolve(),
    ...state,
  };
  await renderWithApp(
    <FeaturesContext.Provider value={value}>
      <Probe />
    </FeaturesContext.Provider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(({ path }) => {
        paths.push(path);
        return path === 'accounting/financial/framework'
          ? { data: { framework: 'tt133', basis: 'goingConcern', forms: [] } }
          : new Response(null, { status: 404 });
      }),
      services: authorizationServices,
    },
  );
  return paths;
}

const framework = (paths: readonly string[]) =>
  paths.filter((path) => path === 'accounting/financial/framework');

describe('the regime read of the menu', () => {
  it('asks nothing before the person is signed in', async () => {
    const paths = await show({ signedIn: false });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(framework(paths)).toEqual([]);
    expect(screen.getByTestId('regime')).toHaveTextContent('none');
  });

  it('asks nothing when Kế toán is off', async () => {
    const paths = await show({
      signedIn: true,
      answer: { disabled: ['accounting'] },
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(framework(paths)).toEqual([]);
    expect(screen.getByTestId('regime')).toHaveTextContent('none');
  });

  it('asks once, and shows the regime, for a signed-in person with the books on', async () => {
    const paths = await show({ signedIn: true });
    await waitFor(() =>
      expect(screen.getByTestId('regime')).toHaveTextContent('tt133'),
    );
    expect(framework(paths)).toHaveLength(1);
  });
});
