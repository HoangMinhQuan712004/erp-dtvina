/**
 * The approvals a person was told are done and the server has not answered for yet (#295). Signing out waits for them
 * (`settlePendingDecisions`), and each is written down in this browser until answered, so one the page could not see
 * through (a closed tab, no network, an ended session) is sent again at the next visit and said if refused.
 */
export interface StoredDecision {
  readonly taskId: string;
  readonly title: string;
  readonly number?: string;
  readonly comment: string;
  /** The operation key: sending it again changes nothing the server already took. */
  readonly key: string;
  readonly userId: string;
  readonly at: number;
}

const STORE = 'erp2.pendingDecisions';
/** Older than this, an approval is no longer sent on the person's behalf. */
const KEPT_MS = 24 * 60 * 60 * 1000;

export function storedDecisions(): readonly StoredDecision[] {
  try {
    const held = JSON.parse(
      localStorage.getItem(STORE) ?? '[]',
    ) as StoredDecision[];
    return held.filter((item) => Date.now() - item.at < KEPT_MS);
  } catch {
    return [];
  }
}

function write(items: readonly StoredDecision[]): void {
  try {
    if (items.length) localStorage.setItem(STORE, JSON.stringify(items));
    else localStorage.removeItem(STORE);
  } catch {
    // No storage: the approval is still sent from this page.
  }
}

export function storeDecisions(items: readonly StoredDecision[]): void {
  write([...storedDecisions(), ...items]);
}

export function dropDecisions(taskIds: readonly string[]): void {
  write(storedDecisions().filter((item) => !taskIds.includes(item.taskId)));
}

/** Sends at once whatever a list still holds back. */
const senders = new Set<() => void>();
/** The requests on their way; each answers with the papers that did not go through. */
const flying = new Set<Promise<readonly string[]>>();

export function registerSender(send: () => void): () => void {
  senders.add(send);
  return () => senders.delete(send);
}

export function trackDecisions(request: Promise<readonly string[]>): void {
  flying.add(request);
  void request.finally(() => flying.delete(request));
}

/** Sends everything waiting and waits for the answers: the papers not approved. */
export async function settlePendingDecisions(): Promise<readonly string[]> {
  for (const send of senders) send();
  return (await Promise.all(flying)).flat();
}

/** A word joiner after each hyphen: a paper number in a message is never cut over two lines. */
export const unbroken = (text: string): string =>
  text.replaceAll('-', '-\u2060');

/** Up to three numbers, then how many more: which papers a sentence is about. */
export function paperList(
  labels: readonly string[],
  more: (count: number) => string,
): string {
  const shown = unbroken(labels.slice(0, 3).join(', '));
  return labels.length > 3 ? `${shown} ${more(labels.length - 3)}` : shown;
}
