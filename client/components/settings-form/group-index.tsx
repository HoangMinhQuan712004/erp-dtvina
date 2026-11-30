import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';

export interface GroupIndexItem {
  readonly id: string;
  readonly tone: Tone;
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly title: string;
  /** "4/4": the settings made out of those there are. */
  readonly count?: string;
  /** Settings that should be made and are not: "thiếu 1". */
  readonly missing?: number;
  /** Unsaved changes in the group: "đã sửa 2". */
  readonly changed?: number;
  /** Settings the last save refused: "lỗi 1". */
  readonly errors?: number;
}

/**
 * The index of a tab's groups, at the left of the cards from 960px of the settings frame (`@container/settings`): the
 * group's tile, its short name and one word on its state (errors, then changes, then what is missing, then the count).
 * A click scrolls to the group; the group in view has the muted ground. It is sticky, and under 960px it is not drawn:
 * the cards already carry their heads.
 */
export function GroupIndex({
  groups,
  footer,
}: {
  readonly groups: readonly GroupIndexItem[];
  readonly footer?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const [active, setActive] = useState<string>();
  const key = groups.map((group) => group.id).join('|');
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const ids = key.split('|');
    const last = ids[ids.length - 1];
    const visible = new Map<string, number>();
    // The band below never reaches the last cards of a page: when the last group's card ends inside the window the page is at its end,
    // so that group is the one in view (without this the index kept naming a group above, two cards from the bottom).
    const pick = () => {
      const end = last ? document.getElementById(last) : null;
      if (end && end.getBoundingClientRect().bottom <= window.innerHeight + 2)
        return setActive(last);
      // The first visible group in page order.
      const first = ids.find((id) => visible.has(id));
      if (first) setActive(first);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.settingsGroup;
          if (!id) continue;
          if (entry.isIntersecting)
            visible.set(id, entry.boundingClientRect.top);
          else visible.delete(id);
        }
        pick();
      },
      { rootMargin: '-10% 0px -60% 0px' },
    );
    for (const id of ids) {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    }
    let frame = 0;
    const onScroll = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          pick();
        });
    };
    // The page scrolls in an inner container, so the listener is on the capture phase of the document.
    document.addEventListener('scroll', onScroll, true);
    return () => {
      observer.disconnect();
      document.removeEventListener('scroll', onScroll, true);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [key]);
  return (
    <nav
      aria-label={t('settingsForm.index.label')}
      data-slot='group-index'
      className='sticky top-4 hidden max-h-[calc(100dvh-2rem)] flex-col gap-1 self-start overflow-y-auto @[960px]/settings:flex'
    >
      {groups.map((group) => {
        const status = group.errors
          ? {
              text: t('settingsForm.index.errors', { count: group.errors }),
              className: 'text-destructive',
            }
          : group.changed
            ? {
                text: t('settingsForm.index.changed', { count: group.changed }),
                className: 'text-accent-foreground',
              }
            : group.missing
              ? {
                  text: t('settingsForm.index.missing', {
                    count: group.missing,
                  }),
                  className: 'text-tone-amber-foreground',
                }
              : group.count
                ? { text: group.count, className: 'text-muted-foreground' }
                : undefined;
        return (
          <a
            key={group.id}
            href={`#${group.id}`}
            data-index-item={group.id}
            aria-current={active === group.id ? 'location' : undefined}
            className={cn(
              'flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
              active === group.id && 'bg-muted font-medium',
            )}
            onClick={(event) => {
              event.preventDefault();
              document
                .getElementById(group.id)
                ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
              setActive(group.id);
            }}
          >
            <IconTile icon={group.icon} tone={group.tone} size={24} />
            <span className='min-w-0 flex-1 leading-tight'>{group.title}</span>
            {status ? (
              <span
                className={cn(
                  'shrink-0 text-xs tabular-nums',
                  status.className,
                )}
              >
                {status.text}
              </span>
            ) : null}
          </a>
        );
      })}
      {footer ? (
        <p className='mt-3 px-2 text-xs leading-snug text-muted-foreground'>
          {footer}
        </p>
      ) : null}
    </nav>
  );
}

/** The two-pane layout of a tab: the group index at the left from 960px, the groups at the right. */
export function SettingsLayout({
  index,
  children,
}: {
  readonly index?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  // Without an index there is no left column to reserve: the groups take the whole width.
  if (!index)
    return (
      <div data-slot='settings-layout' className='flex min-w-0 flex-col gap-5'>
        {children}
      </div>
    );
  return (
    <div
      data-slot='settings-layout'
      className='grid items-start gap-5 @[960px]/settings:grid-cols-[13rem_minmax(0,1fr)]'
    >
      {index}
      <div className='flex min-w-0 flex-col gap-5'>{children}</div>
    </div>
  );
}
