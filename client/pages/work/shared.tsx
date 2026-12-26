/** The cells both work tables draw (mockups cv-toi, cv-phong). */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import type { WorkItem } from '#components/assignment/model';
import { useWorkLinks } from '#components/assignment/use-work-links';
import { PersonAvatar } from '#components/person-avatar';
import { RowActions, type RowAction } from '#components/row-actions';
import { Button } from '#components/ui/button';

import {
  goodsText,
  makeLabel,
  shortName,
  whenLabel,
  type Look,
} from './model.js';

export function TaskCell({
  look,
  title,
  sub,
  extra,
  onOpen,
  wrap = false,
}: {
  /** A phone's card shows the whole name, over as many lines as it takes. */
  readonly wrap?: boolean;
  readonly look: Look;
  readonly title: ReactNode;
  readonly sub?: ReactNode;
  readonly extra?: ReactNode;
  readonly onOpen?: () => void;
}): ReactElement {
  const body = (
    <>
      <IconTile
        icon={look.icon}
        tone={look.tone}
        size={32}
        className='size-[34px]'
      />
      <span className='min-w-0 flex-1 leading-[1.1875rem]'>
        <span
          className={cn(
            'block font-semibold',
            wrap ? 'break-words' : 'truncate',
          )}
        >
          {title}
        </span>
        {sub ? (
          <span className='block truncate text-[0.8125rem] font-normal text-muted-foreground'>
            {sub}
          </span>
        ) : null}
        {extra}
      </span>
    </>
  );
  return onOpen ? (
    <button
      type='button'
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      className='flex w-full min-w-0 items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring'
    >
      {body}
    </button>
  ) : (
    <span className='flex min-w-0 items-center gap-2.5'>{body}</span>
  );
}

/** The reason a person gave the work back with, in red under the goods. */
export function ReturnedNote({
  item,
}: {
  readonly item: WorkItem;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!item.note || item.status === 'done') return null;
  return (
    <span
      className='block truncate text-[0.8125rem] font-normal text-tone-rose-foreground'
      title={item.note}
    >
      {item.returnedBy
        ? t('workPage.returned', {
            name: shortName(item.returnedBy.name),
            reason: item.note,
          })
        : item.note}
    </span>
  );
}

export function GoodsCell({
  item,
  withNote,
}: {
  readonly item: WorkItem;
  readonly withNote?: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const goods = goodsText(item, t, i18n.language);
  return (
    <span className='block min-w-0 leading-[1.1875rem]'>
      <span className='block truncate' title={goods.main}>
        {goods.main || '—'}
      </span>
      {goods.progress ? (
        <span className='block truncate text-[0.8125rem] text-muted-foreground'>
          {goods.progress}
        </span>
      ) : null}
      {withNote ? <ReturnedNote item={item} /> : null}
    </span>
  );
}

export function SourceLink({
  type,
  id,
  number,
  label,
}: {
  readonly type: string;
  readonly id: string;
  readonly number: string | null;
  readonly label?: string | undefined;
}): ReactElement {
  const links = useWorkLinks();
  const to = links.record(type, id);
  return to ? (
    <Link
      to={to}
      onClick={(event) => event.stopPropagation()}
      className='font-semibold text-primary underline-offset-4 hover:underline'
    >
      {number ?? label}
    </Link>
  ) : (
    <span className='font-semibold'>{number ?? label}</span>
  );
}

export function DueText({
  due,
}: {
  readonly due: { readonly text: string; readonly late: boolean } | null;
}): ReactElement {
  return (
    <span
      className={cn(
        'whitespace-nowrap',
        due?.late && 'font-semibold text-tone-rose-foreground',
      )}
    >
      {due?.text ?? '—'}
    </span>
  );
}

/** Who gave the work, and when. */
export function GiverCell({
  person,
  at,
  now,
}: {
  readonly person: { readonly id: string; readonly name: string } | null;
  readonly at: string | null;
  readonly now: number;
}): ReactElement {
  const { t } = useTranslation();
  if (!person)
    return (
      <span className='text-muted-foreground'>
        {at ? whenLabel(at, t, now) : '—'}
      </span>
    );
  return (
    <span className='flex min-w-0 items-center gap-2.5'>
      <PersonAvatar
        id={person.id}
        name={person.name}
        size={24}
        className='size-7'
        decorative
      />
      <span className='min-w-0 leading-[1.1875rem]'>
        <span className='block truncate' title={person.name}>
          {shortName(person.name)}
        </span>
        {at ? (
          <span className='block text-[0.8125rem] text-muted-foreground'>
            {whenLabel(at, t, now)}
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** "Lập phiếu giao", "Giao tiếp", "Làm tiếp": the one button that opens the document, prefilled. */
export function MakeButton({
  item,
  className,
  variant = 'outline',
}: {
  readonly item: WorkItem;
  readonly className?: string;
  readonly variant?: 'outline' | 'default';
}): ReactElement | null {
  const { t } = useTranslation();
  const links = useWorkLinks();
  // A draft already started, else the job card still to be worked, else the new document.
  const open = item.summary?.drafts[0] ?? item.summary?.card;
  const to = open ? links.record(open.type, open.id) : links.create(item);
  // Never an empty cell: a person who holds the work but may not make the document is told so.
  if (!to)
    return (
      <span className='text-[0.8125rem] whitespace-normal text-muted-foreground'>
        {t('workPage.actions.noRight')}
      </span>
    );
  return (
    <Button
      variant={variant}
      nativeButton={false}
      className={cn(
        'min-h-9 font-semibold pointer-coarse:min-h-11',
        // The compact theme draws outline buttons in the primary colour; the mockup's are neutral.
        variant === 'outline' && '!border-border !text-foreground',
        className,
      )}
      render={<Link to={to} />}
      onClick={(event) => event.stopPropagation()}
    >
      {makeLabel(item, t)}
    </Button>
  );
}

/** "Đang mở 8 / Đã xong": the two or three views of a tab. */
export function ViewSwitch<V extends string>({
  value,
  options,
  onChange,
}: {
  readonly value: V;
  readonly options: readonly {
    readonly value: V;
    readonly label: string;
    readonly count?: number | undefined;
  }[];
  readonly onChange: (value: V) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role='group'
      aria-label={t('workPage.views.label')}
      className='inline-flex shrink-0 gap-px rounded-[10px] bg-muted p-[3px]'
    >
      {options.map((option) => (
        <button
          key={option.value}
          type='button'
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className='flex h-[30px] items-center gap-1.5 rounded-lg px-3.5 font-semibold text-muted-foreground outline-none pointer-coarse:h-10 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm'
        >
          {option.label}
          {option.count !== undefined ? (
            <span className='text-primary tabular-nums'>{option.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function MoreMenu({
  name,
  actions,
}: {
  readonly name: string;
  readonly actions: readonly (RowAction | false | null | undefined)[];
}): ReactElement | null {
  const { t } = useTranslation();
  return (
    <RowActions
      label={`${t('workPage.actions.more')}: ${name}`}
      actions={actions}
    />
  );
}
