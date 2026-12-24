import { Fragment, type ReactElement } from 'react';
import { Link } from 'react-router';

import { searchPagePath } from '#lib/document-links';

/** A refusal's sentence with the papers it names (`metadata.list`) as links, each found by its number. */
export function RefusalWords({
  words,
  numbers,
}: {
  readonly words: string;
  readonly numbers: readonly string[];
}): ReactElement {
  // Cut at each number, keeping the numbers as pieces of their own.
  const escaped = numbers.map((number) =>
    number.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  );
  const parts = escaped.length
    ? words.split(new RegExp(`(${escaped.join('|')})`, 'u'))
    : [words];
  return (
    <>
      {parts.map((part) =>
        numbers.includes(part) ? (
          <Link key={part} to={searchPagePath(part)} className='underline'>
            {part}
          </Link>
        ) : (
          <Fragment key={part}>{part}</Fragment>
        ),
      )}
    </>
  );
}
