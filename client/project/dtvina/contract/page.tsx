import { Handshake } from 'lucide-react';
import type { ReactElement } from 'react';

import { EmptyPage } from '../crm/empty-page.js';

export default function ContractPage(): ReactElement {
  return <EmptyPage title='dtvContract.title' icon={Handshake} />;
}
