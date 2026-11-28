// The settings form kit (docs/design/accounting-ui.md, "Khung trang", "Bộ dòng", "Dòng đã sửa và thanh lưu", "Rời trang khi
// chưa lưu"): the rows, the group index, the form frame of `SettingsModulePage` and the leave question that can save.
import { renderWithApp } from '@nocobase/app-testing/client';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Building2 } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import {
  ChoiceSettingRow,
  GroupIndex,
  RevealRows,
  SettingRow,
  SettingsGroup,
  SwitchSettingRow,
} from '#components/settings-form';

import enUS from '../../client/locales/en-US.js';
import { SettingsModulePage } from '../../client/pages/settings/settings-module-page.js';
import {
  RouteLeaveBoundary,
  usePageLeave,
} from '../../client/routing/route-leave-boundary.js';
import metadata from '../../package.json' with { type: 'json' };

const render = (ui: ReactElement, route = '/') =>
  renderWithApp(ui, {
    route,
    namespace: metadata.name,
    namespaces: { [metadata.name]: enUS },
  });

describe('SettingRow', () => {
  it('marks a changed row with "Edited" and the value it had, and leaves an unchanged one plain', async () => {
    await render(
      <div className='@container/settings'>
        <SettingRow
          id='defaultIncomeAccount'
          controlId='income'
          label='Income account'
          hint='Root: income.'
          control={<input id='income' />}
          changed
          previous='511 Sales'
          error='This template was switched off.'
        />
        <SettingRow
          id='taxId'
          controlId='tax'
          label='Tax code'
          control={<input id='tax' />}
          previous='x'
        />
      </div>,
    );
    const rows = document.querySelectorAll('[data-slot="setting-row"]');
    const changed = rows[0] as HTMLElement;
    expect(within(changed).getByText(enUS.settingsForm.changed)).toBeTruthy();
    expect(changed.querySelector('s')?.textContent).toBe('511 Sales');
    expect(changed.dataset.setting).toBeUndefined();
    expect(changed.dataset.settingId).toBe('defaultIncomeAccount');
    expect(within(changed).getByRole('alert').textContent).toContain(
      'switched off',
    );
    const plain = rows[1] as HTMLElement;
    // Not changed: no chip, no "before editing", even when a previous value is given.
    expect(plain.querySelector('[data-slot="changed-chip"]')).toBeNull();
    expect(plain.querySelector('[data-slot="previous-value"]')).toBeNull();
    // The label names the control.
    expect(screen.getByLabelText('Income account')).toBeTruthy();
  });

  it('opens "Explain" with its three parts and closes it again', async () => {
    const user = userEvent.setup();
    await render(
      <SettingRow
        id='a'
        controlId='a'
        label='Receivable'
        control={<input id='a' />}
        explain={{ use: 'What for', change: 'What changes', example: 'E.g.' }}
      />,
    );
    expect(screen.queryByText('What for')).toBeNull();
    const toggle = screen.getByRole('button', {
      name: enUS.settingsForm.explain,
    });
    await user.click(toggle);
    for (const part of ['What for', 'What changes', 'E.g.'])
      expect(screen.getByText(part)).toBeTruthy();
    expect(screen.getByText(enUS.settingsForm.explain_use)).toBeTruthy();
    await user.click(toggle);
    expect(screen.queryByText('What for')).toBeNull();
  });

  it('draws a switch with Yes or No and a choice with a sentence for each option; RevealRows hides when closed', async () => {
    const user = userEvent.setup();
    const onSwitch = vi.fn();
    const onChoice = vi.fn();
    function Rows() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <SwitchSettingRow
            controlId='sw'
            label='Book advances'
            checked={open}
            onChange={(next) => {
              setOpen(next);
              onSwitch(next);
            }}
          />
          <RevealRows caption='Shown because the switch is on' open={open}>
            <SettingRow
              controlId='x'
              label='Advance account'
              control={<input id='x' />}
            />
          </RevealRows>
          <ChoiceSettingRow
            controlId='tax'
            label='Add taxes'
            value='item'
            choices={[
              {
                value: 'item',
                label: 'From the item',
                description: 'Item sentence',
              },
              { value: 'none', label: 'None', description: 'None sentence' },
            ]}
            onChange={onChoice}
          />
        </>
      );
    }
    await render(
      <div className='@container/settings'>
        <Rows />
      </div>,
    );
    expect(screen.getByText(enUS.settingsForm.no)).toBeTruthy();
    expect(screen.queryByText('Advance account')).toBeNull();
    await user.click(screen.getByRole('switch', { name: 'Book advances' }));
    expect(onSwitch).toHaveBeenCalledWith(true);
    expect(screen.getByText(enUS.settingsForm.yes)).toBeTruthy();
    expect(screen.getByText('Shown because the switch is on')).toBeTruthy();
    expect(screen.getByText('Advance account')).toBeTruthy();
    expect(screen.getByText('Item sentence')).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: /None/u }));
    expect(onChoice).toHaveBeenCalledWith('none');
  });
});

