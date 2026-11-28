import type { ComponentProps } from 'react';

/** The control of an invalid field: the red frame (`aria-invalid` does the same for the primitives). */
export const DOC_INVALID_CLASS =
  'border-destructive ring-3 ring-destructive/20 aria-invalid:border-destructive';

/** Props for a text box in a doc field that wants the number keyboard; the one place the rule lives. */
export function numberInputProps(
  kind: 'decimal' | 'numeric',
  last = false,
): Pick<ComponentProps<'input'>, 'inputMode' | 'enterKeyHint'> {
  return { inputMode: kind, enterKeyHint: last ? 'done' : 'next' };
}
