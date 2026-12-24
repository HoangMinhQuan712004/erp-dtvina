import { resolveAppUrl } from '@nocobase/app-client';
import {
  useAuthentication,
  usePasswordResetCapability,
  useSignUpAvailable,
} from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useAppLocale } from '@nocobase/app-plugin-i18n/client';
import {
  ArrowBigUp,
  ArrowRight,
  ChevronDown,
  Globe,
  Lock,
  Mail,
  TriangleAlert,
  User,
} from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { Link } from 'react-router';

import { PasswordInput } from '#extensions/nocobase-auth-forms/password-input';
import { Button, buttonVariants } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Checkbox } from '#components/ui/checkbox';
import { Label } from '#components/ui/label';
import { Spinner } from '#components/ui/spinner';
import { useLocaleChange } from '../../layouts/components/use-locale-change.js';

import { BrandLogo } from '#components/brand-logo';
import { LoginArt } from './login-art.js';
import { LoginBackdrop } from './login-backdrop.js';
import { SIGN_IN_PROVIDERS } from './login-providers.js';
import {
  forgetIdentifier,
  initialsOf,
  readRememberedIdentifier,
} from './remembered-user.js';
import { useTypingHold } from './typing-hold.js';
import { useLoginFlow, type LoginFailure } from './use-login-flow.js';

import './login-page.css';

function formatWait(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

/** Seconds left until `retryAt`; ticks once a second, and not at all while the tab is hidden. */
function useSecondsLeft(retryAt: number | undefined): number | undefined {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (retryAt === undefined) return undefined;
    let timer: number | undefined;
    const stop = () => {
      if (timer !== undefined) window.clearInterval(timer);
      timer = undefined;
    };
    const start = () => {
      stop();
      timer = window.setInterval(() => setNow(Date.now()), 1000);
    };
    const onVisibility = () => {
      if (document.hidden) {
        stop();
        return;
      }
      setNow(Date.now());
      start();
    };
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [retryAt]);
  return retryAt === undefined
    ? undefined
    : Math.max(0, (retryAt - now) / 1000);
}

export interface LoginPageProps {
  /** Overrides `SIGN_IN_PROVIDERS`; tests pass `['google']`. */
  readonly providers?: readonly string[];
}

export default function LoginPage({
  providers = SIGN_IN_PROVIDERS,
}: LoginPageProps): ReactElement {
  const { t } = useTranslation();
  const { client } = useAuthentication();
  const flow = useLoginFlow();
  const signUpAvailable = useSignUpAvailable();
  const resetCapability = usePasswordResetCapability();
  const [remembered, setRemembered] = useState(readRememberedIdentifier);
  const { typing, onKey } = useTypingHold();
  const [passwordFilled, setPasswordFilled] = useState(false);

  const blocked = flow.failure?.status === 429;
  const scene =
    flow.phase === 'entering'
      ? 'entering'
      : blocked
        ? 'blocked'
        : remembered
          ? 'returning'
          : 'first';

  const signInWithGoogle = (): void => {
    void client.signIn.social({
      provider: 'google',
      callbackURL: new URL(resolveAppUrl('/'), window.location.origin).href,
    });
  };

  return (
    <div className='login-page' data-scene={scene}>
      <LoginBackdrop />
      <main className='login-card'>
        <div className='login-form-col' onKeyDown={onKey}>
          <div className='login-brand'>
            <BrandLogo size='login' fallbackName={t('loginPage.brand')} />
          </div>
          <div className='login-body'>
            {scene === 'entering' ? (
              <Entering name={flow.userName} />
            ) : scene === 'blocked' ? (
              <Blocked
                failure={flow.failure!}
                onRetry={flow.reset}
                resetLink={
                  resetCapability.data?.passwordResetAvailable !== false
                }
              />
            ) : (
              <SignInForm
                busy={flow.phase === 'pending'}
                failure={flow.failure}
                googleAvailable={providers.includes('google')}
                onGoogle={signInWithGoogle}
                onPasswordFilled={setPasswordFilled}
                onOtherAccount={() => {
                  forgetIdentifier();
                  setRemembered(undefined);
                  flow.reset();
                }}
                onSubmit={flow.submit}
                remembered={remembered}
                // Shown unless the server says reset is off; while the answer is still loading the link is there, so
                // it does not pop in and move the form. The forgot-password page says so itself when it is off.
                resetLink={
                  resetCapability.data?.passwordResetAvailable !== false
                }
                signUpLink={signUpAvailable}
              />
            )}
          </div>
          <div className='login-foot'>
            <p>{t('loginPage.forgotUsername')}</p>
            <LanguagePicker />
          </div>
        </div>
        <LoginArt
          paused={typing || passwordFilled || flow.failure !== undefined}
        />
      </main>
    </div>
  );
}

