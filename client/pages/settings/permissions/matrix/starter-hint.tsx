import { useTranslation } from '@nocobase/i18n/client';
import { Plus, Sparkles } from 'lucide-react';
import type { ReactElement } from 'react';

import { Button } from '#components/ui/button';

/**
 * The hint on top of a role that holds nothing while the application has only its built-in roles (04-vai-tro-moi):
 * make one role per kind of work. It sits above the tab's toolbar like the risk hint and carries no "Sửa quyền", which
 * the page head already has.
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
      className='mx-3 mt-3 flex gap-3 rounded-xl border bg-tone-violet-surface/50 p-4 md:mx-5'
    >
      <Sparkles
        aria-hidden
        className='mt-0.5 size-5 shrink-0 text-tone-violet-foreground'
      />
      <div className='flex min-w-0 flex-1 flex-col gap-1'>
        <p className='text-xs font-medium text-primary'>
          {t('permissionAdmin.starterHint.eyebrow')}
        </p>
        <h2 className='text-sm font-semibold'>
          {t('permissionAdmin.starterHint.title', { count: roleCount })}
        </h2>
        <p className='text-sm text-muted-foreground'>
          {t('permissionAdmin.starterHint.body')}
        </p>
        <Button
          className='mt-2 self-start pointer-coarse:h-10'
          onClick={onCreate}
        >
          <Plus aria-hidden />
          {t('permissionAdmin.starterHint.create')}
        </Button>
      </div>
    </section>
  );
}
