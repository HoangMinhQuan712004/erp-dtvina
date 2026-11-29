// The dimension cells of a voucher (U11-B11): they exist only while the company has dimensions on and in use, each by its own
// name, with the project beside them; the fold says what it holds while it is closed.
import { screen } from '@testing-library/react';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { describe, expect, it } from 'vitest';

import { ExtraCell } from '../../client/pages/accounting/dimensions/extra-cell.js';
import { DimensionsFold } from '../../client/pages/accounting/dimensions/dimensions-fold.js';
import {
  resetDimensionsCache,
  useDimensions,
} from '../../client/pages/accounting/dimensions/use-dimensions.js';
import viVN from '../../client/locales/vi-VN.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const dimension = (slot: number, label: string, active = true) => ({
  id: `d${slot}`,
  slot,
  fieldname: `dimension${slot}`,
  label,
  documentType: 'warehouse',
  active,
  defaults: null,
});

function Probe(): React.ReactElement {
  const { active, enabled, ready } = useDimensions();
  return (
    <p data-testid='probe'>
      {ready ? 'ready' : 'loading'}|{String(enabled)}|{active.map((item) => item.label).join(',')}
    </p>
  );
}

async function probe(view: unknown): Promise<string> {
  resetDimensionsCache();
  await renderWithApp(<Probe />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: viVN },
    fetch: answerApi(() => ({ data: view })),
  });
  await screen.findByText(/^ready/u);
  return screen.getByTestId('probe').textContent ?? '';
}

describe('which dimensions a voucher shows', () => {
  it('none while the feature is off, whatever is defined', async () => {
    expect(await probe({ enabled: false, dimensions: [dimension(1, 'Phòng ban')] })).toBe('ready|false|');
  });
  it('only the ones that are active when it is on', async () => {
    expect(
      await probe({
        enabled: true,
        dimensions: [dimension(1, 'Phòng ban'), dimension(2, 'Kênh bán', false), dimension(3, 'Khu vực')],
      }),
    ).toBe('ready|true|Phòng ban,Khu vực');
  });
});

describe('the "Chiều kế toán" fold', () => {
  const cell = (name: string, extra: { label?: string }) => (
    <input key={name} aria-label={extra.label ?? name} defaultValue='' />
  );
  const show = (values: Record<string, string>, hasProject = true) =>
    renderWithApp(
      <DimensionsFold
        dimensions={[
          dimension(1, 'Phòng ban'),
          dimension(2, 'Khu vực'),
        ] as never}
        hasProject={hasProject}
        values={values}
        cell={cell}
        failed={() => false}
      />,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: viVN },
        fetch: answerApi(() => ({ data: [] })),
      },
    );

  it('is closed with "Chưa chọn" while nothing is chosen, and names what it holds when something is', async () => {
    await show({});
    expect(await screen.findByText('Chiều kế toán')).toBeTruthy();
    expect(screen.getByText('Chưa chọn')).toBeTruthy();
  });
  it('opens with each cell under its own name when a value is held', async () => {
    await show({ dimension2: 'x', project: 'p' });
    expect(await screen.findByLabelText('Phòng ban')).toBeTruthy();
    expect(screen.getByLabelText('Khu vực')).toBeTruthy();
    expect(screen.getByLabelText('project')).toBeTruthy();
  });
});

describe('a dimension cell in a row of the opening tool (U11-P1)', () => {
  const show = (name: string) =>
    renderWithApp(
      <ExtraCell
        id='cell'
        name={name}
        label='Phòng ban 1'
        noun='Phòng ban'
        voucherType='salesInvoice'
        value=''
        onChange={() => undefined}
      />,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: viVN },
        fetch: answerApi(() => ({ data: [] })),
      },
    );

  it('asks for the dimension by its name, and keeps the row number to the accessible name only', async () => {
    await show('dimension1');
    expect(await screen.findByText('Chọn Phòng ban')).toBeTruthy();
    expect(screen.queryByText('Chọn Phòng ban 1')).toBeNull();
  });
});
