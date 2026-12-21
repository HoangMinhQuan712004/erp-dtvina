// Chạy thử qt-mold mục 9: "Sửa ngày giờ hạch toán" showed on a sales invoice of an installation with no Kế toán. The switch stays
// (the server takes today's date unless it is on, so hiding it would stop a back-dated invoice) but its words, and the label of the
// time box, do not name the books there; with Kế toán on they are as before.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LockedDate } from '../../client/components/document-form/document-form.js';
import enUS from '../../client/locales/en-US.js';
import {
  FeaturesContext,
  type FeaturesState,
} from '../../client/lib/features.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

async function show(disabled: string[], unlocked: boolean) {
  const value: FeaturesState = {
    status: 'ready',
    answer: { disabled: disabled as never },
    reload: () => Promise.resolve(),
  };
  await renderWithApp(
    <FeaturesContext.Provider value={value}>
      <LockedDate
        label='Invoice date'
        value='2026-12-22'
        onChange={() => undefined}
        unlocked={unlocked}
        onUnlockedChange={() => undefined}
        time='08:30'
        onTimeChange={() => undefined}
      />
    </FeaturesContext.Provider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(() => new Response(null, { status: 404 })),
      services: authorizationServices,
    },
  );
}

describe('the lock of the date of a document', () => {
  it('names the books with Kế toán on', async () => {
    await show([], false);
    expect(
      await screen.findByRole('button', { name: 'Edit posting date and time' }),
    ).toBeVisible();
  });

  it('says only date and time without Kế toán', async () => {
    await show(['accounting'], false);
    expect(
      await screen.findByRole('button', { name: 'Edit date and time' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /posting/iu }),
    ).not.toBeInTheDocument();
  });

  it('labels the time box without the books too when the date is open for editing', async () => {
    await show(['accounting'], true);
    expect(await screen.findByLabelText('Time')).toBeVisible();
    expect(screen.queryByLabelText('Posting time')).not.toBeInTheDocument();
  });
});
