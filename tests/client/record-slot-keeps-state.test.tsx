// Item 14 of the qt-mold trial run: when the record page moves its slot to another element (its width crossed 64rem),
// what a part had typed must stay.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { RecordSlot } from '../../client/components/record-frame/slots.js';
import {
  RecordSlotsContext,
  type RecordSlotNodes,
} from '../../client/components/record-frame/slots-context.js';

function Draft() {
  const [text, setText] = useState('');
  return (
    <input
      aria-label='Tên'
      value={text}
      onChange={(event) => setText(event.target.value)}
    />
  );
}

const NONE: RecordSlotNodes = {
  above: null,
  summary: null,
  properties: null,
  bar: null,
};

it('keeps the typed text when the slot moves to another element', async () => {
  const first = document.createElement('div');
  const second = document.createElement('aside');
  document.body.append(first, second);
  const view = (node: HTMLElement) => (
    <RecordSlotsContext.Provider value={{ ...NONE, properties: node }}>
      <RecordSlot name='properties'>
        <Draft />
      </RecordSlot>
    </RecordSlotsContext.Provider>
  );
  const { rerender } = render(view(first));
  await userEvent.type(screen.getByLabelText('Tên'), 'Bu lông');
  expect(first.contains(screen.getByLabelText('Tên'))).toBe(true);
  rerender(view(second));
  const input = screen.getByLabelText<HTMLInputElement>('Tên');
  expect(second.contains(input)).toBe(true);
  expect(input.value).toBe('Bu lông');
});
