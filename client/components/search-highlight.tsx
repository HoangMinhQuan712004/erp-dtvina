import { Fragment, type ReactElement } from 'react';

import { searchMatchRanges } from '#lib/search-text';

/**
 * `text` with the parts the query matched in bold, not coloured (docs/design/sidebar.md, "Trang kết quả tìm kiếm"). The
 * match ignores accents and case, as the search itself does.
 */
export function SearchHighlight({
  text,
  query,
}: {
  readonly text: string;
  readonly query: string;
}): ReactElement {
  const ranges = searchMatchRanges(text, query);
  if (!ranges.length) return <>{text}</>;
  const parts: ReactElement[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start > at)
      parts.push(<Fragment key={`t${at}`}>{text.slice(at, start)}</Fragment>);
    parts.push(
      <strong
        key={`m${start}`}
        data-slot='search-match'
        className='font-semibold text-inherit'
      >
        {text.slice(start, end)}
      </strong>,
    );
    at = end;
  }
  if (at < text.length)
    parts.push(<Fragment key={`t${at}`}>{text.slice(at)}</Fragment>);
  return <>{parts}</>;
}
