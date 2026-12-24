import { cssZoom } from '#lib/css-zoom';
import {
  returnSteps,
  setReject,
  setRejectEverywhere,
  type FlowGraph,
  type ResubmitMode,
  type ReturnTarget,
  type StepNode,
} from '@erp2/approval-graph';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, ChevronLeft } from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { cx } from './cx.js';

import { stepNumbers } from './model.js';

/**
 * The menu of the line "Từ chối → …" on a step card (docs/design/luong-duyet-dag.md, 5.4; mock 26, 27): where a
 * rejection goes, what a resubmitted document does, and "Áp cách này cho mọi bước". "Một bước ở trên…" shows the
 * steps above in place of the menu. It is drawn at the line that opened it and closes on Esc, a press outside it or
 * a choice.
 */
export function RejectMenu({
  anchor,
  graph,
  node,
  name,
  edit,
  onClose,
}: {
  readonly anchor: HTMLElement;
  readonly graph: FlowGraph;
  readonly node: StepNode;
  /** The words that name this step ("Kế toán trưởng"). */
  readonly name: string;
  readonly edit: (graph: FlowGraph) => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<'main' | 'steps'>('main');
  const [style, setStyle] = useState({ left: 0, top: 0 });
  const above = useMemo(() => returnSteps(graph, node.id), [graph, node.id]);
  const numbers = useMemo(() => stepNumbers(graph), [graph]);
  const nameOf = (id: string): string => {
    const found = graph.nodes.find((item) => item.id === id);
    return found?.kind === 'step' && found.title
      ? found.title
      : t('luongDuyet.step.untitled', { n: numbers.get(id) ?? '' });
  };
  useLayoutEffect(() => {
    const rect = anchor.getBoundingClientRect();
    const own = box.current?.getBoundingClientRect();
    const width = own?.width ?? 260;
    const height = own?.height ?? 320;
    const below = rect.bottom + 4;
    const top =
      below + height > window.innerHeight - 8 ? rect.top - height - 4 : below;
    const zoom = cssZoom(box.current);
    setStyle({
      left:
        Math.min(Math.max(8, rect.left), window.innerWidth - width - 8) / zoom,
      top: Math.max(8, top) / zoom,
    });
    box.current?.querySelector<HTMLElement>('button')?.focus();
  }, [anchor, view]);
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

  const choose = (returnTo: ReturnTarget, returnStep?: string) => {
    edit(
      setReject(graph, node.id, {
        returnTo,
        ...(returnStep ? { returnStep } : {}),
        resubmit: node.resubmit,
      }),
    );
    onClose();
  };
  const resubmit = (mode: ResubmitMode) => {
    edit(
      setReject(graph, node.id, {
        returnTo: node.returnTo,
        ...(node.returnStep ? { returnStep: node.returnStep } : {}),
        resubmit: mode,
      }),
    );
    onClose();
  };
  const targets: { value: ReturnTarget; label: string }[] = [
    { value: 'submitter', label: t('luongDuyet.reject.submitter') },
    { value: 'previous', label: t('luongDuyet.reject.previous') },
    ...(above.length
      ? [{ value: 'step' as const, label: t('luongDuyet.reject.step') }]
      : []),
    { value: 'choose', label: t('luongDuyet.reject.choose') },
    { value: 'end', label: t('luongDuyet.reject.end') },
  ];
  return (
    <div
      ref={box}
      role='menu'
      data-reject-menu=''
      aria-label={t('luongDuyet.reject.label')}
      style={style}
      className='fixed z-50 grid w-72 gap-0.5 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md'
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
      {view === 'steps' ? (
        <>
          <Item onClick={() => setView('main')}>
            <ChevronLeft
              aria-hidden='true'
              className='size-4 text-muted-foreground'
            />
            {t('luongDuyet.reject.back')}
          </Item>
          {above.map((id) => (
            <Item
              key={id}
              checked={node.returnTo === 'step' && node.returnStep === id}
              onClick={() => choose('step', id)}
            >
              {nameOf(id)}
            </Item>
          ))}
        </>
      ) : (
        <>
          <Heading>{t('luongDuyet.reject.menuHead', { name })}</Heading>
          {targets.map((item) => (
            <Item
              key={item.value}
              checked={node.returnTo === item.value}
              onClick={() =>
                item.value === 'step' ? setView('steps') : choose(item.value)
              }
            >
              {item.label}
            </Item>
          ))}
          <Rule />
          <Heading>{t('luongDuyet.resubmit.label')}</Heading>
          <Item
            checked={node.resubmit === 'restart'}
            onClick={() => resubmit('restart')}
          >
            {t('luongDuyet.resubmit.restart')}
          </Item>
          <Item
            checked={node.resubmit === 'resume'}
            onClick={() => resubmit('resume')}
          >
            {t('luongDuyet.resubmit.resume')}
          </Item>
          <Rule />
          <Item
            onClick={() => {
              edit(
                setRejectEverywhere(graph, {
                  returnTo:
                    node.returnTo === 'step' ? 'previous' : node.returnTo,
                  resubmit: node.resubmit,
                }),
              );
              onClose();
            }}
          >
            {t('luongDuyet.reject.everywhere')}
          </Item>
        </>
      )}
    </div>
  );
}

function Heading({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <p className='px-2 pt-1.5 pb-0.5 text-12 font-medium text-muted-foreground'>
      {children}
    </p>
  );
}

function Rule(): ReactElement {
  return <hr className='my-1 border-border' />;
}

function Item({
  checked,
  onClick,
  children,
}: {
  readonly checked?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <button
      type='button'
      role='menuitem'
      className={cx(
        'flex h-8 items-center gap-2 rounded-md px-2 text-left text-14 outline-none hover:bg-accent focus-visible:bg-accent pointer-coarse:h-11',
        checked && 'bg-accent/60',
      )}
      onClick={onClick}
    >
      <span className='flex size-4 shrink-0 items-center justify-center'>
        {checked ? <Check aria-hidden='true' className='size-4' /> : null}
      </span>
      {children}
    </button>
  );
}
