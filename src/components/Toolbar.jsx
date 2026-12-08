import { useState } from 'react';

const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function Toolbar({ recording, recSeconds, breathOn, onRecord, onFogHold, onClean, onPhoto, onBreath, onExit }) {
  const [fogging, setFogging] = useState(false);
  const fogOn = e => { e.preventDefault(); setFogging(true); onFogHold(true); };
  const fogOff = () => { setFogging(false); onFogHold(false); };

  return (
    <div className="tray">
      <button id="recBtn" type="button" title="Record the mirror (R)" onClick={onRecord}>
        <span className="dot" />{recording ? `Stop ${fmt(recSeconds)}` : 'Record'}
      </button>
      {!recording && <>
        <button type="button" title="Hold to fog it up (space)" className={fogging ? 'on' : ''}
          onPointerDown={fogOn} onPointerUp={fogOff} onPointerCancel={fogOff} onPointerLeave={fogOff}>Fog</button>
        <button type="button" title="Wipe it clean (C)" onClick={onClean}>Clean</button>
        <button type="button" title="Save a photo (S)" onClick={onPhoto}>Photo</button>
        <button type="button" title="Blow on the mic to fog it up" className={breathOn ? 'on' : ''} onClick={onBreath}>Breath</button>
        <button type="button" title="Back to start (Esc)" onClick={onExit}>Exit</button>
      </>}
    </div>
  );
}
