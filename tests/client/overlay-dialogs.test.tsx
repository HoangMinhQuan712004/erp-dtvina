import { renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  ConfirmDialog,
  DangerDialog,
  FormDialog,
  FormField,
  FormSection,
  MoveDialog,
  OverlayFooter,
  OverlayHeader,
  PersonLead,
} from '../../client/components/overlay/index.js';
import { Input } from '../../client/components/ui/input.js';
import enUS from '../../client/locales/en-US.js';
import {
  PHONE_SHEET,
  PHONE_SHEET_FRAME,
} from '../../client/lib/phone-sheet.js';

/**
 * The identity dialog's parts (docs/design/dialogs.md, "Thành phần bọc"; step 4 of the plan): the footer's state follows
 * what the person did (nothing changed, changed with Hoàn tác, errors), Ctrl+Enter presses the primary button, Esc asks
 * before throwing changes away, and the danger dialog chooses the safe way first and asks for a typed word only when
 * the chosen way needs one. Layout and alignment are measured in a browser: tests/playwright/identity-dialogs.test.ts.
 */
const namespace = '@nocobase/overlay-dialogs-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const app = { namespace, namespaces };

function Editor({
  onSave,
  onClose,
}: {
  readonly onSave: () => void;
  readonly onClose: () => void;
}) {
  const [name, setName] = useState('Lan');
  const [email, setEmail] = useState('lan@example.com');
  const changed = [
    ...(name !== 'Lan' ? ['Name'] : []),
    ...(email !== 'lan@example.com' ? ['Email'] : []),
  ];
  const dirty = changed.length > 0;
  return (
    <FormDialog
      open
      onClose={onClose}
      dirty={dirty}
      header={
        <OverlayHeader
          lead={<PersonLead id='lan' name='Lan' />}
          eyebrow='Edit user'
          title='Lan'
        />
      }
      footer={
        <OverlayFooter
          changed={changed}
          errorCount={email.includes('@') ? 0 : 1}
          onUndo={() => {
            setName('Lan');
            setEmail('lan@example.com');
          }}
          primary={{ label: 'Save', form: 'edit', disabled: !dirty }}
        />
      }
    >
      <form
        id='edit'
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        <FormSection columns={2}>
          <FormField id='name' label='Name'>
            <Input
              id='name'
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </FormField>
          <FormField id='email' label='Email' optional>
            <Input
              id='email'
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </FormField>
        </FormSection>
      </form>
    </FormDialog>
  );
}

const status = () => document.querySelector('[data-slot="overlay-status"]')!;

