import type { Translate } from '../excel/service.js';
import type { ScenarioSpec } from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';

/**
 * The words of the letter that sends a quotation to a customer: System settings › Thông báo keeps them and their switch
 * (the same way as the request for quotation, `purchasing/rfq-mail.ts`).
 */

/** The kind of notice in System settings › Thông báo. */
export const QUOTATION_SCENARIO = 'erp2.sales.quotation';

const words = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key: `salesDocs.quotationMailTemplates.${key}`,
  defaultValue,
});

export function renderQuotationMail(
  values: {
    readonly number: string;
    readonly company: string;
    readonly customer: string;
  },
  t: Translate,
): { subject: string; body: string } {
  return {
    subject: t('salesDocs.quotationMail.subject', { ...values }),
    body: t('salesDocs.quotationMail.body', { ...values }),
  };
}

export function quotationScenarios(): ScenarioSpec[] {
  const sample = {
    number: 'BG-2026-00012',
    company: 'Công ty Mẫu',
    customer: 'Công ty TNHH Minh Long',
  };
  return [
    {
      id: QUOTATION_SCENARIO,
      group: 'record',
      category: words('category', 'Sales'),
      name: words('name', 'Quotation'),
      trigger: words('trigger', 'A person sends an open quotation to the customer'),
      recipients: words('recipients', 'The addresses chosen in the send box'),
      channels: ['email'],
      content: {
        titleKey: 'salesDocs.quotationMail.subject',
        bodyKey: 'salesDocs.quotationMail.body',
        variables: (['number', 'company', 'customer'] as const).map((name) => ({
          name,
          description: words(`variables.${name}`, name),
          sample: sample[name],
        })),
        appended: [],
        sample: (t) => {
          const letter = renderQuotationMail(sample, t);
          return { title: letter.subject, body: letter.body };
        },
      },
    } satisfies ScenarioSpec,
  ];
}
