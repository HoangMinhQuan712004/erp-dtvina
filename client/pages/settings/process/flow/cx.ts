/**
 * Joins class names without merging them. The application's `cn` treats the size classes `text-12`, `text-14` as colours
 * and drops one of two, so a class list that has a size and a colour is joined here instead.
 */
export const cx = (
  ...parts: readonly (string | false | null | undefined)[]
): string => parts.filter(Boolean).join(' ');
