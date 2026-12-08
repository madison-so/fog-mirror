// Opening page: vintage botanical. Striped cream wallpaper with hand-drawn rose sprigs,
// a paper card with a line-drawn poppy, thin serif + script, and a row of Delft-style tiles.

const KEYS = [
  ['R', 'record / stop'], ['space', 'fog it up'], ['C', 'wipe it clean'],
  ['S', 'save a photo'], ['D', 'readouts'], ['esc', 'come back here'],
];

// A small hand-drawn rose sprig with a bud, leaves and a ribbon (drawn around 0,0).
function Sprig() {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {/* stems */}
      <path d="M0,5 C-1,24 2,44 -2,72" /><path d="M1,7 C5,27 7,46 7,66" /><path d="M1,15 C7,9 11,3 14,-4" />
      {/* open rose: cup, side petals, inner petals, centre swirl, sepals */}
      <path d="M-9,-2 C-9,6 9,6 9,-2" /><path d="M-6,1 C-3,3.5 3,3.5 6,1" />
      <path d="M-9,-2 C-12,-8 -7,-13 -2,-11" /><path d="M9,-2 C12,-8 7,-13 2,-11" />
      <path d="M-6,-4 C-5,-9 5,-9 6,-4 C4,-1.5 -4,-1.5 -6,-4" />
      <path d="M-2,-6 C0,-8 3,-6 1,-4.2 C-0.8,-3.4 -2,-5 0,-5.4" />
      <path d="M-3,4.5 L-7,8.5" /><path d="M3,4.5 L7,8.5" />
      {/* bud */}
      <path d="M14,-4 C10.5,-7 11.5,-12 14,-14 C16.5,-12 17.5,-7 14,-4 Z" /><path d="M14,-4 L11,-1.5" /><path d="M14,-4 L17,-1.5" />
      {/* leaves with midribs */}
      <path d="M-1,22 C-10,17 -16,23 -18,29 C-10,31 -4,28 -1,22 Z" /><path d="M-3,23.5 L-15,28.5" />
      <path d="M3,31 C12,25 18,30 19,36 C11,38 6,36 3,31 Z" /><path d="M5,32 L17,35.5" />
      <path d="M-1.5,45 C-9,43 -13,48 -14,52 C-8,53 -4,50 -1.5,45 Z" /><path d="M-3,46.5 L-12,51" />
      <path d="M8,10 C12,8 15,10 15,12 C12,13 10,12 8,10 Z" />
      {/* ribbon */}
      <path d="M0,56 C-6,51 -11,55 -7,59 C-4,62 -1,59 0,56 C6,51 11,55 7,59 C4,62 1,59 0,56" />
      <path d="M0,56 C-3,62 -5,68 -9,74" /><path d="M0,56 C2,63 4,69 7,75" />
    </g>
  );
}

function Wallpaper() {
  return (
    <svg className="wallpaper" aria-hidden="true" width="100%" height="100%">
      <defs>
        <pattern id="paper-stripes" width="320" height="320" patternUnits="userSpaceOnUse">
          <g stroke="#6f7f8b" strokeWidth="1.2" opacity=".75">
            <line x1="1" y1="0" x2="1" y2="320" /><line x1="5" y1="0" x2="5" y2="320" />
            <line x1="161" y1="0" x2="161" y2="320" /><line x1="165" y1="0" x2="165" y2="320" />
          </g>
          <g stroke="#5b6b79" strokeWidth=".85" opacity=".75">
            <g transform="translate(83 80) scale(1.35)"><Sprig /></g>
            <g transform="translate(243 230) scale(-1.35 1.35)"><Sprig /></g>
          </g>
        </pattern>
        <radialGradient id="paper-vignette" cx="50%" cy="45%" r="75%">
          <stop offset="55%" stopColor="#8f8a76" stopOpacity="0" />
          <stop offset="100%" stopColor="#6e6a58" stopOpacity=".38" />
        </radialGradient>
      </defs>
      <rect width="100%" height="100%" fill="#ebe5da" />
      <rect width="100%" height="100%" fill="url(#paper-stripes)" />
      <rect width="100%" height="100%" fill="url(#paper-vignette)" />
    </svg>
  );
}

