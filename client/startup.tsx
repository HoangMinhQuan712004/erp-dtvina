import type { ReactElement } from 'react';

import { Button } from '#components/ui/button';

export interface AppStartupErrorProps {
  error: unknown;
}

// This screen shows when the application could not start, so the translation runtime is not there: the three words
// are chosen by the browser's language (Vietnamese first, as the application's default), not through `t()`.
const WORDS = {
  vi: {
    title: 'Không khởi động được ứng dụng',
    unknown: 'Lỗi khởi động không rõ.',
    retry: 'Thử lại',
  },
  zh: {
    title: '无法启动应用',
    unknown: '未知的启动错误。',
    retry: '重试',
  },
  en: {
    title: 'Unable to start application',
    unknown: 'Unknown startup error.',
    retry: 'Retry',
  },
} as const;

function startupWords(): (typeof WORDS)[keyof typeof WORDS] {
  const language =
    typeof navigator === 'undefined' ? 'vi' : navigator.language.toLowerCase();
  if (language.startsWith('zh')) return WORDS.zh;
  if (language.startsWith('en')) return WORDS.en;
  return WORDS.vi;
}

export function AppStartupError({ error }: AppStartupErrorProps): ReactElement {
  const words = startupWords();
  const message = error instanceof Error ? error.message : words.unknown;

  return (
    <main className='grid min-h-svh place-items-center px-6'>
      <section className='w-full max-w-lg space-y-4 text-center'>
        <h1 className='text-xl font-semibold'>{words.title}</h1>
        <p className='text-sm text-muted-foreground'>{message}</p>
        <Button onClick={() => window.location.reload()}>{words.retry}</Button>
      </section>
    </main>
  );
}
