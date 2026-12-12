import { useTranslation } from '@nocobase/i18n/client';
import { Eye, PencilLine, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Fragment, memo, type ComponentType, type ReactElement } from 'react';

import { EMPTY_ACCESS } from '../model.js';
import {
  levelOf,
  type Draft,
  type Level,
  type MatrixModule,
  type MatrixSection,
} from './modules.js';

/** The levels a person reads, strongest first; each has its own icon and tone (docs/design/soat-phien-truoc-lam.md, Vai trò). */
const ROWS: readonly {
  readonly level: Exclude<Level, 'none'>;
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly tone: string;
}[] = [
  {
    level: 'full',
    icon: ShieldCheck,
    tone: 'bg-tone-green-surface text-tone-green-foreground',
  },
  {
    level: 'risk',
    icon: ShieldAlert,
    tone: 'bg-tone-orange-surface text-tone-orange-foreground',
  },
  {
    level: 'entry',
    icon: PencilLine,
    tone: 'bg-tone-blue-surface text-tone-blue-foreground',
  },
  {
    level: 'view',
    icon: Eye,
    tone: 'bg-tone-slate-surface text-tone-slate-foreground',
  },
];

/**
 * What a person with this role can do, in words: one line per subsystem, and in it a line per level naming the modules
 * ("Toàn quyền: Nhật ký, Đánh số chứng từ"). The grid of cells is the way to change it; this is the way to read it, so the
 * marks of the grid need no legend here.
 */
export const RoleCan = memo(function RoleCan({
  sections,
  draft,
  onOpen,
  selected,
}: {
  readonly sections: readonly MatrixSection[];
  readonly draft: Draft;
  /** A module's name opens its drawer (actions, scope), where the per-module cards used to be. */
  readonly onOpen?: (key: string) => void;
  readonly selected?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const lines = sections
    .map((section) => {
      const byLevel = new Map<Level, MatrixModule[]>();
      for (const module of section.modules) {
        const level = levelOf(module, draft[module.key] ?? EMPTY_ACCESS);
        if (level === 'none') continue;
        byLevel.set(level, [...(byLevel.get(level) ?? []), module]);
      }
      return { section, byLevel };
    })
    .filter((line) => line.byLevel.size);
  if (!lines.length)
    return (
      <p
        data-slot='role-summary'
        className='rounded-lg border border-dashed p-4 text-13 text-muted-foreground'
      >
        {t('soatLam.roles.empty')}
      </p>
    );
  return (
    <section
      aria-label={t('soatLam.roles.summaryTitle')}
      data-slot='role-summary'
      className='flex flex-col gap-3 rounded-lg border bg-card p-4'
    >
      <h2 className='text-14 font-semibold'>
        {t('soatLam.roles.summaryTitle')}
      </h2>
      <dl className='flex flex-col gap-3'>
        {lines.map(({ section, byLevel }) => (
          <div
            key={section.key}
            className='grid gap-x-4 gap-y-1 @[640px]:grid-cols-[10rem_minmax(0,1fr)]'
          >
            <dt className='text-13 font-medium'>{section.title}</dt>
            <dd className='flex min-w-0 flex-col gap-1'>
              {ROWS.filter((row) => byLevel.has(row.level)).map((row) => (
                <p
                  key={row.level}
                  className='flex min-w-0 items-start gap-2 text-13'
                >
                  <span
                    className={`mt-px inline-flex h-5 shrink-0 items-center gap-1 rounded-sm px-1.5 text-12 font-medium ${row.tone}`}
                  >
                    <row.icon aria-hidden className='size-3' />
                    {t(`soatLam.roles.level.${row.level}`)}
                  </span>
                  <span className='min-w-0 break-words'>
                    {byLevel.get(row.level)!.map((module, index) => (
                      <Fragment key={module.key}>
                        {index ? ', ' : null}
                        {onOpen ? (
                          <button
                            type='button'
                            aria-pressed={selected === module.key}
                            className='rounded-sm text-left underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring aria-pressed:font-medium pointer-coarse:min-h-8'
                            onClick={() => onOpen(module.key)}
                          >
                            {module.title}
                          </button>
                        ) : (
                          module.title
                        )}
                      </Fragment>
                    ))}
                  </span>
                </p>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
});
