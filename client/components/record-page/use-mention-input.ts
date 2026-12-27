import { useApiClient } from '@nocobase/app-client';
import {
  useEffect,
  useId,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';

import { mentionQuery, recordPath, type PersonRef } from './model.js';

const SEARCH_DELAY_MS = 250;

/**
 * People to mention on this record: only those who may view it (the server judges each one by the check that sends
 * the notice). `hidden` is true when someone matched the typed name but cannot view the record.
 */
function useMentionOptions(
  type: string,
  recordId: string,
  query: string | null,
): { readonly people: readonly PersonRef[]; readonly hidden: boolean } {
  const api = useApiClient();
  const [found, setFound] = useState<{
    people: readonly PersonRef[];
    hidden: boolean;
  }>({ people: [], hidden: false });
  useEffect(() => {
    if (query === null) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        void api
          .request<{ data: { people: PersonRef[]; hiddenMatches: boolean } }>({
            path: `${recordPath(type, recordId)}/mentionOptions`,
            query: query ? { search: query } : {},
            signal: controller.signal,
          })
          .then(
            (response) =>
              setFound({
                people: response.data.people.slice(0, 8),
                hidden: response.data.hiddenMatches === true,
              }),
            () => {
              if (!controller.signal.aborted)
                setFound({ people: [], hidden: false });
            },
          );
      },
      query ? SEARCH_DELAY_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, type, recordId, query]);
  return query === null ? { people: [], hidden: false } : found;
}

/** "@" in a comment's text box: the query at the caret, the keys of the list, and the people picked. */
export function useMentionInput({
  type,
  recordId,
  textRef,
  body,
  setBody,
  initial = [],
}: {
  readonly type: string;
  readonly recordId: string;
  readonly textRef: RefObject<HTMLTextAreaElement | null>;
  readonly body: string;
  readonly setBody: (body: string) => void;
  readonly initial?: readonly PersonRef[];
}) {
  const id = useId();
  const [picked, setPicked] = useState<readonly PersonRef[]>(initial);
  const [mention, setMention] = useState<{
    start: number;
    query: string;
  } | null>(null);
  const [active, setActive] = useState(0);
  const { people: options, hidden } = useMentionOptions(
    type,
    recordId,
    mention?.query ?? null,
  );
  const open = mention !== null && (options.length > 0 || hidden);
  const listId = `${id}-mentions`;

  const pick = (person: PersonRef) => {
    const node = textRef.current;
    if (!mention || !node) return;
    const caret = node.selectionStart ?? body.length;
    const inserted = `@${person.name} `;
    setBody(body.slice(0, mention.start) + inserted + body.slice(caret));
    setPicked((old) =>
      old.some((item) => item.id === person.id) ? old : [...old, person],
    );
    setMention(null);
    const at = mention.start + inserted.length;
    requestAnimationFrame(() => {
      node.focus();
      node.setSelectionRange(at, at);
    });
  };

  return {
    picked,
    reset: () => {
      setPicked([]);
      setMention(null);
    },
    /** Call with every change of the text. */
    track: (text: string, caret: number) => {
      setMention(mentionQuery(text, caret));
      setActive(0);
    },
    /** True when the list used the key. */
    onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
      if (!open || !options.length) return false;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActive((old) => (old + step + options.length) % options.length);
      } else if (event.key === 'Enter' || event.key === 'Tab') {
        const person = options[active];
        if (person) pick(person);
      } else if (event.key === 'Escape') {
        event.stopPropagation();
        setMention(null);
      } else return false;
      event.preventDefault();
      return true;
    },
    onBlur: () => {
      setTimeout(() => setMention(null), 150);
    },
    inputProps: {
      role: 'combobox',
      'aria-autocomplete': 'list' as const,
      'aria-expanded': open,
      'aria-controls': open ? listId : undefined,
      'aria-activedescendant': open ? `${listId}-${active}` : undefined,
    },
    popupProps: {
      open,
      id: listId,
      options,
      active,
      hidden,
      onPick: pick,
    },
  };
}
