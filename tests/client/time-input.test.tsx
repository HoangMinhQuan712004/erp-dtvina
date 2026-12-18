// The 24-hour time field (client/components/time-input.tsx): what it reads as a time, and what it says when it cannot.
import { renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { TimeInput } from '../../client/components/time-input.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const changed = vi.fn();

function Field(): ReactElement {
  const [value, setValue] = useState('06:00');
  return (
    <TimeInput
      label='Time'
      value={value}
      onChange={(next) => {
        changed(next);
        setValue(next);
      }}
    />
  );
}

describe('TimeInput', () => {
  it('reads 830 and 8:30 as 08:30, and marks what is no time', async () => {
    const user = userEvent.setup();
    renderWithApp(<Field />, {
      route: '/',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
    });
    const input = await screen.findByRole('textbox', { name: 'Time' });
    for (const typed of ['830', '8:30']) {
      await user.clear(input);
      await user.type(input, typed);
      await user.tab();
      expect(input).toHaveProperty('value', '08:30');
      expect(changed).toHaveBeenLastCalledWith('08:30');
    }
    expect(screen.queryByRole('alert')).toBeNull();

    changed.mockClear();
    await user.clear(input);
    await user.type(input, '99');
    await user.tab();
    expect(input).toHaveProperty('value', '99');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe(enUS.timeInput.invalid);
    expect(changed).not.toHaveBeenCalled();
  });
});
