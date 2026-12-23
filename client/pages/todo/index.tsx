import type { ReactElement } from 'react';
import { Navigate } from 'react-router';

/** Route `/todos`, the old "Việc của tôi": the same list is the first tab of "Công việc". */
export default function TodoPage(): ReactElement {
  return <Navigate to='/work?tab=mine' replace />;
}
