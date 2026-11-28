/**
 * What the chart tab needs to know about a preview apart from drawing it (docs/design/accounting-ui.md, "Tab Sơ đồ tài
 * khoản"): how many things stop a load, and how two previews of the same source compare, so a person who fixed their
 * file is told "Đã hết 2 lỗi" or "Còn 1 lỗi, mới thêm 1" without reading the list again.
 */

/** The parts of a preview that count as errors. */
export interface PreviewErrors {
  readonly problems: readonly {
    readonly line: number | null;
    readonly code: string;
    readonly account: string;
    readonly value?: string;
  }[];
  readonly missingRoots: readonly string[];
  readonly missingTypes: readonly string[];
  readonly file: string | null;
  readonly refusal: string | null;
}

/** Every error of a preview as a text that names it: the line and the sentence for a row, the word for the rest. */
export function errorKeys(preview: PreviewErrors): string[] {
  return [
    ...preview.problems.map(
      (item) =>
        `row:${item.line ?? ''}:${item.code}:${item.account}:${item.value ?? ''}`,
    ),
    ...preview.missingRoots.map((root) => `root:${root}`),
    ...preview.missingTypes.map((type) => `type:${type}`),
    ...(preview.file ? [`file:${preview.file}`] : []),
    ...(preview.refusal ? [`refusal:${preview.refusal}`] : []),
  ];
}

/** The number of errors of a preview. */
export const errorCount = (preview: PreviewErrors): number =>
  errorKeys(preview).length;

/** How the errors of `next` compare with those of `before`. */
export interface ErrorComparison {
  /** Errors of the earlier preview that are gone. */
  readonly fixed: number;
  /** Errors the later preview has that the earlier one did not. */
  readonly added: number;
  /** Errors the later preview has. */
  readonly remaining: number;
  /** Errors the earlier preview had. */
  readonly before: number;
}

/**
 * Compares two previews by line and sentence. Nothing to say (`undefined`) when the earlier one had no error: there was
 * nothing to fix.
 */
export function compareErrors(
  before: PreviewErrors,
  next: PreviewErrors,
): ErrorComparison | undefined {
  const old = errorKeys(before);
  if (old.length === 0) return undefined;
  const now = errorKeys(next);
  const oldSet = new Set(old);
  const nowSet = new Set(now);
  return {
    before: old.length,
    remaining: now.length,
    fixed: old.filter((key) => !nowSet.has(key)).length,
    added: now.filter((key) => !oldSet.has(key)).length,
  };
}
