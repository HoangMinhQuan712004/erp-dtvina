import { renderWithApp } from '@nocobase/app-testing/client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Building2Icon, PlusIcon, UsersIcon } from 'lucide-react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { EmptyState } from '../../client/components/empty-state.js';
import { IconTile } from '../../client/components/icon-tile.js';
import { PageHeader } from '../../client/components/page-header.js';
import {
  AvatarStack,
  PersonAvatar,
} from '../../client/components/person-avatar.js';
import { initialsOf } from '../../client/components/person-initials.js';
import { StatTile } from '../../client/components/stat-tile.js';
import { ToneChip, ToneChipList } from '../../client/components/tone-chip.js';
import { IDENTITY_TONES, toneOf } from '../../client/components/tone.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';

const namespace = '@nocobase/identity-components-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({ default: enUS }),
    'vi-VN': async () => ({ default: viVN }),
  },
};
const app = { namespace, namespaces };

describe('initialsOf (visual-language.md, Vietnamese names)', () => {
  it('shows the last word at 24px and the first and last word from 32px', () => {
    expect(initialsOf('Nguyễn Văn An', 24)).toBe('A');
    expect(initialsOf('Nguyễn Văn An', 32)).toBe('NA');
    expect(initialsOf('Nguyễn Văn An', 48)).toBe('NA');
  });

  it('shows one letter for a one-word name at every size', () => {
    expect(initialsOf('An', 24)).toBe('A');
    expect(initialsOf('An', 32)).toBe('A');
    expect(initialsOf('张伟', 40)).toBe('张');
  });

  it('keeps Vietnamese letters and accents, composed or decomposed', () => {
    expect(initialsOf('Đặng Thị Ánh', 24)).toBe('Á');
    expect(initialsOf('Đặng Thị Ánh', 32)).toBe('ĐÁ');
    expect(initialsOf('đỗ ư', 32)).toBe('ĐƯ');
    // "Ánh" typed as A + combining acute accent.
    expect(initialsOf('Lê Ánh', 32)).toBe('LÁ');
    expect(initialsOf('Lê Ánh', 32)).toHaveLength(2);
  });

  it('ignores extra spaces and punctuation, and gives nothing for an empty name', () => {
    expect(initialsOf('  trần   bình  ', 32)).toBe('TB');
    expect(initialsOf('(Lê) Minh', 32)).toBe('LM');
    expect(initialsOf('   ', 32)).toBe('');
  });
});

describe('toneOf', () => {
  it('is stable, deterministic and never the neutral slate', () => {
    const ids = Array.from({ length: 200 }, (_, index) => `user-${index}`);
    const first = ids.map((id) => toneOf(id));
    expect(ids.map((id) => toneOf(id))).toEqual(first);
    for (const tone of first) expect(IDENTITY_TONES).toContain(tone);
    expect(first).not.toContain('slate');
    // Spread over the palette rather than piling on a few tones.
    expect(new Set(first).size).toBe(IDENTITY_TONES.length);
    expect(toneOf(42)).toBe(toneOf('42'));
  });

  it('keeps known ids on the same tone across releases', () => {
    // A change here recolours every person and unit in the application; only change the hash on purpose.
    expect(['1', 'admin', 'SALES', 'Nguyễn Văn An'].map(toneOf)).toEqual([
      'lime',
      'orange',
      'green',
      'green',
    ]);
  });
});

describe('IconTile and ToneChip', () => {
  it('draws a square tile in its tone, decorative unless labelled', () => {
    const { container } = render(
      <>
        <IconTile icon={UsersIcon} tone='teal' size={24} />
        <IconTile icon={UsersIcon} tone='violet' size={40} label='Roles' />
        <IconTile icon={UsersIcon} tone='amber' variant='strong' />
      </>,
    );
    const [soft, labelled, strong] = container.querySelectorAll(
      '[data-slot="icon-tile"]',
    );
    expect(soft).toHaveAttribute('aria-hidden', 'true');
    expect(soft).toHaveClass(
      'size-6',
      'rounded-sm',
      'bg-tone-teal-surface',
      'text-tone-teal-foreground',
    );
    expect(soft).not.toHaveClass('rounded-full');
    expect(screen.getByRole('img', { name: 'Roles' })).toBe(labelled);
    expect(labelled).toHaveClass('size-10', 'rounded-lg');
    expect(strong).toHaveClass('bg-tone-amber-foreground', 'text-card');
  });

  it('draws a chip with a small corner, never a pill', () => {
    render(
      <ToneChip tone='teal' icon={Building2Icon}>
        Sales
      </ToneChip>,
    );
    const chip = screen.getByText('Sales').parentElement!;
    expect(chip).toHaveAttribute('data-slot', 'tone-chip');
    expect(chip).toHaveClass(
      'rounded-[calc(var(--radius)*0.45)]',
      'bg-tone-teal-surface',
    );
    expect(chip).not.toHaveClass('rounded-full');
  });
});

