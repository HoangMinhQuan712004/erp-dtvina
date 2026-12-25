import {
  ApiClientError,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  CalendarOff,
  Camera,
  KeyRound,
  Reply,
  TriangleAlert,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { DiscardScope } from '#components/discard-guard';
import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { momentDay } from '#lib/day-text';
import { useSaveBarMarker } from '#lib/dom-markers';

import { DelegationDialog } from '../approval/delegations.js';
import { DelegationsSheet } from '../approval/inbox.js';
import { errorDetails } from '../settings/user-admin/model.js';
import type { MyDevice } from './auth-util.js';
import { deviceName } from './device-text.js';
import { ChangePasswordDialog } from './password-dialog.js';
import { pickProblem, shrinkPicture } from './profile-model.js';
import { CompanyCard } from './profile-parts/company-card.js';
import { MouldCover } from './profile-parts/cover.js';
import {
  cannotReceiveMail,
  signatureLines,
  type Profile,
} from './profile-parts/model.js';
import { RightsCard } from './profile-parts/rights-card.js';
import { useFigure } from './use-figure.js';

/**
 * Personal settings › Hồ sơ (mock `storage/ui-workflow/qt-bo-o/mau-ho-so/`, approved 25/12/2026): the head card, the
 * boxes the person may change, the signature their customers read, their place in the company and what they may do.
 * One save bar writes every change in one request (`PATCH /api/me/profile`), all or nothing.
 */

const LOAD_FAILED = 'personal.me.profile.failed';

export default function ProfilePage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const { session, refresh } = useAuthentication();
  const profile = useFigure<Profile>('me/profile');
  const devices = useFigure<MyDevice[]>('me/devices');
  // What the person typed or picked; `null` (or undefined for the picture) while untouched.
  const [name, setName] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [unit, setUnit] = useState<string | null>(null);
  const [image, setImage] = useState<string | null | undefined>(undefined);
  const [refused, setRefused] = useState<{ email?: string }>({});
  const [imageProblem, setImageProblem] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [awayOpen, setAwayOpen] = useState(false);
  const [delegating, setDelegating] = useState(false);
  const [delegationRevision, setDelegationRevision] = useState(0);
  const pickerRef = useRef<HTMLInputElement>(null);
  const user = session?.user as { id: string } | undefined;
  const data = profile.data;

  const shownName = name ?? data?.self.name ?? '';
  const shownEmail = email ?? data?.email ?? '';
  const shownImage =
    image === undefined ? (data?.self.image ?? null) : (image ?? null);
  const changes = data
    ? {
        ...(name !== null && name.trim() !== data.self.name
          ? { name: name.trim() }
          : {}),
        ...(email !== null && email.trim() !== data.email
          ? { email: email.trim() }
          : {}),
        ...(unit !== null ? { unitId: unit } : {}),
        ...(image !== undefined && image !== data.self.image ? { image } : {}),
      }
    : {};
  const changed = Object.keys(changes).length;
  const nameEmpty = name !== null && name.trim() === '';
  const emailEmpty = email !== null && email.trim() === '';
  const blocked = nameEmpty || emailEmpty;

  const discard = (): void => {
    setName(null);
    setEmail(null);
    setUnit(null);
    setImage(undefined);
    setRefused({});
    setImageProblem(null);
  };

  const save = async (): Promise<void> => {
    if (!data || !changed || blocked) return;
    setRefused({});
    try {
      const result = await submission.run(
        { version: data.self.version, ...changes },
        (key, signal, input) =>
          api
            .request<{ data: { version: string } }>({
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
      // The account corner, the menu and the Hộp thư read the session.
      await refresh();
      toaster.show({ type: 'success', title: t('personal.me.profile.saved') });
    } catch (error) {
      const violation = errorDetails(error).violations.find(
        (item) => item.field === 'email',
      );
      if (violation) {
        setRefused({
          email: t(
            violation.reason === 'USER_EMAIL_CONFLICT'
              ? 'personal.me.profile.emailTaken'
              : 'personal.me.profile.emailInvalid',
          ),
        });
        return;
      }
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

  // Ctrl+S (⌘S) saves while there is something to save.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  if (data === undefined || !user) return <Loading />;
  if (data === null)
    return (
      <div className='flex flex-col items-start gap-3 p-6'>
        <p className='text-14 text-muted-foreground'>{t(LOAD_FAILED)}</p>
        <Button variant='outline' onClick={profile.reload}>
          {t('personal.me.profile.retry')}
        </Button>
      </div>
    );

  const report = async (): Promise<void> => {
    setReporting(true);
    try {
      const reply = await api.request<{ data: { alreadySentToday: boolean } }>({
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
      setReporting(false);
    }
  };

  const pick = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    const problem = pickProblem(file);
    if (problem) {
      setImageProblem(
        t(
          problem === 'type'
            ? 'personal.me.profile.imageType'
            : 'personal.me.profile.imageTooBig',
        ),
      );
      return;
    }
    try {
      setImage(await shrinkPicture(file));
      setImageProblem(null);
    } catch {
      setImageProblem(t('personal.me.profile.imageType'));
    }
  };

  const subtitle = data.unrestricted
    ? t('personal.me.profile.administrator')
    : data.unit
      ? data.jobTitle
        ? `${data.jobTitle}, ${data.unit.title}`
        : data.position === 'head' || data.position === 'deputy'
          ? `${t(`personal.me.profile.position.${data.position}`)}, ${data.unit.title}`
          : data.unit.title
      : null;
  const others = (devices.data ?? []).filter((device) => !device.current);
  const me = {
    id: user.id,
    name: shownName.trim() || (data.username ?? ''),
    image: shownImage,
  };
  const badMail = cannotReceiveMail(shownEmail);
  const cameraLabel = t('personal.me.profile.changePhoto');
  const cameraClass =
    'bg-card text-primary hover:bg-muted absolute -right-[16px] -bottom-[8px] flex size-[44px] items-center justify-center rounded-full border @[640px]:right-0 @[640px]:bottom-[2px] @[640px]:size-[34px] pointer-coarse:-right-[16px] pointer-coarse:-bottom-[8px] pointer-coarse:size-[44px]';

  return (
    <div className='@container flex min-h-full w-full flex-col'>
      <DiscardScope containerRef={null} dirty={changed > 0} />
      <div className='p-3.5 @[640px]:px-[29px] @[640px]:py-[22px]'>
        <h1 className='sr-only'>{t('personal.me.profile.title')}</h1>
        <section className='bg-card overflow-hidden rounded-[14px] border'>
          <MouldCover />
          <div className='flex flex-col items-center px-3.5 pb-3.5 text-center @[640px]:h-[84px] @[640px]:flex-row @[640px]:gap-2.5 @[640px]:pr-5 @[640px]:pb-4 @[640px]:pl-[22px] @[640px]:text-left'>
            <span className='relative -mt-[50px] mb-2 shrink-0 @[640px]:-mt-11 @[640px]:mr-2.5 @[640px]:mb-0'>
              <PersonAvatar
                id={me.id}
                name={me.name}
                src={me.image}
                decorative
                className='border-card size-[100px] border-4 after:hidden [&_[data-slot=avatar-fallback]]:text-[31px]'
              />
              <input
                ref={pickerRef}
                type='file'
                accept='image/png,image/jpeg,image/webp'
                className='sr-only'
                tabIndex={-1}
                aria-label={cameraLabel}
                data-testid='profile-photo-input'
                onChange={(event) => {
                  void pick(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
              {shownImage ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label={cameraLabel}
                    className={cameraClass}
                  >
                    <Camera aria-hidden className='size-4' />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align='start' className='w-44'>
                    <DropdownMenuItem
                      className='pointer-coarse:min-h-11'
                      onClick={() => pickerRef.current?.click()}
                    >
                      {cameraLabel}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className='pointer-coarse:min-h-11'
                      onClick={() => setImage(null)}
                    >
                      {t('personal.me.profile.removePhoto')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <button
                  type='button'
                  aria-label={cameraLabel}
                  className={cameraClass}
                  onClick={() => pickerRef.current?.click()}
                >
                  <Camera aria-hidden className='size-4' />
                </button>
              )}
            </span>
            <div className='min-w-0 @[640px]:flex-1'>
              <p className='text-[22px] leading-tight font-bold tracking-tight break-words'>
                {me.name}
              </p>
              {subtitle ? (
                <p className='text-muted-foreground mt-0.5 text-[15px] @[640px]:text-14'>
                  {subtitle}
                </p>
              ) : null}
              {imageProblem ? (
                <p role='alert' className='text-13 text-destructive'>
                  {imageProblem}
                </p>
              ) : null}
            </div>
            <div className='mt-3.5 grid w-full grid-cols-2 gap-2 @[640px]:mt-0 @[640px]:flex @[640px]:w-auto @[640px]:gap-2.5'>
              <HeadButton onClick={() => setPasswordOpen(true)}>
                <KeyRound aria-hidden className='text-primary' />
                {t('personal.security.change')}
              </HeadButton>
              <HeadButton onClick={() => setAwayOpen(true)}>
                <CalendarOff aria-hidden className='text-primary' />
                {data.absence.active && data.absence.until
                  ? t('personal.me.profile.awayUntil', {
                      date: momentDay(data.absence.until),
                    })
                  : t('personal.me.profile.away')}
              </HeadButton>
            </div>
          </div>
        </section>

        <div className='mt-[18px] grid items-start gap-[18px] @[960px]:grid-cols-[minmax(0,1fr)_540px] @[960px]:gap-x-5'>
          <div className='flex min-w-0 flex-col gap-[18px]'>
            <Block title={t('personal.me.profile.details')}>
              <div className='bg-card divide-y overflow-hidden rounded-[14px] border'>
                <Field
                  label={t('personal.me.profile.fullName')}
                  htmlFor='profile-name'
                  box
                  error={
                    nameEmpty ? t('personal.me.profile.nameEmpty') : undefined
                  }
                >
                  <Input
                    id='profile-name'
                    value={shownName}
                    maxLength={120}
                    autoComplete='name'
                    aria-invalid={nameEmpty || undefined}
                    className={BOX}
                    onChange={(event) => setName(event.target.value)}
                  />
                </Field>
                <Field
                  label={t('personal.me.profile.email')}
                  htmlFor={data.canEditEmail ? 'profile-email' : undefined}
                  box={data.canEditEmail}
                  error={
                    emailEmpty
                      ? t('personal.me.profile.emailEmpty')
                      : refused.email
                  }
                  warning={
                    badMail && !refused.email
                      ? t(
                          !data.canEditEmail
                            ? 'personal.me.profile.badMailLocked'
                            : data.signature
                              ? 'personal.me.profile.badMailClients'
                              : 'personal.me.profile.badMail',
                        )
                      : undefined
                  }
                >
                  {data.canEditEmail ? (
                    <Input
                      id='profile-email'
                      type='email'
                      value={shownEmail}
                      maxLength={320}
                      autoComplete='email'
                      aria-invalid={
                        emailEmpty || Boolean(refused.email) || undefined
                      }
                      className={BOX}
                      onChange={(event) => {
                        setEmail(event.target.value);
                        setRefused({});
                      }}
                    />
                  ) : (
                    <Address value={shownEmail} />
                  )}
                </Field>
                {data.username ? (
                  <Field label={t('personal.me.profile.username')}>
                    {data.username}
                  </Field>
                ) : null}
                {data.unit ? null : data.units ? (
                  <Field label={t('personal.me.profile.unit')} box>
                    <Select
                      items={data.units.map((item) => ({
                        value: item.id,
                        label: item.title,
                      }))}
                      value={unit}
                      onValueChange={(value) => setUnit(value)}
                    >
                      <SelectTrigger
                        aria-label={t('personal.me.profile.unit')}
                        className={cn(
                          BOX,
                          'w-full data-[size=default]:h-11 @[640px]:data-[size=default]:h-[34px] pointer-coarse:data-[size=default]:h-11',
                        )}
                      >
                        <SelectValue
                          placeholder={t('personal.me.profile.noUnit')}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {data.units.map((item) => (
                          <SelectItem key={item.id} value={item.id}>
                            {item.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                ) : (
                  <Field label={t('personal.me.profile.unit')}>
                    <span className='flex flex-wrap items-center justify-between gap-2'>
                      {t('personal.me.profile.noUnit')}
                      <PendingButton
                        type='button'
                        variant='outline'
                        busy={reporting}
                        className='text-foreground h-[34px] rounded-[9px] pointer-coarse:h-11'
                        onClick={() => void report()}
                      >
                        {t('personal.me.profile.report')}
                      </PendingButton>
                    </span>
                  </Field>
                )}
              </div>
            </Block>

            {data.signature ? (
              <Block title={t('personal.me.profile.signature')}>
                <div className='bg-card overflow-hidden rounded-[14px] border'>
                  <div className='px-4 pt-[13px] pb-3.5 text-[15px] leading-relaxed @[640px]:text-14'>
                    {signatureLines(data.signature, shownName.trim()).map(
                      (line) => (
                        <p
                          key={line.text}
                          className={cn(
                            'break-words',
                            line.isName && 'text-[15px] font-bold',
                          )}
                        >
                          {line.text}
                        </p>
                      ),
                    )}
                  </div>
                  {shownEmail.trim() ? (
                    <div className='bg-muted/50 text-muted-foreground text-14 flex items-center gap-[9px] border-t px-4 py-2.5'>
                      <Reply
                        aria-hidden
                        className={cn(
                          'size-4 shrink-0',
                          badMail && 'text-tone-amber-foreground',
                        )}
                      />
                      <span className='min-w-0 [overflow-wrap:anywhere]'>
                        {t('personal.me.profile.replyTo')}{' '}
                        <b className='text-foreground font-semibold'>
                          <Address value={shownEmail.trim()} />
                        </b>
                      </span>
                    </div>
                  ) : null}
                </div>
              </Block>
            ) : null}
          </div>

          <div className='flex min-w-0 flex-col gap-[18px]'>
            {data.company ? (
              <Block title={t('personal.me.profile.company')}>
                <CompanyCard data={data} me={me} />
              </Block>
            ) : null}
            {data.rights.length || data.held.length ? (
              <Block title={t('personal.me.profile.canDo')}>
                <RightsCard
                  rights={data.rights}
                  held={data.held}
                  creates={data.creates}
                />
              </Block>
            ) : null}
          </div>
        </div>
      </div>

      {changed ? (
        <SaveRow
          count={changed}
          busy={submission.submitting}
          blocked={blocked}
          onDiscard={discard}
          onSave={() => void save()}
        />
      ) : null}

      <ChangePasswordDialog
        open={passwordOpen}
        otherDevices={others.reduce(
          (sum, device) => sum + device.sessions,
          0,
        )}
        otherNames={others.map((device) =>
          deviceName(device, t('personal.me.devices.unknown'), t),
        )}
        onClose={() => setPasswordOpen(false)}
        onChanged={() => devices.reload()}
      />
      <DelegationsSheet
        open={awayOpen}
        onOpenChange={(open) => {
          setAwayOpen(open);
          // The button says how long the person is away: read it again.
          if (!open) profile.reload();
        }}
        revision={delegationRevision}
        onNew={() => setDelegating(true)}
      />
      <DelegationDialog
        open={delegating}
        onOpenChange={setDelegating}
        path='approvals/delegations'
        onSaved={() => setDelegationRevision((value) => value + 1)}
      />
    </div>
  );
}

/** A long address wraps after the "@", not in the middle of a word. */
function Address({ value }: { readonly value: string }): ReactElement {
  const at = value.indexOf('@') + 1;
  return (
    <>
      {value.slice(0, at)}
      <wbr />
      {value.slice(at)}
    </>
  );
}

/** A box that can be typed in: a frame seen at once, 34px at a desk and 44px under a finger. */
const BOX =
  'text-foreground h-11 rounded-[9px] px-[11px] text-[15.5px] font-semibold @[640px]:h-[34px] @[640px]:text-14 pointer-coarse:h-11 md:text-14';

function HeadButton({
  children,
  onClick,
}: {
  readonly children: ReactNode;
  readonly onClick: () => void;
}): ReactElement {
  return (
    <Button
      type='button'
      variant='outline'
      className='bg-card h-[46px] gap-2 rounded-[9px] px-2 text-[15px] font-semibold @[640px]:h-[36px] @[640px]:px-[13px] @[640px]:text-14 pointer-coarse:h-11'
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function Block({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section aria-label={title}>
      <h2 className='mb-2 text-16 font-semibold tracking-tight @[640px]:text-[14.5px]'>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** One line of "Thông tin của bạn": a box when it can be changed, plain words when it cannot. */
function Field({
  label,
  htmlFor,
  box = false,
  error,
  warning,
  children,
}: {
  readonly label: string;
  readonly htmlFor?: string;
  readonly box?: boolean;
  readonly error?: string;
  readonly warning?: string;
  readonly children: ReactNode;
}): ReactElement {
  const Label = htmlFor ? 'label' : 'span';
  return (
    <div>
      <div
        className={cn(
          'flex items-center px-3.5 py-1.5',
          box
            ? 'min-h-[58px] @[640px]:min-h-[50px]'
            : 'min-h-[52px] @[640px]:min-h-11',
        )}
      >
        <Label
          htmlFor={htmlFor}
          className='text-muted-foreground w-28 shrink-0 text-[14.5px] @[640px]:w-[136px] @[640px]:text-14'
        >
          {label}
        </Label>
        <div
          className={cn(
            'min-w-0 flex-1 text-[15.5px] [overflow-wrap:anywhere] @[640px]:text-14',
            !box && 'text-muted-foreground pl-3 font-medium',
          )}
        >
          {children}
        </div>
      </div>
      {error || warning ? (
        <p
          role={error ? 'alert' : undefined}
          className={cn(
            'text-13 -mt-1 flex items-start gap-[7px] px-3.5 pb-2.5 font-medium @[640px]:pl-[151px]',
            error ? 'text-destructive' : 'text-tone-amber-foreground',
          )}
        >
          <TriangleAlert aria-hidden className='mt-0.5 size-[15px] shrink-0' />
          <span>{error ?? warning}</span>
        </p>
      ) : null}
    </div>
  );
}

function SaveRow({
  count,
  busy,
  blocked,
  onDiscard,
  onSave,
}: {
  readonly count: number;
  readonly busy: boolean;
  readonly blocked: boolean;
  readonly onDiscard: () => void;
  readonly onSave: () => void;
}): ReactElement {
  const { t } = useTranslation();
  // Toasts stand above the bar.
  useSaveBarMarker();
  return (
    <div
      data-slot='save-bar'
      role='region'
      aria-label={t('personal.me.profile.changed', { count })}
      className='bg-card sticky bottom-0 z-10 mt-auto flex flex-wrap items-center justify-end gap-2 border-t px-3.5 py-2 @[640px]:min-h-[56px] @[640px]:px-[29px]'
    >
      <span className='text-muted-foreground text-14 mr-auto'>
        {t('personal.me.profile.changed', { count })}
      </span>
      <Button
        type='button'
        variant='ghost'
        className='h-[36px] rounded-[9px] px-3.5 font-semibold pointer-coarse:h-11'
        disabled={busy}
        onClick={onDiscard}
      >
        {t('personal.me.profile.discard')}
      </Button>
      <PendingButton
        type='button'
        busy={busy}
        disabled={blocked}
        className='h-[36px] rounded-[9px] px-3.5 font-semibold pointer-coarse:h-11'
        onClick={onSave}
      >
        {t('personal.me.profile.save')}
        <kbd className='bg-primary-foreground/20 rounded-[5px] px-1.5 py-0.5 font-sans text-[11px] font-semibold pointer-coarse:hidden'>
          Ctrl S
        </kbd>
      </PendingButton>
    </div>
  );
}
