// Record attachments on a record page (record-page.md, block 7): the list the block loads itself, the empty states,
// "+" uploading one request per file, the server's refusal translated, preview, and removal after a confirmation.
// The real application locales; the API answers through the test fixture.
import { ApiClientError, apiClientToken } from '@nocobase/app-client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  RecordAttachments,
  type RecordAttachment,
} from '../../client/components/record-attachments.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/record-attachments-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const PATH = 'documents/A/records/r1/attachments';
const copy = enUS.recordAttachments;

const file = (overrides: Partial<RecordAttachment> = {}): RecordAttachment => ({
  id: '0b6f6d56-1111-4c3c-9a3e-000000000001',
  filename: 'Quotation.pdf',
  ext: 'pdf',
  mimeType: 'application/pdf',
  size: 2048,
  uploadedBy: { id: 'u1', name: 'Lan' },
  createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  contentUrl: `/main/api/${PATH}/0b6f6d56-1111-4c3c-9a3e-000000000001/content`,
  ...overrides,
});

let items: RecordAttachment[];
let uploadAnswer: (() => unknown) | undefined;
/** The `Idempotency-Key` of each upload, in order. */
let uploadKeys: string[];
const api = vi.fn((call: ApiCall): unknown => {
  if (call.method === 'GET' && call.path === PATH) return { data: { items } };
  if (call.method === 'POST' && call.path === PATH) {
    if (uploadAnswer) return uploadAnswer();
    const added = file({
      id: '0b6f6d56-1111-4c3c-9a3e-000000000002',
      filename: 'photo.png',
      ext: 'png',
      mimeType: 'image/png',
    });
    items = [added, ...items];
    return Response.json({ data: added }, { status: 201 });
  }
  if (call.method === 'DELETE' && call.path.startsWith(`${PATH}/`)) {
    items = items.filter((item) => !call.path.endsWith(item.id));
    return new Response(null, { status: 204 });
  }
  return new Response(null, { status: 404 });
});

async function render(canEdit: boolean) {
  const view = await renderWithApp(
    <RecordAttachments type='A' recordId='r1' canEdit={canEdit} />,
    { route: '/', namespace, namespaces, fetch: answerApi(api) },
  );
  // jsdom's multipart bodies never reach a test fetch, so an upload is answered at the API client from its path.
  const client = view.app.container.resolve(apiClientToken);
  const request = client.request.bind(client);
  vi.spyOn(client, 'request').mockImplementation((async (
    options: Parameters<typeof request>[0],
  ) => {
    if (options.method !== 'POST') return request(options);
    uploadKeys.push(
      (options.headers as Record<string, string> | undefined)?.[
        'Idempotency-Key'
      ] ?? '',
    );
    const reply = await api({ method: 'POST', path: options.path });
    if (reply instanceof Response && !reply.ok) {
      const body = (await reply.json()) as { error: { reason: string } };
      throw new ApiClientError('Refused.', {
        status: reply.status,
        reason: body.error.reason,
        method: 'POST',
        url: options.path,
      });
    }
    return reply instanceof Response ? reply.json() : reply;
  }) as typeof request);
  return view;
}