describe('ToneChipList', () => {
  it('shows the first chip and "+N", which opens every chip from the keyboard', async () => {
    const user = userEvent.setup();
    await renderWithApp(
      <ToneChipList
        label='Units'
        items={[
          { key: 'sales', label: 'Sales', tone: 'teal' },
          { key: 'hr', label: 'People', tone: 'rose' },
          { key: 'it', label: 'IT', tone: 'blue' },
        ]}
      />,
      app,
    );
    const group = screen.getByRole('group', { name: 'Units' });
    expect(within(group).getByText('Sales')).toBeVisible();
    expect(within(group).queryByText('People')).not.toBeInTheDocument();
    const more = within(group).getByRole('button', { name: 'Show 2 more' });
    expect(more).toHaveTextContent('+2');
    more.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog');
    for (const name of ['Sales', 'People', 'IT'])
      expect(within(dialog).getByText(name)).toBeVisible();
  });

  it('shows no "+N" for a single chip', async () => {
    await renderWithApp(
      <ToneChipList
        label='Roles'
        items={[{ key: 'admin', label: 'Admin', tone: 'violet' }]}
      />,
      app,
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('PersonAvatar and AvatarStack', () => {
  it('shows initials on the tone hashed from the user id', async () => {
    await renderWithApp(
      <>
        <PersonAvatar id='u-7' name='Nguyễn Văn An' size={32} />
        <PersonAvatar id='u-7' name='Nguyễn Văn An' size={24} decorative />
      </>,
      app,
    );
    const avatar = screen.getByRole('img', { name: 'Nguyễn Văn An' });
    expect(avatar).toHaveTextContent('NA');
    expect(avatar).toHaveAttribute('data-tone', toneOf('u-7'));
    expect(avatar).toHaveClass('rounded-full', 'size-8');
    // The decorative one beside a written name is hidden from assistive technology.
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.getByText('A')).toBeInTheDocument();
  });

  it('names a person without a name and shows an icon instead of letters', async () => {
    await renderWithApp(<PersonAvatar id={3} name={null} />, app);
    expect(screen.getByRole('img', { name: 'Unnamed user' })).toBeVisible();
  });

  it('stacks four people and opens the rest from "+N"', async () => {
    const user = userEvent.setup();
    const people = [
      'An Lê',
      'Bình Trần',
      'Chi Phạm',
      'Dũng Võ',
      'Em Hồ',
      'Giang Đỗ',
    ].map((name, index) => ({ id: `p${index}`, name }));
    await renderWithApp(
      <AvatarStack people={people} label='Members of Sales'>
        6
      </AvatarStack>,
      app,
    );
    const group = screen.getByRole('group', { name: 'Members of Sales' });
    expect(within(group).getAllByRole('img')).toHaveLength(4);
    const more = within(group).getByRole('button', { name: 'Show 2 more' });
    await user.click(more);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Em Hồ')).toBeVisible();
    expect(within(dialog).getByText('Giang Đỗ')).toBeVisible();
    expect(within(dialog).queryByText('An Lê')).not.toBeInTheDocument();
  });

  it('shows no "+N" for four people or fewer', async () => {
    await renderWithApp(
      <AvatarStack
        label='Heads'
        people={[1, 2, 3, 4].map((id) => ({ id, name: `Người ${id}` }))}
      />,
      app,
    );
    expect(screen.getAllByRole('img')).toHaveLength(4);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

function FilterTile({ onChange }: { readonly onChange: (v: boolean) => void }) {
  const [pressed, setPressed] = useState(false);
  return (
    <StatTile
      icon={UsersIcon}
      tone='amber'
      label='Without a unit'
      value={1234}
      hint='3 new this week'
      pressed={pressed}
      onPressedChange={(next) => {
        setPressed(next);
        onChange(next);
      }}
    />
  );
}

describe('StatTile', () => {
  it('is a toggle button operated by the keyboard', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    await renderWithApp(<FilterTile onChange={onChange} />, app);
    const tile = screen.getByRole('button', { name: /Without a unit/u });
    expect(tile).toHaveAttribute('aria-pressed', 'false');
    expect(tile).toHaveTextContent('1,234');
    expect(tile).toHaveTextContent('3 new this week');
    await user.tab();
    expect(tile).toHaveFocus();
    await user.keyboard(' ');
    expect(tile).toHaveAttribute('aria-pressed', 'true');
    expect(tile).toHaveClass('aria-pressed:border-ring');
    await user.keyboard('{Enter}');
    expect(tile).toHaveAttribute('aria-pressed', 'false');
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it('is a plain figure without a filter', async () => {
    await renderWithApp(
      <StatTile icon={UsersIcon} tone='blue' label='Users' value={12} />,
      app,
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('12')).toBeVisible();
  });
});

describe('PageHeader identity additions', () => {
  it('shows the module tile, the stat strip and a primary action that collapses on a phone', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn();
    await renderWithApp(
      <PageHeader
        icon={UsersIcon}
        tone='blue'
        title='Users'
        description='128 people'
        primaryAction={{ label: 'New user', icon: PlusIcon, onClick: onCreate }}
        stats={
          <StatTile icon={UsersIcon} tone='blue' label='Total' value={128} />
        }
      />,
      app,
    );
    const heading = screen.getByRole('heading', { level: 1, name: 'Users' });
    const tile = heading.parentElement!.previousElementSibling!;
    expect(tile).toHaveAttribute('data-slot', 'icon-tile');
    expect(tile).toHaveClass('size-10', 'bg-tone-blue-surface');

    // Desktop: a labelled button, hidden below 640px.
    // jsdom applies no media queries, so both renderings are present; a browser shows exactly one per width.
    const [wide] = screen.getAllByRole('button', { name: 'New user' });
    expect(wide).toHaveAttribute('data-slot', 'page-primary-action');
    expect(wide).toHaveTextContent('New user');
    expect(wide).toHaveClass('max-sm:hidden');
    // Phone: a 44px icon button whose accessible name is the label, hidden from 640px.
    const compact = document.querySelector(
      '[data-slot="page-primary-action-compact"]',
    )!;
    expect(compact).toHaveAccessibleName('New user');
    expect(compact).toHaveClass('size-[2.75rem]', 'sm:hidden');
    expect(compact).toHaveTextContent('');
    await user.click(compact);
    await user.click(wide!);
    expect(onCreate).toHaveBeenCalledTimes(2);

    const strip = screen.getByRole('group', { name: 'Summary' });
    // Two columns below 56rem of the strip's own width, one row from there; never a clipped sideways strip.
    expect(strip).toHaveClass(
      'grid',
      'grid-cols-2',
      '@[56rem]:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]',
    );
    expect(strip.parentElement).toHaveClass('@container');
    expect(strip).not.toHaveClass('overflow-x-auto');
    expect(within(strip).getByText('128')).toBeVisible();
  });
});

describe('EmptyState', () => {
  it('shows the tile, the title, one sentence and the first action', async () => {
    await renderWithApp(
      <EmptyState
        icon={Building2Icon}
        tone='teal'
        title='No units yet'
        description='Add the first unit to start building the organisation.'
        action={<button type='button'>New unit</button>}
      />,
      app,
    );
    expect(screen.getByText('No units yet')).toBeVisible();
    expect(screen.getByRole('button', { name: 'New unit' })).toBeVisible();
    const tile = document.querySelector('[data-slot="icon-tile"]')!;
    expect(tile).toHaveClass('size-12', 'bg-tone-teal-surface');
  });

  it('says what is filtered and offers "Clear filters" in the filtered variant', async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();
    await renderWithApp(
      <EmptyState
        variant='filtered'
        icon={Building2Icon}
        tone='teal'
        description='No locked users in Sales.'
        onClearFilters={onClear}
      />,
      app,
    );
    expect(screen.getByText('Nothing matches these filters')).toBeVisible();
    expect(screen.getByText('No locked users in Sales.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it('reads "Xoá bộ lọc" in Vietnamese', async () => {
    await renderWithApp(
      <EmptyState
        variant='filtered'
        icon={Building2Icon}
        tone='teal'
        description='Không có người bị khoá trong Kinh doanh.'
        onClearFilters={() => {}}
      />,
      { ...app, locale: 'vi-VN' },
    );
    expect(screen.getByRole('button', { name: 'Xoá bộ lọc' })).toBeVisible();
    expect(screen.getByText('Không có kết quả khớp bộ lọc')).toBeVisible();
  });
});
