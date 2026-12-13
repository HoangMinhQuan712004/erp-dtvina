import {
  ApiClientError,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  AtSign,
  Building2,
  Camera,
  ChevronRight,
  Eye,
  Mail,
  Network,
  UserCheck,
  Users,
} from 'lucide-react';
import { Link } from 'react-router';
import {
  useRef,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';

import { IconTile } from '#components/icon-tile';
import { SaveBar } from '#components/list-detail';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { PendingButton } from '#components/pending-button';
import { PersonAvatar } from '#components/person-avatar';
import type { Tone } from '#components/tone';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';

import { useTitle } from '../settings/permissions/data.js';
import {
  ScopeChip,
  SectionTitle,
  Suggestion,
  TitleWithScope,
} from './parts.js';
import { moduleChips, pickProblem, shrinkPicture } from './profile-model.js';
import { useFigure } from './use-figure.js';

/**
 * Personal settings › Hồ sơ (storage/ui-workflow/vong-3/ca-nhan-v4/ghi-chu.md). Who the system thinks you are: the name,
 * the unit and job title, who you report to, the other units you are also in, and what you may do by module. It is a
 * preview of what colleagues see of you, and nothing on it is edited here because the unit and roles belong to the
 * administrator. The one suggestion is for a person in no unit: "Báo quản trị" tells the administrators once a day
 * (`POST me/reportToAdmin`, M11).
 */

interface Profile {
  readonly self: {
    readonly name: string;
    readonly image: string | null;
    readonly version: string;
  };
  readonly absence: { readonly active: boolean; readonly until: string | null };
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
      readonly custom?: readonly {
        readonly name: string;
        readonly title: string;
      }[];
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
  const submission = useSubmission();
  const { session, refresh } = useAuthentication();
  const title = useTitle();
  const profile = useFigure<Profile>('me/profile');
  const access = useFigure<Access>('me/access');
  const [busy, setBusy] = useState(false);
  // The edit box: what the person typed (null while untouched) and the picture they picked (undefined untouched, null removed).
  const [name, setName] = useState<string | null>(null);
  const [image, setImage] = useState<string | null | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);
  const pickerRef = useRef<HTMLInputElement>(null);
  const user = session?.user as
    | { id: string; name?: string; email?: string; username?: string }
    | undefined;

  if (profile.data === undefined || !user) return <Loading />;
  const data = profile.data;
  const self = data?.self;
  const shownName = name ?? self?.name ?? user.name ?? '';
  const shownImage = image === undefined ? (self?.image ?? null) : image;
  const dirty =
    !!self &&
    ((name !== null && name.trim() !== self.name) ||
      (image !== undefined && image !== self.image));
  const empty = name !== null && name.trim() === '';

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

  const pick = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    const refused = pickProblem(file);
    if (refused) {
      setProblem(
        t(
          refused === 'type'
            ? 'personal.me.profile.imageType'
            : 'personal.me.profile.imageTooBig',
        ),
      );
      return;
    }
    try {
      setImage(await shrinkPicture(file));
      setProblem(null);
    } catch {
      setProblem(t('personal.me.profile.imageType'));
    }
  };

  const discard = (): void => {
    setName(null);
    setImage(undefined);
    setProblem(null);
  };

  const save = async (): Promise<void> => {
    if (!self || !dirty || empty) return;
    try {
      const result = await submission.run(
        {
          version: self.version,
          ...(name !== null && name.trim() !== self.name
            ? { name: name.trim() }
            : {}),
          ...(image !== undefined && image !== self.image ? { image } : {}),
        },
        (key, signal, input) =>
          api
            .request<{ data: { name: string; version: string } }>({
              path: 'me/profile',
              method: 'PATCH',
              headers: { 'Idempotency-Key': key },
              json: input,
              signal,
            })
            .then((reply) => reply.data),
      );
      if (!result) return;
      discard();
      profile.reload();
      // The account corner and the Hộp thư read the session: ask it again so the new name shows there too.
      await refresh();
      toaster.show({
        type: 'success',
        title: t('personal.me.profile.saved'),
      });
    } catch (error) {
      const conflict = error instanceof ApiClientError && error.status === 409;
      if (conflict) {
        discard();
        profile.reload();
      }
      toaster.show({
        type: 'error',
        title: t(
          conflict
            ? 'personal.me.profile.conflict'
            : 'personal.me.profile.saveFailed',
        ),
      });
    }
  };

  const photoLacking =
    !!data && data.unit !== null && !shownImage && data.approvalSenders30d > 0;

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
      ) : photoLacking ? (
        <Suggestion
          id='profile.noPhoto'
          headline={t('personal.me.profile.noPhotoHeadline')}
          effect={t('personal.me.profile.noPhotoEffect', {
            count: data.approvalSenders30d,
          })}
          primary={{
            label: t('personal.me.profile.uploadPhoto'),
            onClick: () => pickerRef.current?.click(),
          }}
        />
      ) : null}
      {/* The drawing (ca-nhan-v4, 05-ho-so): yours to edit and what others see on the left, what you may do on the right. */}
      <div className='grid items-start gap-x-6 gap-y-5 lg:grid-cols-2'>
        <div className='flex min-w-0 flex-col gap-5'>
          <section
            aria-label={t('personal.me.profile.editTitle')}
            className='flex flex-col gap-2'
          >
            <SectionTitle>{t('personal.me.profile.editTitle')}</SectionTitle>
            <div className='bg-card divide-y overflow-hidden rounded-xl border'>
              <div className='flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3'>
                <span className='text-14 text-muted-foreground w-28 shrink-0 max-sm:w-full'>
                  {t('personal.me.profile.photo')}
                </span>
                <span className='flex min-w-0 flex-1 flex-wrap items-center gap-3'>
                  <PersonAvatar
                    id={user.id}
                    name={shownName}
                    src={shownImage}
                    size={40}
                    decorative
                  />
                  {shownImage ? null : (
                    <span className='text-14 text-muted-foreground'>
                      {t('personal.me.profile.noPhoto')}
                    </span>
                  )}
                  <input
                    ref={pickerRef}
                    type='file'
                    accept='image/png,image/jpeg,image/webp'
                    className='sr-only'
                    tabIndex={-1}
                    aria-label={t('personal.me.profile.changePhoto')}
                    data-testid='profile-photo-input'
                    onChange={(event) => {
                      void pick(event.target.files?.[0]);
                      event.target.value = '';
                    }}
                  />
                  <Button
                    type='button'
                    variant='outline'
                    className='pointer-coarse:h-11'
                    onClick={() => pickerRef.current?.click()}
                  >
                    <Camera aria-hidden />
                    {t('personal.me.profile.changePhoto')}
                  </Button>
                  {shownImage ? (
                    <Button
                      type='button'
                      variant='ghost'
                      className='pointer-coarse:h-11'
                      onClick={() => setImage(null)}
                    >
                      {t('personal.me.profile.removePhoto')}
                    </Button>
                  ) : null}
                </span>
                {problem ? (
                  <p
                    role='alert'
                    className='text-13 text-destructive w-full pl-0 sm:pl-32'
                  >
                    {problem}
                  </p>
                ) : null}
              </div>
              <div className='flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3'>
                <label
                  htmlFor='profile-name'
                  className='text-14 text-muted-foreground w-28 shrink-0 max-sm:w-full'
                >
                  {t('personal.me.profile.fullName')}
                </label>
                <div className='min-w-0 flex-1'>
                  <Input
                    id='profile-name'
                    value={shownName}
                    maxLength={120}
                    autoComplete='name'
                    aria-invalid={empty || undefined}
                    className='pointer-coarse:h-11'
                    onChange={(event) => setName(event.target.value)}
                  />
                  {empty ? (
                    <p role='alert' className='text-13 text-destructive mt-1'>
                      {t('personal.me.profile.nameEmpty')}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className='flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3'>
                <span className='text-14 text-muted-foreground w-28 shrink-0 max-sm:w-full'>
                  {t('personal.me.profile.absence')}
                </span>
                <span className='text-14 min-w-0 flex-1'>
                  {data?.absence.active && data.absence.until
                    ? t('personal.me.profile.absenceUntil', {
                        date: new Date(data.absence.until).toLocaleDateString(),
                      })
                    : t('personal.me.profile.absenceNone')}
                </span>
                <Link
                  to='/inbox?delegations=1'
                  className='text-14 text-primary inline-flex min-h-8 items-center gap-1 pointer-coarse:min-h-11'
                >
                  {t('personal.me.profile.absenceSet')}
                  <ChevronRight aria-hidden className='size-4' />
                </Link>
              </div>
            </div>
          </section>
          <section
            aria-label={t('personal.me.profile.preview')}
            className='flex flex-col gap-2'
          >
            <SectionTitle>{t('personal.me.profile.previewTitle')}</SectionTitle>
            <div className='bg-card overflow-hidden rounded-xl border'>
              <p className='text-12 text-muted-foreground flex items-center gap-2 border-b px-4 py-2'>
                <Eye aria-hidden className='size-4' />
                {t('personal.me.profile.seenBanner')}
              </p>
              <div className='flex gap-4 p-4'>
                <PersonAvatar
                  id={user.id}
                  name={shownName}
                  src={shownImage}
                  size={48}
                  decorative
                />
                <div className='flex min-w-0 flex-1 flex-col gap-1.5'>
                  <span className='text-18 font-semibold break-words'>
                    {shownName.trim() || user.username}
                  </span>
                  {data ? (
                    <ul className='text-14 flex flex-col gap-1.5'>
                      <Line icon={Building2}>
                        {data.unit ? (
                          <>
                            <span>
                              {data.position && data.position !== 'staff'
                                ? t(
                                    `personal.me.profile.position.${data.position}`,
                                  )
                                : (data.jobTitle ?? '')}
                            </span>
                            <span className='text-muted-foreground'>
                              {data.position && data.position !== 'staff'
                                ? `, ${data.unit.title}`
                                : data.jobTitle
                                  ? `, ${data.unit.title}`
                                  : data.unit.title}
                            </span>
                          </>
                        ) : (
                          <span className='text-muted-foreground'>
                            {t('personal.me.profile.noUnit')}
                          </span>
                        )}
                      </Line>
                      <Line icon={UserCheck}>
                        <span className='text-muted-foreground'>
                          {t('personal.me.profile.reportsTo')}{' '}
                        </span>
                        <span>
                          {data.reportsTo?.name ??
                            t('personal.me.profile.nobody')}
                        </span>
                      </Line>
                      {data.alsoIn.length ? (
                        <Line icon={Users}>
                          <span className='text-muted-foreground'>
                            {t('personal.me.profile.alsoIn')}{' '}
                            {data.alsoIn
                              .map((unit) =>
                                unit.jobTitle
                                  ? `${unit.title}, ${unit.jobTitle}`
                                  : unit.title,
                              )
                              .join('; ')}
                          </span>
                        </Line>
                      ) : null}
                      {data.approvalSenders30d > 0 ? (
                        <Line icon={Network}>
                          <span className='text-muted-foreground'>
                            {t('personal.me.profile.approvalSenders', {
                              count: data.approvalSenders30d,
                            })}
                          </span>
                        </Line>
                      ) : null}
                      {user.username ? (
                        <Line icon={AtSign}>
                          <span className='text-muted-foreground'>
                            {user.username}
                          </span>
                        </Line>
                      ) : null}
                      {user.email ? (
                        <Line icon={Mail}>
                          <span className='text-muted-foreground'>
                            {user.email}
                          </span>
                        </Line>
                      ) : null}
                    </ul>
                  ) : null}
                </div>
              </div>
            </div>
          </section>
        </div>

        <section className='flex flex-col gap-2'>
          <SectionTitle>{t('personal.me.profile.canDo')}</SectionTitle>
          <div className='bg-card divide-y overflow-hidden rounded-xl border'>
            <div className='flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3'>
              <span className='text-14 w-32 shrink-0 font-semibold'>
                {t('personal.me.profile.rolesShort')}
              </span>
              {data === null ? (
                <span className='text-14 text-muted-foreground'>
                  {t('personal.me.profile.failed')}
                </span>
              ) : data.roles.length === 0 ? (
                <span className='text-14 text-muted-foreground'>
                  {t('personal.me.profile.noRoles')}
                </span>
              ) : (
                <span className='flex min-w-0 flex-1 flex-wrap gap-2'>
                  {data.roles.map((role, index) => (
                    <ToneChip key={role.key} tone={toneOf(role.tone, index)}>
                      {title(role.title, role.key)}
                    </ToneChip>
                  ))}
                </span>
              )}
            </div>
            {access.data === undefined ? (
              <div className='px-4 py-3'>
                <Loading />
              </div>
            ) : access.data === null ? (
              <p className='text-14 text-muted-foreground px-4 py-3'>
                {t('personal.me.profile.failed')}
              </p>
            ) : access.data.unrestricted ? (
              <p className='text-14 px-4 py-3'>
                {t('personal.me.profile.everything')}
              </p>
            ) : access.data.modules.length === 0 ? (
              <p className='text-14 text-muted-foreground px-4 py-3'>
                {t('personal.me.profile.noAccess')}
              </p>
            ) : (
              access.data.modules.map((module, index) => (
                <div
                  key={module.subsystem}
                  className='flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3'
                >
                  <span className='text-14 flex w-32 shrink-0 items-center gap-2 font-semibold'>
                    <IconTile
                      icon={Network}
                      tone={toneOf(null, index)}
                      size={24}
                    />
                    {t(`docs.subsystems.${module.subsystem}`, {
                      defaultValue: module.subsystem,
                    })}
                  </span>
                  {/* Action names, never a number (mục 19): one chip per thing the module lets you do. */}
                  <span className='flex min-w-0 flex-1 flex-wrap gap-2'>
                    {moduleChips(module, (keys) => {
                      for (const key of keys) {
                        const text = t(key, { defaultValue: '' });
                        if (text) return text;
                      }
                      return null;
                    }).map((chip) => (
                      <ToneChip key={chip} tone={toneOf(null, index)}>
                        {chip}
                      </ToneChip>
                    ))}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
      {dirty ? (
        <div className='sticky bottom-0 z-10 -mx-1 bg-background pt-2'>
          <SaveBar
            title={t('personal.me.profile.saveBarTitle')}
            end={
              <>
                <Button
                  type='button'
                  variant='secondary'
                  className='pointer-coarse:h-11'
                  disabled={submission.submitting}
                  onClick={discard}
                >
                  {t('personal.me.profile.discard')}
                </Button>
                <PendingButton
                  type='button'
                  busy={submission.submitting}
                  disabled={empty}
                  className='pointer-coarse:h-11'
                  onClick={() => void save()}
                >
                  {t('personal.me.profile.save')}
                </PendingButton>
              </>
            }
          />
        </div>
      ) : null}
    </PageContainer>
  );
}

/** One line of the preview card: a small icon, then what it says. */
function Line({
  icon: Icon,
  children,
}: {
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <li className='flex items-start gap-2'>
      <Icon
        aria-hidden
        className='text-muted-foreground mt-0.5 size-4 shrink-0'
      />
      <span className='min-w-0 break-words'>{children}</span>
    </li>
  );
}
