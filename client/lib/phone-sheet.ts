/**
 * Classes that turn a centred dialog into a bottom sheet below the `sm` breakpoint (owner's rule 2026-11-21: tablet
 * and phone are first-class, and a dialog on a phone is a sheet). Add them to `DialogContent` or a route dialog's
 * `className`; from `sm` up the dialog keeps its centred form.
 */
export const PHONE_SHEET =
  'max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[92dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]';
