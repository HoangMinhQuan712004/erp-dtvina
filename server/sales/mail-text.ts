/**
 * The words of a letter read from the company mailbox: what is new in an answer, what an HTML letter says as plain text,
 * and what a "could not be delivered" report or an automatic reply is. No mailbox and no database here.
 */

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** An HTML letter as plain text. The customer's HTML is never drawn: only these words are kept. */
export function htmlToText(html: string): string {
  return (
    html
      .replace(/<(head|style|script|title)\b[\s\S]*?<\/\1\s*>/giu, '')
      .replace(/<!--[\s\S]*?-->/gu, '')
      // A quoted letter stays recognisable, so that it is cut like a quoted plain-text one.
      .replace(/<blockquote\b[^>]*>/giu, '\n-----Original Message-----\n')
      .replace(/\s*\r?\n\s*/gu, ' ')
      .replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6]|table|ul|ol)\s*>/giu, '\n')
      .replace(/<[^>]*>/gu, '')
      .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (whole, name: string) => {
        if (name.startsWith('#')) {
          const code =
            name[1] === 'x' || name[1] === 'X'
              ? Number.parseInt(name.slice(2), 16)
              : Number(name.slice(1));
          return code > 0 && code <= 0x10ffff
            ? String.fromCodePoint(code)
            : whole;
        }
        return ENTITIES[name.toLowerCase()] ?? whole;
      })
      .replace(/[ \t ]+/gu, ' ')
      .replace(/ *\n */gu, '\n')
      .replace(/\n{3,}/gu, '\n\n')
      .trim()
  );
}

const QUOTE_STARTS: readonly RegExp[] = [
  /^\s*>/u,
  /^\s*-{2,}\s*(original message|forwarded message|thư gốc|thư đã chuyển)/iu,
  /^\s*_{10,}\s*$/u,
  /^\s*(on|vào)\s.{4,}(wrote|đã viết)\s*:\s*$/iu,
  /^\s*(from|từ)\s*:\s*\S+@/iu,
  // The signature mark, and what a phone adds.
  /^-- ?$/u,
  /^\s*(sent from my|được gửi từ)\b/iu,
];

/**
 * What the person wrote in this answer: up to the quoted earlier letter or the signature. The whole text when nothing
 * would be left, so an answer written under the quote is never lost.
 */
export function ownWords(body: string): string {
  const lines = body.replace(/\r\n?/gu, '\n').split('\n');
  const cut = lines.findIndex((line, index) => {
    if (QUOTE_STARTS.some((start) => start.test(line))) return true;
    // "On <day>, <name> <address>" that wraps before "wrote:".
    return (
      /^\s*(on|vào)\s/iu.test(line) &&
      /(wrote|đã viết)\s*:\s*$/iu.test(lines[index + 1] ?? '')
    );
  });
  const own = (cut < 0 ? lines : lines.slice(0, cut)).join('\n').trim();
  return own || body.trim();
}

export const bareId = (id: string): string => id.trim().replace(/^<|>$/gu, '');

/** Every `<id>` of an `In-Reply-To` or `References` header. */
export const idsIn = (value: string): string[] =>
  [...value.matchAll(/<([^<>\s]+)>/gu)].map((match) => match[1]);

/** The headers of a header block, names in lower case, folded lines joined. */
export function headersOf(block: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const line of block.replace(/\r?\n[ \t]+/gu, ' ').split(/\r?\n/u)) {
    const at = line.indexOf(':');
    if (at <= 0) continue;
    const name = line.slice(0, at).toLowerCase();
    if (!found.has(name)) found.set(name, line.slice(at + 1).trim());
  }
  return found;
}

/** A letter a mailbox answers by itself (out of office): kept, nobody is told. */
export function isAutoReply(
  headers: ReadonlyMap<string, string>,
  subject: string,
): boolean {
  const auto = headers.get('auto-submitted');
  return (
    (!!auto && !/^no\b/iu.test(auto)) ||
    headers.has('x-autoreply') ||
    headers.has('x-autorespond') ||
    /auto_reply/iu.test(headers.get('precedence') ?? '') ||
    /^\s*(automatic reply|auto(-| )?reply|out of (the )?office|trả lời tự động|thư trả lời tự động)/iu.test(
      subject,
    )
  );
}

export interface Bounce {
  readonly recipient: string;
  readonly error: 'recipient' | 'mailboxFull' | 'rejected';
}

/**
 * The `message/delivery-status` part of a report (RFC 3464); null when nothing failed for good (a delay is not a
 * failure).
 */
export function bounceOf(report: string): Bounce | null {
  const fields = headersOf(report.replace(/\r?\n\r?\n/gu, '\n'));
  if ((fields.get('action') ?? '').toLowerCase() !== 'failed') return null;
  const recipient = (
    fields.get('final-recipient') ??
    fields.get('original-recipient') ??
    ''
  ).replace(/^[^;]*;\s*/u, '');
  const status = fields.get('status') ?? '';
  return {
    recipient,
    error: /^[45]\.2\.2/u.test(status)
      ? 'mailboxFull'
      : /^5\.(1\.\d|4\.4)/u.test(status)
        ? 'recipient'
        : 'rejected',
  };
}
