import type { ReactElement } from 'react';

import {
  PartyShortForm,
  type PartyShortFormProps,
  type PartyShortSpec,
} from './party-short.js';

/** The supplier form of a project of short forms (storage/ui-workflow/qt-bo-o/mau-nha-cung-cap). */
const SUPPLIER: PartyShortSpec = {
  owner: 'supplier',
  kindField: 'supplierType',
  groupField: 'supplierGroup',
  detailsField: 'supplierDetails',
  contact: ['contactPerson', 'phone', 'email', 'address'],
  taxMatchesPath: 'purchasing/supplierTaxMatches',
  notesClass: '[&_textarea]:min-h-16!',
};

export function SupplierShortForm(props: PartyShortFormProps): ReactElement {
  return <PartyShortForm {...props} spec={SUPPLIER} />;
}