// Line-drawn poppy: a cupped bloom with ruffled petals, a drooping bud and a feathery leaf.
function Poppy() {
  return (
    <svg className="poppy" viewBox="0 0 220 210" aria-hidden="true">
      <g fill="none" stroke="#3b4653" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">
        {/* back petal */}
        <path d="M70,78 C64,58 66,36 82,26 C88,22 92,24 96,20 C102,15 110,16 114,18 C120,14 130,18 134,22 C150,30 158,56 150,78" />
        <path d="M110,20 C108,34 108,46 110,56" opacity=".45" /><path d="M88,28 C92,40 96,50 100,58" opacity=".35" /><path d="M134,26 C128,38 124,48 120,58" opacity=".35" />
        {/* seed pod and stamens */}
        <path d="M100,62 C102,54 118,54 120,62" />
        <path d="M104,57 L101,50 M110,55.5 L110,48 M116,57 L119,50 M107,56 L105,49.5 M113,56 L115,49.5" opacity=".7" />
        {/* front petals */}
        <path d="M110,104 C92,104 70,96 66,80 C62,66 74,58 86,62 C90,56 100,58 104,64 C108,74 110,90 110,104" />
        <path d="M110,104 C128,104 150,96 154,80 C158,66 146,58 134,62 C130,56 120,58 116,64 C112,74 110,90 110,104" />
        <path d="M80,68 C88,80 98,94 107,102" opacity=".45" /><path d="M140,68 C132,80 122,94 113,102" opacity=".45" />
        <path d="M72,82 C82,90 94,98 104,102" opacity=".3" /><path d="M148,82 C138,90 126,98 116,102" opacity=".3" />
        {/* stem with fine hairs */}
        <path d="M110,104 C113,130 104,160 112,206" />
        <path d="M111,120 l3,-2 M109,134 l-3,-2 M108,148 l3,-2 M107,164 l-3,-1.5 M109,184 l3,-2" opacity=".6" />
        {/* drooping bud */}
        <path d="M110,150 C132,142 160,130 170,112 C174,104 172,98 168,96" />
        <path d="M168,96 C160,94 156,84 160,78 C166,74 174,80 174,88 C174,94 172,96 168,96 Z" />
        <path d="M162,80 C166,86 168,92 168,96" opacity=".5" />
        {/* feathery leaf */}
        <path d="M110,180 C100,172 92,170 84,172 C88,175 88,178 84,180 C90,182 92,186 88,190 C96,190 104,186 110,180" />
        <path d="M110,180 C100,180 92,181 86,183" opacity=".5" />
      </g>
    </svg>
  );
}

// Delft-style tiles with hand-painted blue motifs.
function Tile({ kind }) {
  const blue = '#45598a';
  return (
    <svg className="tile" viewBox="0 0 48 48" aria-hidden="true">
      <rect x=".5" y=".5" width="47" height="47" rx="2" fill="#f5f4ef" stroke="#c9ccd1" />
      <g fill={blue}>{[[4, 4], [44, 4], [4, 44], [44, 44]].map(([x, y]) => <g key={x + '-' + y}>
        <circle cx={x} cy={y} r="1.1" /><circle cx={x + (x < 24 ? 3 : -3)} cy={y} r=".6" /><circle cx={x} cy={y + (y < 24 ? 3 : -3)} r=".6" /></g>)}</g>
      <g fill="none" stroke={blue} strokeWidth=".9" strokeLinecap="round" strokeLinejoin="round">
        {kind === 'flower' && <>
          <path d="M24,38 C23,31 25,26 24,20" /><path d="M24,30 C20,28 18,30 17,32 C20,33 22,32 24,30" />
          <circle cx="24" cy="16" r="2" /><circle cx="20.5" cy="14" r="2.2" /><circle cx="27.5" cy="14" r="2.2" /><circle cx="22" cy="10.5" r="2.2" /><circle cx="26" cy="10.5" r="2.2" />
        </>}
        {kind === 'sprig' && <>
          <path d="M16,38 C20,30 26,22 33,12" /><path d="M22,30 C18,26 14,27 13,29" /><path d="M26,24 C30,21 34,22 35,24" />
          <path d="M29,18 C26,15 23,16 22,18" /><circle cx="33" cy="11" r="2.4" /><circle cx="13" cy="29" r="1.4" />
        </>}
        {kind === 'bird' && <>
          <path d="M14,27 C18,22 26,21 31,24 C28,27 21,29 14,27 Z" /><path d="M31,24 L38,22" />
          <path d="M22,23 C21,16 24,11 29,10 C27,15 26,19 24,23" /><path d="M14,27 L9,31 M14,27 L10,33" />
        </>}
        {kind === 'pair' && <>
          <path d="M18,38 C20,30 22,24 21,16" /><path d="M28,38 C27,31 28,25 30,19" />
          <path d="M21,16 C17,14 17,9 21,8 C24,9 25,14 21,16 Z" /><path d="M30,19 C27,15 29,11 32,11 C35,13 33,18 30,19 Z" />
          <path d="M20,28 C16,27 14,29 14,31" /><path d="M28,30 C32,28 34,29 35,31" />
        </>}
      </g>
    </svg>
  );
}

export default function StartScreen({ onStart, onNoCamera }) {
  return (
    <div className="start">
      <Wallpaper />
      <main className="card">
        <Poppy />
        <h1>Fog <em>Mirror</em></h1>
        <div className="script">signing off</div>
        <div className="rule" aria-hidden="true"><span /><svg viewBox="0 0 20 20"><g fill="none" stroke="#6b7b6a" strokeWidth="1"><circle cx="10" cy="10" r="2.5" />
          <path d="M10,7.5 C8,4 12,4 10,7.5 M12.5,10 C16,8 16,12 12.5,10 M10,12.5 C12,16 8,16 10,12.5 M7.5,10 C4,12 4,8 7.5,10" /></g></svg><span /></div>
        <p className="lede">Breathe on the glass. Leave a little note. Let it fade.</p>
        <p className="how">Breathe “haaa” to steam up the glass, point a finger to write, then record. Only the mirror is filmed.</p>
        <button className="go" type="button" onClick={onStart}>Begin</button>
        <div className="alt"><button type="button" onClick={onNoCamera}>or just write on the fog</button></div>
        <div className="tiles" aria-hidden="true"><Tile kind="flower" /><Tile kind="bird" /><Tile kind="sprig" /><Tile kind="pair" /><Tile kind="flower" /></div>
        <p className="note">Uses your camera and microphone</p>
      </main>
      <div className="keys">
        {KEYS.map(([k, label]) => <div key={k} className="key"><span>{k}</span><span>{label}</span></div>)}
      </div>
    </div>
  );
}
