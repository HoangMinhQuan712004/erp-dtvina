/**
 * "Nhắn cho … khi gửi lại" (mockup dv-q6): typed under the returned banner, read by the send button of the same record,
 * which sits in another part of the screen. It goes as the step's `reason`, which the run keeps as its message.
 */
const notes = new Map<string, string>();

export const resendNote = {
  get: (recordId: string): string => notes.get(recordId)?.trim() ?? '',
  set: (recordId: string, text: string): void => void notes.set(recordId, text),
  clear: (recordId: string): void => void notes.delete(recordId),
};
