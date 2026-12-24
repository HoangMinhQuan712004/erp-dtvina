import { createContext, useContext } from 'react';
import { cn } from 'cn';

import { PHONE_GRAB_BAR, PHONE_SHEET_FRAME } from '#lib/phone-sheet';

/**
 * The four sizes of a form dialog (docs/design/dialogs.md, "Quy tắc dùng chung"): never a width chosen per dialog.
 * `sm` 480px for a confirmation or a danger, `md` 600px to edit, pick or move, `lg` 720px to create with several
 * groups or to configure with many options, `xl` 880px to review a matrix or a file. Below 640px every size is the
 * same bottom sheet. The full class names are written out so Tailwind finds them.
 */
export type OverlaySize = 'sm' | 'md' | 'lg' | 'xl';

export const OVERLAY_SIZE: Record<OverlaySize, string> = {
  sm: 'sm:max-w-[min(30rem,calc(100vw-3rem))]',
  md: 'sm:max-w-[min(37.5rem,calc(100vw-3rem))]',
  lg: 'sm:max-w-[min(45rem,calc(100vw-3rem))]',
  xl: 'sm:max-w-[min(55rem,calc(100vw-3rem))]',
};

/**
 * The panel of the identity dialog: a column with a fixed header and footer and a body that alone scrolls, at most the
 * window less 64px high, one soft shadow and one corner (both from the `--overlay-*` tokens through `styles.css`).
 * `data-form='identity'` hooks its opening animation there. On a phone it is a bottom sheet with a grab bar; its
 * footer, not the panel, keeps clear of the home indicator.
 */
export const IDENTITY_PANEL = cn(
  'fixed top-1/2 left-1/2 z-50 flex w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-0 overflow-hidden rounded-(--overlay-radius) bg-popover p-0 text-sm text-popover-foreground outline-none',
  'max-h-[calc(100dvh-4rem)]',
  PHONE_SHEET_FRAME,
  PHONE_GRAB_BAR,
);

/** What closing the overlay asks: `FormDialog` and `RouteOverlay` each provide it, so a footer's Cancel needs no wiring. */
export interface OverlayClose {
  readonly requestClose: () => void;
}

export const OverlayCloseContext = createContext<OverlayClose | null>(null);

/** The close request of the dialog this component renders in; a no-op outside one. */
export function useOverlayClose(): OverlayClose {
  return useContext(OverlayCloseContext) ?? { requestClose: () => undefined };
}
