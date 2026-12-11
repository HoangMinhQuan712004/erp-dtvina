import { SearchIcon } from 'lucide-react';
import { Fragment, type ReactElement } from 'react';
import { Link } from 'react-router';

import { Input } from '#components/ui/input';

/** The blocks of "Tất cả báo cáo" (docs/design/dieu-huong-phan-he.md). */

export function SearchBox({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}): ReactElement {
  return (
    <div className='relative w-full sm:w-80'>
      <SearchIcon
        aria-hidden
        className='pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground'
      />
      <Input
        type='search'
        value={value}
        aria-label={label}
        placeholder={label}
        className='pl-8 pointer-coarse:h-11'
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export interface EntryRow {
  readonly key: string;
  readonly title: string;
  readonly to: string;
  /** The caption the row stands under, shown above the first row that has it. */
  readonly caption?: string;
}

/** A group of pages as a card, in a column layout that does not cut one in two. */
export function EntryCard({
  title,
  rows,
  state,
}: {
  readonly title: string;
  readonly rows: readonly EntryRow[];
  /** The history state of its links: the subsystem they open from. */
  readonly state?: unknown;
}): ReactElement {
  return (
    <section
      aria-label={title}
      data-slot='entry-card'
      className='mb-4 break-inside-avoid rounded-xl border p-2'
    >
      <h3 className='px-2 py-1 text-sm font-semibold'>{title}</h3>
      <ul>
        {rows.map((row, index) => (
          <Fragment key={row.key}>
            {row.caption && row.caption !== rows[index - 1]?.caption ? (
              <li className='px-2 pt-2 pb-0.5 text-xs text-muted-foreground'>
                {row.caption}
              </li>
            ) : null}
            <li>
              <Link
                to={row.to}
                state={state}
                className='flex min-h-8 items-center rounded-md px-2 py-1 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
              >
                {row.title}
              </Link>
            </li>
          </Fragment>
        ))}
      </ul>
    </section>
  );
}
