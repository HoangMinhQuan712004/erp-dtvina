import type { NoteForm } from './note-types.js';
import { TT133_NOTE_FORMS } from './tt133-note-forms.js';
import { TT99_NOTE_FORMS } from './tt99-note-forms.js';

/** Every Thuyết minh form of both circulars. */
export const NOTE_FORMS: readonly NoteForm[] = [
  ...TT133_NOTE_FORMS,
  ...TT99_NOTE_FORMS.flatMap((form) =>
    // The generated B09a-DN stands for the four quarters.
    form.key === 'b09aq1'
      ? (['b09aq1', 'b09aq2', 'b09aq3', 'b09aq4'] as const).map((key) => ({
          ...form,
          key,
        }))
      : [form],
  ),
];