describe('RecordAttachments', () => {
  beforeEach(() => {
    api.mockClear();
    items = [file()];
    uploadAnswer = undefined;
    uploadKeys = [];
  });

  it('lists the files with size, uploader and relative time, and no add button for a reader', async () => {
    await render(false);
    const list = await screen.findByRole('list', { name: copy.title });
    expect(within(list).getByText('Quotation.pdf')).toBeInTheDocument();
    expect(within(list).getByText('2 KB')).toBeInTheDocument();
    expect(within(list).getByText('Lan')).toBeInTheDocument();
    expect(within(list).getByText('2 hours ago')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: copy.add }),
    ).not.toBeInTheDocument();
    expect(api).toHaveBeenCalledWith({ method: 'GET', path: PATH });
    // A reader's menu offers preview and download, never removal.
    await userEvent.click(
      screen.getByRole('button', {
        name: copy.actions.replace('{{name}}', 'Quotation.pdf'),
      }),
    );
    expect(
      await screen.findByRole('menuitem', { name: copy.download }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: copy.remove }),
    ).not.toBeInTheDocument();
  });

  it('shows one muted line when empty, worded for each kind of viewer, and no large empty state', async () => {
    items = [];
    const { unmount } = await render(false);
    expect(await screen.findByText(copy.emptyLineReadOnly)).toBeInTheDocument();
    unmount();
    const view = await render(true);
    const line = await screen.findByText(copy.emptyLineEditable);
    expect(line.tagName).toBe('P');
    expect(line).toHaveClass('text-muted-foreground');
    // No icon tile or second title: the block is the heading, the line and the "+" only.
    const block = view.container.querySelector(
      '[data-slot="record-attachments"]',
    )!;
    expect(within(block as HTMLElement).queryAllByRole('heading')).toHaveLength(
      1,
    );
    expect(block.querySelector('[data-slot="empty-state"]')).toBeNull();
  });

  it('draws one heading with the count and the add button in the same row', async () => {
    items = [file(), file({ id: '0b6f6d56-1111-4c3c-9a3e-000000000009' })];
    await render(true);
    await screen.findByText('2');
    expect(
      screen.getAllByRole('heading', { name: /Attachments/ }),
    ).toHaveLength(1);
    const heading = screen.getByRole('heading', { name: /Attachments/ });
    expect(heading.parentElement).toContainElement(
      screen.getByRole('button', { name: copy.add }),
    );
  });

  it('shows five files and a button for the rest', async () => {
    items = Array.from({ length: 6 }, (_, index) =>
      file({
        id: `0b6f6d56-1111-4c3c-9a3e-00000000010${index}`,
        filename: `File ${index}.pdf`,
      }),
    );
    await render(false);
    const list = await screen.findByRole('list', { name: copy.title });
    expect(within(list).getAllByText(/^File \d\.pdf$/)).toHaveLength(5);
    expect(within(list).queryByText('File 5.pdf')).toBeNull();
    await userEvent.click(
      screen.getByRole('button', {
        name: copy.showMore.replace('{{count}}', '1'),
      }),
    );
    expect(within(list).getByText('File 5.pdf')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /more file/ }),
    ).not.toBeInTheDocument();
  });

  it('uploads each chosen file and reloads the list', async () => {
    const view = await render(true);
    await screen.findByText('Quotation.pdf');
    const add = screen.getByRole('button', { name: copy.add });
    expect(add).toBeEnabled();
    await userEvent.upload(
      screen.getByTestId('record-attachments-input'),
      new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' }),
    );
    await waitFor(() => expect(view.toasts()).toEqual([]));
    expect(await screen.findByText('photo.png')).toBeInTheDocument();
    expect(
      api.mock.calls.filter(([call]) => call.method === 'POST'),
    ).toHaveLength(1);
  });

  it('retries a file whose answer was lost under its own key, and gives another file a new one', async () => {
    const view = await render(true);
    await screen.findByText('Quotation.pdf');
    const input = screen.getByTestId('record-attachments-input');
    const photo = new File([new Uint8Array([1, 2, 3])], 'photo.png', {
      type: 'image/png',
      lastModified: 1,
    });
    // A gateway failure: the outcome is unknown, so the key is kept for the same file.
    uploadAnswer = () => Response.json({ error: {} }, { status: 503 });
    await userEvent.upload(input, photo);
    await waitFor(() => expect(view.toasts()).toHaveLength(1));
    uploadAnswer = undefined;
    await userEvent.upload(input, photo);
    expect(await screen.findByText('photo.png')).toBeInTheDocument();
    await userEvent.upload(
      input,
      new File([new Uint8Array([4])], 'scan.png', {
        type: 'image/png',
        lastModified: 2,
      }),
    );
    await waitFor(() => expect(uploadKeys).toHaveLength(3));
    const [lost, retried, other] = uploadKeys;
    expect(lost).toMatch(/^\d{13}\.[0-9a-f-]{36}$/u);
    expect(retried).toBe(lost);
    expect(other).not.toBe(lost);
  });

  it('translates the server refusal of a file type', async () => {
    uploadAnswer = () =>
      Response.json(
        {
          error: {
            code: 400,
            status: 'INVALID_ARGUMENT',
            reason: 'FILE_TYPE_NOT_ALLOWED',
            domain: 'documents',
            message: 'no',
          },
        },
        { status: 400 },
      );
    const view = await render(true);
    await screen.findByText('Quotation.pdf');
    // The picker offers only the server's allowlist (no SVG, XML or macro-enabled Office)…
    const input = screen.getByTestId('record-attachments-input');
    const accepted = input.getAttribute('accept')?.split(',') ?? [];
    expect(accepted).toEqual(expect.arrayContaining(['.pdf', '.docx', '.png']));
    for (const ext of ['.svg', '.xml', '.html', '.docm', '.xlsm'])
      expect(accepted).not.toContain(ext);
    // …and the server still judges the content (a .pdf that is not one).
    await userEvent.upload(
      input,
      new File(['<svg/>'], 'logo.pdf', { type: 'application/pdf' }),
    );
    await waitFor(() =>
      expect(view.toasts()).toEqual([
        expect.objectContaining({
          type: 'error',
          title: copy.errors.FILE_TYPE_NOT_ALLOWED.replace(
            '{{name}}',
            'logo.pdf',
          ),
        }),
      ]),
    );
  });

  it('refuses a file over the disk limit without sending it', async () => {
    const view = await render(true);
    await screen.findByText('Quotation.pdf');
    const big = new File(['x'], 'huge.zip', { type: 'application/zip' });
    Object.defineProperty(big, 'size', { value: 21 * 1024 * 1024 });
    await userEvent.upload(screen.getByTestId('record-attachments-input'), big);
    await waitFor(() =>
      expect(view.toasts()).toEqual([
        expect.objectContaining({
          type: 'error',
          title: copy.errors.FILE_TOO_LARGE.replace(
            '{{name}}',
            'huge.zip',
          ).replace('{{size}}', '20'),
        }),
      ]),
    );
    expect(api.mock.calls.some(([call]) => call.method === 'POST')).toBe(false);
  });

  it('opens the preview from the file name, an image on its thumbnail', async () => {
    items = [
      file({ filename: 'site.jpg', ext: 'jpg', mimeType: 'image/jpeg' }),
    ];
    await render(false);
    await userEvent.click(
      await screen.findByRole('button', {
        name: copy.previewName.replace('{{name}}', 'site.jpg'),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByText('site.jpg').length).toBeGreaterThan(0);
  });

  it('removes a file only after the confirmation', async () => {
    await render(true);
    await userEvent.click(
      await screen.findByRole('button', {
        name: copy.actions.replace('{{name}}', 'Quotation.pdf'),
      }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: copy.remove }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(api.mock.calls.some(([call]) => call.method === 'DELETE')).toBe(
      false,
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: copy.removeConfirm }),
    );
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith({
        method: 'DELETE',
        path: `${PATH}/0b6f6d56-1111-4c3c-9a3e-000000000001`,
      }),
    );
    expect(await screen.findByText(copy.emptyLineEditable)).toBeInTheDocument();
  });
});
