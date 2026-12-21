// The sign-in page (owner, 2026-12-12): the remembered person, Caps Lock, the rate-limit scene, the Google button that
// shows only when configured, the picture panel that never turns when it should not, and the locale copy.
import {
  TestI18nProvider,
  createTestI18nRuntime,
} from '@nocobase/i18n/testing';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.ts';
import viVN from '../../client/locales/vi-VN.ts';
import zhCN from '../../client/locales/zh-CN.ts';
import { LoginArt } from '../../client/pages/auth/login-art.tsx';
import LoginPage from '../../client/pages/auth/login.tsx';
import { initialsOf } from '../../client/pages/auth/remembered-user.ts';

const auth = vi.hoisted(() => ({
  username: vi.fn(),
  email: vi.fn(),
  social: vi.fn(),
  refresh: vi.fn(async () => undefined),
}));

vi.mock('../../client/pages/home/index.js', () => ({ default: () => null }));
vi.mock('@nocobase/app-plugin-authentication/client/actions', () => ({
  useAuthenticationErrorResolver: () => (error: unknown) => ({
    message: (error as { message?: string }).message ?? 'Something went wrong.',
  }),
}));
const locale = vi.hoisted(() => ({ change: vi.fn() }));
// What the sign-in page knows of the edition before signing in (`/public/brand` `books`): the tests below run with the books.
const brand = vi.hoisted(() => ({ books: true }));
vi.mock('../../client/lib/brand-theme.ts', async (original) => ({
  ...(await original<object>()),
  useBrand: () => ({
    companyName: '',
    hasLogo: false,
    version: '',
    wide: false,
    books: brand.books,
  }),
}));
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
  useLocaleChange: () => locale.change,
}));
vi.mock('@nocobase/app-plugin-authentication/client', () => ({
  useAuthentication: () => ({
    client: {
      signIn: {
        username: auth.username,
        email: auth.email,
        social: auth.social,
      },
    },
    refresh: auth.refresh,
  }),
  useSignUpAvailable: () => false,
  usePasswordResetCapability: () => ({
    data: { passwordResetAvailable: true },
  }),
}));

const runtime = await createTestI18nRuntime({
  application: { namespace: 'app', resources: enUS },
});

const KEY = 'erp2.login.identifier';

function page(providers?: readonly string[]) {
  return render(
    <TestI18nProvider runtime={runtime}>
      <MemoryRouter>
        <LoginPage {...(providers ? { providers } : {})} />
      </MemoryRouter>
    </TestI18nProvider>,
  );
}

/** jsdom has no `matchMedia`: answer each query from a table. */
function stubMedia(matches: Record<string, boolean>): void {
  window.matchMedia = ((query: string) => ({
    matches: matches[query] ?? false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  window.localStorage.clear();
  auth.username.mockReset();
  auth.email.mockReset();
  auth.refresh.mockClear();
  stubMedia({ '(min-width: 600px)': true });
});
afterEach(() => vi.useRealTimers());

describe('the remembered person', () => {
  it('asks only for the password and offers "Not you?"', () => {
    window.localStorage.setItem(KEY, 'thong.le');
    page();
    expect(screen.getByText('Welcome back')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'thong.le' })).toBeVisible();
    expect(screen.queryByLabelText('Username or email')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Use another account' }),
    );
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(screen.getByLabelText('Username or email')).toBeVisible();
  });

  it('signs in as the remembered name and keeps no token', async () => {
    window.localStorage.setItem(KEY, 'thong.le');
    auth.username.mockResolvedValue({ user: { name: 'Lê Văn Thông' } });
    page();
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'secret-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Get to work/ }));
    await waitFor(() =>
      expect(auth.username).toHaveBeenCalledWith(
        { username: 'thong.le', password: 'secret-1', rememberMe: true },
        expect.anything(),
      ),
    );
    expect(await screen.findByText('Hello Lê Văn Thông')).toBeVisible();
    await waitFor(() => expect(auth.refresh).toHaveBeenCalled());
    expect(JSON.stringify({ ...window.localStorage })).not.toContain(
      'secret-1',
    );
  });

  it('draws two letters for the avatar', () => {
    expect(initialsOf('thong.le')).toBe('TL');
    expect(initialsOf('an')).toBe('AN');
    expect(initialsOf('thong.le@congty.vn')).toBe('TL');
  });
});

