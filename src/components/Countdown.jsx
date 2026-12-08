import { useEffect, useState } from 'react';

/** 3-2-1 before recording. It's an HTML overlay, so it never appears in the video. */
export default function Countdown() {
  const [n, setN] = useState(3);
  useEffect(() => {
    const id = setInterval(() => setN(v => Math.max(1, v - 1)), 800);
    return () => clearInterval(id);
  }, []);
  return <div className="count">{n}</div>;
}
