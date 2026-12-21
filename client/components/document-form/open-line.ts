/**
 * Whether a click on a line opens its details. Not a click on a control of the line, and not a click that only reaches the line
 * through React: a dialog or a popover a cell opened (the "Thêm mặt hàng" dialog of the item picker, owner 2026-12-21) is drawn in a
 * portal elsewhere in the page, yet React passes its clicks up to the line, so every click in it opened the line's details.
 */
export function opensLineDetails(
  line: Element,
  target: EventTarget | null,
): boolean {
  if (!(target instanceof Element) || !line.contains(target)) return false;
  return !target.closest(
    'input,select,textarea,button,a,label,[role="combobox"],[role="option"],[role="switch"],[role="checkbox"],[data-doc-noopen]',
  );
}
