// U2: a fixed choice by how many values it has and how long they read (components.md, "Ô chọn cố định"): No/Yes is a
// switch, two or three short labels are joined buttons, up to eight a select, more a search box. A label is never cut.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import {
  fitsSegments,
  yesNoOf,
} from '../../client/pages/catalogs/choice-rules.js';
import { ChoiceField } from '../../client/pages/catalogs/inputs.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const options = (...labels: string[]) =>
  labels.map((label, index) => ({ value: `v${index}`, label }));

function Harness({
  list,
  compact,
}: {
  readonly list: ReturnType<typeof options>;
  readonly compact?: boolean;
}): ReactElement {
  const [value, setValue] = useState('');
  return (
    <ChoiceField
      id='c'
      label='Kind'
      value={value}
      options={list}
      onChange={setValue}
      compact={compact}
    />
  );
}

async function render(list: ReturnType<typeof options>, compact?: boolean) {
  const user = userEvent.setup();
  await renderWithApp(<Harness list={list} compact={compact} />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(() => new Response(null, { status: 404 })),
  });
  return user;
}

describe('which control a choice gets', () => {
  it('reads both spellings of no and yes as a switch', () => {
    expect(yesNoOf(options('a', 'b'))).toBeUndefined();
    expect(
      yesNoOf([
        { value: 'yes', label: 'Yes' },
        { value: 'no', label: 'No' },
      ]),
    ).toEqual({ on: 'yes', off: 'no' });
    expect(
      yesNoOf([
        { value: 'true', label: 'Yes' },
        { value: 'false', label: 'No' },
      ]),
    ).toEqual({ on: 'true', off: 'false' });
  });

  it('keeps joined buttons to two or three short labels', () => {
    expect(fitsSegments(options('Cash', 'Bank', 'General'))).toBe(true);
    expect(fitsSegments(options('Cash'))).toBe(false);
    expect(fitsSegments(options('a', 'b', 'c', 'd'))).toBe(false);
    expect(fitsSegments(options('Days after the invoice date', 'Months'))).toBe(
      false,
    );
  });

  it('draws joined buttons for a short list, and changes the value with a click', async () => {
    const user = await render(options('Cash', 'Bank'));
    await user.click(screen.getByRole('button', { name: 'Bank' }));
    expect(screen.getByRole('button', { name: 'Bank' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('draws a select that is not a row of buttons when the labels are long', async () => {
    await render(
      options('Days after the invoice date', 'Months after month end'),
    );
    expect(screen.queryByRole('group', { name: 'Kind' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Kind' })).toBeInTheDocument();
  });

  it('draws a select in a table cell even for two short labels', async () => {
    await render(options('Cash', 'Bank'), true);
    expect(screen.queryByRole('group', { name: 'Kind' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Kind' })).toBeInTheDocument();
  });

  it('gives a long list a search box', async () => {
    const user = await render(
      options(...Array.from({ length: 12 }, (_, index) => `Kind ${index + 1}`)),
    );
    await user.click(screen.getByRole('combobox', { name: 'Kind' }));
    expect(await screen.findByLabelText(/^Search/u)).toBeInTheDocument();
  });
});
