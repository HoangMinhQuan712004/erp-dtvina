import { useEffect, useState } from 'react';

/** The time "Chờ 20 giờ" is counted to: read once when the screen opens, then every minute while it stays open. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
