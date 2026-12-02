// The language is written to the session once per language and session, not once per caller (the users plugin asked
// twice on every page load). docs/design/perf-client.md, section 11.
import { describe, expect, it, vi } from 'vitest';

import { skipRepeatedLocaleWrite } from '../../client/service-provider.js';

const setup = () => {
  const request = vi.fn((options: { path: string }) =>
    Promise.resolve({ data: { path: options.path } }),
  );
  const api = { request: request as unknown };
  skipRepeatedLocaleWrite(api);
  const call = api.request as (o: unknown) => Promise<unknown>;
  const put = (locale: string) =>
    call({ path: 'i18n/locale', method: 'PUT', json: { locale } });
  return { request, call, put };
};

describe('skipRepeatedLocaleWrite', () => {
  it('sends the same language once and answers the repeat with the first answer', async () => {
    const { request, put } = setup();
    const first = await put('vi-VN');
    const second = await put('vi-VN');
    expect(request).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
  });

  it('writes again when the language changes', async () => {
    const { request, put } = setup();
    await put('vi-VN');
    await put('en-US');
    await put('en-US');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('writes again after a sign-in or sign-out (another session)', async () => {
    const { request, call, put } = setup();
    await put('vi-VN');
    await call({ path: 'auth/sign-out', method: 'POST' });
    await put('vi-VN');
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('does not remember a failed write', async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ data: {} });
    const api = { request: request as unknown };
    skipRepeatedLocaleWrite(api);
    const call = api.request as (o: unknown) => Promise<unknown>;
    const options = {
      path: 'i18n/locale',
      method: 'PUT',
      json: { locale: 'vi-VN' },
    };
    await expect(call(options)).rejects.toThrow('offline');
    await call(options);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('leaves other requests alone', async () => {
    const { request, call } = setup();
    await call({ path: 'users/me/preferences' });
    await call({ path: 'users/me/preferences' });
    expect(request).toHaveBeenCalledTimes(2);
  });
});
