import { normalizeSearch } from '../documents/search.js';

/**
 * The one rule for the codes people type: unit codes and role keys (UX review 2026-11-21, F9; build-decisions.md,
 * "Sửa sau rà soát UX trang quản trị"). Letters a–z and A–Z without accents, digits, dot, hyphen and underscore; it
 * starts with a letter or a digit; at most 64 characters. Codes are unique ignoring case. Capitals stay allowed because
 * unit codes already use them (`KT.TH`) and the page's examples show them; a suggestion from a name is lower case. The page's hint and its error say exactly this, from one locale key
 * (`codes.rule`).
 *
 * A code is permanent once saved (role assignments, data scopes, document units and number counters store it), so a
 * person is never surprised by what got stored: the server never rewrites or drops a character, it refuses the code
 * and names the characters it does not accept.
 */
export const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;
export const CODE_MAX_LENGTH = 64;
/** The rule as one English sentence, for API documentation and the `fieldViolations` description. */
export const CODE_RULE =
  'Letters a-z or A-Z without accents, digits, dot (.), hyphen (-) and underscore (_); starts with a letter or a digit; at most 64 characters; unique ignoring case.';

/** Where an existing unit is named (paths, parents, filters): the same rule, kept as its own name for those callers. */
export const LEGACY_UNIT_CODE_PATTERN = CODE_PATTERN;

export interface CodeProblem {
  /** `EMPTY`, `TOO_LONG`, `BAD_START` (not a letter or digit) or `BAD_CHARACTERS`. */
  readonly problem: 'EMPTY' | 'TOO_LONG' | 'BAD_START' | 'BAD_CHARACTERS';
  /** Each character the rule does not accept, once, in the order typed; a space reads as " ". */
  readonly characters: readonly string[];
}

/** Why `code` breaks the rule, or undefined when it follows it. */
export function codeProblem(code: string): CodeProblem | undefined {
  if (!code) return { problem: 'EMPTY', characters: [] };
  const characters = [
    ...new Set([...code].filter((c) => !/[A-Za-z0-9._-]/u.test(c))),
  ];
  if (characters.length) return { problem: 'BAD_CHARACTERS', characters };
  if (!/^[A-Za-z0-9]/u.test(code))
    return { problem: 'BAD_START', characters: [] };
  if (code.length > CODE_MAX_LENGTH)
    return { problem: 'TOO_LONG', characters: [] };
  return undefined;
}

/**
 * A code from a name: without accents ("đ" as "d"), lower case, every run of other characters as one hyphen, at most
 * 64 characters. "Phòng Kinh doanh" → `phong-kinh-doanh`; "Tổ Dev (HN)" → `to-dev-hn`. Empty when the name has no
 * letter or digit.
 */
export function codeFromName(name: string): string {
  return normalizeSearch(name)
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, CODE_MAX_LENGTH)
    .replace(/-+$/u, '');
}

/**
 * The first of `base`, `base-2`, `base-3`… that `taken` does not hold (compared without case, as unit codes are
 * unique ignoring case). The suffix shortens the base rather than exceeding 64 characters.
 */
export function uniqueCode(
  base: string,
  taken: (code: string) => boolean,
): string {
  const root = base || 'code';
  if (!taken(root)) return root;
  for (let n = 2; n < 10_000; n += 1) {
    const suffix = `-${n}`;
    const candidate = `${root.slice(0, CODE_MAX_LENGTH - suffix.length).replace(/-+$/u, '')}${suffix}`;
    if (!taken(candidate)) return candidate;
  }
  return root;
}
