import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { Check, Info, Minus, TriangleAlert } from 'lucide-react';
import { memo, useState, type ReactElement, type ReactNode } from 'react';

import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '#components/ui/popover';

import type { DataScope } from '../model.js';
import { LEVELS, type Level, type TriState } from './modules.js';

/** The colour of a level, from the theme tokens `--permission-*`. */
const LEVEL_BG: Readonly<Record<Level, string>> = {
  none: 'bg-(--permission-none)',
  view: 'bg-(--permission-view)',
  entry: 'bg-(--permission-entry)',
  risk: 'bg-(--permission-risk)',
  full: 'bg-(--permission-full)',
};

/** A level as a small coloured square, named for assistive technology and on hover. */
export const LevelSwatch = memo(function LevelSwatch({
  level,
  className,
}: {
  readonly level: Level;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const label = t(`permissionMatrix.levels.${level}`);
  return (
    <span
      role='img'
      aria-label={label}
      title={label}
      className={cn(
        'inline-block size-3 shrink-0 rounded-sm',
        LEVEL_BG[level],
        className,
      )}
    />
  );
});

const SCOPE_BARS: Readonly<Record<DataScope, number>> = {
  'erp.all': 3,
  'erp.unit': 2,
  'erp.personal': 1,
};

/** Three bars for Tất cả, two for Cùng đơn vị, one for Cá nhân. */
export const ScopeMeter = memo(function ScopeMeter({
  scope,
  className,
}: {
  readonly scope: DataScope | null;
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!scope) return null;
  const filled = SCOPE_BARS[scope];
  const label = t(`docs.scopes.${scope.slice(4)}`);
  return (
    <span
      role='img'
      aria-label={label}
      title={label}
      className={cn('inline-flex h-3 shrink-0 items-end gap-0.5', className)}
    >
      {[1, 2, 3].map((bar) => (
        <span
          key={bar}
          className={cn(
            'w-1 rounded-[1px]',
            bar === 1 ? 'h-1.5' : bar === 2 ? 'h-2.25' : 'h-3',
            bar <= filled ? 'bg-(--tone-magenta)' : 'bg-(--permission-none)',
          )}
        />
      ))}
    </span>
  );
});

/** The level colours, the scope bars, the risk mark and "+N": one line above the overview. */
/**
 * What the colours and marks of the matrix mean, behind one "Chú giải" button in the toolbar instead of a long line
 * above the matrix (components.md, owner's review of 2026-11-24, rule 4). The label hides below 768px.
 */
export function LegendButton({
  note,
}: {
  /** A line under the legend that is true of the whole matrix, such as "no types yet". */
  readonly note?: string;
} = {}): ReactElement {
  const { t } = useTranslation();
  const label = t('permissionMatrix.legend.button');
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant='outline'
            size='sm'
            className='shrink-0 font-normal pointer-coarse:h-10 max-md:pointer-coarse:w-11'
            aria-label={label}
            title={label}
          />
        }
      >
        <Info aria-hidden />
        <span className='max-md:hidden'>{label}</span>
      </PopoverTrigger>
      <PopoverContent align='end' className='w-80'>
        <PopoverTitle>{label}</PopoverTitle>
        <Legend />
        {note ? (
          <p className='border-t pt-2 text-xs text-muted-foreground'>{note}</p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function Legend(): ReactElement {
  const { t } = useTranslation();
  const heading =
    'pt-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase';
  const item = 'flex items-center gap-2';
  return (
    <div className='grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm'>
      <p className={cn(heading, 'col-span-2')}>
        {t('permissionMatrix.legend.levels')}
      </p>
      {LEVELS.map((level) => (
        <span key={level} className={item}>
          <span
            className={cn('size-3 shrink-0 rounded-sm', LEVEL_BG[level])}
            aria-hidden
          />
          {t(`permissionMatrix.levels.${level}`)}
        </span>
      ))}
      <p className={cn(heading, 'col-span-2')}>
        {t('permissionMatrix.columns.scope')}
      </p>
      {(['erp.all', 'erp.unit', 'erp.personal'] as const).map((scope) => (
        <span key={scope} className={item}>
          <ScopeMeter scope={scope} />
          <span aria-hidden>{t(`docs.scopes.${scope.slice(4)}`)}</span>
        </span>
      ))}
      <p className={cn(heading, 'col-span-2')}>
        {t('permissionMatrix.legend.marks')}
      </p>
      <span className={cn(item, 'col-span-2')}>
        <TriangleAlert
          aria-hidden
          className='size-3.5 shrink-0 text-(--status-warning)'
        />
        {t('permissionMatrix.legend.risk')}
      </span>
      <span className={cn(item, 'col-span-2')}>
        {t('permissionMatrix.legend.own')}
      </span>
    </div>
  );
}

/** A section's modules as one bar of level colours, widest level first. */
export function LevelBar({
  levels,
  className,
}: {
  readonly levels: readonly Level[];
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const count = (level: Level) =>
    levels.filter((item) => item === level).length;
  const title = LEVELS.filter((level) => count(level))
    .map((level) => `${t(`permissionMatrix.levels.${level}`)}: ${count(level)}`)
    .join(', ');
  return (
    <span
      role='img'
      aria-label={title}
      title={title}
      className={cn(
        'flex h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-(--permission-none)',
        className,
      )}
    >
      {(['full', 'risk', 'entry', 'view'] as const).map((level) =>
        count(level) ? (
          <span
            key={level}
            className={LEVEL_BG[level]}
            style={{
              width: `${(count(level) / Math.max(levels.length, 1)) * 100}%`,
            }}
          />
        ) : null,
      )}
    </span>
  );
}

/** A choice of a few values, as radio buttons in one rounded strip. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
  className,
}: {
  readonly label: string;
  readonly value: T | undefined;
  readonly options: readonly { readonly value: T; readonly label: ReactNode }[];
  readonly disabled?: boolean;
  readonly onChange?: (value: T) => void;
  readonly className?: string;
}): ReactElement {
  return (
    <div
      role='radiogroup'
      aria-label={label}
      aria-disabled={disabled || undefined}
      className={cn(
        'inline-flex max-w-full flex-wrap gap-0.5 rounded-lg bg-muted p-0.5',
        className,
      )}
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type='button'
            role='radio'
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange?.(option.value)}
            className={cn(
              'inline-flex h-7 items-center rounded-md px-2.5 text-sm whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-10',
              on
                ? 'bg-card font-medium text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
              disabled && 'cursor-default hover:text-muted-foreground',
              disabled && on && 'hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** One action as a small toggle: filled when granted, a ⚠ for a high-risk one. */
export function ActionToggle({
  label,
  on,
  risk,
  disabled,
  title,
  onToggle,
  size = 'md',
}: {
  readonly label: string;
  readonly on: boolean;
  readonly risk: boolean;
  readonly disabled: boolean;
  readonly title?: string;
  readonly onToggle?: () => void;
  readonly size?: 'sm' | 'md';
}): ReactElement {
  const { t } = useTranslation();
  return (
    <button
      type='button'
      aria-pressed={on}
      disabled={disabled}
      title={title}
      onClick={onToggle}
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        size === 'sm'
          ? 'h-6 text-xs pointer-coarse:h-8'
          : 'h-7 text-sm pointer-coarse:h-10',
        on
          ? risk
            ? 'border-(--permission-risk) bg-tone-orange-surface text-tone-orange-foreground'
            : 'border-tone-blue-border bg-tone-blue-surface text-tone-blue-foreground'
          : 'border-border bg-background text-muted-foreground',
        !disabled && !on && 'hover:bg-muted hover:text-foreground',
        disabled && !on && 'opacity-60',
        disabled && 'cursor-default',
      )}
    >
      {on ? <Check aria-hidden className='size-3' /> : null}
      {label}
      {risk ? (
        <>
          <TriangleAlert
            aria-hidden
            className='size-3 text-(--status-warning)'
          />
          <span className='sr-only'>{t('permissionMatrix.legend.risk')}</span>
        </>
      ) : null}
    </button>
  );
}

/**
 * The square of one grid cell. Read-only it is a picture of the state (granted strong, not granted faint); editing it
 * is the visual inside a 40px button the grid owns.
 */
export function CheckMark({
  state,
  risk,
  readOnly,
}: {
  readonly state: TriState;
  readonly risk: boolean;
  readonly readOnly: boolean;
}): ReactElement {
  const filled = state !== 'none';
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-4.5 items-center justify-center rounded-[5px] border',
        filled
          ? risk
            ? 'border-(--permission-risk) bg-(--permission-risk) text-primary-foreground'
            : 'border-primary bg-primary text-primary-foreground'
          : readOnly
            ? 'border-border bg-transparent opacity-60'
            : 'border-input bg-background',
      )}
    >
      {state === 'all' ? (
        <Check className='size-3.5' strokeWidth={3} />
      ) : state === 'some' ? (
        <Minus className='size-3.5' strokeWidth={3} />
      ) : null}
    </span>
  );
}

