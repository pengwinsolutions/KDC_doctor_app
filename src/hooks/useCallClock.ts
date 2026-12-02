import { useEffect, useState } from 'react';
import { LIVE } from '../services/config';
import { useConsultation, elapsedSeconds } from '../store/consultation';

/**
 * A running consultation clock. With a consultation in progress it reports real
 * elapsed time; a screen opened on its own counts up from the blueprint's value (live: from 0).
 */
export function useCallClock(apptId: string, baseline: number): number {
  const active = useConsultation((s) => s.active);
  const live = active?.apptId === apptId ? active : null;
  const [mounted] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  // Live: no running consultation means no demo time either (it counts from 0).
  return live ? elapsedSeconds(live, now) : (LIVE ? 0 : baseline) + Math.max(0, Math.floor((now - mounted) / 1000));
}
