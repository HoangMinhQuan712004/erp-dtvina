import type { FocusEvent } from 'react';

/** A figure box reached by Enter is typed over, not added to: a new line starts with a quantity of 1. */
export function selectAll({ target }: FocusEvent<HTMLElement>): void {
  if (target instanceof HTMLInputElement)
    requestAnimationFrame(() => target.select());
}
