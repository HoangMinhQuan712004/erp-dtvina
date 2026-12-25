/** The page of an address that has moved: straight on, keeping what was asked for. */
import type { ReactElement } from 'react';
import { Navigate, useLocation, useParams } from 'react-router';

export const movedTo =
  (to: string) =>
  function Moved(): ReactElement {
    const { search } = useLocation();
    // The old history of one item's prices had the item in its path.
    const { item } = useParams();
    return <Navigate to={`${to}${item ? `?item=${encodeURIComponent(item)}` : search}`} replace state={{ tab: true }} />;
  };
