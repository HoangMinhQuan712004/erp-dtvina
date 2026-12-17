import {
  TestI18nProvider,
  createTestI18nRuntime,
} from '@nocobase/i18n/testing';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.ts';
import LoginPage from '../../client/pages/auth/login.tsx';
import ForgotPasswordPage from '../../client/pages/auth/forgot-password.tsx';
import RegisterPage from '../../client/pages/auth/register.tsx';

// The sign-in page calls Better Auth's client itself (`useLoginFlow`), so the client is the seam.
const authClient = vi.hoisted(() => ({
  signInUsername: vi.fn(async (): Promise<unknown> => ({ user: {} })),
  signInEmail: vi.fn(async (): Promise<unknown> => ({ user: {} })),
  refresh: vi.fn(async () => undefined),
}));

const signUpAvailable = vi.hoisted(() => ({ value: true }));
const resetCapability = vi.hoisted(() => ({
  data: { passwordResetAvailable: true } as
    { passwordResetAvailable: boolean } | undefined,
  isPending: false,
  isError: false,
  refetch: vi.fn(),
}));
const passwordResetRequest = vi.hoisted(() => ({
  isPending: false,
  isSuccess: false,
  submit: vi.fn(),
}));

vi.mock('@nocobase/app-plugin-authentication/client/actions', () => ({
  useAuthenticationErrorResolver: () => (error: unknown) => ({
    message: (error as { message?: string }).message ?? 'Something went wrong.',
  }),
  usePasswordRegistration: () => ({ isPending: false, submit: vi.fn() }),
  usePasswordResetRequest: () => passwordResetRequest,
}));

// The sign-in page loads the home page's code on success; the test needs only that it resolves.
vi.mock('../../client/pages/home/index.js', () => ({ default: () => null }));

// The login page's language picker reads the app's locale list, which only exists inside AppClientRoot; these tests
// render the page alone, so it gets a fixed list (as tests/client/login-page.test.tsx does).
vi.mock('@nocobase/app-plugin-i18n/client', () => ({
  useAppLocale: () => ({
    locale: 'en-US',
    switching: false,
    locales: [
      { locale: 'en-US', label: 'English' },
      { locale: 'vi-VN', label: 'Tiếng Việt' },
    ],
  }),
}));
vi.mock('../../client/layouts/components/use-locale-change.js', () => ({
  useLocaleChange: () => vi.fn(),
}));

vi.mock('@nocobase/app-plugin-authentication/client', () => ({
  useAuthentication: () => ({
    client: {
      signIn: {
        username: authClient.signInUsername,
        email: authClient.signInEmail,
      },
    },
    refresh: authClient.refresh,
  }),
  useSignUpAvailable: () => signUpAvailable.value,
  usePasswordResetCapability: () => resetCapability,
}));

// jsdom has no `matchMedia`; the sign-in page's picture panel asks it (screen width, reduced motion).
window.matchMedia ??= ((query: string) => ({
  matches: query === '(min-width: 600px)',
  media: query,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
})) as unknown as typeof window.matchMedia;

const runtime = await createTestI18nRuntime({
  application: { namespace: 'app', resources: enUS },
});

function renderAt(path: string, page: ReactElement) {
  return render(
    <TestI18nProvider runtime={runtime}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={page} path={path} />
          <Route element={<p>Login route</p>} path='/login' />
        </Routes>
      </MemoryRouter>
    </TestI18nProvider>,
  );
}

