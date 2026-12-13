export interface Trial {
  readonly view: 'one' | 'month';
  readonly submitter: { readonly id: string; readonly name: string } | null;
  /** What the split field holds for the sample: a number, a date, a value or yes and no. */
  readonly value: number | string;
  readonly documentId: string | null;
}

export const EMPTY_TRIAL: Trial = {
  view: 'one',
  submitter: null,
  value: '',
  documentId: null,
};
