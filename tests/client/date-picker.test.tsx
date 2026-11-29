import { renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { DatePicker } from '../../client/components/date-picker.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/date-picker-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};

function Field({ initial }: { readonly initial: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <DatePicker label='From' value={value} onChange={setValue} />
      <output data-testid='value'>{value}</output>
    </>
  );
}

describe('DatePicker', () => {
  it('names itself, picks a day from the calendar as yyyy-mm-dd and clears it', async () => {
    const user = userEvent.setup();
    await renderWithApp(<Field initial='' />, { namespace, namespaces });
    // Empty, the field is named by its label and shows how a day is written, not the label a second time.
    const field = screen.getByRole('button', { name: 'From' });
    expect(field).toHaveTextContent(/^(dd\/mm|mm\/dd)\/yyyy$/u);
    expect(field).not.toHaveTextContent('From');

    await user.click(field);
    const days = await screen.findAllByRole('button', { name: /15/u });
    await user.click(days[0]!);
    expect(screen.getByTestId('value').textContent).toMatch(
      /^\d{4}-\d{2}-15$/u,
    );
    // Picked, the field names the day as well, and offers to clear it.
    expect(screen.getByRole('button', { name: /^From: / })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear From' }));
    expect(screen.getByTestId('value')).toHaveTextContent('');
  });

  it('shows a stored day as day, month and year', async () => {
    await renderWithApp(<Field initial='2026-11-05' />, {
      namespace,
      namespaces,
    });
    expect(screen.getByRole('button', { name: /^From: / })).toHaveTextContent(
      /11\/05\/2026|05\/11\/2026/u,
    );
  });
});
