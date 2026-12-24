import type { ComponentType, ReactElement, ReactNode } from 'react';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';

/**
 * One group of settings as a card (docs/design/accounting-ui.md, "Nhóm là một thẻ"): a thin border on all four sides, the
 * group's tone on its icon tile only, a title and one sentence on what the group is for, then its rows. It keeps its
 * head so a reader scrolling past knows which group they are in. `id` is what the group index scrolls to.
 */
export function SettingsGroup({
  id,
  tone,
  icon,
  title,
  description,
  children,
  footer,
  headerEnd,
}: {
  readonly id: string;
  readonly tone: Tone;
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly title: string;
  readonly description?: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  /** At the right end of the head: one quiet action that belongs to the whole group. */
  readonly headerEnd?: ReactNode;
}): ReactElement {
  const headingId = `${id}-title`;
  return (
    <section
      id={id}
      data-settings-group={id}
      aria-labelledby={headingId}
      className='scroll-mt-4 overflow-hidden rounded-xl border bg-card text-card-foreground'
    >
      <header className='flex items-start gap-3 px-4 py-3'>
        <IconTile icon={icon} tone={tone} size={32} />
        <div className='flex min-h-8 min-w-0 flex-col justify-center gap-0.5'>
          <h2
            id={headingId}
            className='text-[0.9375rem] leading-snug font-semibold'
          >
            {title}
          </h2>
          {description ? (
            <p className='text-[0.8125rem] leading-snug text-muted-foreground'>
              {description}
            </p>
          ) : null}
        </div>
        {headerEnd ? <div className='ml-auto shrink-0'>{headerEnd}</div> : null}
      </header>
      <div className='flex flex-col'>{children}</div>
      {footer ? <footer className='border-t p-4'>{footer}</footer> : null}
    </section>
  );
}