describe('keep me signed in', () => {
  it('is ticked at first and sends rememberMe false when it is cleared', async () => {
    page();
    const box = screen.getByRole('checkbox', {
      name: 'Keep me signed in for 30 days',
    });
    expect(box).toBeChecked();
    fireEvent.click(box);
    fireEvent.change(screen.getByLabelText('Username or email'), {
      target: { value: 'thong.le' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'secret-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign in/ }));
    await waitFor(() =>
      expect(auth.username).toHaveBeenCalledWith(
        { username: 'thong.le', password: 'secret-1', rememberMe: false },
        expect.anything(),
      ),
    );
  });
});

describe('Caps Lock', () => {
  it('warns while it is on and not after the field loses focus', () => {
    page();
    const password = screen.getByLabelText('Password');
    fireEvent.keyDown(password, { key: 'a', modifierCapsLock: true });
    expect(screen.getByRole('status')).toHaveTextContent('Caps Lock is on');
    fireEvent.blur(password);
    expect(screen.queryByText('Caps Lock is on')).toBeNull();
  });
});

describe('rate limit', () => {
  it('says how long to wait when the server does, and never says the account is locked', async () => {
    auth.username.mockImplementation(
      async (
        _body: unknown,
        options: { onError: (c: { response: Response }) => void },
      ) => {
        options.onError({
          response: new Response(null, {
            status: 429,
            headers: { 'Retry-After': '90' },
          }),
        });
        throw { message: 'Too many requests' };
      },
    );
    page();
    fireEvent.change(screen.getByLabelText('Username or email'), {
      target: { value: 'alice' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'x' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign in/ }));
    expect(
      await screen.findByRole('heading', { name: 'Too many attempts' }),
    ).toBeVisible();
    expect(screen.getByText(/Try again in 1:3\d\./)).toBeVisible();
    expect(screen.queryByText(/lock/i)).toBeNull();
    // A refused attempt is not a sign-in: nothing is remembered.
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it('still shows the scene when the server gives no wait time', async () => {
    auth.username.mockImplementation(
      async (
        _body: unknown,
        options: { onError: (c: { response: Response }) => void },
      ) => {
        options.onError({ response: new Response(null, { status: 429 }) });
        throw { message: 'Too many requests' };
      },
    );
    page();
    fireEvent.change(screen.getByLabelText('Username or email'), {
      target: { value: 'alice' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'x' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign in/ }));
    expect(await screen.findByText(/Wait a few minutes/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByLabelText('Username or email')).toBeVisible();
  });
});

describe('the form details', () => {
  it('shows the forgot link, a hint in each box and the language choice', () => {
    page();
    expect(
      screen.getByRole('link', { name: 'Forgot password?' }),
    ).toBeVisible();
    expect(screen.getByLabelText('Username or email')).toHaveAttribute(
      'placeholder',
      'Enter your login name or email',
    );
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'vi-VN' },
    });
    expect(locale.change).toHaveBeenCalledWith('vi-VN');
  });
});

describe('the pictures while the form is open', () => {
  const turned = () =>
    [...document.querySelectorAll('.login-art-slide')].findIndex((el) =>
      el.hasAttribute('data-on'),
    );

  it('turn although the name box has the cursor, and hold still after a key press', () => {
    vi.useFakeTimers();
    page();
    // The name box took focus when the page opened: that alone is not typing.
    expect(document.activeElement).toBe(
      screen.getByLabelText('Username or email'),
    );
    act(() => vi.advanceTimersByTime(1600));
    act(() => vi.advanceTimersByTime(6500));
    expect(turned()).toBe(1);

    fireEvent.keyDown(screen.getByLabelText('Username or email'), { key: 'a' });
    act(() => vi.advanceTimersByTime(3900));
    expect(turned()).toBe(1);
    // Four seconds after the last key the hold ends and the timer starts again.
    act(() => vi.advanceTimersByTime(200));
    act(() => vi.advanceTimersByTime(6500));
    expect(turned()).toBe(2);
  });

  it('hold still while the password box has text', () => {
    vi.useFakeTimers();
    page();
    act(() => vi.advanceTimersByTime(1600));
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'x' },
    });
    act(() => vi.advanceTimersByTime(30000));
    expect(turned()).toBe(0);
  });
});

describe('Google', () => {
  it('is hidden until a provider is configured', () => {
    const { unmount } = page();
    expect(screen.queryByRole('button', { name: /Google/ })).toBeNull();
    unmount();
    page(['google']);
    fireEvent.click(
      screen.getByRole('button', { name: 'Sign in with Google' }),
    );
    expect(auth.social).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'google' }),
    );
  });
});

