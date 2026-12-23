import { createElement, type ReactElement } from 'react';

import { TONE_CLASSES, type Tone } from '#components/tone';

import { unitIcon } from '../organization/grid/model.js';

/** The coloured picture before a department's name (mock `mo-nguoi-dung`). */
export function UnitTile({
  title,
  tone,
}: {
  readonly title: string;
  readonly tone: Tone;
}): ReactElement {
  return (
    <span
      className={`flex size-6 shrink-0 items-center justify-center rounded-md ${TONE_CLASSES[tone].soft}`}
    >
      {createElement(unitIcon(title), {
        className: 'size-3.5',
        'aria-hidden': true,
      })}
    </span>
  );
}
