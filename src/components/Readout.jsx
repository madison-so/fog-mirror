import { useEffect, useState } from 'react';

/** Debug readouts (press D). */
export default function Readout({ engineRef }) {
  const [info, setInfo] = useState(null);
  useEffect(() => {
    const id = setInterval(() => setInfo(engineRef.current?.debugInfo() ?? null), 300);
    return () => clearInterval(id);
  }, [engineRef]);
  if (!info) return null;
  return (
    <pre className="readout">{
`fps      ${info.fps}
size     ${info.size}
camera   ${info.camera ? 'on' : 'off'}  mic ${info.mic ? 'on' : 'off'}
video    ${info.video}  zoom ${info.zoom}
view     ${info.view}
pencil   ${info.pencil ? 'yes (fingers ignored)' : 'not yet'}  hover ${info.hover}
air      ${info.air}
breath   ${info.breath}
record   ${info.recording ? 'on' : 'off'}  ${info.format}`}</pre>
  );
}
