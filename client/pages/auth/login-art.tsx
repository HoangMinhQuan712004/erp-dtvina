import { useTranslation } from '@nocobase/i18n/client';
import { Boxes, Calculator, Inbox, type LucideIcon } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';

import { useBrand } from '#lib/brand-theme';

// Each picture is its own lazy chunk, read as text and drawn inline: the one accent colour in it is `currentColor`, so
// it takes the theme's `--primary` (a customer's colour) and the rest stays neutral grey, skin and black. An `<img>`
// cannot see CSS variables, which is why these are not image files. unDraw License; see
// storage/ui-workflow/vong-3/dang-nhap/v3/tai-nguyen.md.
interface Slide {
  readonly id: 'approve' | 'finance' | 'logistics';
  readonly load: () => Promise<{ default: string }>;
  readonly icon: LucideIcon;
  readonly width: number;
  readonly height: number;
}

const SLIDES: readonly Slide[] = [
  {
    id: 'approve',
    load: () => import('./art/undraw-approve.svg?raw'),
    icon: Inbox,
    width: 602,
    height: 651,
  },
  {
    id: 'finance',
    load: () => import('./art/undraw-finance.svg?raw'),
    icon: Calculator,
    width: 880,
    height: 665,
  },
  {
    id: 'logistics',
    load: () => import('./art/undraw-logistics.svg?raw'),
    icon: Boxes,
    width: 800,
    height: 406,
  },
];

/**
 * The slides an installation shows: the one about the books only when it has Kế toán (`books`), and the words of the others that
 * would name vouchers of the books are their plain version otherwise (the sign-in page is shown before the sign-in, so the only
 * thing it can know of the edition is the public `books` flag of `/public/brand`).
 */
const slidesFor = (books: boolean): readonly Slide[] =>
  books ? SLIDES : SLIDES.filter((slide) => slide.id !== 'finance');

/** One picture. The box has a fixed height in CSS, so the markup arriving moves nothing (CLS 0). */
function Picture({ slide }: { readonly slide: Slide }): ReactElement {
  const [markup, setMarkup] = useState<string | undefined>();
  useEffect(() => {
    let live = true;
    slide
      .load()
      .then((module) => live && setMarkup(module.default))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [slide]);
  return (
    <div
      aria-hidden='true'
      className='login-art-svg'
      dangerouslySetInnerHTML={markup ? { __html: markup } : undefined}
    />
  );
}

const TURN_MS = 6500;

function useMatch(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', notify);
      return () => media.removeEventListener('change', notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Runs `task` when the browser is idle, or after a short delay where it has no idle callback (Safari). */
function whenIdle(task: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const handle = window.requestIdleCallback(task, { timeout: 4000 });
    return () => window.cancelIdleCallback(handle);
  }
  const timer = window.setTimeout(task, 1500);
  return () => window.clearTimeout(timer);
}

export interface LoginArtProps {
  /** True while the person types or the form shows a problem: the pictures hold still. */
  readonly paused: boolean;
}

/**
 * The picture panel beside the sign-in form (owner, 2026-12-12): three unDraw pictures that turn over every few
 * seconds, each with one line about what the application does.
 *
 * Cost, in order of what the owner asked for: the first picture loads with the page; the other two are mounted when
 * the browser is idle and only on a screen wide enough to show the panel (below 600px a one-picture strip stays and
 * the others are never requested); nothing turns while the tab is hidden, the person types, the pointer rests on the
 * panel or they asked for less motion; the only animated properties are `opacity` and `transform`.
 */
export function LoginArt({ paused }: LoginArtProps): ReactElement {
  const { t } = useTranslation();
  const { books } = useBrand();
  const slides = useMemo(() => slidesFor(books), [books]);
  // Words of a slide: the plain version when the installation has no books and the slide has one.
  const word = (slide: Slide, field: 'tag' | 'title' | 'body'): string => {
    const base = `loginPage.slides.${slide.id}.${field}`;
    // Only these have a plain version (the locale files): a key that is not there would be a missing translation.
    const plain =
      (slide.id === 'approve' && field === 'body') ||
      slide.id === 'logistics';
    return books || !plain ? t(base) : t(`${base}Plain`);
  };
  const wide = useMatch('(min-width: 600px)');
  const still = useMatch('(prefers-reduced-motion: reduce)');
  const [index, setIndex] = useState(0);
  const [idle, setIdle] = useState(false);
  const [hover, setHover] = useState(false);
  const [hidden, setHidden] = useState(() => document.hidden);

  useEffect(() => whenIdle(() => setIdle(true)), []);
  useEffect(() => {
    const onChange = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  const loaded = wide && idle ? slides.length : 1;
  const turning = wide && idle && !still && !paused && !hover && !hidden;
  useEffect(() => {
    if (!turning) return undefined;
    const timer = window.setInterval(
      () => setIndex((value) => (value + 1) % slides.length),
      TURN_MS,
    );
    return () => window.clearInterval(timer);
  }, [turning, index, slides.length]);

  const current = wide ? index : 0;

  return (
    <aside
      aria-label={t('loginPage.artLabel')}
      className='login-art'
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div className='login-art-slides'>
        {slides.slice(0, loaded).map((slide, position) => {
          const Icon = slide.icon;
          const on = position === current;
          const tag = word(slide, 'tag');
          return (
            <figure
              aria-hidden={on ? undefined : true}
              aria-label={t('loginPage.slideOf', {
                n: position + 1,
                total: slides.length,
              })}
              aria-roledescription='slide'
              className='login-art-slide'
              data-on={on ? '' : undefined}
              key={slide.id}
              role='group'
            >
              <div className='login-art-pic'>
                <Picture slide={slide} />
              </div>
              <figcaption className='login-art-text'>
                <span className='login-art-tag'>
                  <Icon aria-hidden='true' />
                  {tag}
                </span>
                <strong>{word(slide, 'title')}</strong>
                <span>{word(slide, 'body')}</span>
              </figcaption>
            </figure>
          );
        })}
      </div>
      {wide ? (
        <div
          aria-label={t('loginPage.dotsLabel')}
          className='login-art-dots'
          role='group'
        >
          {slides.slice(0, loaded > 1 ? loaded : 0).map((slide, position) => (
            <button
              aria-current={position === current ? 'true' : undefined}
              aria-label={t('loginPage.dotLabel', {
                tag: word(slide, 'tag'),
              })}
              data-on={position === current ? '' : undefined}
              key={slide.id}
              onClick={() => setIndex(position)}
              type='button'
            />
          ))}
        </div>
      ) : null}
    </aside>
  );
}