describe('the footer of an identity dialog', () => {
  it('says nothing has changed, then which field changed with Undo, then how many errors', async () => {
    const user = userEvent.setup();
    await renderWithApp(<Editor onSave={vi.fn()} onClose={vi.fn()} />, app);
    expect(status().textContent).toContain('No changes yet');
    const primary = screen.getByRole('button', { name: /^Save/u });
    expect(primary).toBeDisabled();

    await user.type(screen.getByLabelText(/^Name/u), 'x');
    expect(status().textContent).toContain('Changed Name');
    expect(primary).toBeEnabled();

    // "optional" is a word on the label's own line, never a `*`.
    expect(screen.getByText('optional')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('*');

    await user.clear(screen.getByLabelText(/^Email/u));
    // Errors outrank the list of changed fields in the footer's one status line.
    expect(status().textContent).toContain('1 error to fix');
    expect(status().querySelector('[data-state="error"]')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(status().textContent).toContain('No changes yet');
    expect(screen.getByLabelText(/^Name/u)).toHaveValue('Lan');
    expect(screen.getByLabelText(/^Email/u)).toHaveValue('lan@example.com');
  });

  it('presses the primary button with Ctrl+Enter from a field', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    await renderWithApp(<Editor onSave={onSave} onClose={vi.fn()} />, app);
    await user.type(screen.getByLabelText(/^Name/u), 'x');
    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  });

  it('does nothing on Ctrl+Enter while the primary button is disabled', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    await renderWithApp(<Editor onSave={onSave} onClose={vi.fn()} />, app);
    screen.getByLabelText(/^Name/u).focus();
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('closes on Esc at once when nothing changed, and asks first when something did', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    await renderWithApp(<Editor onSave={vi.fn()} onClose={onClose} />, app);
    await user.click(screen.getByLabelText(/^Name/u));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('asks before Esc throws changes away, keeps the dialog on "Keep editing" and closes on "Discard"', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    await renderWithApp(<Editor onSave={vi.fn()} onClose={onClose} />, app);
    await user.type(screen.getByLabelText(/^Name/u), 'x');
    await user.keyboard('{Escape}');
    const question = await screen.findByRole('alertdialog');
    expect(onClose).not.toHaveBeenCalled();
    await user.click(
      within(question).getByRole('button', { name: 'Keep editing' }),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Name/u)).toHaveValue('Lanx');

    await user.keyboard('{Escape}');
    const again = await screen.findByRole('alertdialog');
    await user.click(within(again).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('asks the same way when Cancel is pressed with unsaved input', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    await renderWithApp(<Editor onSave={vi.fn()} onClose={onClose} />, app);
    await user.type(screen.getByLabelText(/^Name/u), 'x');
    await user.click(screen.getByRole('button', { name: /^Cancel/u }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('DangerDialog', () => {
  function Danger({
    onConfirm,
  }: {
    readonly onConfirm: (value: string) => void;
  }) {
    return (
      <DangerDialog
        open
        onClose={vi.fn()}
        title='Remove Mai?'
        consequences={['Mai receives work automatically in Retail.']}
        options={[
          {
            value: 'disable',
            label: 'Disable the account',
            description: 'Signed out; history stays.',
            action: 'Disable account',
          },
          {
            value: 'delete',
            label: 'Delete for good',
            action: 'Delete 2 accounts',
            destructive: true,
            confirmText: 'delete',
          },
        ]}
        onConfirm={onConfirm}
        note='Deleting cannot be undone.'
      />
    );
  }

  it('shows the footer note only while the destructive option is chosen', async () => {
    const user = userEvent.setup();
    await renderWithApp(<Danger onConfirm={vi.fn()} />, app);
    expect(screen.queryByText('Deleting cannot be undone.')).toBeNull();
    await user.click(screen.getByRole('radio', { name: /Delete for good/u }));
    expect(screen.getByText('Deleting cannot be undone.')).toBeInTheDocument();
    await user.click(
      screen.getByRole('radio', { name: /Disable the account/u }),
    );
    expect(screen.queryByText('Deleting cannot be undone.')).toBeNull();
  });

  it('lists the concrete consequence and chooses the safer way first', async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    await renderWithApp(<Danger onConfirm={onConfirm} />, app);
    expect(
      screen.getByText('Mai receives work automatically in Retail.'),
    ).toBeInTheDocument();
    const safe = screen.getByRole('radio', { name: /Disable the account/u });
    expect(safe).toBeChecked();
    expect(screen.queryByLabelText(/Type "delete"/u)).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Disable account/u }));
    expect(onConfirm).toHaveBeenCalledWith('disable');
  });

  it('keeps the safe option on the ordinary button and turns red only for the destructive one', async () => {
    const user = userEvent.setup();
    await renderWithApp(<Danger onConfirm={vi.fn()} />, app);
    expect(
      screen.getByRole('button', { name: /^Disable account/u }).className,
    ).not.toContain('bg-destructive');
    await user.click(screen.getByRole('radio', { name: /Delete for good/u }));
    expect(
      screen.getByRole('button', { name: /^Delete 2 accounts/u }).className,
    ).toContain('bg-destructive');
  });

  it('asks for the word only when the chosen way cannot be undone, and keeps the button off until it is typed', async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    await renderWithApp(<Danger onConfirm={onConfirm} />, app);
    await user.click(screen.getByRole('radio', { name: /Delete for good/u }));
    const button = screen.getByRole('button', { name: /^Delete 2 accounts/u });
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText(/Type "delete"/u), 'Delet');
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText(/Type "delete"/u), 'e');
    expect(button).toBeEnabled();
    await user.click(button);
    expect(onConfirm).toHaveBeenCalledWith('delete');
  });
});

describe('the primary button of a danger action', () => {
  it('is a solid red button that names the task, never the pale tinted variant', async () => {
    await renderWithApp(
      <ConfirmDialog
        onClose={vi.fn()}
        title='Delete unit Retail?'
        confirmLabel='Delete unit'
        onConfirm={vi.fn()}
      />,
      app,
    );
    const button = screen.getByRole('button', { name: /^Delete unit/u });
    expect(button.className).toContain('bg-destructive');
    expect(button.className).not.toContain('bg-destructive/10');
    expect(button.className).toContain('transition-none');
  });

  it('shows one Close button and no Cancel when there is nothing to confirm', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    await renderWithApp(
      <ConfirmDialog
        informational
        onClose={onClose}
        title='Retail cannot be deleted'
        confirmLabel='Archive'
        onConfirm={vi.fn()}
      />,
      app,
    );
    expect(screen.queryByRole('button', { name: /^Cancel/u })).toBeNull();
    // The × is the first Close; the footer's own Close is the last button.
    await user.click(
      screen.getAllByRole('button', { name: /^Close/u }).at(-1)!,
    );
    expect(onClose).toHaveBeenCalled();
  });
});

describe('MoveDialog', () => {
  it('names the people moved, marks who is affected differently and puts the sentence under the from → to chips', async () => {
    await renderWithApp(
      <MoveDialog
        open
        onClose={vi.fn()}
        eyebrow='Change unit'
        title='Move 2 people'
        subjects={[
          { id: 'a', name: 'Lý Thị Thảo' },
          { id: 'b', name: 'Mai Xuân Trường', note: 'The deputy post stays' },
        ]}
        target={
          <FormField id='unit' label='Unit'>
            <Input id='unit' />
          </FormField>
        }
        preview={{
          from: <span>Retail</span>,
          to: <span>Projects</span>,
          note: 'Their other units stay.',
        }}
        footer={{ primary: { label: 'Move 2 people' } }}
      />,
      app,
    );
    const subjects = document.querySelector('[data-slot="move-subjects"]')!;
    expect(subjects.querySelectorAll('li')).toHaveLength(2);
    expect(subjects.textContent).toContain('The deputy post stays');
    const preview = document.querySelector('[data-slot="move-preview"]')!;
    // The chips share one row; the explaining sentence is its own element after that row.
    const [chips, sentence] = [...preview.children];
    expect(chips.textContent).toContain('Retail');
    expect(chips.textContent).toContain('Projects');
    expect(sentence.textContent).toBe('Their other units stay.');
    expect(chips.contains(sentence)).toBe(false);
  });
});

describe('the phone sheet', () => {
  it('is one definition with a grab bar, and the frame without padding is available to an identity dialog', () => {
    expect(PHONE_SHEET).toContain(PHONE_SHEET_FRAME);
    expect(PHONE_SHEET).toContain('max-sm:before:h-1');
    expect(PHONE_SHEET_FRAME).not.toContain('before:');
  });
});