describe('GroupIndex', () => {
  it('says errors first, then changes, then what is missing, then the count', async () => {
    await render(
      <div className='@container/settings'>
        <SettingsGroup id='g1' tone='blue' icon={Building2} title='General'>
          <p>row</p>
        </SettingsGroup>
        <GroupIndex
          footer='26 fields'
          groups={[
            {
              id: 'g1',
              tone: 'blue',
              icon: Building2,
              title: 'General',
              count: '4/4',
            },
            {
              id: 'g2',
              tone: 'orange',
              icon: Building2,
              title: 'Debts',
              errors: 1,
              changed: 2,
            },
            {
              id: 'g3',
              tone: 'green',
              icon: Building2,
              title: 'Income',
              changed: 3,
              missing: 1,
            },
            {
              id: 'g4',
              tone: 'slate',
              icon: Building2,
              title: 'Rounding',
              missing: 1,
              count: '2/3',
            },
          ]}
        />
      </div>,
    );
    const item = (id: string) =>
      document.querySelector(`[data-index-item="${id}"]`)!.textContent;
    expect(item('g1')).toContain('4/4');
    expect(item('g2')).toContain('1 errors');
    expect(item('g2')).not.toContain('edited');
    expect(item('g3')).toContain('3 edited');
    expect(item('g4')).toContain('1 missing');
    expect(screen.getByText('26 fields')).toBeTruthy();
  });
});

describe('SettingsModulePage layout', () => {
  it('"form" is a centred column at most 70rem wide that also measures the rows; "full" changes nothing', async () => {
    await render(
      <>
        <SettingsModulePage title='Full'>
          <p>full body</p>
        </SettingsModulePage>
        <SettingsModulePage title='Form' layout='form'>
          <p>form body</p>
        </SettingsModulePage>
      </>,
    );
    const frames = document.querySelectorAll(
      '[data-slot="settings-form-frame"]',
    );
    expect(frames).toHaveLength(1);
    const frame = frames[0] as HTMLElement;
    expect(frame.className).toContain('max-w-[70rem]');
    expect(frame.className).toContain('mx-auto');
    expect(frame.className).toContain('@container/settings');
    expect(frame.textContent).toContain('form body');
    expect(frame.textContent).not.toContain('full body');
  });
});

function Editor({
  save,
  summary,
}: {
  readonly save?: () => Promise<boolean>;
  readonly summary?: string;
}) {
  const leave = usePageLeave(true, false, undefined, {
    ...(save ? { save } : {}),
    ...(summary ? { summary } : {}),
  });
  return (
    <>
      <p>Unsaved editor</p>
      {leave.dialog}
    </>
  );
}

function Harness({ save }: { readonly save?: () => Promise<boolean> }) {
  return (
    <RouteLeaveBoundary hidden={false}>
      <Link to='/other'>Leave page</Link>
      <output data-testid='location'>{useLocation().pathname}</output>
      <Routes>
        <Route
          path='/editor'
          element={
            <Editor
              {...(save ? { save } : {})}
              summary='3 fields are not saved in Debts'
            />
          }
        />
        <Route path='/other' element={<p>Other page</p>} />
      </Routes>
    </RouteLeaveBoundary>
  );
}

describe('the leave question', () => {
  it('has the two old buttons when the form cannot save itself', async () => {
    const user = userEvent.setup();
    await render(<Harness />, '/editor');
    await user.click(screen.getByRole('link', { name: 'Leave page' }));
    const question = await screen.findByRole('alertdialog');
    expect(
      within(question).getByRole('button', { name: 'Discard' }),
    ).toBeTruthy();
    expect(
      within(question).queryByRole('button', {
        name: enUS.settingsForm.leave.saveAndLeave,
      }),
    ).toBeNull();
  });

  it('has Save and leave, Discard changes and Stay (focused) when the form can save; Stay keeps the page', async () => {
    const user = userEvent.setup();
    const save = vi.fn(async () => true);
    await render(<Harness save={save} />, '/editor');
    await user.click(screen.getByRole('link', { name: 'Leave page' }));
    const question = await screen.findByRole('alertdialog');
    expect(
      within(question).getByText(/3 fields are not saved in Debts/u),
    ).toBeTruthy();
    const names = within(question)
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(names).toEqual([
      enUS.settingsForm.leave.stay,
      enUS.settingsForm.leave.discard,
      enUS.settingsForm.leave.saveAndLeave,
    ]);
    await waitFor(() =>
      expect(document.activeElement?.textContent).toBe(
        enUS.settingsForm.leave.stay,
      ),
    );
    // Enter on the focused button is "Stay": nothing saved, nothing lost.
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByTestId('location').textContent).toBe('/editor');
  });

  it('saves first and then leaves; a refused save keeps the person on the page', async () => {
    const user = userEvent.setup();
    let accepted = false;
    const save = vi.fn(async () => accepted);
    await render(<Harness save={save} />, '/editor');
    await user.click(screen.getByRole('link', { name: 'Leave page' }));
    let question = await screen.findByRole('alertdialog');
    await user.click(
      within(question).getByRole('button', {
        name: enUS.settingsForm.leave.saveAndLeave,
      }),
    );
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByTestId('location').textContent).toBe('/editor');

    accepted = true;
    await user.click(screen.getByRole('link', { name: 'Leave page' }));
    question = await screen.findByRole('alertdialog');
    await act(async () => {
      await user.click(
        within(question).getByRole('button', {
          name: enUS.settingsForm.leave.saveAndLeave,
        }),
      );
    });
    await waitFor(() => expect(screen.getByText('Other page')).toBeTruthy());
    expect(save).toHaveBeenCalledTimes(2);
  });
});
