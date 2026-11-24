/**
 * The one definition of a dialog that is a bottom sheet on a phone (owner's rule 2026-11-21: tablet and phone are
 * first-class; docs/design/dialogs.md, 2026-11-25 merged the two copies this application had). Add `PHONE_SHEET` to
 * `DialogContent` or a route dialog's `className`; from `sm` up the dialog keeps its centred form.
 *
 * The frame pins the dialog to the bottom edge, full width, at most 92% of the screen high with square bottom corners.
 * The grab bar is a `::before` of the panel, so every sheet has one without a markup change: a 36x4px handle 8px under
 * the top edge. A sheet that lays out its own header and footer (the identity dialog of `#components/overlay`) uses
 * `PHONE_SHEET_FRAME` and puts the safe-area padding on its footer instead.
 */
export const PHONE_GRAB_BAR =
  "max-sm:before:pointer-events-none max-sm:before:absolute max-sm:before:top-2 max-sm:before:left-1/2 max-sm:before:z-10 max-sm:before:h-1 max-sm:before:w-9 max-sm:before:-translate-x-1/2 max-sm:before:rounded-full max-sm:before:bg-border max-sm:before:content-['']";

export const PHONE_SHEET_FRAME =
  'max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[92dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none';

export const PHONE_SHEET = `${PHONE_SHEET_FRAME} max-sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] ${PHONE_GRAB_BAR}`;
