import { useTranslation } from '@nocobase/i18n/client';
import {
  ClockIcon,
  KeyRoundIcon,
  LockIcon,
  ShieldAlertIcon,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { cn } from 'cn';

import { daysOf, type AuthSettings, type AuthSummary } from './auth-model.js';
import { DetailSheet, Facts } from './detail-sheet.js';

/**
 * The policies the person who deploys the application sets in its configuration: one strip of four, saying plainly that
 * they are not edited here, and "Xem đủ" for every line, the two lock settings included. Values come from the plugin's
 * own settings and the application's lock limits; a value the server did not give is not drawn.
 */
export function AuthPolicy({
  settings,
  summary,
}: {
  readonly settings: AuthSettings;
  readonly summary: AuthSummary | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const reset = settings.passwordReset;
  const items: readonly {
    readonly label: string;
    readonly value: string;
    readonly warn?: boolean;
  }[] = [
    {
      label: t('technical.auth.policy.password'),
      value: t('technical.auth.policy.passwordValue', {
        count: settings.password.minLength.value,
      }),
    },
    {
      label: t('technical.auth.policy.newAccounts'),
      value: t(
        settings.registration.selfSignUp.value
          ? 'technical.auth.rows.selfSignUpOn'
          : 'technical.auth.policy.invitedOnly',
      ),
    },
    {
      label: t('technical.auth.policy.forgot'),
      value: t(
        reset.available
          ? 'technical.auth.policy.forgotOn'
          : 'technical.auth.policy.forgotOff',
      ),
      warn: !reset.available && reset.passwordSignIn,
    },
    {
      label: t('technical.auth.policy.session'),
      value: t('technical.auth.policy.sessionValue', {
        count: daysOf(settings.session.expiresIn.value),
      }),
    },
  ];
  return (
    <>
      <section
        aria-label={t('technical.auth.policy.title')}
        // The title cell takes the width of its own words (it wrapped to two lines at 1440 in a 1.3fr column); below lg the
        // four figures sit in a grid of their own under it, two across on a phone and four across on a tablet.
        className='grid overflow-hidden rounded-lg border bg-card lg:grid-cols-[max-content_repeat(4,minmax(0,1fr))_auto]'
      >
        <div className='flex items-center gap-3 bg-muted/40 p-3'>
          <IconTile icon={LockIcon} tone='slate' size={32} />
          <div className='min-w-0'>
            <h2 className='text-sm font-semibold text-balance'>
              {t('technical.auth.policy.title')}
            </h2>
            <p className='text-xs text-muted-foreground'>
              {t('technical.auth.policy.hint')}
            </p>
          </div>
        </div>
        <dl className='grid grid-cols-2 md:grid-cols-4 lg:contents'>
          {items.map((item) => (
            <div
              key={item.label}
              className='flex min-w-0 flex-col justify-center gap-0.5 border-t p-3 max-md:even:border-l md:max-lg:not-first:border-l lg:border-t-0 lg:border-l'
            >
              <dt className='text-xs text-muted-foreground'>{item.label}</dt>
              <dd
                className={cn(
                  'text-sm font-semibold',
                  item.warn && 'text-(--status-warning)',
                )}
              >
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
        <div className='flex items-center border-t p-3 lg:border-t-0 lg:border-l'>
          <Button
            variant='outline'
            className='max-lg:w-full pointer-coarse:min-h-11'
            onClick={() => setOpen(true)}
          >
            {t('technical.auth.policy.viewAll')}
          </Button>
        </div>
      </section>
      <PolicySheet
        open={open}
        onClose={() => setOpen(false)}
        settings={settings}
        summary={summary}
      />
    </>
  );
}

function Group({
  title,
  icon,
  tone,
  items,
}: {
  readonly title: string;
  readonly icon: typeof ClockIcon;
  readonly tone: Tone;
  readonly items: readonly (readonly [string, string])[];
}): ReactElement {
  return (
    <section className='flex flex-col gap-3'>
      <h3 className='flex items-center gap-2 text-sm font-semibold'>
        <IconTile icon={icon} tone={tone} size={24} />
        {title}
      </h3>
      <Facts items={items} />
    </section>
  );
}

/** Every line of the policy, grouped; nothing here is a control. */
function PolicySheet({
  open,
  onClose,
  settings,
  summary,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly settings: AuthSettings;
  readonly summary: AuthSummary | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const yes = (value: boolean) =>
    t(value ? 'technical.common.yes' : 'technical.common.no');
  const range = (min: number, max: number) =>
    t('technical.auth.rows.range', { min, max });
  const limits = summary?.limits;
  return (
    <DetailSheet
      open={open}
      onClose={onClose}
      title={t('technical.auth.policy.title')}
    >
      <p className='text-muted-foreground'>
        {t('technical.auth.policy.sheetHint')}
      </p>
      <Group
        title={t('technical.auth.passwords')}
        icon={KeyRoundIcon}
        tone='blue'
        items={[
          [
            t('technical.auth.rows.passwordLength'),
            range(
              settings.password.minLength.value,
              settings.password.maxLength.value,
            ),
          ],
          [
            t('technical.auth.rows.username'),
            range(
              settings.password.username.minLength,
              settings.password.username.maxLength,
            ),
          ],
          [
            t('technical.auth.rows.selfSignUp'),
            t(
              settings.registration.selfSignUp.value
                ? 'technical.auth.rows.selfSignUpOn'
                : 'technical.auth.rows.selfSignUpOff',
            ),
          ],
          [
            t('technical.auth.rows.verifyEmail'),
            yes(settings.registration.requireEmailVerification.value),
          ],
          [
            t('technical.auth.rows.forgot'),
            t(
              settings.passwordReset.available
                ? 'technical.auth.rows.forgotOn'
                : 'technical.auth.rows.forgotOff',
            ),
          ],
        ]}
      />
      {limits ? (
        <Group
          title={t('technical.auth.policy.lock.title')}
          icon={ShieldAlertIcon}
          tone='orange'
          items={[
            [
              t('technical.auth.policy.lock.attempts'),
              t('technical.auth.policy.lock.attemptsValue', {
                count: limits.allowConsecutiveLoginAttempts,
              }),
            ],
            [
              t('technical.auth.policy.lock.duration'),
              t('technical.auth.policy.lock.durationValue', {
                count: Math.max(1, Math.round(limits.allowLoginAfterFail / 60)),
              }),
            ],
            [
              t('technical.auth.policy.lock.many'),
              t('technical.auth.policy.lock.manyValue', {
                count: limits.manyFailures,
                hours: limits.windowHours,
              }),
            ],
          ]}
        />
      ) : null}
      <Group
        title={t('technical.auth.sessions')}
        icon={ClockIcon}
        tone='teal'
        items={[
          [
            t('technical.auth.rows.keepSignedIn'),
            t('technical.auth.days', {
              count: daysOf(settings.session.expiresIn.value),
            }),
          ],
          [
            t('technical.auth.rows.renew'),
            t('technical.auth.rows.renewValue', {
              count: daysOf(settings.session.updateAge.value),
            }),
          ],
          [
            t('technical.auth.rows.otherDevices'),
            t('technical.auth.rows.otherDevicesValue'),
          ],
          [
            t('technical.auth.rows.httpsOnly'),
            yes(settings.session.cookie.secure),
          ],
          [
            t('technical.auth.rows.rateLimit'),
            t(
              settings.security.rateLimit.enabled
                ? 'technical.auth.rows.rateLimitOn'
                : 'technical.auth.rows.rateLimitOff',
            ),
          ],
        ]}
      />
    </DetailSheet>
  );
}
