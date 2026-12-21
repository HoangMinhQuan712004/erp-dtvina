/**
 * Puts the words of Sản xuất (`./vi-VN.ts`, `./en-US.ts`, `./zh-CN.ts`) into the language's resource at the paths they name, without
 * touching the files the other modules own: an object is merged key by key, any other value is replaced.
 */
type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function mergeLocale<T>(base: T, extra: Node): T {
  const out: Node = { ...(base as Node) };
  for (const [key, value] of Object.entries(extra))
    out[key] =
      isNode(value) && isNode(out[key]) ? mergeLocale(out[key], value) : value;
  return out as T;
}

/**
 * The screens word a refusal through `docs.errors.<reason>` (the record page, the submit actions, the queue of saves); the words of Sản xuất
 * are written once under `accounting.errors` (the surface of the server's `AccountingError`). So that every `ACCOUNTING_MFG_*` code reads in
 * the person's language wherever it is shown, each of them is also put under `docs.errors`, without replacing a word written there.
 */
export function withDocsErrors<T>(locale: T): T {
  const root = locale as Node;
  const accounting = root.accounting;
  const mine = isNode(accounting) && isNode(accounting.errors) ? accounting.errors : {};
  const docs = isNode(root.docs) ? root.docs : {};
  const held = isNode(docs.errors) ? docs.errors : {};
  return {
    ...root,
    docs: { ...docs, errors: { ...mine, ...held } },
  } as T;
}
