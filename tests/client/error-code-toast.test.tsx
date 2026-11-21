import {
  TestI18nProvider,
  createTestI18nRuntime,
} from '@nocobase/i18n/testing';
import { act, render, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { SettingsError } from '../../client/pages/settings/shared.js';
import { createToastManager, Toaster } from '#components/ui/toast';
import { createToaster } from '#lib/toaster';
import { ApiClientError } from '@nocobase/app-client';
import viVN from '../../client/locales/vi-VN.js';

const runtime = await createTestI18nRuntime({
  locale: 'vi-VN',
  application: { namespace: '@nocobase/app-template-default', resources: viVN },
});
function I18n({ children }: { readonly children: ReactNode }): ReactElement {
  return <TestI18nProvider runtime={runtime}>{children}</TestI18nProvider>;
}

describe('error code', () => {
  it('an error toast for a failed request shows its code with a copy button', async () => {
    const manager = createToastManager();
    render(<Toaster toastManager={manager} />, { wrapper: I18n });
    act(() => {
      createToaster(manager).show({
        type: 'error',
        title: 'Không lưu được',
        description: 'Thử lại sau.',
        requestId: '01a1faa09565b691f8622233f5e5a08e',
      });
    });
    expect(
      await screen.findByText('Mã lỗi: 01a1faa09565b691f8622233f5e5a08e'),
    ).toBeInTheDocument();
    expect(screen.getByText('Thử lại sau.')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Sao chép mã lỗi' }),
    ).toBeInTheDocument();
  });

  it('a success toast never shows a code', async () => {
    const manager = createToastManager();
    render(<Toaster toastManager={manager} />, { wrapper: I18n });
    act(() => {
      createToaster(manager).show({
        type: 'success',
        title: 'Đã lưu',
        requestId: 'abc',
      });
    });
    expect(await screen.findByText('Đã lưu')).toBeInTheDocument();
    expect(screen.queryByTestId('error-code')).toBeNull();
  });

  it('the settings error message shows the code of the failed request', () => {
    const error = new ApiClientError('x', {
      status: 500,
      requestId: 'trace-1',
      method: 'GET',
      url: '/api/x',
    });
    render(<SettingsError error={error} />, { wrapper: I18n });
    expect(screen.getByTestId('error-code')).toHaveTextContent(
      'Mã lỗi: trace-1',
    );
  });
});
