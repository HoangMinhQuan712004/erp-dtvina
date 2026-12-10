// The title tile of a business page takes the tone of the subsystem the menu puts it in, as the rail cell does.
import { render } from '@testing-library/react';
import { Landmark } from 'lucide-react';
import { describe, expect, it } from 'vitest';

import { PageHeader } from '../../client/components/page-header.js';
import { MODULE_MAP, moduleOfTrail } from '../../client/lib/module-map.js';
import { SubsystemToneContext } from '../../client/lib/subsystem-tone.js';

const toneShown = (container: HTMLElement) =>
  container.querySelector('[data-slot="icon-tile"]')?.getAttribute('data-tone');
const header = <PageHeader title='Payments' icon={Landmark} tone='green' />;

describe('the title tile', () => {
  it('takes the subsystem tone over the one the page passes', () => {
    const subsystem = moduleOfTrail([
      'accounting',
      'accountingDocuments',
      'accountingPaymentEntries',
    ]);
    expect(subsystem?.tone).toBe(
      MODULE_MAP.find((module) => module.key === 'funds')?.tone,
    );
    const { container } = render(
      <SubsystemToneContext value={subsystem?.tone}>
        {header}
      </SubsystemToneContext>,
    );
    expect(toneShown(container)).toBe('cyan');
  });

  it('keeps the page tone outside the business subsystems', () => {
    expect(toneShown(render(header).container)).toBe('green');
  });
});
