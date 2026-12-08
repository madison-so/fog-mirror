import { useCallback, useEffect, useRef, useState } from 'react';

/** Small helper for the fading hint line at the top of the mirror. */
export function useHint() {
  const [hint, setHint] = useState({ text: '', visible: false });
  const timer = useRef(null);
  const show = useCallback((text, ms = 6000) => {
    setHint({ text, visible: true });
    clearTimeout(timer.current);
    if (ms) timer.current = setTimeout(() => setHint(h => ({ ...h, visible: false })), ms);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [hint, show];
}
