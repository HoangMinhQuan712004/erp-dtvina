import { useApiClient, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { AtSign, Mail, Network, UserRound } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { PersonAvatar } from '#components/person-avatar';
import type { Tone } from '#components/tone';
import { ToneChip } from '#components/tone-chip';

import { useTitle } from '../settings/permissions/data.js';
import {
  ScopeChip,
  SectionTitle,
  Suggestion,
  TitleWithScope,
} from './parts.js';
import { useFigure } from './use-figure.js';

/**
 * Personal settings › Hồ sơ (storage/ui-workflow/vong-3/ca-nhan-v4/ghi-chu.md). Who the system thinks you are: the name,
 * the unit and job title, who you report to, the other units you are also in, and what you may do by module. It is a
 * preview of what colleagues see of you, and nothing on it is edited here because the unit and roles belong to the
 * administrator. The one suggestion is for a person in no unit: "Báo quản trị" tells the administrators once a day
 * (`POST me/reportToAdmin`, M11).
 */

interface Profile {
  readonly unit: { readonly id: string; readonly title: string } | null;
  readonly jobTitle: string | null;
  readonly position: 'head' | 'deputy' | 'staff' | null;
  readonly roles: readonly {
    readonly key: string;
    readonly title?: string | { readonly key: string; readonly ns?: string };
    readonly tone: string | null;
  }[];
  readonly reportsTo: { readonly id: string; readonly name: string } | null;
  readonly alsoIn: readonly {
    readonly id: string;
    readonly title: string;
    readonly jobTitle: string | null;
  }[];
  readonly approvalSenders30d: number;
}
interface Access {
  readonly unrestricted: boolean;
  readonly modules: readonly {
    readonly subsystem: string;
    readonly types: readonly {
      readonly type: string;
      readonly title: string;
      readonly actions: readonly string[];
    }[];
  }[];
}

const TONES: readonly Tone[] = [
  'blue',
  'violet',
  'teal',
  'cyan',
  'magenta',
  'amber',
];
const toneOf = (value: string | null, index: number): Tone =>
  TONES.find((tone) => tone === value) ?? TONES[index % TONES.length];

export default function ProfilePage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { session } = useAuthentication();
  const title = useTitle();
  const profile = useFigure<Profile>('me/profile');
  const access = useFigure<Access>('me/access');
  const [busy, setBusy] = useState(false);
  const user = session?.user as
    | { id: string; name?: string; email?: string; username?: string }
    | undefined;

  if (profile.data === undefined || !user) return <Loading />;
  const data = profile.data;

  const report = async (): Promise<void> => {
    setBusy(true);
    try {
      const reply = await api.request<{
        data: { sent: number; alreadySentToday: boolean };
      }>({
        path: 'me/reportToAdmin',
        method: 'POST',
        json: { reason: 'noUnit' },
      });
      toaster.show({
        type: 'success',
        title: t(
          reply.data.alreadySentToday
            ? 'personal.me.profile.reportedToday'
            : 'personal.me.profile.reported',
        ),
      });
    } catch {
      toaster.show({ type: 'error', title: t('personal.security.failed') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title={
          <TitleWithScope
            title={t('personal.me.profile.title')}
            scope={
              <ScopeChip
                rule={t('personal.me.profile.scopeRule')}
                admin={{
                  path: '/settings/users',
                  label: t('personal.me.profile.scopeAdmin'),
                }}
              />
            }
          />
        }
        description={t('personal.me.profile.lead')}
      />
      {data && data.unit === null ? (
        <Suggestion
          id='profile.noUnit'
          headline={t('personal.me.profile.noUnitHeadline')}
          effect={t('personal.me.profile.noUnitEffect')}
          primary={{
            label: t('personal.me.profile.report'),
            busy,
            onClick: () => void report(),
          }}
        />
      ) : null}
      <section
        aria-label={t('personal.me.profile.preview')}
        className='bg-card flex flex-wrap items-start gap-x-5 gap-y-3 rounded-lg border p-4'
      >
        <PersonAvatar id={user.id} name={user.name} size={48} decorative />
        <div className='flex min-w-0 flex-1 flex-col gap-2'>
          <span className='text-18 font-semibold break-words'>
            {user.name || user.username}
          </span>
          <span className='text-14 text-muted-foreground flex flex-wrap gap-x-5 gap-y-1'>
            {user.username ? (
              <span className='inline-flex items-center gap-1.5'>
                <AtSign aria-hidden className='size-4' />
                {user.username}
              </span>
            ) : null}
            {user.email ? (
              <span className='inline-flex items-center gap-1.5'>
                <Mail aria-hidden className='size-4' />
                {user.email}
              </span>
            ) : null}
          </span>
          {data ? (
            <dl className='text-14 grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]'>
              <dt className='text-muted-foreground'>
                {t('personal.me.profile.unit')}
              </dt>
              <dd className='flex flex-wrap items-center gap-2'>
                {data.unit ? (
                  <>
                    <ToneChip tone='teal'>{data.unit.title}</ToneChip>
                    {data.position && data.position !== 'staff' ? (
                      <ToneChip tone='violet'>
                        {t(`personal.me.profile.position.${data.position}`)}
                      </ToneChip>
                    ) : null}
                    {data.jobTitle ? <span>{data.jobTitle}</span> : null}
                  </>
                ) : (
                  <span className='text-muted-foreground'>
                    {t('personal.me.profile.noUnit')}
                  </span>
                )}
              </dd>
              <dt className='text-muted-foreground'>
                {t('personal.me.profile.reportsTo')}
              </dt>
              <dd>{data.reportsTo?.name ?? t('personal.me.profile.nobody')}</dd>
              {data.alsoIn.length ? (
                <>
                  <dt className='text-muted-foreground'>
                    {t('personal.me.profile.alsoIn')}
                  </dt>
                  <dd className='flex flex-wrap items-center gap-2'>
                    {data.alsoIn.map((unit) => (
                      <ToneChip key={unit.id} tone='cyan'>
                        {unit.jobTitle
                          ? `${unit.title}, ${unit.jobTitle}`
                          : unit.title}
                      </ToneChip>
                    ))}
                  </dd>
                </>
              ) : null}
              {data.approvalSenders30d > 0 ? (
                <>
                  <dt className='text-muted-foreground'>
                    {t('personal.me.profile.approvalFrom')}
                  </dt>
                  <dd>
                    {t('personal.me.profile.approvalSenders', {
                      count: data.approvalSenders30d,
                    })}
                  </dd>
                </>
              ) : null}
            </dl>
          ) : null}
        </div>
      </section>

      <section className='flex flex-col gap-2'>
        <SectionTitle>{t('personal.me.profile.roles')}</SectionTitle>
        {data === null ? (
          <p className='text-14 text-muted-foreground'>
            {t('personal.me.profile.failed')}
          </p>
        ) : data.roles.length === 0 ? (
          <p className='text-14 text-muted-foreground'>
            {t('personal.me.profile.noRoles')}
          </p>
        ) : (
          <div className='flex flex-wrap gap-2'>
            {data.roles.map((role, index) => (
              <ToneChip key={role.key} tone={toneOf(role.tone, index)}>
                <UserRound aria-hidden className='size-3.5' />
                {title(role.title, role.key)}
              </ToneChip>
            ))}
          </div>
        )}
      </section>

      <section className='flex flex-col gap-2'>
        <SectionTitle>{t('personal.me.profile.access')}</SectionTitle>
        {access.data === undefined ? (
          <Loading />
        ) : access.data === null ? (
          <p className='text-14 text-muted-foreground'>
            {t('personal.me.profile.failed')}
          </p>
        ) : access.data.unrestricted ? (
          <p className='text-14'>{t('personal.me.profile.everything')}</p>
        ) : access.data.modules.length === 0 ? (
          <p className='text-14 text-muted-foreground'>
            {t('personal.me.profile.noAccess')}
          </p>
        ) : (
          <ul className='bg-card divide-y rounded-lg border'>
            {access.data.modules.map((module) => (
              <li
                key={module.subsystem}
                className='flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3'
              >
                <span className='text-14 flex w-40 shrink-0 items-center gap-2 font-semibold'>
                  <Network
                    aria-hidden
                    className='text-muted-foreground size-4'
                  />
                  {t(`docs.subsystems.${module.subsystem}`, {
                    defaultValue: module.subsystem,
                  })}
                </span>
                <span className='flex min-w-0 flex-1 flex-wrap gap-2'>
                  {module.types.map((type) => (
                    <ToneChip key={type.type} tone='slate'>
                      {t(type.title, { defaultValue: type.title })}
                      <span className='text-muted-foreground'>
                        {type.actions.length}
                      </span>
                    </ToneChip>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </PageContainer>
  );
}
