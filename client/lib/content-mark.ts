/**
 * The client half of `server/documents/content-mark.ts`: what a form sends with its save so that it is refused when
 * somebody else has saved the record since the form read it, and the word to the dialog that says so.
 */
export interface ContentMark {
  /** The mark the record bore when the form read it. */
  readonly seen: string;
  /** The form's own: what its save leaves behind, so that its next save passes. */
  readonly own: string;
}

// One mark for one record as read, however often a draft is drawn from it.
const marks = new WeakMap<object, ContentMark>();

export function markOf(
  record: Readonly<Record<string, unknown>> | undefined,
): ContentMark | undefined {
  if (typeof record?.contentMark !== 'string') return undefined;
  let mark = marks.get(record);
  if (!mark) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    mark = {
      seen: record.contentMark,
      own: Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
        '',
      ),
    };
    marks.set(record, mark);
  }
  return mark;
}

export interface Modified {
  readonly by: string;
  readonly at: string;
}

let modified: Modified | undefined;
const listeners = new Set<() => void>();

export function setModified(next: Modified | undefined): void {
  modified = next;
  for (const listener of listeners) listener();
}

export const modifiedStore = {
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  read: (): Modified | undefined => modified,
};
