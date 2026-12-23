/**
 * The realtime topic a record's comments are announced on (server/record-page/realtime.ts builds the same name), or
 * null when the record's id cannot be part of a topic.
 */
export function commentTopic(type: string, recordId: string): string | null {
  const kind = type
    .replace(/_/gu, '-0')
    .replace(/[A-Z]/gu, (c) => `-${c.toLowerCase()}`);
  return /^[a-z0-9-]+$/u.test(kind) && /^[a-z0-9-]+$/u.test(recordId)
    ? `record-comments:${kind}:${recordId}`
    : null;
}
