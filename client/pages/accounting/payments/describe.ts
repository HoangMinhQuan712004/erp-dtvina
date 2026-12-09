import type {
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';

/** The fields whose label follows the kind of payment (`accountingPayment.labels.<field>.<kind>`). */
const LABELLED = [
  'paymentType',
  'postingDate',
  'modeOfPayment',
  'partyType',
  'party',
  'partyName',
  'partyBankAccount',
  'bankAccount',
  'paidFrom',
  'paidTo',
  'paidFromBankAccount',
  'paidToBankAccount',
  'paidAmount',
  'receivedAmount',
  'chequeNo',
  'chequeDate',
  'expectedDeliveryDate',
  'costCenter',
  'customRemarks',
  'remarks',
  'salesTaxesAndChargesTemplate',
  'purchaseTaxesAndChargesTemplate',
  'isOpening',
] as const;

/**
 * The description the form draws from: the labels follow the kind (the account that "ghi Có" is the customer's debt of a receipt
 * and the cash of a payment), in the words a person who never learnt bookkeeping reads; and the allocation rows get the number of
 * the document they pay, which the table shows in place of its id.
 */
export function describeFor(
  description: DocumentTypeDescription,
  kind: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): DocumentTypeDescription {
  const name = (field: DescribedField): DescribedField => {
    const own = `accountingPayment.labels.${field.name}`;
    const key = `${own}.${kind}`;
    const titled = t(key, { defaultValue: '' });
    if (titled) return { ...field, title: key };
    const common = t(own, { defaultValue: '' });
    return common ? { ...field, title: own } : field;
  };
  return {
    ...description,
    fields: description.fields.map((field) =>
      (LABELLED as readonly string[]).includes(field.name)
        ? name(field)
        : field,
    ),
    lines: description.lines.map((line) =>
      line.key === 'references'
        ? {
            ...line,
            fields: [
              ...line.fields,
              {
                name: 'documentNumber',
                type: 'string',
                title: 'accountingPayment.columns.document',
                common: false,
                filterable: false,
                searchable: false,
              },
            ],
          }
        : line,
    ),
  };
}