interface SignInFormProps {
  readonly remembered: string | undefined;
  readonly busy: boolean;
  readonly failure: LoginFailure | undefined;
  readonly googleAvailable: boolean;
  readonly resetLink: boolean;
  readonly signUpLink: boolean;
  readonly onSubmit: (values: {
    readonly identifier: string;
    readonly password: string;
    readonly remember: boolean;
  }) => Promise<void>;
  readonly onOtherAccount: () => void;
  readonly onPasswordFilled: (filled: boolean) => void;
  readonly onGoogle: () => void;
}

function SignInForm({
  busy,
  failure,
  googleAvailable,
  onGoogle,
  onOtherAccount,
  onPasswordFilled,
  onSubmit,
  remembered,
  resetLink,
  signUpLink,
}: SignInFormProps): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const identifierId = `${id}-identifier`;
  const passwordId = `${id}-password`;
  const messageId = `${id}-message`;
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [caps, setCaps] = useState(false);
  const [keep, setKeep] = useState(true);
  const passwordRef = useRef<HTMLInputElement>(null);
  const returning = remembered !== undefined;

  // A refused attempt keeps the name, empties the password and puts the cursor back in it. The password is emptied
  // while rendering, the way React asks for state that follows a prop; only the focus is an effect.
  const [seenFailure, setSeenFailure] = useState(failure);
  if (failure !== seenFailure) {
    setSeenFailure(failure);
    if (failure) setPassword('');
  }
  useEffect(() => {
    if (failure) passwordRef.current?.focus();
  }, [failure]);

  useEffect(
    () => onPasswordFilled(password.length > 0),
    [onPasswordFilled, password],
  );
  useEffect(() => () => onPasswordFilled(false), [onPasswordFilled]);

  const watchCaps = (event: KeyboardEvent<HTMLInputElement>): void =>
    setCaps(event.getModifierState('CapsLock'));

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void onSubmit({
      identifier: (returning ? remembered : identifier).trim(),
      password,
      remember: keep,
    });
  };

  return (
    <form className='login-form' onSubmit={submit}>
      {returning ? (
        <div className='login-who'>
          <span aria-hidden='true' className='login-avatar'>
            {initialsOf(remembered)}
          </span>
          <div>
            <p className='login-hi'>{t('loginPage.returningHello')}</p>
            <h1>{remembered}</h1>
          </div>
        </div>
      ) : (
        <header className='login-title'>
          <h1>{t('loginPage.firstTitle')}</h1>
          <p>{t('loginPage.firstDescription')}</p>
        </header>
      )}

      {returning ? null : (
        <div className='login-field'>
          <Label htmlFor={identifierId}>{t('auth.identifier')}</Label>
          <div className='login-icon-input'>
            <User aria-hidden='true' />
            <Input
              autoComplete='username'
              autoFocus
              id={identifierId}
              name='identifier'
              onChange={(event) => setIdentifier(event.target.value)}
              placeholder={t('loginPage.identifierHint')}
              required
              value={identifier}
            />
          </div>
        </div>
      )}

      <div className='login-field'>
        <div className='login-label-row'>
          <Label htmlFor={passwordId}>{t('auth.password')}</Label>
          {resetLink ? (
            <Link className='login-link' to='/forgot-password'>
              {t('auth.forgotLink')}
            </Link>
          ) : null}
        </div>
        <div className='login-icon-input'>
          <Lock aria-hidden='true' />
          <PasswordInput
            aria-describedby={failure ? messageId : undefined}
            aria-invalid={failure ? true : undefined}
            autoComplete='current-password'
            // A remembered person has no identifier box, so the cursor starts here.
            autoFocus={returning}
            hideLabel={t('auth.hidePassword')}
            id={passwordId}
            name='password'
            onBlur={() => setCaps(false)}
            onChange={(event) => setPassword(event.target.value)}
            onKeyDown={watchCaps}
            onKeyUp={watchCaps}
            ref={passwordRef}
            required
            showLabel={t('auth.showPassword')}
            value={password}
          />
        </div>
        {failure ? (
          <p
            className='login-message'
            data-kind='error'
            id={messageId}
            role='alert'
          >
            <TriangleAlert aria-hidden='true' />
            <span>{failure.message}</span>
          </p>
        ) : caps ? (
          <p className='login-message' data-kind='warn' role='status'>
            <ArrowBigUp aria-hidden='true' />
            <span>{t('loginPage.capsLock')}</span>
          </p>
        ) : null}
      </div>

      <div className='login-keep'>
        <Checkbox
          checked={keep}
          id={`${id}-keep`}
          onCheckedChange={(value) => setKeep(value === true)}
        />
        <Label htmlFor={`${id}-keep`}>{t('loginPage.remember')}</Label>
      </div>

      <Button className='login-submit' disabled={busy} size='lg' type='submit'>
        {busy ? (
          <>
            <Spinner aria-hidden='true' />
            {t('loginPage.submitting')}
          </>
        ) : (
          <>
            {returning ? t('loginPage.submitReturning') : t('loginPage.submit')}
            <ArrowRight aria-hidden='true' />
          </>
        )}
      </Button>

      {returning ? (
        <p className='login-alt'>
          {t('loginPage.notYou')}{' '}
          <button className='login-link' onClick={onOtherAccount} type='button'>
            {t('loginPage.otherAccount')}
          </button>
        </p>
      ) : null}

      {googleAvailable ? (
        <>
          <div className='login-or'>
            <span>{t('loginPage.or')}</span>
          </div>
          <Button onClick={onGoogle} size='lg' type='button' variant='outline'>
            {t('loginPage.google')}
          </Button>
        </>
      ) : null}

      {signUpLink ? (
        <p className='login-alt'>
          {t('auth.noAccount')}{' '}
          <Link className='login-link' to='/register'>
            {t('auth.signUp')}
          </Link>
        </p>
      ) : null}
    </form>
  );
}

