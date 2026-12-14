/**
 * Reads the command of the runner agent's `Bash` call for its card (`bash-card.tsx`): which `erp2 approval` command it
 * was, and one short line of why it failed.
 */

type Kind = 'types' | 'flow' | 'route' | 'status' | 'propose' | 'other';

interface Parsed {
  readonly kind: Kind;
  readonly first?: string;
  readonly second?: string;
}

// Only the head of the command counts: what follows a pipe, a redirect or `&&` is not read.
const APPROVAL =
  /^\s*(?:pnpm\s+)?erp2\s+approval\s+(types|flow|route|status|propose)\b([^|;&<>]*)/u;

const unquote = (word: string): string => word.replace(/^['"]|['"]$/gu, '');

export function parseCommand(command: unknown): Parsed {
  if (typeof command !== 'string') return { kind: 'other' };
  const match = APPROVAL.exec(command);
  if (!match) return { kind: 'other' };
  const words = (match[2] ?? '')
    .split(/\s+/u)
    .filter((word) => word && !word.startsWith('-'))
    .map(unquote);
  return {
    kind: match[1] as Kind,
    ...(words[0] ? { first: words[0] } : {}),
    ...(words[1] ? { second: words[1] } : {}),
  };
}

export const EXIT = /^Exit code\s+\d+/u;

/** One short line of why a command failed: the first line of the error that says something, cut at 80 characters. */
export function errorSummary(text: unknown): string {
  if (typeof text !== 'string') return '';
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const first = lines.find((line) => !EXIT.test(line)) ?? lines[0] ?? '';
  return first.length > 80 ? `${first.slice(0, 79)}…` : first;
}
