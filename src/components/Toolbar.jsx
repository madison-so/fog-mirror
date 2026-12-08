import { useState } from 'react';

const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function Toolbar({ recording, recSeconds, breathOn, wide, onWide, airOn, onAir, onRecord, onFogHold, onClean, onPhoto, onBreath, onExit }) {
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
        <button type="button" title="Blow on the mic to fog it up" className={breathOn ? 'breath on' : 'breath'} onClick={onBreath}>
          <span className="meter" aria-hidden="true"><i /></span>Breath
        </button>
        <button type="button" title="Camera tracks the pencil in the air" className={airOn ? 'on' : ''} onClick={onAir}>Air</button>
        <button type="button" title="Show the whole camera picture, or fill the screen" className={wide ? 'on' : ''} onClick={onWide}>{wide ? 'Wide' : 'Fill'}</button>
        <button type="button" title="Back to start (Esc)" onClick={onExit}>Exit</button>
      </>}
    </div>
  );
}
