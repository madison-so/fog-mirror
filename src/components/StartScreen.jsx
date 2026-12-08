const KEYS = [
  ['R', 'record / stop'], ['space', 'fog it up'], ['C', 'wipe it clean'],
  ['S', 'save a photo'], ['D', 'readouts'], ['esc', 'come back here'],
];

export default function StartScreen({ onStart, onNoCamera }) {
  return (
    <div className="start">
      <div>
        <h1>Fog Mirror</h1>
        <div className="script">signing off</div>
        <p>Uses your camera and microphone. Point your index finger to write on the fog (open your hand to stop), open your mouth and breathe “haaa” at it to fog it back up, then record it. Only the mirror ends up in the video.</p>
        <button className="go" type="button" onClick={onStart}>Start</button>
        <div className="alt">No camera? <button type="button" onClick={onNoCamera}>Just write on the fog</button></div>
      </div>
      <div className="keys">
        {KEYS.map(([k, label]) => <div key={k} className="key"><span>{k}</span><span>{label}</span></div>)}
      </div>
    </div>
  );
}
