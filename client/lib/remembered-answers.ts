/**
 * Application change (.agents/rules/performance.md, browser item 15): the last answer a page got, kept in memory so
 * the page shows it at once when the person comes back, while it asks the server again. It is only ever a first paint:
 * the new answer replaces it, a refusal drops it, and signing in as someone else drops everything. Nothing is stored
 * outside the tab, and no process of the server holds it.
 */
let answers = new WeakMap<object, Map<string, unknown>>();

export function recall<T>(owner: object, key: string): T | undefined {
  return answers.get(owner)?.get(key) as T | undefined;
}

export function remember(owner: object, key: string, value: unknown): void {
  let own = answers.get(owner);
  if (!own) answers.set(owner, (own = new Map<string, unknown>()));
  if (value === undefined) own.delete(key);
  else own.set(key, value);
}

export function forgetAnswers(): void {
  answers = new WeakMap();
}
