import type { Translate } from '../excel/service.js';
import type { ScenarioSpec } from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';
import { RFQ_SCENARIO } from './rfq-send.js';

/** The words of the letter that asks a supplier for prices: System settings › Thông báo keeps them and their switch. */

const words = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key: `purchasingDocs.rfqMailTemplates.${key}`,
  defaultValue,
});

export function renderRfqMail(
  values: {
    readonly number: string;
    readonly company: string;
    readonly supplier: string;
  },
  t: Translate,
): { subject: string; body: string } {
  return {
    subject: t('purchasingDocs.rfqMail.subject', { ...values }),
    body: t('purchasingDocs.rfqMail.body', { ...values }),
  };
}

export function rfqScenarios(): ScenarioSpec[] {
  const sample = {
    number: 'YCBG-2026-00012',
    company: 'Công ty Mẫu',
    supplier: 'Công ty Vật liệu Minh Phát',
  };
  return [
    {
      id: RFQ_SCENARIO,
      group: 'record',
      category: words('category', 'Purchasing'),
      name: words('name', 'Request for quotation'),
      trigger: words('trigger', 'A person sends an approved request'),
      recipients: words('recipients', 'The suppliers chosen on the request'),
      channels: ['email'],
      content: {
        titleKey: 'purchasingDocs.rfqMail.subject',
        bodyKey: 'purchasingDocs.rfqMail.body',
        variables: (['number', 'company', 'supplier'] as const).map((name) => ({
          name,
          description: words(`variables.${name}`, name),
          sample: sample[name],
        })),
        appended: [],
        sample: (t) => {
          const letter = renderRfqMail(sample, t);
          return { title: letter.subject, body: letter.body };
        },
      },
    } satisfies ScenarioSpec,
  ];
}
