import type { RealtimeService } from '@nocobase/realtime/server';

/**
 * Comments appear to everyone on the record at once, over the realtime channel already in use: a message only says
 * "read them again", so nothing of a comment travels on it. The client builds the same topic name
 * (`client/components/record-page/comment-topic.ts`).
 */
export const COMMENT_TOPIC_PATTERN = 'record-comments:{kind}:{record}';

const SAFE = /^[a-z0-9-]+$/u;

/** A topic part is lower case: `salesOrder` is `sales-order`, `A_b` is `-a-0b`. */
export const encodeTopicType = (type: string): string =>
  type.replace(/_/gu, '-0').replace(/[A-Z]/gu, (c) => `-${c.toLowerCase()}`);

export const decodeTopicType = (kind: string): string =>
  kind.replace(/-([a-z0])/gu, (_, c: string) =>
    c === '0' ? '_' : c.toUpperCase(),
  );

export function commentTopics(
  realtime: RealtimeService,
  mayView: (userId: string, type: string, id: string) => Promise<boolean>,
  warn?: (bindings: object, message: string) => void,
) {
  const family = realtime.defineTopicFamily<
    { kind: string; record: string },
    { at: string }
  >(COMMENT_TOPIC_PATTERN, {
    audience: 'public',
    authenticated: true,
    delivery: 'latest',
    authorize: ({ principal, params }) =>
      principal
        ? mayView(
            principal.userId,
            decodeTopicType(params.kind),
            params.record,
          )
        : false,
  });
  return {
    changed(type: string, recordId: string): void {
      const kind = encodeTopicType(type);
      if (!SAFE.test(kind) || !SAFE.test(recordId)) return;
      family
        .publish({ kind, record: recordId }, { at: new Date().toISOString() })
        .catch((cause: unknown) => {
          // The comment is saved; open pages read it at their next load.
          warn?.({ err: cause }, 'A comment change could not be published.');
        });
    },
    close: () => family.close(),
  };
}