function Blocked({
  failure,
  onRetry,
  resetLink,
}: {
  readonly failure: LoginFailure;
  readonly onRetry: () => void;
  readonly resetLink: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const left = useSecondsLeft(failure.retryAt);
  const waiting = left !== undefined && left > 0;
  // The wait is over: hand the form back without a click.
  useEffect(() => {
    if (left === 0) onRetry();
  }, [left, onRetry]);

  return (
    <section aria-live='polite' className='login-blocked'>
      {left === undefined ? null : (
        <div aria-hidden='true' className='login-count'>
          <b>{formatWait(left)}</b>
          <span>{t('loginPage.blockedLeft')}</span>
        </div>
      )}
      <h1>{t('loginPage.blockedTitle')}</h1>
      <p>
        {waiting
          ? t('loginPage.blockedWait', { time: formatWait(left) })
          : t('loginPage.blockedNoTime')}
      </p>
      {waiting ? null : (
        <Button onClick={onRetry} size='lg' type='button' variant='outline'>
          {t('loginPage.retry')}
        </Button>
      )}
      {resetLink ? (
        <Link
          className={buttonVariants({ size: 'lg', variant: 'outline' })}
          to='/forgot-password'
        >
          <Mail aria-hidden='true' />
          {t('loginPage.blockedReset')}
        </Link>
      ) : null}
      <p className='login-alt'>{t('loginPage.blockedAsk')}</p>
    </section>
  );
}

const loadLanguageList = () => import('./language-list.js');

/** The language choice at the foot of the form: the app's own locale change, nothing new. Hidden with one language. */
function LanguagePicker(): ReactElement | null {
  const { t } = useTranslation();
  const { locale, locales, switching } = useAppLocale();
  const change = useLocaleChange();
  // Until the list is asked for, a plain button stands where its trigger will be.
  const [loaded, setLoaded] =
    useState<Awaited<ReturnType<typeof loadLanguageList>>['default']>();
  if (locales.length < 2) return null;
  const List = loaded;
  const items = locales.map((definition) => ({
    value: definition.locale,
    label: definition.label,
  }));
  const warm = (): void => void loadLanguageList();
  return (
    <div className='login-lang'>
      <Globe aria-hidden='true' />
      {List ? (
        <List
          disabled={switching}
          items={items}
          label={t('loginPage.language')}
          onChange={change}
          value={locale}
        />
      ) : (
        <button
          aria-haspopup='listbox'
          aria-label={t('loginPage.language')}
          className='login-lang-button'
          disabled={switching}
          onClick={() =>
            void loadLanguageList().then((module) =>
              setLoaded(() => module.default),
            )
          }
          onFocus={warm}
          onPointerEnter={warm}
          type='button'
        >
          <span>{items.find((item) => item.value === locale)?.label}</span>
          <ChevronDown aria-hidden='true' />
        </button>
      )}
    </div>
  );
}

/**
 * The tick after a successful sign-in. It runs at most 0.6 seconds and is never waited for: the page leaves as soon as
 * the home page's code is loaded and the session is confirmed (`useLoginFlow`). Drawn with `transform` and `opacity`
 * only; with reduced motion it is simply there.
 */
function Entering({
  name,
}: {
  readonly name: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section className='login-entering'>
      <div
        aria-label={t('loginPage.enteringLabel')}
        className='login-tick'
        role='img'
      >
        <svg aria-hidden='true' viewBox='0 0 72 72'>
          <circle className='login-tick-halo' cx='36' cy='36' r='34' />
          <circle className='login-tick-disc' cx='36' cy='36' r='30' />
          <path
            className='login-tick-check'
            d='M23 37.5l8.5 8.5L49 28'
            fill='none'
          />
        </svg>
      </div>
      <h1>
        {name
          ? t('loginPage.enteringTitle', { name })
          : t('loginPage.enteringTitleAnonymous')}
      </h1>
      <p>{t('loginPage.enteringSub')}</p>
      <div aria-hidden='true' className='login-progress' />
    </section>
  );
}
