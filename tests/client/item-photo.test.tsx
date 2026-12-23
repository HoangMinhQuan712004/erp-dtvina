// The picture of a new item (chủ dự án 2026-12-22): the item is saved first and its picture sent after; a failed send
// keeps the item and offers the same picture again under the same operation key, never a second item.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { ApiClientError, apiClientToken } from '@nocobase/app-client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ItemPhoto } from '../../client/components/item-photo/index.js';
import type {
  DescribedField,
  DocumentTypeDescription,
} from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import QuickCreateDialog from '../../client/pages/catalogs/quick-create.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const field = (
  name: string,
  type: DescribedField['type'],
  extra: Partial<DescribedField> = {},
): DescribedField => ({
  name,
  type,
  title: `catalogs.fields.${name}`,
  common: false,
  required: false,
  filterable: false,
  searchable: false,
  ...extra,
});
const item: DocumentTypeDescription = {
  key: 'item',
  kind: 'catalog',
  title: 'catalogs.types.item',
  subsystem: 'stock',
  statuses: [],
  fields: [
    field('code', 'string', { common: true, title: 'documents.columns.code' }),
    field('name', 'string', { required: true }),
  ],
  lines: [],
};

const creates: string[] = [];
const uploads: { path: string; key: string | null }[] = [];
let failUploads = 0;

beforeAll(() => {
  // jsdom draws nothing: a preview address is only a string.
  URL.createObjectURL = () => 'blob:preview';
  URL.revokeObjectURL = () => undefined;
});
beforeEach(() => {
  creates.length = 0;
  uploads.length = 0;
  failUploads = 0;
});

const api = vi.fn(({ method, path }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (method === 'POST') {
    creates.push(path);
    return { data: { id: 'i9', code: 'MH-9' } };
  }
  return new Response(null, { status: 404 });
});

async function open() {
  const onCreated = vi.fn();
  // As the screen that asked: once the item is chosen the dialog closes and the item's own picture box is there.
  function Asking(): ReactElement {
    const [made, setMade] = useState<string>();
    return made ? (
      <ItemPhoto itemId={made} imageFileId={null} />
    ) : (
      <QuickCreateDialog
        target='item'
        name='Blue paint'
        description={item}
        onClose={() => undefined}
        onCreated={(option) => {
          onCreated(option);
          setMade(option.id);
        }}
      />
    );
  }
  const view = await renderWithApp(<Asking />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });
  // jsdom's multipart bodies never reach a test fetch, so an upload is answered at the API client.
  const client = view.app.container.resolve(apiClientToken);
  const request = client.request.bind(client);
  vi.spyOn(client, 'request').mockImplementation((async (
    options: Parameters<typeof request>[0],
  ) => {
    if (!options.path.endsWith('/image')) return request(options);
    uploads.push({
      path: options.path,
      key:
        (options.headers as Record<string, string> | undefined)?.[
          'Idempotency-Key'
        ] ?? null,
    });
    if (failUploads > 0) {
      failUploads -= 1;
      throw new ApiClientError('Refused.', {
        status: 500,
        reason: 'INTERNAL',
        method: 'POST',
        url: options.path,
      });
    }
    return { data: { imageFileId: 'f1' } };
  }) as typeof request);
  return { ...view, onCreated, user: userEvent.setup() };
}

const save = () =>
  screen.getByRole('button', { name: enUS.catalogs.item.new });
const choose = async (user: ReturnType<typeof userEvent.setup>) => {
  const input = document.querySelector<HTMLInputElement>(
    '[data-slot=item-photo-file]',
  )!;
  await user.upload(
    input,
    new File(['png'], 'paint.png', { type: 'image/png' }),
  );
  await screen.findByRole('button', { name: enUS.itemPhoto.remove });
};

describe('the picture of a new item', () => {
  it('sends the chosen picture after the item is made', async () => {
    const { user, onCreated } = await open();
    await choose(user);
    await user.click(save());
    await waitFor(() => expect(uploads).toHaveLength(1));
    expect(creates).toHaveLength(1);
    expect(uploads[0]!.path).toBe('documents/item/records/i9/image');
    expect(uploads[0]!.key).toBeTruthy();
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it('sends nothing when no picture was chosen', async () => {
    const { user, onCreated } = await open();
    await user.click(save());
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(uploads).toHaveLength(0);
  });

  it('keeps the item when the picture fails, and sends it again alone', async () => {
    failUploads = 1;
    const { user } = await open();
    await choose(user);
    await user.click(save());
    const retry = await screen.findByRole('button', {
      name: enUS.itemPhoto.retry,
    });
    await user.click(retry);
    await waitFor(() => expect(uploads).toHaveLength(2));
    expect(creates).toHaveLength(1);
  });

  it('refuses a file that is not a picture, where it was chosen', async () => {
    const { user } = await open();
    const input = document.querySelector<HTMLInputElement>(
      '[data-slot=item-photo-file]',
    )!;
    // The box's own list of types would hide it from a chooser; a dragged file is not filtered.
    await userEvent
      .setup({ applyAccept: false })
      .upload(input, new File(['x'], 'a.pdf', { type: 'application/pdf' }));
    expect(
      await screen.findByText(enUS.itemPhoto.problem.type),
    ).toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(creates).toHaveLength(1));
    expect(uploads).toHaveLength(0);
  });
});
