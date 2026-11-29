// The fields added to the catalogs on 2026-11-25 (docs/design/catalogs.md, "Đợt 2"): the customer's default price list and
// its hold with a reason that shows only while it is on, an item's discount and its largest value, and the third state
// "Tạm khoá" of the list's chip.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import type {
  DescribedField,
  DocumentTypeDescription,
} from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import { CatalogFields } from '../../client/pages/catalogs/fields.js';
import {
  createBody,
  draftOf,
  problemsOf,
  changesOf,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import { ItemImage } from '../../client/pages/catalogs/item-image.js';
import { StateChip } from '../../client/pages/catalogs/list-controls.js';
import {
  STATE_TONES,
  stateOf,
} from '../../client/pages/catalogs/list-model.js';
import { catalogModule } from '../../client/pages/catalogs/modules.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const copy = enUS.catalogs;
// A label no longer carries "Optional"; the reason is found by its name.
const reason = /^Reason for the hold/u;
const place = (module: 'sales' | 'stock', key: string) =>
  catalogModule(module)
    .groups.flatMap((group) => group.places)
    .find((item) => item.key === key)!;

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
const common = (name: string): DescribedField =>
  field(name, 'string', {
    common: true,
    title: `documents.columns.${name}`,
  });

const customer: DocumentTypeDescription = {
  key: 'customer',
  kind: 'catalog',
  title: 'catalogs.types.customer',
  subsystem: 'sales',
  statuses: [],
  fields: [
    common('code'),
    field('name', 'string', { required: true }),
    field('customerType', 'choice', {
      required: true,
      default: 'company',
      options: [
        { value: 'company', title: 'catalogs.options.customerType.company' },
        {
          value: 'individual',
          title: 'catalogs.options.customerType.individual',
        },
      ],
    }),
    field('customerGroup', 'catalog', { catalog: 'customerGroup' }),
    field('territory', 'catalog', { catalog: 'territory' }),
    field('defaultPriceList', 'catalog', { catalog: 'priceList' }),
    field('onHold', 'boolean', { default: 'false' }),
    field('holdReason', 'string', { maxLength: 255 }),
    field('contactName', 'string'),
    field('phone', 'string', { maxLength: 32 }),
    field('email', 'string'),
    field('address', 'text', { maxLength: 1000 }),
    field('taxId', 'string', { maxLength: 32 }),
    field('creditLimit', 'decimal', { min: 0 }),
    field('creditDays', 'integer', { min: 0 }),
  ],
  lines: [],
};

const item: DocumentTypeDescription = {
  key: 'item',
  kind: 'catalog',
  title: 'catalogs.types.item',
  subsystem: 'stock',
  statuses: [],
  fields: [
    common('code'),
    field('name', 'string', { required: true }),
    field('standardPrice', 'decimal', { min: 0 }),
    field('maxDiscount', 'decimal', { min: 0, max: 100 }),
  ],
  lines: [],
};

let held: CatalogDraft;

function Form({
  type,
  start,
}: {
  readonly type: 'customer' | 'item';
  readonly start: CatalogDraft;
}): ReactElement {
  const [draft, setDraft] = useState(start);
  return (
    <CatalogFields
      place={place(type === 'customer' ? 'sales' : 'stock', type)}
      config={CATALOG_CONFIGS[type]!}
      description={type === 'customer' ? customer : item}
      draft={draft}
      onChange={(next) => {
        held = next;
        setDraft(next);
      }}
      mode='edit'
      idPrefix='test'
    />
  );
}

async function render(type: 'customer' | 'item', start: CatalogDraft) {
  const user = userEvent.setup();
  await renderWithApp(
    <RouteTreeProvider routes={[]}>
      <Form type={type} start={start} />
    </RouteTreeProvider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(() => new Response(null, { status: 404 })),
      services: authorizationServices,
    },
  );
  return user;
}

