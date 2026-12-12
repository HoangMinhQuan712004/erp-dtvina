import type { ComponentType, ReactElement, ReactNode } from 'react';
import { useTranslation } from '@nocobase/i18n/client';
import { FunnelXIcon } from 'lucide-react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#components/ui/empty';

interface EmptyStateBaseProps {
  /** The module's icon and tone, so an empty page still says where the viewer is. */
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly tone: Tone;
  readonly className?: string;
}

export interface EmptyStateEmptyProps extends EmptyStateBaseProps {
  readonly variant?: 'empty';
  /** "No units yet". */
  readonly title: ReactNode;
  /**
   * One sentence: what goes here and why to add the first one. Optional (owner 2026-12-12, "ít chữ"): leave it out
   * when the title already says it all.
   */
  readonly description?: ReactNode;
  /**
   * The action that creates the first item. When the page header already shows the same create action, leave this
   * out: one primary action per view (ui-guidelines L7).
   */
  readonly action?: ReactNode;
}

export interface EmptyStateFilteredProps extends EmptyStateBaseProps {
  readonly variant: 'filtered';
  /** Defaults to "Nothing matches these filters". */
  readonly title?: ReactNode;
  /** One sentence naming what is filtered: "No locked users in Sales". */
  readonly description: ReactNode;
  /** Clears every filter and search; the action reads "Clear filters". */
  readonly onClearFilters: () => void;
  /** Names what the action does when "Clear filters" would not, such as "Show retired records too". */
  readonly actionLabel?: ReactNode;
  /**
   * Buttons of the list's own in place of the one "Clear filters" (a secondary "Bỏ điều kiện …" and a light "Về mặc
   * định": docs/design/accounting-ui.md, "Trạng thái của danh sách"); `onClearFilters` is then not drawn.
   */
  readonly actions?: ReactNode;
}

export type EmptyStateProps = EmptyStateEmptyProps | EmptyStateFilteredProps;

/**
 * The empty state of a page or a block (visual-language.md, "Trạng thái trống"): a 48px tile in the module's tone, a
 * title, one sentence and one action. `variant='filtered'` is for a list that is empty only because of its filters:
 * the sentence names the filter and the action is "Clear filters". It replaces a single grey line in the middle of
 * the page.
 */
export function EmptyState(props: EmptyStateProps): ReactElement {
  const { t } = useTranslation();
  const filtered = props.variant === 'filtered';
  const title = filtered
    ? (props.title ?? t('identity.filteredTitle'))
    : props.title;
  return (
    <Empty
      data-variant={filtered ? 'filtered' : 'empty'}
      className={cn('gap-5 rounded-none border-0 px-4 py-10', props.className)}
    >
      <EmptyHeader className='gap-3'>
        <IconTile
          icon={filtered ? FunnelXIcon : props.icon}
          tone={props.tone}
          size={48}
        />
        <EmptyTitle className='text-16 font-semibold'>{title}</EmptyTitle>
        {props.description ? (
          <EmptyDescription className='max-w-sm'>
            {props.description}
          </EmptyDescription>
        ) : null}
      </EmptyHeader>
      {filtered && props.actions ? (
        <EmptyContent className='flex-row flex-wrap justify-center'>
          {props.actions}
        </EmptyContent>
      ) : filtered ? (
        <EmptyContent>
          <Button
            type='button'
            variant='outline'
            onClick={props.onClearFilters}
          >
            {props.actionLabel ?? t('identity.clearFilters')}
          </Button>
        </EmptyContent>
      ) : props.action ? (
        <EmptyContent>{props.action}</EmptyContent>
      ) : null}
    </Empty>
  );
}
