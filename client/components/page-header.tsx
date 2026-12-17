import {
  createElement,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { HeadTile } from '#components/head-tile';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';

type IconComponent = ComponentType<{ readonly className?: string }>;

/** The one primary action of a page, which a phone collapses to a 44px icon button named by its label. */
export interface PageHeaderPrimaryAction {
  /** The visible label from 640px up and the accessible name of the icon button on a phone. */
  readonly label: string;
  readonly icon: IconComponent;
  readonly onClick?: () => void;
  /** The element the action renders as, such as `<Link to='new' />` for a child route. */
  readonly render?: ReactElement;
  readonly disabled?: boolean;
  /** A phone keeps the words beside the icon (the payment list's "Trả tiền"). */
  readonly labelOnPhone?: boolean;
}

export interface PageHeaderProps {
  readonly title: ReactNode;
  /**
   * A short line about the page, shown in full at every width: a clamped description cut sentences mid-word on phones
   * (owner review 2026-11-21, no ellipsis in a header). Keep it to one or two sentences; put longer guidance in an `Alert`.
   */
  readonly description?: ReactNode;
  /** A small label above the title, such as the workspace or section. Shown from 640px up; phones leave it out. */
  readonly eyebrow?: ReactNode;
  /**
   * Page-level actions: from 640px at the right of the title row; on a phone a row of their own under the description,
   * so neither the title nor the description is squeezed. Keep one primary action and put the rest in a menu; prefer
   * `primaryAction`, which a phone keeps in the title row as an icon button.
   */
  readonly actions?: ReactNode;
  /**
   * The page's one primary action, last on the right (visual-language.md, "Đầu trang"). From 640px it is a labelled
   * button; on a phone a 44px icon button whose accessible name is the label. Other actions stay in `actions`.
   */
  readonly primaryAction?: PageHeaderPrimaryAction;
  /** The module's icon, drawn as a 40px tile in `tone` before the title (application change, visual-language.md). */
  readonly icon?: IconComponent;
  /** The module's identity tone for `icon`; `slate` when the module has none yet. */
  readonly tone?: Tone;
  /**
   * The 40px head of a list or a report (docs/design/accounting-ui.md, "Làm lại 3"): a 36px tile, a 20px name, the
   * actions on the right, and no description (the name and the main button say it; a report's longer words go in a `?`
   * box, the `help` slot). Off by default, so other pages keep their head.
   */
  readonly compact?: boolean;
  /** Right after the name in a compact head: the `?` button that opens the page's glossary. */
  readonly help?: ReactNode;
  /** A compact head keeps its actions in the title row on a phone too (one icon button): the report heads do. */
  readonly inlineActions?: boolean;
}

/**
 * The heading of a page: its only `h1`, an optional description, and the actions that apply to the whole page.
 *
 * Application change (docs/design/visual-language.md): the UI Library item gained `icon`/`tone` (the module tile) and
 * `primaryAction` (collapsing to an icon button on a phone). Without them it renders as the library's header, so
 * existing pages are unchanged; keep these props when reconciling a template upgrade. The `stats` prop it also had
 * was removed on 2026-11-22: a working page has no figure strip (docs/design/table.md, "Số liệu trên trang danh
 * sách"); a summary page such as Home lays out its own `StatStrip`.
 */
export function PageHeader({
  actions,
  description,
  eyebrow,
  title,
  primaryAction,
  icon,
  tone = 'slate',
  compact = false,
  help,
  inlineActions = false,
}: PageHeaderProps): ReactElement {
  // One grid for every width (owner review 2026-11-21: on a phone and a tablet the description wrapped beside a
  // floating action, or was cut): row 1 holds the tile, the title and the actions; the description has a row of its
  // own below, in full, under the title from 640px and across the whole width on a phone. On a phone `actions` take a
  // row of their own under the description, while `primaryAction` stays in the title row as a 44px icon button.
  const hasActions = Boolean(actions || primaryAction);
  return (
    <header
      data-slot='page-header'
      data-compact={compact || undefined}
      className={cn(
        'grid items-center gap-x-3 gap-y-1 sm:gap-x-4',
        icon
          ? 'grid-cols-[auto_minmax(0,1fr)_auto]'
          : 'grid-cols-[minmax(0,1fr)_auto]',
      )}
    >
      {icon ? (
        <HeadTile
          icon={icon}
          tone={tone}
          size={compact ? 32 : 40}
          className='col-start-1 row-start-1'
        />
      ) : null}
      <div
        className={cn(
          'row-start-1 min-w-0',
          icon ? 'col-start-2' : 'col-start-1',
        )}
      >
        {eyebrow ? (
          <div className='mb-1 hidden items-center gap-2 text-xs font-medium text-muted-foreground sm:flex'>
            {eyebrow}
          </div>
        ) : null}
        <div className='flex items-center gap-1.5'>
          <h1
            className={cn(
              'font-heading font-semibold tracking-[-0.035em] break-words',
              // One title size for every page head (owner 2026-12-06, luật 20): 20px, with or without a description.
              'text-xl',
            )}
          >
            {title}
          </h1>
          {compact ? help : null}
        </div>
      </div>
      {description && !compact
        ? // Text is a paragraph; a node that holds blocks of its own (a report's "Cách đọc báo cáo này" under the
          // description) cannot sit inside one, so it gets a div with the same look.
          createElement(
            typeof description === 'string' ? 'p' : 'div',
            {
              className: cn(
                'col-span-full row-start-2 max-w-2xl text-sm leading-6 text-pretty text-muted-foreground',
                icon && 'sm:col-[2/-1]',
              ),
            },
            description,
          )
        : null}
      {hasActions ? (
        <div
          data-slot='page-header-actions'
          className={cn(
            'col-span-full row-start-3 flex max-w-full flex-wrap items-center gap-2 pt-2',
            'sm:col-[-2/-1] sm:row-start-1 sm:flex-nowrap sm:justify-end sm:pt-0',
            // A phone shows only the compact primary action, in the title row: an empty row would only add a gap.
            !actions && 'max-sm:hidden',
            // A compact head stays one row on a phone: its actions (one icon button) sit in the title row.
            inlineActions &&
              'max-sm:col-[-2/-1] max-sm:row-start-1 max-sm:justify-end max-sm:pt-0',
          )}
        >
          {actions}
          {primaryAction ? <PrimaryAction action={primaryAction} /> : null}
        </div>
      ) : null}
      {primaryAction ? (
        <CompactPrimaryAction
          action={primaryAction}
          className='col-[-2/-1] row-start-1 justify-self-end sm:hidden'
        />
      ) : null}
    </header>
  );
}

/**
 * The same action at two widths, each a plain button with its own size: `hidden` removes the other one from the
 * accessibility tree as well as from view. From 640px a labelled button in the actions row.
 */
export function PrimaryAction({
  action,
}: {
  readonly action: PageHeaderPrimaryAction;
}): ReactElement {
  const Icon = action.icon;
  return (
    <Button
      data-slot='page-primary-action'
      className='max-sm:hidden'
      onClick={action.onClick}
      render={action.render}
      nativeButton={action.render === undefined}
      disabled={action.disabled}
    >
      <Icon />
      {action.label}
    </Button>
  );
}

/** On a phone: a 44px icon button in the title row, named by the action's label. */
export function CompactPrimaryAction({
  action,
  className,
}: {
  readonly action: PageHeaderPrimaryAction;
  readonly className?: string;
}): ReactElement {
  const Icon = action.icon;
  return (
    <Button
      data-slot='page-primary-action-compact'
      size={action.labelOnPhone ? 'default' : 'icon'}
      className={cn(
        action.labelOnPhone ? 'min-h-11' : 'size-[2.75rem]',
        className,
      )}
      aria-label={action.label}
      title={action.label}
      onClick={action.onClick}
      render={action.render}
      nativeButton={action.render === undefined}
      disabled={action.disabled}
    >
      <Icon className='size-5' />
      {action.labelOnPhone ? action.label : null}
    </Button>
  );
}