describe('the picture panel', () => {
  const turned = () =>
    [...document.querySelectorAll('.login-art-slide')].findIndex((el) =>
      el.hasAttribute('data-on'),
    );

  function mountArt(paused = false) {
    return render(
      <TestI18nProvider runtime={runtime}>
        <LoginArt paused={paused} />
      </TestI18nProvider>,
    );
  }

  it('loads one picture first, the others when idle, and turns over time', () => {
    vi.useFakeTimers();
    mountArt();
    expect(
      document.querySelectorAll('.login-art-slide .login-art-svg'),
    ).toHaveLength(1);
    act(() => vi.advanceTimersByTime(1600));
    expect(
      document.querySelectorAll('.login-art-slide .login-art-svg'),
    ).toHaveLength(3);
    expect(turned()).toBe(0);
    act(() => vi.advanceTimersByTime(6500));
    expect(turned()).toBe(1);
  });

  // Chạy thử qt-mold mục 5: with Kế toán outside the edition the panel must not talk of the books.
  it('without the books shows two slides in plain words (no accounting, no payment vouchers) in every language', () => {
    brand.books = false;
    try {
      vi.useFakeTimers();
      mountArt();
      act(() => vi.advanceTimersByTime(1600));
      expect(document.querySelectorAll('.login-art-slide')).toHaveLength(2);
      expect(document.querySelectorAll('.login-art-dots button')).toHaveLength(
        2,
      );
      const words = /accounting|ledger|invoice|kế toán|sổ sách|phiếu chi|hoá đơn|会计|账簿|发票|付款单/iu;
      for (const copy of [enUS, viVN, zhCN]) {
        for (const slide of [copy.loginPage.slides.approve, copy.loginPage.slides.logistics]) {
          const plain = slide as Record<string, string>;
          for (const field of ['tag', 'title', 'body'])
            expect(plain[`${field}Plain`] ?? plain[field]).not.toMatch(words);
        }
      }
      expect(
        [...document.querySelectorAll('.login-art-slide')]
          .map((el) => el.textContent)
          .join(' '),
      ).not.toMatch(words);
    } finally {
      brand.books = true;
    }
  });

  it('runs no timer when the person asked for less motion', () => {
    stubMedia({
      '(min-width: 600px)': true,
      '(prefers-reduced-motion: reduce)': true,
    });
    vi.useFakeTimers();
    const interval = vi.spyOn(window, 'setInterval');
    mountArt();
    act(() => vi.advanceTimersByTime(30000));
    expect(turned()).toBe(0);
    expect(interval).not.toHaveBeenCalled();
  });

  it('holds still while the person types', () => {
    vi.useFakeTimers();
    const interval = vi.spyOn(window, 'setInterval');
    mountArt(true);
    act(() => vi.advanceTimersByTime(30000));
    expect(turned()).toBe(0);
    expect(interval).not.toHaveBeenCalled();
  });

  it('stops the timer while the tab is hidden', () => {
    vi.useFakeTimers();
    mountArt();
    act(() => vi.advanceTimersByTime(1600));
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: true,
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    act(() => vi.advanceTimersByTime(30000));
    expect(turned()).toBe(0);
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: false,
    });
  });

  it('on a phone loads one picture and never the others', () => {
    stubMedia({ '(min-width: 600px)': false });
    vi.useFakeTimers();
    mountArt();
    act(() => vi.advanceTimersByTime(10000));
    expect(
      document.querySelectorAll('.login-art-slide .login-art-svg'),
    ).toHaveLength(1);
    expect(document.querySelector('.login-art-dots button')).toBeNull();
  });
});

describe('colour', () => {
  const read = (file: string) =>
    readFileSync(path.join(import.meta.dirname, '../..', file), 'utf8');
  const hex = /#[0-9a-fA-F]{3,8}\b/g;

  it('has no blue anywhere on the page: the one accent is --primary', () => {
    // Self-check for a new customer colour: set --primary to purple, orange or red in the browser; nothing on the
    // page may stay blue. These scans are the same check on the sources.
    const css = read('client/pages/auth/login-page.css');
    const found = (css.match(hex) ?? []).map((c) => c.toLowerCase());
    // Neutrals only: white, black, the greys the picture panel needs.
    expect(
      found.filter(
        (c) =>
          !['#fff', '#ffffff', '#000000', '#18181b', '#52525b'].includes(c),
      ),
    ).toEqual([]);
    for (const file of [
      'art/undraw-approve.svg',
      'art/undraw-finance.svg',
      'art/undraw-logistics.svg',
    ]) {
      const svg = read(`client/pages/auth/${file}`);
      expect(svg).toContain('currentColor');
      expect(svg).not.toMatch(/#1d4ed8|#6c63ff/i);
    }
    expect(read('client/pages/auth/login-art.tsx')).not.toMatch(hex);
    expect(read('client/pages/auth/brand-mark.tsx')).not.toMatch(
      /#(?!fff\b)[0-9a-f]{3,8}\b/i,
    );
  });

  it('draws the pictures inline with the main colour', () => {
    page();
    expect(read('client/pages/auth/login-page.css')).toMatch(
      /\.login-art-svg \{[^}]*color: var\(--primary\)/,
    );
  });
});

describe('the copy', () => {
  const copy = { en: enUS, vi: viVN, zh: zhCN };
  const strings = (value: unknown): string[] =>
    typeof value === 'string'
      ? [value]
      : value && typeof value === 'object'
        ? Object.values(value).flatMap(strings)
        : [];

  it('has no "·" separators in any language', () => {
    for (const [name, resource] of Object.entries(copy)) {
      const joined = strings((resource as Record<string, unknown>).loginPage);
      expect({ name, enough: joined.length > 20 }).toEqual({
        name,
        enough: true,
      });
      expect({
        name,
        dotted: joined.filter((text) => text.includes('·')),
      }).toEqual({ name, dotted: [] });
    }
  });
});
