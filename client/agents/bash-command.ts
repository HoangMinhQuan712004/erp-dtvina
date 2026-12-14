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

// A command of the script counts when it starts a line or follows `&&`, `||` or `;`; what follows a pipe or a redirect is not read.
const APPROVAL =
  /^\s*(?:pnpm\s+)?erp2\s+approval\s+(types|flow|route|status|propose)\b([^|;&<>]*)/u;

const unquote = (word: string): string => word.replace(/^['"]|['"]$/gu, '');

/** The script without the bodies of its heredocs (`cat > f <<'EOF' ... EOF`): JSON in them may mention `erp2 approval`. */
function withoutHeredocs(command: string): string {
  const kept: string[] = [];
  let end: string | null = null;
  for (const line of command.split('\n')) {
    if (end !== null) {
      if (line.trim() === end) end = null;
      continue;
    }
    kept.push(line);
    const open = /<<-?\s*(["']?)([A-Za-z_][\w-]*)\1/u.exec(line);
    if (open) end = open[2] ?? null;
  }
  return kept.join('\n');
}

/** The LAST `erp2 approval <x>` of a script decides what the card is (the agent writes a file, then runs the command). */
export function parseCommand(command: unknown): Parsed {
  if (typeof command !== 'string') return { kind: 'other' };
  let match: RegExpExecArray | null = null;
  for (const part of withoutHeredocs(command).split(/\n|&&|\|\||;/u)) {
    match = APPROVAL.exec(part) ?? match;
  }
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

/**
 * The proposal `erp2 approval propose` made, read from the command's output (a string: the whole JSON, or wrapped in
 * `{ data: ... }`; anything else around it falls back to a search for the id). `type` is the document type the result names
 * at its top level, when it does.
 */
export function proposalRefOf(
  output: unknown,
): { readonly id: string; readonly type?: string } | null {
  if (typeof output !== 'string') return null;
  let id: string | undefined;
  let type: string | undefined;
  try {
    const parsed = JSON.parse(output) as unknown;
    const top =
      parsed && typeof parsed === 'object'
        ? (parsed as Record<string, unknown>)
        : null;
    // The CLI's envelope `{ ok, command, result: { data } }`, `{ data }`, or the result itself.
    const asRecord = (value: unknown): Record<string, unknown> | null =>
      value && typeof value === 'object'
        ? (value as Record<string, unknown>)
        : null;
    const result = asRecord(top?.result) ?? top;
    const inner = asRecord(result?.data) ?? result;
    if (typeof inner?.proposalId === 'string') id = inner.proposalId;
    if (typeof inner?.type === 'string') type = inner.type;
  } catch {
    // Not JSON as a whole: look for the id in the text below.
  }
  id ??= /"proposalId"\s*:\s*"([^"]+)"/u.exec(output)?.[1];
  return id ? { id, ...(type ? { type } : {}) } : null;
}

/** What a command that is not `erp2 approval` does, read from its text when the agent gave no `description`. */
export interface Inferred {
  readonly kind: 'writeFile' | 'readFile' | 'listDir' | 'process' | 'run';
  /** The file a write or a read names (its last path segment). */
  readonly file?: string;
  /** The start of the command, for a command nothing is known about. */
  readonly head?: string;
}

const HEAD_LENGTH = 40;
const baseName = (path: string): string =>
  unquote(path).split('/').filter(Boolean).at(-1) ?? path;

export function inferCommand(command: unknown): Inferred {
  const text = typeof command === 'string' ? command.trim() : '';
  const line = text.replace(/\s+/gu, ' ');
  const head = line.length > HEAD_LENGTH ? line.slice(0, HEAD_LENGTH) : line;
  // A redirect to a file (`cat > f`, `cat <<EOF > f`, `echo x >> f`), not `2>&1` or `> /dev/null`.
  const redirect =
    /(?:^|[^\d&>])>>?\s*(?!&|\/dev\/null)(["']?[^\s"'|;&<>]+["']?)/u.exec(text);
  const tee = /\btee\s+(?:-a\s+)?(["']?[^\s"'|;&<>]+["']?)/u.exec(text);
  const first = /^\s*(?:cd\s+\S+\s*&&\s*)?(\w[\w.-]*)/u.exec(text)?.[1] ?? '';
  const writer = /^(?:cat|echo|printf)$/u.test(first);
  const file = redirect?.[1] ?? tee?.[1];
  if (file && (writer || tee))
    return { kind: 'writeFile', file: baseName(file), head };
  if (/^(?:cat|head|tail|less|more|bat)$/u.test(first)) {
    const words = (text.split(/[|;&<>]/u)[0] ?? '')
      .split(/\s+/u)
      .slice(1)
      .filter((word) => word && !word.startsWith('-') && !/^\d+$/u.test(word));
    return words[0]
      ? { kind: 'readFile', file: baseName(words[0]), head }
      : { kind: 'run', head };
  }
  if (first === 'ls') return { kind: 'listDir', head };
  if (first === 'node' || first === 'jq') return { kind: 'process', head };
  return { kind: 'run', head };
}

/** The sentence the agent gave for its command (`description` of the Bash tool), cut at 120 characters; '' when none. */
export function descriptionOf(input: unknown): string {
  const text =
    input && typeof input === 'object'
      ? (input as { description?: unknown }).description
      : undefined;
  if (typeof text !== 'string') return '';
  const line = text.replace(/\s+/gu, ' ').trim();
  return line.length > 120 ? `${line.slice(0, 119)}…` : line;
}

const LIMIT = 20_000;

/** The output of a command as the detail shows it: JSON indented, anything else as it came, cut at 20,000 characters. */
export function resultText(output: unknown): {
  readonly text: string;
  readonly cut: boolean;
} {
  let text = '';
  if (typeof output === 'string') {
    text = output;
    const trimmed = output.trim();
    if (/^[[{]/u.test(trimmed))
      try {
        text = JSON.stringify(JSON.parse(trimmed), null, 2);
      } catch {
        // Not JSON: shown as it is.
      }
  } else if (output !== undefined && output !== null) {
    try {
      text = JSON.stringify(output, null, 2) ?? '';
    } catch {
      text = '';
    }
  }
  return text.length > LIMIT
    ? { text: text.slice(0, LIMIT), cut: true }
    : { text, cut: false };
}

/** True when the output is the CLI's envelope of `approval propose` (the command line was too tangled to read). */
export function isProposeOutput(output: unknown): boolean {
  return (
    typeof output === 'string' &&
    /"command"\s*:\s*"approval propose"/u.test(output)
  );
}
