import { text } from '../accounting/records.js';
import { bareId } from './mail-text.js';
import type { Row } from './shared.js';

const RE_PREFIX = /^(\s*(re|fw|fwd|trả lời)\s*:\s*)+/iu;

/** A Message-ID the mail really carries; the stand-in of a letter that had none is not one. */
const realId = (value: unknown): string | null => {
  const id = bareId(text(value) ?? '');
  return id.includes('@') && !id.endsWith('@inbox') && !/[\s<>]/u.test(id)
    ? id
    : null;
};

/** Where the next letter of a conversation goes and what it answers; `rows` are newest first. */
export function threadOf(rows: readonly Row[]): {
  answer: Row | undefined;
  lastOut: Row | undefined;
  /** The subject without its "Re:"; empty when there is no letter. */
  subject: string;
  inReplyTo: string | null;
  /** Oldest first, the letter answered last. */
  references: string[];
} {
  const answer = rows.find(
    (row) => row.direction === 'in' && row.status === 'received',
  );
  const lastOut = rows.find((row) => row.direction === 'out');
  const subject = (text(answer?.subject) ?? text(lastOut?.subject) ?? '')
    .replace(RE_PREFIX, '')
    .trim();
  const inReplyTo = realId(answer?.messageId) ?? realId(lastOut?.messageId);
  const references = [
    ...new Set(
      [...rows]
        .reverse()
        .map((row) => realId(row.messageId))
        .filter((id): id is string => !!id && id !== inReplyTo),
    ),
    ...(inReplyTo ? [inReplyTo] : []),
  ].slice(-20);
  return { answer, lastOut, subject, inReplyTo, references };
}
