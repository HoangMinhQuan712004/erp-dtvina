import { useTranslation } from '@nocobase/i18n/client';
import { Plus, Sparkles } from 'lucide-react';
import type { ReactElement } from 'react';

import { Button } from '#components/ui/button';

/**
 * The hint on top of a role that holds nothing while the application has only its built-in roles (04-vai-tro-moi):
 * make one role per kind of work. It sits above the tab's toolbar like the risk hint, in one line.
 */
export function StarterHint({
  roleCount,
  onCreate,
}: {
  readonly roleCount: number;
  readonly onCreate: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t('permissionAdmin.starterHint.eyebrow')}
      data-slot='role-starter-hint'
      className='mx-3 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border bg-tone-violet-surface/50 px-4 py-2.5 md:mx-5'
    >
      <Sparkles
        aria-hidden
        className='size-4 shrink-0 text-tone-violet-foreground'
      />
      {/* One line and a button (owner 2026-12-13: the strip took a whole band above the table). */}
      <p className='min-w-0 flex-1 basis-64 text-sm'>
        <span className='font-semibold'>
          {t('permissionAdmin.starterHint.title', { count: roleCount })}
        </span>{' '}
        <span className='text-muted-foreground'>
          {t('permissionAdmin.starterHint.body')}
        </span>
      </p>
      <Button size='sm' className='pointer-coarse:h-10' onClick={onCreate}>
        <Plus aria-hidden />
        {t('permissionAdmin.starterHint.create')}
      </Button>
    </section>
  );
}
