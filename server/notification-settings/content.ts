/**
 * The words of a notification an administrator may rewrite (notification-settings.md, "Nội dung"): plain text with
 * `{{name}}` variables, never HTML or a typed link (the link to the document is added by the system). Pure: the server
 * checks with it before saving and before using a saved text, and the page checks the same rules while typing.
 */

export const CONTENT_LIMITS = {
  title: 120,
  body: 1000,
  titleWarn: 50,
} as const;

export type ContentField = 'title' | 'body';

export type ContentViolationReason =
  | 'EMPTY'
  | 'TOO_LONG'
  | 'MULTILINE'
  | 'UNKNOWN_VARIABLE'
  | 'BROKEN_BRACES'
  | 'HTML_NOT_ALLOWED'
  | 'LINK_NOT_ALLOWED';

export interface ContentViolation {
  readonly field: ContentField;
  readonly reason: ContentViolationReason;
  readonly description: string;
}

const VARIABLE = /\{\{([A-Za-z][A-Za-z0-9_]*)\}\}/gu;
const HTML = /<\/?[A-Za-z!][^>]*>|&[A-Za-z]+;|&#\d+;/u;
const LINK = /\b(?:https?:\/\/|www\.)|\b[a-z0-9-]+\.(?:com|net|org|vn|io)\b/iu;

/** The variables a text names, in order, each once. */
export function variablesIn(text: string): string[] {
  return [...new Set([...text.matchAll(VARIABLE)].map((match) => match[1]))];
}

/** Replaces each `{{name}}` with its value; a name without a value becomes empty. No code runs, nothing is escaped. */
export function interpolate(
  text: string,
  values: Readonly<Record<string, string | undefined>>,
): string {
  return text.replace(VARIABLE, (_, name: string) => values[name] ?? '');
}

/** Every rule a title and body break, field by field; empty when they may be saved. */
export function checkContent(
  input: { readonly title: string; readonly body: string },
  variables: ReadonlySet<string>,
): ContentViolation[] {
  const violations: ContentViolation[] = [];
  const check = (field: ContentField, text: string, limit: number) => {
    const add = (reason: ContentViolationReason, description: string) =>
      violations.push({ field, reason, description });
    if (!text.trim()) return add('EMPTY', 'Required.');
    if ([...text].length > limit)
      add('TOO_LONG', `At most ${limit} characters.`);
    if (field === 'title' && /[\r\n]/u.test(text))
      add('MULTILINE', 'The title is one line.');
    const unknown = variablesIn(text).filter((name) => !variables.has(name));
    if (unknown.length)
      add(
        'UNKNOWN_VARIABLE',
        `Unknown variable: ${unknown.map((name) => `{{${name}}}`).join(', ')}.`,
      );
    // What is left once every well-formed variable is taken out must hold no brace pair.
    const rest = text.replace(VARIABLE, '');
    if (rest.includes('{{') || rest.includes('}}'))
      add('BROKEN_BRACES', 'A variable is written {{name}}.');
    if (HTML.test(text)) add('HTML_NOT_ALLOWED', 'Plain text only, no HTML.');
    if (LINK.test(rest))
      add(
        'LINK_NOT_ALLOWED',
        'No typed links: the link to the document is added by the system.',
      );
  };
  check('title', input.title, CONTENT_LIMITS.title);
  check('body', input.body, CONTENT_LIMITS.body);
  return violations;
}
