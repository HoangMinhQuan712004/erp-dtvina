import type { ComponentType, ReactElement, ReactNode } from 'react';
import { useTranslation } from '@nocobase/i18n/client';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';
import { AuthSplitLayout } from '#extensions/nocobase-auth-split-layout/auth-split-layout';

import './auth-page.css';

export interface AuthPageProps {
  readonly className?: string;
  readonly title: ReactNode;
  readonly description: ReactNode;
  readonly children: ReactNode;
  /**
   * The task's icon above the heading, on a 48px tile in its identity tone (visual redo A2): forgot password, reset
   * password, device approval. Without it the page shows the application's mark, as the sign-in page does.
   */
  readonly icon?: ComponentType<{ readonly className?: string }>;
  readonly tone?: Tone;
}

/**
 * The application's mark: its initial on the primary tile, the same mark the rail's home cell shows
 * (`RailBrand` in `client/layouts/components/module-rail.tsx`), so the sign-in page and the application read as one
 * product. It is not the NocoBase logo, which the owner removed from these pages.
 */
function AppMark(): ReactElement {
  const { t } = useTranslation();
  const title = t('app.title', { defaultValue: 'Superbase' });
  const initial = [...title.trim()][0]?.toLocaleUpperCase() ?? '';
  return (
    <span
      aria-hidden
      data-slot='auth-app-mark'
      className='flex size-12 items-center justify-center rounded-lg bg-primary font-heading text-xl font-semibold text-primary-foreground'
    >
      {initial}
    </span>
  );
}

/**
 * The frame every sign-in, sign-up and password page shares: the centered form.
 * Application change: the NocoBase mark and the application name above the form's column are removed at the owner's
 * request, so `AuthSplitLayout` renders no brand row.
 * Application change: the template's NocoBase brand panel (the `aside` on wide screens) is removed at the owner's
 * request, so the form stands alone and centered. See .agents/rules/shell.md#sign-in-brand-panel.
 * Application change (visual redo A2, docs/design/visual-language.md): a tile above the heading gives each page its
 * identity: the application's mark on sign-in and sign-up, the task's icon in its tone on the other pages.
 */
export function AuthPage({
  children,
  className,
  description,
  title,
  icon,
  tone = 'blue',
}: AuthPageProps): ReactElement {
  return (
    <AuthSplitLayout
      className={['auth-page', className].filter(Boolean).join(' ')}
      description={description}
      mark={icon ? <IconTile icon={icon} tone={tone} size={48} /> : <AppMark />}
      title={title}
    >
      {children}
    </AuthSplitLayout>
  );
}
