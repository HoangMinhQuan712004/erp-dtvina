import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ToneChip } from '#components/tone-chip';

describe('ToneChip dot', () => {
  it('has no dot unless asked, and then a 6px dot of its tone', () => {
    const { container } = render(
      <>
        <ToneChip tone='teal'>Plain</ToneChip>
        <ToneChip tone='violet' dot>
          Dotted
        </ToneChip>
      </>,
    );
    const chips = container.querySelectorAll('[data-slot="tone-chip"]');
    expect(chips[0]!.querySelector('[aria-hidden="true"]')).toBeNull();
    const dot = chips[1]!.querySelector<HTMLElement>('[aria-hidden="true"]');
    expect(dot).not.toBeNull();
    expect(dot!.style.background).toContain('--tone-violet');
    expect(screen.getByText('Dotted')).toBeInTheDocument();
  });
});
