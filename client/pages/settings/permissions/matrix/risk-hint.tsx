import { useTranslation } from '@nocobase/i18n/client';
import { ShieldAlert } from 'lucide-react';
import { useReducer, type ReactElement } from 'react';

import { Button } from '#components/ui/button';

import type { UnusedRisk } from './risk-suggestion.js';

const kept = (role: string, risk: UnusedRisk) =>
  `erp2.roles.keepRisk:${role}:${risk.moduleKey}:${risk.action}`;

/** "Giữ lại" is remembered on this device for that role, module and action. */
function isKept(role: string, risk: UnusedRisk): boolean {
  try {
    return window.localStorage.getItem(kept(role, risk)) === '1';
  } catch {
    return false;
  }
}

/**
 * The one hint of a role's Quyền tab (04-vai-tro, "Việc nên làm trước"): a risk permission that none of the role's
 * holders used in the last days (M5, `GET /api/erp/settingsFigures/roleUsage`). "Bỏ quyền này" opens the edit mode with
 * that permission already turned off, nothing is saved until Lưu; "Giữ lại" hides it for good on this device. The
 * hint names the first one and counts the rest.
 */
export function RiskHint({
  roleKey,
  roleName,
  risks,
  holders,
  days,
  onRemove,
}: {
  readonly roleKey: string;
  readonly roleName: string;
  readonly risks: readonly UnusedRisk[];
  readonly holders: number;
  readonly days: number;
  readonly onRemove: (risk: UnusedRisk) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  // Counted up on each "Giữ lại", so the list is read again without the one just kept.
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  const open = risks.filter((risk) => !isKept(roleKey, risk));
  const [first] = open;
  if (!first) return null;
  return (
    <section
      aria-label={t('permissionAdmin.riskHint.eyebrow')}
      data-slot='role-risk-hint'
      className='mx-3 mt-3 flex gap-3 rounded-xl border border-(--status-warning)/30 bg-(--status-warning-background) p-4 md:mx-5'
    >
      <ShieldAlert
        aria-hidden
        className='mt-0.5 size-5 shrink-0 text-(--status-warning)'
      />
      <div className='flex min-w-0 flex-1 flex-col gap-1'>
        <p className='text-xs font-medium text-(--status-warning)'>
          {t('permissionAdmin.riskHint.eyebrow')}
        </p>
        <h2 className='text-16 font-semibold'>
          {t('permissionAdmin.riskHint.title', {
            role: roleName,
            action: first.actionTitle,
            module: first.moduleTitle,
          })}
        </h2>
        <p className='text-sm text-muted-foreground'>
          {t('permissionAdmin.riskHint.body', {
            count: holders,
            days,
          })}
          {open.length > 1
            ? ` ${t('permissionAdmin.riskHint.more', { count: open.length - 1 })}`
            : ''}
        </p>
        <div className='mt-2 flex flex-wrap items-center gap-2'>
          <Button
            className='pointer-coarse:h-11'
            onClick={() => onRemove(first)}
          >
            {t('permissionAdmin.riskHint.remove')}
          </Button>
          <Button
            variant='outline'
            className='pointer-coarse:h-11'
            onClick={() => {
              try {
                window.localStorage.setItem(kept(roleKey, first), '1');
              } catch {
                // Private window: it only lasts until the page reloads.
              }
              refresh();
            }}
          >
            {t('permissionAdmin.riskHint.keep')}
          </Button>
        </div>
      </div>
    </section>
  );
}
