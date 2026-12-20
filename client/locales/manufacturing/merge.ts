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
