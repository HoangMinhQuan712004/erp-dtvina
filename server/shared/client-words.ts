import locales from '../../client/locales/index.js';

/**
 * A word of the client's locale files, for text the server writes into a notice: the title of a catalog or a document
 * type lives with the client's words (`catalogs.types.customer`), and the server's own locale files do not repeat all of
 * them. Without this a notice named the type by its key ("Lần nhập #8 đã xong: bankTransaction"). Loaded once per language.
 */
const loaded = new Map<string, Promise<Record<string, unknown>>>();

function resource(locale: string): Promise<Record<string, unknown>> {
  const known = locales as Record<string, (() => Promise<{ default: unknown }>) | undefined>;
  const loader = known[locale] ?? known['en-US'];
  const key = loader === known[locale] ? locale : 'en-US';
  let promise = loaded.get(key);
  if (!promise) {
    promise = loader!().then((module) => module.default as Record<string, unknown>);
    // A failed load is tried again on the next call.
    promise.catch(() => loaded.delete(key));
    loaded.set(key, promise);
  }
  return promise;
}

/** The value at a dotted key, where any level may be nested or written as a flat dotted key. */
function walk(node: unknown, parts: readonly string[]): unknown {
  if (parts.length === 0) return node;
  if (!node || typeof node !== 'object') return undefined;
  const record = node as Record<string, unknown>;
  for (let take = parts.length; take >= 1; take -= 1) {
    const head = parts.slice(0, take).join('.');
    if (head in record) {
      const found = walk(record[head], parts.slice(take));
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

/** The text at `key` in the client's words in `locale`, or `undefined` when it names none (never throws). */
export async function clientWord(
  locale: string,
  key: string,
): Promise<string | undefined> {
  try {
    const found = walk(await resource(locale), key.split('.'));
    return typeof found === 'string' ? found : undefined;
  } catch {
    return undefined;
  }
}
