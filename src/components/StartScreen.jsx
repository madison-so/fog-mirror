// Opening page: soft blue/cream striped paper, and a paper card with an embossed scalloped badge
// holding a flat, block-print style tulip (dusty blue petals, sage leaves).

const KEYS = [
  ['R', 'record / stop'], ['space', 'fog it up'], ['C', 'wipe it clean'],
  ['S', 'save a photo'], ['D', 'readouts'], ['esc', 'come back here'],
];

const BLUE = '#93a7d3', SAGE = '#899a78', STEM = '#7a8b69';

function Wallpaper() {
  return (
    <svg className="wallpaper" aria-hidden="true" width="100%" height="100%">
      <defs>
        <pattern id="stripes" width="46" height="10" patternUnits="userSpaceOnUse">
          <rect width="46" height="10" fill="#efe9dd" />
          <rect x="0" width="19" height="10" fill="#bccbd3" />
        </pattern>
        <filter id="grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix values="0 0 0 0 .45  0 0 0 0 .42  0 0 0 0 .36  0 0 0 .22 0" />
        </filter>
        <radialGradient id="vignette" cx="50%" cy="45%" r="75%">
          <stop offset="55%" stopColor="#7d7764" stopOpacity="0" />
          <stop offset="100%" stopColor="#6e6a58" stopOpacity=".28" />
        </radialGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#stripes)" />
      <rect width="100%" height="100%" filter="url(#grain)" />
      <rect width="100%" height="100%" fill="url(#vignette)" />
    </svg>
  );
}

// Wavy "scalloped" badge outline, like a pressed paper seal.
function scallop(cx, cy, rx, ry, waves, depth) {
  const pts = [];
  for (let i = 0; i <= 360; i++) {
    const t = (i / 360) * Math.PI * 2, k = 1 + depth * Math.cos(waves * t);
    pts.push(`${(cx + Math.cos(t) * rx * k).toFixed(2)},${(cy + Math.sin(t) * ry * k).toFixed(2)}`);
  }
  return 'M' + pts.join('L') + 'Z';
}

// Flat block-print tulip: a big blue bloom, two side buds, four sage leaves.
function Tulip() {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      {/* stems */}
      <path d="M60,58 C60,80 61,102 60,126" fill="none" stroke={STEM} strokeWidth="2.6" />
      <path d="M60,98 C50,90 43,80 41,66" fill="none" stroke={STEM} strokeWidth="1.8" />
      <path d="M60,92 C70,84 77,74 79,60" fill="none" stroke={STEM} strokeWidth="1.8" />
      {/* leaves */}
      <g fill={SAGE}>
        <path d="M60,120 C46,111 35,94 33,74 C45,84 55,99 60,114 Z" />
        <path d="M60,108 C73,100 84,86 88,68 C76,76 66,89 60,103 Z" />
        <path d="M60,128 C50,127 41,121 36,112 C46,113 55,119 60,125 Z" />
        <path d="M60,128 C70,127 79,121 84,112 C74,113 65,119 60,125 Z" />
      </g>
      <g fill="none" stroke="#c6d0b8" strokeWidth=".8" opacity=".9">
        <path d="M58,113 C50,103 43,92 37,80" /><path d="M62,102 C70,93 77,84 84,73" />
      </g>
      {/* side buds */}
      <g fill={BLUE}>
        <path d="M41,67 C36,62 36,53 41,47 C46,53 46,62 41,67 Z" />
        <path d="M79,61 C74,56 74,47 79,41 C84,47 84,56 79,61 Z" />
      </g>
      <g fill={SAGE}>
        <path d="M41,68 C38,66 37,63 38,61 C40,62 41,65 41,68 Z" /><path d="M41,68 C44,66 45,63 44,61 C42,62 41,65 41,68 Z" />
        <path d="M79,62 C76,60 75,57 76,55 C78,56 79,59 79,62 Z" /><path d="M79,62 C82,60 83,57 82,55 C80,56 79,59 79,62 Z" />
      </g>
      {/* main bloom: back petal, two side petals, front cup */}
      <g fill={BLUE}>
        <path d="M60,12 C53,20 51,33 53,46 L67,46 C69,33 67,20 60,12 Z" />
        <path d="M42,20 C37,33 39,47 52,54 C57,49 57,40 55,31 C52,25 47,22 42,20 Z" />
        <path d="M78,20 C83,33 81,47 68,54 C63,49 63,40 65,31 C68,25 73,22 78,20 Z" />
        <path d="M45,38 C45,50 51,58 60,58 C69,58 75,50 75,38 C69,45 51,45 45,38 Z" />
      </g>
      <g fill="none" stroke="#e9eef8" strokeWidth=".9" opacity=".8">
        <path d="M60,20 L60,40" /><path d="M47,30 C49,38 51,44 54,49" /><path d="M73,30 C71,38 69,44 66,49" />
      </g>
      {/* sepals under the bloom */}
      <g fill={SAGE}>
        <path d="M60,58 C55,58 51,61 50,64 C54,64 58,62 60,58 Z" /><path d="M60,58 C65,58 69,61 70,64 C66,64 62,62 60,58 Z" />
      </g>
    </g>
  );
}

function Badge() {
  return (
    <svg className="badge" viewBox="0 0 200 220" aria-hidden="true">
      <defs>
        <filter id="emboss" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.2" floodColor="#5c5543" floodOpacity=".22" />
        </filter>
      </defs>
      <path d={scallop(100, 110, 88, 98, 26, 0.035)} fill="#f7f3eb" stroke="#c7bca8" strokeWidth="1.2" filter="url(#emboss)" />
      <path d={scallop(100, 110, 80, 90, 26, 0.035)} fill="none" stroke="#a9b6c9" strokeWidth="1" />
      <ellipse cx="100" cy="110" rx="70" ry="80" fill="none" stroke="#d8cfbf" strokeWidth=".8" />
      <g transform="translate(28 26) scale(1.2)"><Tulip /></g>
    </svg>
  );
}

export default function StartScreen({ onStart, onNoCamera }) {
  return (
    <div className="start">
      <Wallpaper />
      <main className="card">
        <Badge />
        <div className="kicker">Breathe &nbsp;·&nbsp; Write &nbsp;·&nbsp; Fade</div>
        <h1>Fog <em>Mirror</em></h1>
        <div className="script">signing off</div>
        <p className="how">Breathe “haaa” to steam up the glass, point a finger to write, knock-wipe with a fist, then record. Only the mirror is filmed.</p>
        <button className="go" type="button" onClick={onStart}>Begin</button>
        <div className="alt"><button type="button" onClick={onNoCamera}>or just write on the fog</button></div>
        <p className="note">Uses your camera and microphone</p>
      </main>
      <div className="keys">
        {KEYS.map(([k, label]) => <div key={k} className="key"><span>{k}</span><span>{label}</span></div>)}
      </div>
    </div>
  );
}
