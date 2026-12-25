/** One cell of a report as it is drawn. */
import { cn } from 'cn';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { ItemThumb } from '#components/item-photo/item-thumb';
import { Button } from '#components/ui/button';

import type { Column, Formats, Line } from './model.js';
import type { TFunction } from './specs.js';
import { cellText, PARTY_COLUMNS, shortName, TONE_TEXT, type LinkTo } from './words.js';

export interface CellProps {
  readonly column: Column;
  readonly line: Line;
  readonly t: TFunction;
  readonly fmt: Formats;
  readonly linkTo: LinkTo;
  /** The largest figure of a bar column. */
  readonly max?: number;
}

export function CellValue({ column, line, t, fmt, linkTo, max }: CellProps): ReactElement | null {
  const tone = column.tone?.(line);
  if (column.kind === 'action') {
    const action = column.action?.(line);
    return action ? (
      // Blue words with no frame, one for each row; the frame shows under the mouse, and always under a finger.
      <Button
        variant='ghost'
        size='sm'
        nativeButton={false}
        className='h-6 border border-transparent text-primary hover:border-border hover:text-primary pointer-coarse:h-9 pointer-coarse:border-border'
        render={<Link to={action.to} />}
      >
        {action.label}
      </Button>
    ) : null;
  }
  const text = cellText(column, line, t, fmt);
  // A row with no goods behind it is named by the customer or supplier it is about.
  const party = PARTY_COLUMNS.has(column.id) || (column.kind === 'name' && !line.first.item && !line.first.batch && !!line.first.customer);
  const shown = party ? shortName(text) : text;
  const width = column.fill ? '100%' : column.width;
  const target = column.link?.(line);
  const to = target && text ? linkTo(target) : undefined;
  if (column.kind === 'name') {
    const image = target?.type === 'item' && 'image' in line.first;
    return (
      <span className='report-cut flex min-w-0 items-center gap-2' style={{ maxWidth: width }}>
        {image ? <ItemThumb itemId={target.id} fileId={line.first.image as string | null} size={24} /> : null}
        {to ? (
          <Link to={to} className='min-w-0 truncate font-medium hover:text-primary hover:underline' title={text}>
            {shown}
          </Link>
        ) : (
          <span className='min-w-0 truncate font-medium' title={text}>
            {shown}
          </span>
        )}
      </span>
    );
  }
  const bar = column.bar && max && typeof line.v[column.id] === 'number' ? Math.min(1, Math.abs(line.v[column.id] as number) / max) : 0;
  const body = to ? (
    <Link to={to} className='text-primary hover:underline'>
      {shown}
    </Link>
  ) : (
    shown
  );
  if (bar)
    return (
      <span className='relative block'>
        <span aria-hidden className='report-bar' style={{ width: `${bar * 100}%` }} />
        <span className={cn('relative', tone && TONE_TEXT[tone])}>{body}</span>
      </span>
    );
  // A long name is cut at the column's width, whole on hover, so the figures stay on screen.
  if (column.kind === 'text')
    return (
      <span className={cn('report-cut block truncate', tone && TONE_TEXT[tone])} style={{ maxWidth: column.fill ? '100%' : (column.width ?? 180) }} title={text}>
        {body}
      </span>
    );
  return <span className={cn(tone && TONE_TEXT[tone])}>{body}</span>;
}
