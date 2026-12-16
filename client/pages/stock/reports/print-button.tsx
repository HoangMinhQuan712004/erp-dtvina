import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { PrintButton as TemplatePrintButton } from '#components/print/print-button';

/**
 * "In" of the stock books (K3): the thẻ kho, the sổ chi tiết and the bảng tổng hợp on the form of the circular the company keeps its books
 * under. The print screen asks for the same filters as the report screen, and the server reads the book as the person (their view scope),
 * so the page holds what they see. Nothing for someone who may not print (`erp.print`).
 */
const KEYS = {
  card: { tt99: 'tt99.s12dn', tt133: 'tt133.s08dnn' },
  book: { tt99: 'tt99.s10dn', tt133: 'tt133.s06dnn' },
  summary: { tt99: 'tt99.s11dn', tt133: 'tt133.s07dnn' },
} as const;

export function PrintButton({
  report,
  framework,
  params,
  label,
}: {
  readonly report: keyof typeof KEYS;
  /** The circular of the company (`company.framework` of the report); until it is known the button waits. */
  readonly framework: string | undefined;
  readonly params: Readonly<Record<string, string>>;
  readonly label: string;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!framework) return null;
  const key = KEYS[report][framework === 'tt133' ? 'tt133' : 'tt99'];
  const title = t(`print.reports.${key.replace('.', '')}`);
  return (
    <TemplatePrintButton
      label={label}
      title={title}
      className='pointer-coarse:min-h-11'
      target={{
        kind: 'report',
        report: key,
        filters: Object.fromEntries(
          Object.entries(params).filter(([, value]) => value !== ''),
        ),
        fileName: key,
        title,
      }}
    />
  );
}
