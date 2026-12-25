import { useTranslation } from '@nocobase/i18n/client';
import {
  Laptop,
  LogOut,
  Monitor,
  Smartphone,
  Terminal,
  type LucideIcon,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';

import { agoText } from '../../settings/technical/format.js';
import type { MyDevice } from '../auth-util.js';
import { deviceName, isProgram } from '../device-text.js';
import { isPhone, networkOf } from './model.js';
import { Block, LINK_BUTTON, ROW_BUTTON, Row } from './pieces.js';

/** The machines the account is open on: this one first, an unanswered one second, the rest by last use. */
export function MachinesCard({
  devices,
  busy,
  onSignOut,
  onSignOutOthers,
}: {
  readonly devices: readonly MyDevice[];
  readonly busy: boolean;
  readonly onSignOut: (device: MyDevice) => void;
  readonly onSignOutOthers: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const rank = (device: MyDevice) =>
    device.current ? 0 : device.isNew ? 1 : 2;
  const ordered = [...devices].sort(
    (a, b) =>
      rank(a) - rank(b) || b.lastActiveAt.localeCompare(a.lastActiveAt),
  );
  const look = (device: MyDevice): LucideIcon => {
    if (isProgram(device.browser)) return Terminal;
    if (isPhone(device)) return Smartphone;
    return /linux|mac/iu.test(device.os ?? '') ? Laptop : Monitor;
  };
  return (
    <Block
      title={t('personal.me.safety.machines', { count: devices.length })}
      aside={
        devices.some((device) => !device.current) ? (
          <Button
            type='button'
            variant='link'
            disabled={busy}
            className={cn(LINK_BUTTON, 'text-destructive')}
            onClick={onSignOutOthers}
          >
            <LogOut aria-hidden className='size-3.5' />
            {t('personal.me.devices.signOutOthers')}
          </Button>
        ) : undefined
      }
    >
      {/* Eight rows fit; more scroll inside the card. */}
      <ul className='bg-card max-h-[520px] divide-y overflow-y-auto rounded-[14px] border @[640px]:max-h-[440px]'>
        {ordered.map((device) => {
          const name = deviceName(device, t('personal.me.devices.unknown'), t);
          return (
            <Row
              key={device.key}
              icon={look(device)}
              tone={device.current ? 'green' : device.isNew ? 'amber' : 'slate'}
              title={name}
              sub={
                device.current
                  ? t('personal.me.safety.inUse')
                  : device.place
                    ? t('personal.me.safety.lastFrom', {
                        ago: agoText(device.lastActiveAt, i18n.language),
                        network: networkOf(device.place),
                      })
                    : agoText(device.lastActiveAt, i18n.language)
              }
            >
              {device.current ? (
                <ToneChip tone='green'>
                  {t('personal.me.safety.thisOne')}
                </ToneChip>
              ) : (
                <>
                  {device.isNew ? (
                    <span className='hidden @[640px]:inline-flex'>
                      <ToneChip tone='amber'>
                        {t('personal.me.safety.unknown')}
                      </ToneChip>
                    </span>
                  ) : null}
                  <Button
                    type='button'
                    variant='outline'
                    disabled={busy}
                    aria-label={t('personal.me.devices.signOutTitle', {
                      device: name,
                    })}
                    className={ROW_BUTTON}
                    onClick={() => onSignOut(device)}
                  >
                    {t('personal.security.signOut')}
                  </Button>
                </>
              )}
            </Row>
          );
        })}
      </ul>
    </Block>
  );
}
