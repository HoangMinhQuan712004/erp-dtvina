import { act, render } from '@testing-library/react';
import { useEffect, useState, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import { useLatest } from '#hooks/use-latest';

/**
 * A table of lines adds the next blank line from an ordinary effect as soon as the last one has an item. The child's effect
 * runs before the parent's, so the reader must already hold the draft with the pick, or the pick is written away.
 */
interface Line {
  readonly item: string;
}

function Lines({
  lines,
  onAdd,
}: {
  readonly lines: readonly Line[];
  readonly onAdd: () => void;
}): null {
  const full = lines.every((line) => line.item);
  useEffect(() => {
    if (full) onAdd();
  }, [full, onAdd]);
  return null;
}

let pick: (item: string) => void;
let shown: readonly Line[] = [];

function Form(): ReactElement {
  const [lines, setLines] = useState<readonly Line[]>([{ item: '' }]);
  const latest = useLatest(lines);
  const [add] = useState(
    () => () => setLines([...latest(), { item: '' }]),
  );
  useEffect(() => {
    pick = (item) => setLines([{ item }]);
    shown = lines;
  });
  return <Lines lines={lines} onAdd={add} />;
}

describe('useLatest', () => {
  it('keeps the item just picked when a child adds the next blank line', () => {
    render(<Form />);
    act(() => pick('item-1'));
    expect(shown).toEqual([{ item: 'item-1' }, { item: '' }]);
  });
});