/**
 * A dropdown menu whose Base UI root mounts on first use. Until then the trigger is a plain button: each subsystem row
 * and each column header of the grid holds one, and a search re-renders those, so ~20 menu roots would be built again
 * on every search for nothing.
 */
export function LazyMenu({
  trigger,
  children,
}: {
  /** The button with its content; spread `props` on it (the menu's own once it is mounted). */
  readonly trigger: (props: object) => ReactElement;
  /** The DropdownMenuContent. */
  readonly children: ReactNode;
}): ReactElement {
  const [active, setActive] = useState(false);
  if (!active)
    return trigger({
      'aria-haspopup': 'menu',
      'aria-expanded': false,
      onClick: () => setActive(true),
    });
  return (
    <DropdownMenu defaultOpen>
      <DropdownMenuTrigger render={(props) => trigger(props)} />
      {children}
    </DropdownMenu>
  );
}

/**
 * Renders its children only while shown: while `hidden` it keeps what it last rendered and skips updates. The layout
 * not shown (Lưới or Tổng quan, kept mounted inside a hidden Activity) then costs nothing on a search, a filter or a
 * tick, and catches up once when it is shown again.
 */
export const KeepWhileHidden = memo(
  function KeepWhileHidden({
    children,
  }: {
    readonly hidden: boolean;
    readonly children: ReactNode;
  }): ReactNode {
    return children;
  },
  (_previous, next) => next.hidden,
);
