/**
 * The room under a record's head and tabs: a form at least this tall keeps its save bar (sticky, last) at the foot of the
 * pane however little it holds. For a form inside a record page, which says these two heights; a create drawer lets its
 * form grow as a flex column instead, since nothing says how tall its head is.
 */
export const FRAME_FILL =
  'min-h-[calc(var(--record-viewport-height,100dvh)-var(--record-sticky-height,0px)-0.5rem)]';

/** The same with nothing held back: a tab that is all form and has no padding, whose bar must touch the pane's foot. */
export const FRAME_FILL_FLUSH =
  'min-h-[calc(var(--record-viewport-height,100dvh)-var(--record-sticky-height,0px))]';
