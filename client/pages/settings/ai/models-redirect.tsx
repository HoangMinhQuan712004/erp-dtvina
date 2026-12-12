import type { ReactElement } from 'react';
import { Navigate } from 'react-router';

/** The old "Dịch vụ mô hình" tab now lives inside "Nơi chạy" (docs/design/lam-lai-ai-2.md); its address still works. */
export default function ModelsRedirect(): ReactElement {
  return <Navigate to='/settings/runtimes' replace />;
}