describe('the customer form', () => {
  it('shows the default price list, and the hold reason only while the hold is on', async () => {
    const user = await render('customer', draftOf(customer));
    expect(
      screen.getByRole('combobox', { name: copy.fields.defaultPriceList }),
    ).toBeInTheDocument();
    // The hold sits in a fold, closed until asked: "Hold on transactions", with what it holds beside the title.
    await user.click(
      screen.getByRole('button', { name: /Hold on transactions/u }),
    );
    const hold = screen.getByRole('switch', { name: copy.fields.onHold });
    expect(hold).not.toBeChecked();
    expect(screen.queryByLabelText(reason)).toBeNull();

    await user.click(hold);
    await user.type(screen.getByLabelText(reason), 'Late');
    expect(held.values).toMatchObject({ onHold: 'true', holdReason: 'Late' });

    // Turning the hold off puts the reason away, so it does not outlive the hold.
    await user.click(screen.getByRole('switch', { name: copy.fields.onHold }));
    expect(screen.queryByLabelText(reason)).toBeNull();
    expect(held.values).toMatchObject({ onHold: 'false', holdReason: '' });
  });

  it('sends the hold as true or false, and leaves a reason out when it is empty', () => {
    const start = draftOf(customer);
    expect(start.values.onHold).toBe('false');
    const on = {
      ...start,
      values: { ...start.values, name: 'A', onHold: 'true' },
    };
    expect(createBody(customer, on).values).toMatchObject({
      onHold: true,
    });
    expect(createBody(customer, on).values).not.toHaveProperty('holdReason');
    const off = { ...on, values: { ...on.values, onHold: 'false' } };
    expect(createBody(customer, off).values).toMatchObject({ onHold: false });
    expect(changesOf(customer, off, on)).toEqual({ values: { onHold: true } });
  });
});

describe('the item discount', () => {
  it('refuses more than 100 and less than 0 before asking the server, naming the largest', () => {
    const label = (field: DescribedField) => field.name;
    const problems = (maxDiscount: string) =>
      problemsOf(
        item,
        { values: { name: 'A', maxDiscount }, lines: {} },
        label,
      );
    expect(problems('100')).toEqual({});
    expect(problems('12.5')).toEqual({});
    expect(problems('100.5').maxDiscount).toEqual({
      key: 'catalogs.errors.tooHigh',
      values: { max: 100 },
    });
    expect(problems('-1').maxDiscount?.key).toBe('catalogs.errors.negative');
  });

  it('is typed with a comma or a point and kept as a plain number', async () => {
    const user = await render('item', draftOf(item));
    const box = screen.getByRole('textbox', {
      name: /^Maximum discount/u,
    });
    await user.type(box, '12,5');
    expect(held.values.maxDiscount).toBe('12.5');
  });
});

describe('the state of a record', () => {
  it('is on hold for a customer in use with a hold, and retired wins over the hold', () => {
    expect(stateOf({ active: true, onHold: true })).toBe('onHold');
    expect(stateOf({ active: true, onHold: false })).toBe('active');
    expect(stateOf({ active: false, onHold: true })).toBe('inactive');
    expect(STATE_TONES.onHold).toBe('warning');
  });

  it('draws the chip "On hold", and "Not in use" for a retired customer on hold', async () => {
    await renderWithApp(
      <>
        <StateChip record={{ active: true, onHold: true }} />
        <StateChip record={{ active: false, onHold: true }} />
      </>,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(() => new Response(null, { status: 404 })),
      },
    );
    expect(screen.getByText(copy.state.onHold)).toBeInTheDocument();
    expect(screen.getByText(copy.state.inactive)).toBeInTheDocument();
    expect(screen.queryByText(copy.state.active)).toBeNull();
  });
});

describe("an item's picture", () => {
  const file = (id: string, ext: string, mimeType: string) => ({
    id,
    filename: `${id}.${ext}`,
    ext,
    mimeType,
    size: 10,
    uploadedBy: { id: 'p1', name: 'Lan' },
    createdAt: '2026-11-25T03:00:00.000Z',
    contentUrl: `/main/api/documents/item/records/i1/attachments/${id}/content`,
  });
  const show = (items: unknown[]) =>
    renderWithApp(<ItemImage recordId='i1' name='Pen' />, {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi((call) =>
        call.path === 'documents/item/records/i1/attachments'
          ? { data: { items } }
          : new Response(null, { status: 404 }),
      ),
    });

  it('is the first image among the files, skipping what a browser does not draw', async () => {
    await show([
      file('sheet', 'pdf', 'application/pdf'),
      file('scan', 'tiff', 'image/tiff'),
      file('front', 'png', 'image/png'),
      file('older', 'jpg', 'image/jpeg'),
    ]);
    const image = await screen.findByRole('img', { name: 'Pen' });
    expect(image).toHaveAttribute('src', expect.stringContaining('/front/'));
    expect(screen.getByText(copy.item.imageSet)).toBeInTheDocument();
  });

  it('draws nothing when there is no image: the fields start at the top', async () => {
    await show([file('sheet', 'pdf', 'application/pdf')]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText(copy.item.imageNone)).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(document.querySelector('[data-slot=item-image]')).toBeNull();
  });
});
