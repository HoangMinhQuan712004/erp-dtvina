import { useTranslation } from '@nocobase/i18n/client';
import {
  CheckCircle2,
  ChevronDown,
  Sparkles,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { useLater } from './use-figure.js';
import { routeKey } from '../../routing/route-navigation.js';

/**
 * Pieces every personal page shares (storage/ui-workflow/vong-3/ca-nhan-v4/ghi-chu.md, mục 1): the "Của riêng bạn" chip, the
 * one suggestion block at the top of a page, the one calm line when there is nothing to say, and the hook that reads
 * a server figure. A figure that cannot be read is `null`, never a zero, so the page shows no suggestion for it.
 */

/** Whether the viewer may open a page at `path`, so a link to an administration page shows only to who can use it. */
function useCanOpen(path: string): boolean {
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  if (loading) return false;
  const find = (
    list: readonly {
      path: string;
      children?: readonly unknown[];
    }[],
  ): { path: string } | undefined => {
    for (const route of list) {
      if (route.path === path) return route;
      const nested = route.children
        ? find(route.children as typeof list)
        : undefined;
      if (nested) return nested;
    }
    return undefined;
  };
  const found = find(routes);
  return found ? !denied.has(routeKey(found as never)) : false;
}

/**
 * The chip beside a page title. It opens an explanation instead of a long sentence under the title: who the page
 * applies to, what the company's rules change here, and the way to the administration page (only for who may open it).
 */
export function ScopeChip({
  rule,
  admin,
}: {
  /** What the company decides on this page, one sentence. */
  readonly rule?: string;
  readonly admin?: { readonly path: string; readonly label: string };
}): ReactElement {
  const { t } = useTranslation();
  const canOpen = useCanOpen(admin?.path ?? '');
  return (
    <Popover>
      <PopoverTrigger
        data-testid='scope-chip'
        className='text-13 text-muted-foreground hover:bg-muted inline-flex h-7 items-center gap-1.5 rounded-md border px-2 align-middle font-normal pointer-coarse:h-11'
      >
        <UserRound className='size-3.5' aria-hidden />
        {t('personal.me.common.scope')}
        <ChevronDown className='size-3.5' aria-hidden />
      </PopoverTrigger>
      <PopoverContent align='start' className='w-80 text-13'>
        <p className='font-medium'>{t('personal.me.common.scopeTitle')}</p>
        <p className='text-muted-foreground'>
          {t('personal.me.common.scopeBody')}
        </p>
        {rule ? <p className='text-muted-foreground'>{rule}</p> : null}
        {admin && canOpen ? (
          <Link
            to={admin.path}
            className='text-primary font-medium hover:underline'
          >
            {admin.label}
          </Link>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

/** The heading of a page with its chip: `title` then the "Của riêng bạn" chip. */
export function TitleWithScope({
  title,
  scope,
}: {
  readonly title: string;
  readonly scope: ReactElement;
}): ReactElement {
  return (
    <span className='inline-flex flex-wrap items-center gap-x-3 gap-y-1'>
      {title}
      <span className='inline-flex'>{scope}</span>
    </span>
  );
}

/**
 * The page's one suggestion (nguyên tắc 19): a sentence with a real figure, its effect in one line, the button that
 * does it and "Để sau". `alert` is a security matter that needs an answer (amber); otherwise it is a hint (primary).
 */
export function Suggestion({
  id,
  tone = 'hint',
  headline,
  effect,
  primary,
  secondary,
  more,
  onMore,
}: {
  readonly id: string;
  readonly tone?: 'hint' | 'alert';
  readonly headline: ReactNode;
  readonly effect?: ReactNode;
  readonly primary: {
    readonly label: string;
    readonly onClick: () => void;
    readonly busy?: boolean;
  };
  /** An alert has its own second answer instead of "Để sau". */
  readonly secondary?: {
    readonly label: string;
    readonly onClick: () => void;
    /** The answer that ends something: drawn in the destructive colour. */
    readonly destructive?: boolean;
    readonly busy?: boolean;
  };
  /** How many other suggestions wait behind "n gợi ý khác". */
  readonly more?: number;
  readonly onMore?: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const [hidden, later] = useLater(id);
  if (hidden && tone === 'hint') return null;
  const alert = tone === 'alert';
  return (
    <section
      data-testid='suggestion'
      data-tone={tone}
      aria-label={t(
        alert ? 'personal.me.common.needsAnswer' : 'personal.me.common.hint',
      )}
      className={cn(
        'flex items-start gap-3 rounded-lg border p-4',
        alert
          ? 'bg-tone-amber-surface border-tone-amber-border'
          : 'border-primary/20 bg-primary/5',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-md max-sm:hidden',
          alert
            ? 'bg-tone-amber-surface text-tone-amber-foreground'
            : 'bg-primary/10 text-primary',
        )}
      >
        {alert ? (
          <TriangleAlert className='size-5' />
        ) : (
          <Sparkles className='size-5' />
        )}
      </span>
      <div className='flex min-w-0 flex-1 flex-col gap-1.5'>
        <p
          className={cn(
            'text-12 font-semibold',
            alert ? 'text-tone-amber-foreground' : 'text-primary',
          )}
        >
          {t(
            alert
              ? 'personal.me.common.needsAnswer'
              : 'personal.me.common.hint',
          )}
        </p>
        <p className='text-16 font-semibold wrap-anywhere'>{headline}</p>
        {effect ? (
          <p className='text-13 text-muted-foreground wrap-anywhere'>
            {effect}
          </p>
        ) : null}
        <div className='mt-1 flex flex-wrap items-center gap-2'>
          <Button
            disabled={primary.busy}
            className='pointer-coarse:min-h-11'
            onClick={primary.onClick}
          >
            {primary.label}
          </Button>
          {secondary ? (
            <Button
              variant='outline'
              disabled={secondary.busy}
              className={cn(
                'pointer-coarse:min-h-11',
                secondary.destructive &&
                  'border-destructive/40 text-destructive hover:text-destructive',
              )}
              onClick={secondary.onClick}
            >
              {secondary.label}
            </Button>
          ) : (
            <Button
              variant='outline'
              className='pointer-coarse:min-h-11'
              onClick={later}
            >
              {t('personal.me.common.later')}
            </Button>
          )}
          {more && onMore ? (
            <Button
              variant='link'
              className='text-13 pointer-coarse:min-h-11'
              onClick={onMore}
            >
              {t('personal.me.common.moreHints', { n: more })}
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** Nothing worth saying: one line with a green tick, no block and no figures. */
export function CalmLine({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <p
      data-testid='calm-line'
      className='text-14 text-tone-green-foreground flex items-center gap-2'
    >
      <CheckCircle2 className='size-4 shrink-0' aria-hidden />
      <span className='text-foreground'>{children}</span>
    </p>
  );
}

/** A small section title: quiet grey text, not a card heading. */
export function SectionTitle({
  children,
  aside,
}: {
  readonly children: ReactNode;
  readonly aside?: ReactNode;
}): ReactElement {
  return (
    <div className='flex items-baseline justify-between gap-3'>
      <h2 className='text-13 text-muted-foreground font-semibold'>
        {children}
      </h2>
      {aside ? (
        <span className='text-12 text-muted-foreground'>{aside}</span>
      ) : null}
    </div>
  );
}
