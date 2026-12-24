import { cssZoom } from '#lib/css-zoom';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ClipboardPaste,
  GitBranch,
  Sparkles,
  Split,
  UserCheck,
} from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';

import { cn } from '#lib/utils';

/**
 * The menu a "+" opens (docs/design/luong-duyet-dag.md, 5.3): Bước duyệt, Điều kiện, Song song and, when a step was
 * copied, "Dán bước". It is drawn at the button that opened it, above it when there is no room below, and closes on
 * Esc, a press outside it or a choice. "Tả bằng lời…" (đợt 2b, mock-v2 07) comes last behind a rule and is drawn only
 * when the page's AI door for building flows is open (`onDescribe` is given); there is no disabled copy of it.
 */
export type AddKind = 'step' | 'condition' | 'parallel' | 'paste';

export function AddMenu({
  anchor,
  canPaste,
  onPick,
  onDescribe,
  onClose,
}: {
  readonly anchor: HTMLElement;
  readonly canPaste: boolean;
  readonly onPick: (kind: AddKind) => void;
  readonly onDescribe?: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<{ left: number; top: number }>({
    left: 0,
    top: 0,
  });
  useLayoutEffect(() => {
    const rect = anchor.getBoundingClientRect();
    const own = box.current?.getBoundingClientRect();
    const width = own?.width ?? 200;
    const height = own?.height ?? 140;
    const below = rect.bottom + 4;
    const top =
      below + height > window.innerHeight - 8 ? rect.top - height - 4 : below;
    const left = Math.min(
      Math.max(8, rect.left + rect.width / 2 - width / 2),
      window.innerWidth - width - 8,
    );
    const zoom = cssZoom(box.current);
    setStyle({ left: left / zoom, top: Math.max(8, top) / zoom });
    box.current?.querySelector<HTMLElement>('button')?.focus();
  }, [anchor]);
  useEffect(() => {
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) onClose();
    };
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        anchor.focus();
      }
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', keys, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', keys, true);
    };
  }, [anchor, onClose]);
  const items: { kind: AddKind; icon: typeof UserCheck; label: string }[] = [
    { kind: 'step', icon: UserCheck, label: t('luongDuyet.add.step') },
    {
      kind: 'condition',
      icon: GitBranch,
      label: t('luongDuyet.add.condition'),
    },
    { kind: 'parallel', icon: Split, label: t('luongDuyet.add.parallel') },
    ...(canPaste
      ? [
          {
            kind: 'paste' as const,
            icon: ClipboardPaste,
            label: t('luongDuyet.add.paste'),
          },
        ]
      : []),
  ];
  return (
    <div
      ref={box}
      role='menu'
      aria-label={t('luongDuyet.add.title')}
      data-add-menu=''
      style={style}
      className='fixed z-50 grid min-w-48 gap-0.5 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md'
      onKeyDown={(event) => {
        const buttons = [
          ...(box.current?.querySelectorAll<HTMLElement>('button') ?? []),
        ];
        const at = buttons.indexOf(document.activeElement as HTMLElement);
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          buttons[(at + 1) % buttons.length]?.focus();
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          buttons[(at - 1 + buttons.length) % buttons.length]?.focus();
        }
      }}
    >
      {items.map((item) => (
        <button
          key={item.kind}
          type='button'
          role='menuitem'
          className={cn(
            'flex h-8 items-center gap-2 rounded-md px-2 text-left text-14 outline-none hover:bg-accent focus-visible:bg-accent pointer-coarse:h-11',
          )}
          onClick={() => onPick(item.kind)}
        >
          <item.icon
            aria-hidden='true'
            className='size-4 text-muted-foreground'
          />
          {item.label}
        </button>
      ))}
      {onDescribe ? (
        <>
          <div role='separator' className='my-0.5 h-px bg-border' />
          <button
            type='button'
            role='menuitem'
            data-add-describe=''
            className={cn(
              'flex h-8 items-center gap-2 rounded-md px-2 text-left text-14 outline-none hover:bg-accent focus-visible:bg-accent pointer-coarse:h-11',
            )}
            onClick={onDescribe}
          >
            <Sparkles
              aria-hidden='true'
              className='size-4 text-muted-foreground'
            />
            {t('luongDuyet.ai.menu')}
          </button>
        </>
      ) : null}
    </div>
  );
}
