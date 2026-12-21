// A click opens a line's details only when it lands in the line itself and not on a control (owner 2026-12-21: every click in
// the "Thêm mặt hàng" dialog an item cell opened brought up the line's panel, because React passes a portal's clicks up to the line).
import { describe, expect, it } from 'vitest';

import { opensLineDetails } from '../../client/components/document-form/open-line.js';

const build = () => {
  document.body.innerHTML =
    '<div id="line"><span id="text">Bolt</span><input id="qty" /><button id="remove">x</button></div><div role="dialog" id="dialog"><p id="inside">Nhóm hàng</p></div>';
  const get = (id: string) => document.getElementById(id)!;
  return { line: get('line'), get };
};

describe('which clicks open a line', () => {
  it('opens on the line’s own text, not on its controls', () => {
    const { line, get } = build();
    expect(opensLineDetails(line, get('text'))).toBe(true);
    expect(opensLineDetails(line, get('qty'))).toBe(false);
    expect(opensLineDetails(line, get('remove'))).toBe(false);
  });

  it('does not open on a click in a dialog drawn outside the line (a portal)', () => {
    const { line, get } = build();
    expect(opensLineDetails(line, get('inside'))).toBe(false);
    expect(opensLineDetails(line, get('dialog'))).toBe(false);
    expect(opensLineDetails(line, null)).toBe(false);
  });
});