describe('application authentication pages', () => {
  it('wires the login form to Better Auth and remembers only the name', async () => {
    window.localStorage.clear();
    authClient.signInUsername.mockClear();
    renderAt('/', <LoginPage />);

    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Username or email'), {
      target: { value: 'alice' },
    });
    const passwordInput = screen.getByLabelText('Password');
    fireEvent.change(passwordInput, { target: { value: 'password' } });

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(passwordInput).toHaveAttribute('type', 'password');
    expect(authClient.signInUsername).not.toHaveBeenCalled();
    expect(
      screen.getByRole('link', { name: 'Forgot password?' }),
    ).toHaveAttribute('href', '/forgot-password');

    fireEvent.click(screen.getByRole('button', { name: /Sign in/ }));
    await waitFor(() => {
      expect(authClient.signInUsername).toHaveBeenCalledWith(
        // "Remember me" is on by default since the sign-in redesign (342f4212).
        { username: 'alice', password: 'password', rememberMe: true },
        expect.objectContaining({ throw: true }),
      );
    });
    await waitFor(() => expect(authClient.refresh).toHaveBeenCalled());
    // The name is kept for next time; the password and any token are not.
    expect(window.localStorage.getItem('erp2.login.identifier')).toBe('alice');
    expect(JSON.stringify({ ...window.localStorage })).not.toContain(
      'password',
    );
  });

  // Owner 2026-12-12: the sign-in page has a picture panel; the NocoBase brand panel stays removed.
  it('shows the picture panel and not the NocoBase brand panel', () => {
    renderAt('/', <LoginPage />);
    expect(
      screen.getByRole('complementary', { name: 'What the application does' }),
    ).toBeVisible();
    expect(
      screen.queryByText('AI-native application platform'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Build reliable business systems/)).toBeNull();
  });

  it('shows the action error under the password and empties it', async () => {
    window.localStorage.clear();
    authClient.signInUsername.mockRejectedValueOnce({
      message: 'Invalid username or password.',
    });
    renderAt('/', <LoginPage />);
    fireEvent.change(screen.getByLabelText('Username or email'), {
      target: { value: 'alice' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'wrong' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign in/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid username or password.',
    );
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.getByLabelText('Password')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('offers sign-up only while the server accepts it', () => {
    signUpAvailable.value = false;
    const { unmount } = renderAt('/', <LoginPage />);
    expect(
      screen.queryByRole('link', { name: 'Sign up' }),
    ).not.toBeInTheDocument();
    unmount();

    signUpAvailable.value = true;
    renderAt('/', <LoginPage />);
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute(
      'href',
      '/register',
    );
  });

  it('hides password recovery when it is not available', () => {
    resetCapability.data = { passwordResetAvailable: false };
    renderAt('/', <LoginPage />);
    expect(
      screen.queryByRole('link', { name: 'Forgot password?' }),
    ).not.toBeInTheDocument();
    resetCapability.data = { passwordResetAvailable: true };
  });

  it('shows the administrator contact message on direct access while recovery is disabled', () => {
    resetCapability.data = { passwordResetAvailable: false };
    renderAt('/forgot-password', <ForgotPasswordPage />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Self-service password reset is not enabled',
    );
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    resetCapability.data = { passwordResetAvailable: true };
  });

  it('shows loading, retries a failed capability request, and restores the form', () => {
    resetCapability.data = undefined;
    resetCapability.isPending = true;
    resetCapability.isError = false;
    const { rerender } = renderAt('/forgot-password', <ForgotPasswordPage />);
    expect(screen.getByLabelText('Loading')).toBeVisible();

    resetCapability.isPending = false;
    resetCapability.isError = true;
    rerender(
      <TestI18nProvider runtime={runtime}>
        <MemoryRouter initialEntries={['/forgot-password']}>
          <Routes>
            <Route element={<ForgotPasswordPage />} path='/forgot-password' />
          </Routes>
        </MemoryRouter>
      </TestI18nProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(resetCapability.refetch).toHaveBeenCalled();

    resetCapability.data = { passwordResetAvailable: true };
    resetCapability.isPending = false;
    resetCapability.isError = false;
    passwordResetRequest.submit.mockClear();
    rerender(
      <TestI18nProvider runtime={runtime}>
        <MemoryRouter initialEntries={['/forgot-password']}>
          <Routes>
            <Route element={<ForgotPasswordPage />} path='/forgot-password' />
          </Routes>
        </MemoryRouter>
      </TestI18nProvider>,
    );
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'person@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(passwordResetRequest.submit).toHaveBeenCalledWith({
      email: 'person@example.com',
    });
  });

  it('sends a visitor back to sign-in while sign-up is off', () => {
    signUpAvailable.value = false;
    renderAt('/register', <RegisterPage />);
    expect(screen.getByText('Login route')).toBeVisible();
    signUpAvailable.value = true;
  });
});
