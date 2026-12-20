import { createServer, type Server } from 'node:net';

/** What a test reads of a received message. */
export interface ParsedMail {
  subject: string;
  /** The `To` and `Reply-To` headers, as written. */
  to: string;
  replyTo: string;
  html: string | false;
  text: string | false;
  attachments: { filename: string; contentType: string; content: Buffer }[];
}

const decodeWords = (value: string): string =>
  value.replace(/=\?([\w-]+)\?([bq])\?([^?]*)\?=/giu, (_all, _charset, kind, text) =>
    kind.toLowerCase() === 'b'
      ? Buffer.from(text, 'base64').toString('utf8')
      : Buffer.from(
          text
            .replace(/_/gu, ' ')
            .replace(/=([0-9a-f]{2})/giu, (_m: string, hex: string) =>
              String.fromCharCode(parseInt(hex, 16)),
            ),
          'latin1',
        ).toString('utf8'),
  );

function headersOf(block: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of block.replace(/\r\n[ \t]+/gu, ' ').split('\r\n')) {
    const at = line.indexOf(':');
    if (at > 0) map.set(line.slice(0, at).toLowerCase(), line.slice(at + 1).trim());
  }
  return map;
}

const parameter = (header: string, name: string): string | undefined => {
  const star = new RegExp(`${name}\\*=utf-8''([^;]+)`, 'iu').exec(header);
  if (star) return decodeURIComponent(star[1]!);
  const plain = new RegExp(`${name}="?([^";]+)"?`, 'iu').exec(header);
  return plain ? decodeWords(plain[1]!) : undefined;
};

function bodyOf(body: string, encoding: string): Buffer {
  if (encoding === 'base64') return Buffer.from(body.replace(/\s+/gu, ''), 'base64');
  if (encoding === 'quoted-printable')
    return Buffer.from(
      body
        .replace(/=\r\n/gu, '')
        .replace(/=([0-9a-f]{2})/giu, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16))),
      'latin1',
    );
  return Buffer.from(body, 'latin1');
}

/** Just enough MIME for what nodemailer writes: nested multipart, base64 and quoted-printable parts. */
export function parseMail(raw: Buffer): ParsedMail {
  const mail: ParsedMail = { subject: '', to: '', replyTo: '', html: false, text: false, attachments: [] };
  const walk = (text: string, top: boolean): void => {
    const split = text.indexOf('\r\n\r\n');
    const headers = headersOf(text.slice(0, split));
    const body = text.slice(split + 4);
    if (top) {
      mail.subject = decodeWords(headers.get('subject') ?? '');
      mail.to = headers.get('to') ?? '';
      mail.replyTo = headers.get('reply-to') ?? '';
    }
    const type = headers.get('content-type') ?? 'text/plain';
    const boundary = /boundary="?([^";]+)"?/iu.exec(type)?.[1];
    if (boundary) {
      for (const part of body.split(`--${boundary}`).slice(1)) {
        if (part.startsWith('--')) break;
        walk(part.replace(/^\r\n/u, ''), false);
      }
      return;
    }
    const disposition = headers.get('content-disposition') ?? '';
    const filename = parameter(disposition, 'filename') ?? parameter(type, 'name');
    const bytes = bodyOf(body.replace(/\r\n$/u, ''), (headers.get('content-transfer-encoding') ?? '').toLowerCase());
    const contentType = type.split(';')[0]!.trim().toLowerCase();
    if (filename || disposition.startsWith('attachment'))
      mail.attachments.push({ filename: filename ?? '', contentType, content: bytes });
    else if (contentType === 'text/html') mail.html = bytes.toString('utf8');
    else if (contentType === 'text/plain') mail.text = bytes.toString('utf8');
  };
  walk(raw.toString('latin1'), true);
  return mail;
}

/**
 * A mail server that accepts every message and keeps it, for tests that must see what an SMTP transport sent (the To, the HTML,
 * the files attached). It speaks just enough SMTP for nodemailer without TLS or authentication; nothing leaves the machine.
 * `refuseNext(n)` answers the next n messages with 451 (try again later).
 */
export interface FakeSmtp {
  readonly port: number;
  readonly mails: ParsedMail[];
  /** How many times a message was offered, accepted or refused. */
  readonly offered: () => number;
  /** The next `count` messages are answered with 451 (try again later). */
  refuseNext(count: number): void;
  close(): Promise<void>;
}

export async function startFakeSmtp(): Promise<FakeSmtp> {
  const mails: ParsedMail[] = [];
  let offered = 0;
  let refuse = 0;
  const sockets = new Set<import('node:net').Socket>();
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => undefined);
    let buffer = Buffer.alloc(0);
    let data: Buffer[] | null = null;
    socket.write('220 fake ESMTP\r\n');
    socket.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        if (data) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          data.push(buffer.subarray(0, end + 2));
          buffer = buffer.subarray(end + 5);
          const raw = Buffer.concat(data);
          data = null;
          offered += 1;
          if (refuse > 0) {
            refuse -= 1;
            socket.write('451 try again later\r\n');
          } else {
            mails.push(parseMail(raw));
            socket.write('250 queued\r\n');
          }
          continue;
        }
        const end = buffer.indexOf('\r\n');
        if (end < 0) return;
        const line = buffer.subarray(0, end).toString('utf8');
        buffer = buffer.subarray(end + 2);
        const verb = line.slice(0, 4).toUpperCase();
        if (verb === 'EHLO' || verb === 'HELO') socket.write('250 fake\r\n');
        else if (verb === 'DATA') {
          data = [];
          socket.write('354 go on\r\n');
        } else if (verb === 'QUIT') {
          socket.write('221 bye\r\n');
          socket.end();
        } else socket.write('250 ok\r\n');
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  return {
    port: address.port,
    mails,
    offered: () => offered,
    refuseNext: (count) => {
      refuse = count;
    },
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}
