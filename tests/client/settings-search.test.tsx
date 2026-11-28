// "Tìm cài đặt" (docs/design/accounting-ui.md, "Tìm cài đặt"): the `/` shortcut, the accent-blind match across tabs and
// values, the empty answer, and a pick that changes the route with the setting's id as the hash.
import { renderWithApp } from '@nocobase/app-testing/client';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BookOpenText } from 'lucide-react';
import { type ReactElement } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';

import {
  SettingRow,
  SettingsSearch,
  searchSettings,
  useSettingTarget,
  type SettingSearchEntry,
} from '#components/settings-form';

import enUS from '../../client/locales/en-US.js';
import metadata from '../../package.json' with { type: 'json' };

const entry = (
  id: string,
  tab: string,
  tabLabel: string,
  label: string,
  extra: Partial<SettingSearchEntry> = {},
): SettingSearchEntry => ({
  id,
  tab,
  tabLabel,
  groupId: 'g',
  groupTitle: 'Group',
  tone: 'green',
  icon: BookOpenText,
  label,
  ...extra,
});
const INDEX: readonly SettingSearchEntry[] = [
  entry('roundOffAccount', 'company', 'Company', 'Tài khoản làm tròn'),
  entry(
    'roundOffCostCenter',
    'company',
    'Company',
    'Trung tâm chi phí cho dòng làm tròn',
  ),
  entry(
    'defaultReceivableAccount',
    'company',
    'Company',
    'Tài khoản phải thu khách hàng',
    {
      keywords: 'công nợ',
    },
  ),
  entry(
    'roundRowWiseTax',
    'settings',
    'Settings',
    'Làm tròn thuế theo từng dòng',
  ),
  entry(
    'accountsFrozenTillDate',
    'closing',
    'Closing',
    'Khoá sổ đến hết ngày',
    {
      keywords: 'khoá kỳ',
    },
  ),
];
const VALUES = {
  defaultReceivableAccount: {
    number: '131',
    text: 'Phải thu của khách hàng',
    rootType: 'asset',
  },
};

function Harness({
  onPick,
}: {
  readonly onPick?: (picked: SettingSearchEntry, query: string) => void;
}): ReactElement {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <>
      <input aria-label='Company name' />
      <SettingsSearch
        index={INDEX}
        values={VALUES}
        onPick={(picked, query) => {
          onPick?.(picked, query);
          void navigate(`/${picked.tab}#${picked.id}`, {
            state: { settingQuery: query },
          });
        }}
      />
      <output data-testid='where'>{location.pathname + location.hash}</output>
    </>
  );
}

const render = (ui: ReactElement) =>
  renderWithApp(ui, {
    route: '/company',
    namespace: metadata.name,
    namespaces: { [metadata.name]: enUS },
  });
const box = () =>
  screen.getByRole('combobox', { name: enUS.settingsForm.search.label });

describe('searchSettings', () => {
  it('ignores accents and case, searches values and synonyms, and orders by tab', () => {
    const ids = (query: string) =>
      searchSettings(INDEX, VALUES, query).map((found) => found.id);
    expect(ids('lam tron')).toEqual([
      'roundOffAccount',
      'roundOffCostCenter',
      'roundRowWiseTax',
    ]);
    // A typed value: "131" finds the receivable account by the number it holds.
    expect(ids('131')).toEqual(['defaultReceivableAccount']);
    // A synonym the label does not contain.
    expect(ids('cong no')).toEqual(['defaultReceivableAccount']);
    expect(ids('khoa ky')).toEqual(['accountsFrozenTillDate']);
    expect(ids('zzz')).toEqual([]);
    expect(ids('   ')).toEqual([]);
  });
});

describe('SettingsSearch', () => {
  it('"/" puts the caret in the box, but a "/" typed in another field stays a character', async () => {
    const user = userEvent.setup();
    await render(<Harness />);
    await user.keyboard('/');
    expect(document.activeElement).toBe(box());
    // Typing in a field: the slash is the field's.
    (document.body as HTMLElement).focus();
    const name = screen.getByLabelText('Company name');
    await user.click(name);
    await user.keyboard('a/b');
    expect((name as HTMLInputElement).value).toBe('a/b');
    expect(document.activeElement).toBe(name);
  });

  it('shows results by tab, highlights the match, and Enter picks the first with the id as the hash', async () => {
    const user = userEvent.setup();
    const picked: [string, string][] = [];
    await render(
      <Harness onPick={(found, query) => picked.push([found.id, query])} />,
    );
    await user.click(box());
    await user.type(box(), 'lam tron');
    const options = await screen.findAllByRole('option');
    expect(options).toHaveLength(3);
    expect(
      screen.getByText(
        enUS.settingsForm.search.tab.replace('{{tab}}', 'Company'),
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        enUS.settingsForm.search.tab.replace('{{tab}}', 'Settings'),
      ),
    ).toBeTruthy();
    expect(
      document.querySelectorAll('[data-slot="search-match"]').length,
    ).toBeGreaterThan(0);
    // Arrow down three times from the first lands on the third, which lives in the other tab.
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(picked).toEqual([['roundRowWiseTax', 'lam tron']]);
    expect(screen.getByTestId('where').textContent).toBe(
      '/settings#roundRowWiseTax',
    );
  });

  it('finds a setting by the value it holds, coloured by root type', async () => {
    const user = userEvent.setup();
    await render(<Harness />);
    await user.type(box(), '131');
    const number = await screen.findByText(/^131/u);
    expect(number.className).toContain('text-(--root-asset-fg)');
    expect(screen.getByText(/Phải thu của khách hàng/u)).toBeTruthy();
  });

  it('answers "no match" with the way to the app-wide search; Esc closes the list, a second Esc clears', async () => {
    const user = userEvent.setup();
    await render(<Harness />);
    await user.type(box(), 'zzz');
    expect(await screen.findByText(/No setting matches “zzz”/u)).toBeTruthy();
    expect(screen.getByText(enUS.settingsForm.search.allApp)).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByText(/No setting matches/u)).toBeNull();
    expect((box() as HTMLInputElement).value).toBe('zzz');
    await user.keyboard('{Escape}');
    expect((box() as HTMLInputElement).value).toBe('');
  });
});

describe('useSettingTarget', () => {
  it('reveals the row named by the address hash once the page is ready, with the search note, then lets go', async () => {
    function Page(): ReactElement {
      useSettingTarget(true);
      return (
        <>
          <SettingRow
            id='other'
            controlId='o'
            label='Other'
            control={<input id='o' />}
          />
          <SettingRow
            id='roundRowWiseTax'
            controlId='r'
            label='Round'
            control={<input id='r' aria-label='round control' />}
          />
        </>
      );
    }
    window.HTMLElement.prototype.scrollIntoView = () => undefined;
    await renderWithApp(
      <Routes>
        <Route path='/settings' element={<Page />} />
      </Routes>,
      {
        route: '/settings#roundRowWiseTax',
        namespace: metadata.name,
        namespaces: { [metadata.name]: enUS },
      },
    );
    const note = await screen.findByText(enUS.settingsForm.resultHere);
    expect(note).toBeTruthy();
    const row = document.querySelector(
      '[data-setting-id="roundRowWiseTax"]',
    ) as HTMLElement;
    expect(row.dataset.target).toBe('true');
    await waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe(
        'round control',
      ),
    );
    expect(
      (document.querySelector('[data-setting-id="other"]') as HTMLElement)
        .dataset.target,
    ).toBeUndefined();
    await act(async () => undefined);
  });
});
