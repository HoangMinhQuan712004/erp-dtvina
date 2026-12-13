import { useEffect, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { useMediaQuery } from '#components/list-detail/layout';

/**
 * The picture of the greeting strip. Each is its own chunk, read as text and drawn inline so that its one accent colour,
 * `currentColor`, follows `--primary` (an `<img>` cannot see the theme). unDraw License; the files are the sign-in page's
 * (`../auth/art/`, `storage/ui-workflow/vong-3/dang-nhap/v3/tai-nguyen.md`). Under 768px there is no picture and nothing is
 * loaded for it (ghi-chu.md, "Ở 390 không có hình minh hoạ").
 */
export type ArtName = 'approve' | 'finance' | 'logistics';

const LOADERS: Record<ArtName, () => Promise<{ default: string }>> = {
  approve: () => import('../auth/art/undraw-approve.svg?raw'),
  finance: () => import('../auth/art/undraw-finance.svg?raw'),
  logistics: () => import('../auth/art/undraw-logistics.svg?raw'),
};

export function HeroArt({
  name,
  className,
}: {
  readonly name: ArtName;
  readonly className?: string;
}): ReactElement | null {
  const wide = useMediaQuery('(min-width: 768px)');
  const [markup, setMarkup] = useState<string | undefined>();
  useEffect(() => {
    if (!wide) return;
    let live = true;
    LOADERS[name]()
      .then((module) => live && setMarkup(module.default))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [wide, name]);
  if (!wide) return null;
  return (
    <div
      aria-hidden='true'
      data-slot='home-art'
      // The box has its own size, so the picture arriving moves nothing.
      className={cn(
        // The soft white ellipse behind the picture is in the sketch (`p2/4-hang-ngay-1440.png`).
        'pointer-events-none absolute inset-y-3 right-4 w-56 text-primary before:absolute before:inset-x-0 before:inset-y-2 before:rounded-[50%] before:bg-card lg:w-72 [&_svg]:relative [&_svg]:size-full',
        className,
      )}
      dangerouslySetInnerHTML={markup ? { __html: markup } : undefined}
    />
  );
}
