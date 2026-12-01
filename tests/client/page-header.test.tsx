import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageHeader } from '../../client/components/page-header.js';

// jsdom has no layout: these cases lock the classes that decide the phone and tablet layout. The geometry itself (no
// squeezed title, nothing past the viewport at 390, 810 and 1080px) is checked in a browser with
// tests/playwright/responsive-check.mjs (.agents/rules/components.md, "Responsive check").
const titles = [
  'Equipment maintenance work orders and spare parts procurement approvals',
  '设备维修工单与备件采购审批的统一管理工作台',
];

describe('PageHeader on a phone and a tablet', () => {
  it.each(titles)(
    'keeps a long title readable beside several actions: %s',
    (title) => {
      render(
        <PageHeader
          title={title}
          description='Track every request from report to repair.'
          actions={
            <>
              <button type='button'>Preview</button>
              <button type='button'>New maintenance request</button>
            </>
          }
        />,
      );
      const heading = screen.getByRole('heading', { level: 1, name: title });
      // The whole title stays, wrapping between or inside long words rather than ending in an ellipsis.
      expect(heading).toHaveTextContent(title);
      expect(heading).toHaveClass('break-words');
      expect(heading).not.toHaveClass('truncate');
      // One grid: the title shares row 1 with the actions from 640px; on a phone the actions take row 3, under the
      // description, so neither is squeezed (owner review 2026-11-21).
      const header = screen.getByRole('banner');
      expect(header).toHaveClass('grid', 'grid-cols-[minmax(0,1fr)_auto]');
      // The title sits in a row of its own (beside the help button) inside the block that takes row 1.
      expect(heading.parentElement).toHaveClass('flex', 'items-center');
      expect(heading.parentElement?.parentElement).toHaveClass(
        'row-start-1',
        'min-w-0',
      );
      const description = screen.getByText(/Track every request/u);
      expect(description).toHaveClass('col-span-full', 'row-start-2');
      const actions = within(header).getByRole('button', {
        name: 'Preview',
      }).parentElement!;
      expect(actions).toHaveClass(
        'col-span-full',
        'row-start-3',
        'flex-wrap',
        'sm:row-start-1',
        'sm:col-[-2/-1]',
      );
      expect(actions).not.toHaveClass('max-sm:hidden');
      expect(
        within(actions)
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual(['Preview', 'New maintenance request']);
    },
  );

  it('renders no action area without actions', () => {
    render(<PageHeader title='Orders' />);
    const header = screen.getByRole('banner');
    expect(header.children).toHaveLength(1);
  });
});

describe('PageHeader keeps the phone first screen short', () => {
  it('shows the whole description at every width', () => {
    render(
      <PageHeader
        title='Repairs'
        description='Report broken equipment, follow each repair and confirm it is done. Drafts are kept on this device.'
      />,
    );
    const description = screen.getByText(/Report broken equipment/);
    // Shown in full at every width: no ellipsis in a header (owner review 2026-11-21).
    expect(description.className).not.toMatch(/line-clamp|truncate/u);
  });

  it('shows an eyebrow above the title only from 640px up', () => {
    render(<PageHeader title='Repairs' eyebrow='Maintenance workspace' />);
    const eyebrow = screen.getByText('Maintenance workspace');
    expect(eyebrow).toHaveClass('hidden', 'sm:flex');
    expect(
      eyebrow.compareDocumentPosition(screen.getByRole('heading')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
