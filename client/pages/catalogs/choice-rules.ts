/** What kind of control a fixed choice gets, by how many values it has and how long they read (inputs.tsx draws it). */

export interface ChoiceFieldOption {
  readonly value: string;
  readonly label: string;
}

/** Up to this many values a choice is a select; more, a search box over them (components.md, "Ô chọn cố định"). */
export const SELECT_UP_TO = 8;
/** Two or three labels this short may be joined buttons. */
const SEGMENT_LABEL = 14;
const SEGMENT_TOTAL = 28;

/** A choice of "no" and "yes" (either spelling) is a switch, never a list of two. */
export function yesNoOf(
  options: readonly ChoiceFieldOption[],
): { readonly on: string; readonly off: string } | undefined {
  const values = options.map((option) => option.value).sort();
  if (values.join() === 'no,yes') return { on: 'yes', off: 'no' };
  if (values.join() === 'false,true') return { on: 'true', off: 'false' };
  return undefined;
}

export function fitsSegments(options: readonly ChoiceFieldOption[]): boolean {
  return (
    options.length >= 2 &&
    options.length <= 3 &&
    options.every((option) => option.label.length <= SEGMENT_LABEL) &&
    options.reduce((sum, option) => sum + option.label.length, 0) <=
      SEGMENT_TOTAL
  );
}
