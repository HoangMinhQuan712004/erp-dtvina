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

// One mark for one record as read, however often a draft is drawn from it or the record is read again unchanged.
const marks = new Map<string, ContentMark>();

export function markOf(
  record: Readonly<Record<string, unknown>> | undefined,
): ContentMark | undefined {
  if (typeof record?.contentMark !== 'string') return undefined;
  const key = `${String(record.id)}:${record.contentMark}`;
  let mark = marks.get(key);
  if (!mark) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    mark = {
      seen: record.contentMark,
      own: Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
        '',
      ),
    };
    marks.set(key, mark);
  }
  return mark;
}

// What the person has on screen, for the steps fired beside the form (#283).
const shown = new Map<string, ContentMark>();

export function showRecord(
  type: string,
  record: Readonly<Record<string, unknown>>,
): void {
  const mark = markOf(record);
  if (mark) shown.set(`${type}:${String(record.id)}`, mark);
}

/** Sent with Xác nhận, Gửi duyệt, Đóng and Huỷ: refused when the record is no longer the one on screen. */
export function shownMark(type: string, id: string): ContentMark | undefined {
  return shown.get(`${type}:${id}`);
}

export interface Modified {
  readonly by: string;
  readonly at: string;
  /** Something typed on the page is not saved. */
  readonly typed?: boolean;
}

/** The leave guards answer `beforeunload` only while something is unsaved. */
function unsaved(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

let modified: Modified | undefined;
const listeners = new Set<() => void>();

export function setModified(next: Modified | undefined): void {
  modified = next && { ...next, typed: unsaved() };
  for (const listener of listeners) listener();
}

export const modifiedStore = {
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  read: (): Modified | undefined => modified,
};
