// FogEngine: everything that isn't UI.
// WebGL fog rendering, index-finger tracking, touch / mouse input, mic, photos and canvas recording.
// The React components only call the public methods at the bottom of the class.
import { QUAD_VS, SH, STAMP_VS, STAMP_FS } from './shaders.js';

const MS = 0.5;      // mask resolution relative to the canvas
const PEN = 9.2;     // base line width for touch / mouse, CSS px
const AIR = 14;      // base line width for finger drawing, CSS px
const WIPE_MIN = 34;  // smallest knock-wipe radius, CSS px (it grows with the hand's size on camera)
const REVEAL_DELAY = 1000, REVEAL_FADE = 4;     // 1 s after the last stroke the mirror starts clearing; fully clear 5 s after it
// "Pointing" = index finger straight while the other fingers are curled. Straightness is the cosine of the
// bend at the finger's middle joint (1 = perfectly straight). Hysteresis: start above ON, stop below OFF.
const IDX_ON = 0.82, IDX_OFF = 0.6, CURL = 0.45;
const CONFIRM = 2;   // frames the point must hold before ink starts (ignores passing gestures)
const RELEASE = 2;   // frames the pen must stay up before the stroke ends (rides out tracking jitter)
const LAG = 3;       // samples held back, so the flick when you let go can be dropped (no hooks/tails); must be > RELEASE

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };
const cover = (sw, sh, w, h) => { const r = Math.max(w / sw, h / sh), cw = w / r, ch = h / r; return [(sw - cw) / 2, (sh - ch) / 2, cw, ch]; };
// "contain": the whole camera frame fits on screen (crop rectangle can be bigger than the video)
const contain = (sw, sh, w, h) => { const r = Math.min(w / sw, h / sh), cw = w / r, ch = h / r; return [(sw - cw) / 2, (sh - ch) / 2, cw, ch]; };
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: (a.r + b.r) / 2, h: a.h });

// Smooth strokes: a quadratic curve through midpoints, so lines bend instead of making corners.
class Stroker {
  constructor(stamp) { this.stamp = stamp; this.pts = []; }
  reset() { const P = this.pts; if (P.length >= 2) this.seg(mid(P[P.length - 2], P[P.length - 1]), P[P.length - 1], P[P.length - 1]); this.pts = []; }
  add(p) {
    const P = this.pts; P.push(p); if (P.length > 4) P.shift();
    const n = P.length;
    if (n === 1) { this.stamp(p.x, p.y, p.r, p.h); return; }
    if (n === 2) { this.seg(P[0], P[0], mid(P[0], P[1])); return; }
    this.seg(mid(P[n - 3], P[n - 2]), P[n - 2], mid(P[n - 2], P[n - 1]));
  }
  seg(a, c, b) {
    const len = Math.hypot(c.x - a.x, c.y - a.y) + Math.hypot(b.x - c.x, b.y - c.y);
    const steps = Math.max(1, Math.ceil(len / Math.max(0.6, Math.min(a.r, b.r) * 0.18)));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      this.stamp(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y, a.r + (b.r - a.r) * t, a.h);
    }
  }
}

// One Euro filter: removes camera-tracking jitter when moving slowly, stays responsive when moving fast.
class OneEuro {
  constructor(minCut = 1.4, beta = 0.012, dCut = 1) { Object.assign(this, { minCut, beta, dCut, x: null, dx: 0, t: 0 }); }
  a(c, dt) { const tau = 1 / (2 * Math.PI * c); return 1 / (1 + tau / dt); }
  f(v, t) {
    if (this.x === null) { this.x = v; this.t = t; return v; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    this.dx += this.a(this.dCut, dt) * ((v - this.x) / dt - this.dx);
    this.x += this.a(this.minCut + this.beta * Math.abs(this.dx), dt) * (v - this.x); return this.x;
  }
  reset() { this.x = null; this.dx = 0; }
}

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const HAND_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
// Breath = mouth held open (jawOpen) or rounded like blowing (mouthFunnel), 0..1. Hysteresis + must be held.
const MOUTH_ON = 0.42, MOUTH_OFF = 0.28, MOUTH_HOLD = 0.25;

function makeScene() { // a warm bathroom shown when there's no camera
  const c = mk(1280, 800), x = c.getContext('2d');
  let g = x.createLinearGradient(0, 0, 0, 800); g.addColorStop(0, '#e9c9a8'); g.addColorStop(1, '#c99b78'); x.fillStyle = g; x.fillRect(0, 0, 1280, 800);
  g = x.createRadialGradient(330, 170, 10, 330, 170, 520); g.addColorStop(0, 'rgba(255,240,210,1)'); g.addColorStop(0.25, 'rgba(255,226,180,.65)'); g.addColorStop(1, 'rgba(255,220,180,0)');
  x.fillStyle = g; x.fillRect(0, 0, 1280, 800);
  x.fillStyle = '#e6e9ea'; x.fillRect(0, 520, 1280, 280); x.strokeStyle = 'rgba(120,130,135,.35)'; x.lineWidth = 3;
  for (let i = 0; i <= 1280; i += 80) { x.beginPath(); x.moveTo(i, 520); x.lineTo(i, 800); x.stroke(); }
  for (let j = 520; j <= 800; j += 80) { x.beginPath(); x.moveTo(0, j); x.lineTo(1280, j); x.stroke(); }
  x.fillStyle = '#8fb3a6'; x.fillRect(820, 300, 150, 330);
  x.fillStyle = '#4f6b4a'; for (let i = 0; i < 9; i++) { x.beginPath(); x.ellipse(1060 + Math.cos(i) * 40, 330 + i * 14, 16, 60, i * 0.7, 0, 7); x.fill(); }
  return c;
}

export function pickRecordingType() {
  if (typeof window === 'undefined' || !window.MediaRecorder) return null;
  return ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find(t => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) || '';
}

export default class FogEngine {
  /** @param {HTMLCanvasElement} canvas  @param {HTMLVideoElement} video  @param {{onRecordingDone?:(blob:Blob,ext:string)=>void}} opts */
  constructor(canvas, video, opts = {}) {
    this.canvas = canvas; this.video = video; this.opts = opts;
    this.touchDev = matchMedia('(pointer:coarse)').matches;
    this.tablet = this.touchDev && Math.min(screen.width, screen.height) >= 700;

    // preserveDrawingBuffer keeps the last frame readable for photos and Safari's canvas recording
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL is not available');
    this.gl = gl;
    this.extMax = gl.getExtension('EXT_blend_minmax');
    this.maxPoint = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1] || 64;

    this.P = {}; for (const k in SH) this.P[k] = this.program(QUAD_VS, SH[k], 'p');
    this.P.stamp = this.program(STAMP_VS, STAMP_FS, 'a');
    this.quadBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.pointBuf = gl.createBuffer();
    this.srcTex = this.newTex(1, 1); this.dropsTex = this.newTex(1, 1);

    this.scene = makeScene();
    this.W = 0; this.H = 0; this.DPR = 1;
    this.stamps = [];
    // The mirror starts clearing 1 s after the last stroke. Writing during the fade pauses it,
    // and it carries on from the same point 1 s after you stop.
    this.reveal = 'idle'; this.revealAt = 0; this.revealLeft = 0; this.revealP = 0; this.revealP0 = 0; this.revealStart = 0;
    this.stampFn = (x, y, r, hard) => {
      if (this.reveal === 'idle') { this.reveal = 'armed'; this.revealAt = performance.now() + REVEAL_DELAY; this.revealP0 = 0; this.revealLeft = 0; this.revealP = 0; }
      else if (this.reveal === 'armed') this.revealAt = performance.now() + REVEAL_DELAY;   // still writing: wait for the last stroke
      else if (this.reveal === 'clearing' || this.reveal === 'paused') {   // writing pauses the fade
        this.reveal = 'paused'; this.revealP0 = this.revealP; this.revealAt = performance.now() + REVEAL_DELAY;
      }
      this.stamps.push(x * MS, y * MS, Math.min(this.maxPoint, r * 2 * MS), hard);
    };

    // state
    this.camOn = false; this.srcDirty = true;
    this.fogHeld = false; this.fogBurstT = 0; this.fogAcc = 0; this.cleanReq = false;
    this.breathOn = false; this.breath = 0; this.openT = 0; this.breathT = 0;
    this.face = null; this.faceState = 'off'; this.faceTick = 0; this.lastFaceVT = -1;
    this.mouth = { x: 0.5, y: 0.6, open: 0, avg: 0, seen: false, active: false };
    this.wide = false; this.zoomInfo = 'n/a';   // Fill by default
    this.actx = null; this.micTrack = null;
    this.recorder = null; this.recStart = 0;
    this.ptrs = new Map();
    // camera hand tracking
    this.landmarker = null; this.trackerState = 'off'; this.lastVT = -1; this.slots = [null, null]; this.handTxt = '–';
    this.cursors = opts.cursors || [];
    this.dispCrop = [0, 0, 1, 1];
    this.fps = 60; this.last = performance.now();

    this.bindInput();
    this.onResize = () => this.resize();
    addEventListener('resize', this.onResize); window.visualViewport?.addEventListener('resize', this.onResize);
    this.resize();
    this.cleanReq = true;   // the mirror starts clean; breathing fogs it
    this.raf = requestAnimationFrame(t => this.frame(t));
  }

  // ---------- GL helpers ----------
  compile(type, src) { const gl = this.gl, s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  program(vs, fs, attr) {
    const gl = this.gl, p = gl.createProgram();
    gl.attachShader(p, this.compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, this.compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
    return { p, u, loc: gl.getAttribLocation(p, attr) };
  }
  newTex(w, h) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); return t;
  }
  newFbo(w, h) {
    const gl = this.gl, t = this.newTex(w, h), f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { t, f, w, h };
  }
  bindTex(unit, t, loc) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); }
  upload(t, src) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); }
  pass(prog, target, setup) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.f : null); gl.viewport(0, 0, target ? target.w : this.W, target ? target.h : this.H);
    gl.useProgram(prog.p); setup(prog.u);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf); gl.enableVertexAttribArray(prog.loc); gl.vertexAttribPointer(prog.loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // ---------- sizing ----------
  resize() {
    if (this.recorder) return; // keep the video size steady while recording
    const gl = this.gl, c = this.canvas;
    const cw = c.clientWidth || innerWidth, ch = c.clientHeight || innerHeight;
    let dpr = Math.min(devicePixelRatio || 1, this.tablet ? 2 : (this.touchDev ? 1.25 : 1.5));
    dpr = Math.min(dpr, 2560 / Math.max(cw, ch));
    const W = Math.round(cw * dpr), H = Math.round(ch * dpr);
    if (W === this.W && H === this.H) return;
    this.DPR = dpr; this.W = W; this.H = H; c.width = W; c.height = H;
    const old = this.maskA; this.MW = Math.round(W * MS); this.MH = Math.round(H * MS);
    this.maskA = this.newFbo(this.MW, this.MH); this.maskB = this.newFbo(this.MW, this.MH);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskA.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (old) this.pass(this.P.decay, this.maskA, u => { this.bindTex(0, old.t, u.uT); gl.uniform1f(u.uDec, 0); gl.uniform1f(u.uLocal, 0); gl.uniform1f(u.uClear, 0); });
    this.blurA = this.newFbo(Math.max(8, Math.round(W / 6)), Math.max(8, Math.round(H / 6))); this.blurB = this.newFbo(this.blurA.w, this.blurA.h);
    this.buildDrops(); this.srcDirty = true;
  }
  buildDrops() { // condensation beads shown while fogging
    const { W, H, DPR } = this, c = mk(W, H), x = c.getContext('2d'), n = (W * H) / (1100 * DPR);
    for (let i = 0; i < n; i++) {
      const big = Math.random() < 0.05, r = (big ? 2.5 + Math.random() * 4 : 0.6 + Math.random() * 1.7) * DPR, px = Math.random() * W, py = Math.random() * H;
      x.fillStyle = 'rgba(40,50,55,.16)'; x.beginPath(); x.arc(px, py + r * 0.35, r, 0, 7); x.fill();
      x.fillStyle = 'rgba(255,255,255,.42)'; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
      x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.arc(px - r * 0.3, py - r * 0.35, r * 0.33, 0, 7); x.fill();
    }
    this.upload(this.dropsTex, c);
  }

  // ---------- input: touch / mouse (backup to pinching) ----------
  bindInput() {
    const c = this.canvas;
    this.onDown = e => {
      e.preventDefault();
      if (e.pointerType !== 'mouse' && [...this.ptrs.values()].some(st => st.type !== 'mouse')) return;   // one finger at a time
      try { c.setPointerCapture(e.pointerId); } catch { /* not supported */ }
      this.ptrs.set(e.pointerId, { s: new Stroker(this.stampFn), last: null, v: null, type: e.pointerType });
      this.pointerAt(e, e);
    };
    this.onMove = e => {
      if (!this.ptrs.has(e.pointerId)) return;
      const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
      for (const ce of (evs.length ? evs : [e])) this.pointerAt(e, ce);
    };
    this.onUp = e => { const st = this.ptrs.get(e.pointerId); if (st) st.s.reset(); this.ptrs.delete(e.pointerId); };
    this.onGesture = e => e.preventDefault();
    c.addEventListener('pointerdown', this.onDown); c.addEventListener('pointermove', this.onMove);
    c.addEventListener('pointerup', this.onUp); c.addEventListener('pointercancel', this.onUp);
    document.addEventListener('gesturestart', this.onGesture);
  }

  pointerAt(e, ce) {
    const st = this.ptrs.get(e.pointerId), D = this.DPR, x = ce.clientX * D, y = ce.clientY * D, t = (ce.timeStamp || performance.now()) / 1000;
    const speed = st.last ? Math.hypot(x - st.last.x, y - st.last.y) / D / Math.max(0.004, t - st.last.t) : 0;
    st.v = st.v == null ? speed : st.v + (speed - st.v) * 0.2; st.last = { x, y, t };
    let r = PEN * D * Math.max(0.7, Math.min(1.15, 1.12 - st.v / 3000));
    st.s.add({ x, y, r, h: 0.55 });
  }

  // ---------- mic (recording only) ----------
  setupMic(track) {
    this.micTrack = track;
    try { this.actx = this.actx || new (window.AudioContext || window.webkitAudioContext)(); this.actx.resume(); } catch { /* ignore */ }
  }

  // ---------- face tracking: an open mouth breathes fog onto the mirror ----------
  async loadFace(V, fs) {
    if (this.face || this.faceState === 'loading') return;
    this.faceState = 'loading';
    try {
      const opts = d => ({ baseOptions: { modelAssetPath: FACE_MODEL, delegate: d }, runningMode: 'VIDEO', numFaces: 1,
        outputFaceBlendshapes: true, minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
      try { this.face = await V.FaceLandmarker.createFromOptions(fs, opts('GPU')); }
      catch { this.face = await V.FaceLandmarker.createFromOptions(fs, opts('CPU')); }
      this.faceState = 'ready';
    } catch { this.faceState = 'failed'; }
  }
  trackFace(now, dt) {
    const v = this.video, M = this.mouth;
    if (this.face && this.camOn && v.readyState >= 2 && v.currentTime !== this.lastFaceVT && (++this.faceTick % 2 === 0)) {   // every other frame
      this.lastFaceVT = v.currentTime;
      let res; try { res = this.face.detectForVideo(v, now); } catch { res = null; }
      const L = res?.faceLandmarks?.[0];
      if (L) {
        const bs = res.faceBlendshapes?.[0]?.categories || [];
        const get = n => bs.find(c => c.categoryName === n)?.score || 0;
        M.open = Math.max(get('jawOpen'), get('mouthFunnel') * 0.95);
        const [cx, cy, cw, ch] = this.dispCrop;
        M.x = 1 - ((L[13].x + L[14].x) / 2 - cx) / cw;   // mirrored, screen 0..1
        M.y = ((L[13].y + L[14].y) / 2 - cy) / ch;
        M.seen = true;
      } else { M.seen = false; M.open = 0; }
    }
    if (!this.camOn) { M.seen = false; M.open = 0; }
    M.avg += (M.open - M.avg) * Math.min(1, dt * 8);                 // smooths quick speech movements
    M.active = M.active ? M.avg > MOUTH_OFF : M.avg > MOUTH_ON;
    this.openT = M.active ? this.openT + dt : 0;
    const breathing = this.breathOn && M.seen && this.openT > MOUTH_HOLD;
    this.breathT = breathing ? this.breathT + dt : 0;                 // how long this breath has lasted
    this.breath = breathing ? Math.min(1, this.breath + dt * 4) : Math.max(0, this.breath - dt * 1.5);
    // Breath button meter: how open the mouth is; pink while breathing (no React re-render)
    const lvl = Math.round(Math.min(1, M.avg / MOUTH_ON) * 20) / 20;
    if (lvl !== this._lvl) { this._lvl = lvl; document.documentElement.style.setProperty('--mic', lvl); }
    if (breathing !== this._blowing) { this._blowing = breathing; document.documentElement.classList.toggle('blowing', breathing); }
  }

  // ---------- camera hand tracking: point with the index finger to write ----------
  async loadTracker() {
    if (this.landmarker || this.trackerState === 'loading') return;
    this.trackerState = 'loading';
    try {
      const V = await import(/* @vite-ignore */ `${MP}/vision_bundle.mjs`);
      const fs = await V.FilesetResolver.forVisionTasks(`${MP}/wasm`);
      const opts = d => ({
        baseOptions: { modelAssetPath: HAND_MODEL, delegate: d }, runningMode: 'VIDEO', numHands: 2,
        // a hand seen edge-on (pinky toward the camera) scores lower, so accept it more readily
        minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.5,
      });
      this.loadFace(V, fs);
      try { this.landmarker = await V.HandLandmarker.createFromOptions(fs, opts('GPU')); }
      catch { this.landmarker = await V.HandLandmarker.createFromOptions(fs, opts('CPU')); }
      this.trackerState = 'ready';
    } catch { this.trackerState = 'failed'; }
  }
  newSlot() {
    return { fx: new OneEuro(0.9, 0.025), fy: new OneEuro(0.9, 0.025), kx: new OneEuro(0.9, 0.02), ky: new OneEuro(0.9, 0.02), kr: 0,
      s: new Stroker(this.stampFn), mode: 'none', pend: 'none', conf: 0, rel: 0, q: [], palm: null, v: 0, last: null, miss: 0, x: 0, y: 0 };
  }
  endStroke(h) { h.q.length = 0; h.s.reset(); }   // drop held-back samples: that's the release flick (or the fist opening)
  hideCursor(i) { const el = this.cursors[i]; if (el) el.style.opacity = 0; }
  resetHands() { this.slots.forEach((h, i) => { if (h) this.endStroke(h); this.slots[i] = null; this.hideCursor(i); }); }
  trackHands(now) {
    const v = this.video;
    if (!this.landmarker || !this.camOn || v.readyState < 2) { if (this.slots[0] || this.slots[1]) this.resetHands(); this.handTxt = this.camOn ? this.trackerState : 'camera off'; return; }
    if (v.currentTime === this.lastVT) return; this.lastVT = v.currentTime;
    let res; try { res = this.landmarker.detectForVideo(v, now); } catch { return; }
    const vw = v.videoWidth, vh = v.videoHeight, [cx, cy, cw, ch] = this.dispCrop, t = now / 1000;
    const toScreen = (nx, ny) => [(1 - (nx - cx) / cw) * this.W, ((ny - cy) / ch) * this.H];   // mirrored, same crop as the picture
    const found = (res.landmarks || []).map((L, i) => {
      const palm = toScreen((L[0].x + L[5].x + L[9].x + L[13].x + L[17].x) / 5, (L[0].y + L[5].y + L[9].y + L[13].y + L[17].y) / 5);
      // Finger bend in 3D (real-world landmarks), so it works whatever angle the hand is at.
      const P = res.worldLandmarks?.[i] || L.map(q => ({ x: q.x * vw, y: q.y * vh, z: q.z * vw }));
      const straight = (mcp, pip, tip) => {
        const ax = P[pip].x - P[mcp].x, ay = P[pip].y - P[mcp].y, az = P[pip].z - P[mcp].z;
        const bx = P[tip].x - P[pip].x, by = P[tip].y - P[pip].y, bz = P[tip].z - P[pip].z;
        return (ax * bx + ay * by + az * bz) / ((Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz)) || 1);
      };
      const idx = straight(5, 6, 8);
      const curled = [straight(9, 10, 12), straight(13, 14, 16), straight(17, 18, 20)].filter(c => c < CURL).length;
      const pt = toScreen(L[8].x, L[8].y);   // the index fingertip
      // Knocking fist: every finger curled, index included. Wipes along the knuckles.
      const fist = idx < CURL && curled >= 3;
      const knuck = toScreen((L[5].x + L[9].x + L[13].x + L[17].x) / 4, (L[5].y + L[9].y + L[13].y + L[17].y) / 4);
      const k5 = toScreen(L[5].x, L[5].y), k17 = toScreen(L[17].x, L[17].y);
      const span = Math.hypot(k5[0] - k17[0], k5[1] - k17[1]);   // knuckle width on screen
      return { palm, idx, curled, pt, fist, knuck, span };
    });
    // Keep each hand in the same slot by matching palm positions to last frame (so two hands never swap).
    const used = new Set(), next = [null, null];
    this.slots.forEach((h, si) => {
      if (!h || !h.palm) return;
      let best = -1, bd = Infinity;
      found.forEach((f, fi) => { if (used.has(fi)) return; const dd = Math.hypot(f.palm[0] - h.palm[0], f.palm[1] - h.palm[1]); if (dd < bd) { bd = dd; best = fi; } });
      if (best >= 0 && bd < this.W * 0.35) { used.add(best); next[si] = [h, found[best]]; }
    });
    found.forEach((f, fi) => {   // a new hand takes a free slot
      if (used.has(fi)) return;
      const si = !next[0] ? 0 : (!next[1] ? 1 : -1); if (si < 0) return;
      if (this.slots[si]) this.endStroke(this.slots[si]);
      next[si] = [this.newSlot(), f];
    });

    const txt = [];
    for (let si = 0; si < 2; si++) {
      if (!next[si]) {
        const h = this.slots[si];
        if (h && ++h.miss < 3) continue;           // brief dropout: keep the stroke alive for a couple of frames
        if (h) this.endStroke(h); this.slots[si] = null; this.hideCursor(si); continue;
      }
      const [h, f] = next[si]; h.miss = 0; h.palm = f.palm; this.slots[si] = h;
      const x = h.fx.f(f.pt[0], t), y = h.fy.f(f.pt[1], t);
      const kx = h.kx.f(f.knuck[0], t), ky = h.ky.f(f.knuck[1], t);
      if (h.last) { const sp = Math.hypot(x - h.last.x, y - h.last.y) / this.DPR / Math.max(0.01, t - h.last.t); h.v += (sp - h.v) * 0.3; }
      h.last = { x, y, t }; h.x = x; h.y = y;
      const wr = Math.max(WIPE_MIN * this.DPR, f.span * 0.95);
      h.kr = h.kr ? h.kr + (wr - h.kr) * 0.25 : wr;                 // smoothed wipe radius

      // What does the hand want? fist = wide wipe, pointing = write, otherwise nothing.
      let want = 'none';
      if (f.fist || (h.mode === 'wipe' && f.idx < 0.55 && f.curled >= 2)) want = 'wipe';
      else if ((f.idx > IDX_ON && f.curled >= 2) || (h.mode === 'write' && !(f.idx < IDX_OFF || f.curled === 0))) want = 'write';

      const ink = () => {
        h.q.push(h.mode === 'wipe'
          ? { x: kx, y: ky, r: h.kr, h: 0.25 }
          : { x, y, r: AIR * this.DPR * Math.max(0.7, Math.min(1.15, 1.12 - h.v / 2500)), h: 0.5 });
        while (h.q.length > LAG) h.s.add(h.q.shift());
      };
      if (want === h.mode) { h.rel = 0; h.conf = 0; if (h.mode !== 'none') ink(); }
      else if (h.mode === 'none') {                                   // starting: hold the pose CONFIRM frames
        if (want === h.pend) h.conf++; else { h.pend = want; h.conf = 1; }
        if (h.conf >= CONFIRM) { h.mode = want; h.rel = 0; h.conf = 0; ink(); }
      } else {                                                        // stopping: RELEASE frames, then drop the tail
        if (++h.rel >= RELEASE) { this.endStroke(h); h.mode = 'none'; h.rel = 0; h.pend = want; h.conf = want === 'none' ? 0 : 1; }
        else ink();
      }
      // cursor: an HTML ring over the canvas, so it never shows up in recordings
      const el = this.cursors[si];
      if (el) {
        const wiping = h.mode === 'wipe', cxp = (wiping ? kx : x) / this.DPR, cyp = (wiping ? ky : y) / this.DPR;
        el.style.opacity = 1; el.classList.toggle('pinch', h.mode === 'write'); el.classList.toggle('wipe', wiping);
        el.style.transform = `translate(${cxp}px, ${cyp}px)` + (wiping ? ` scale(${(h.kr * 2 / this.DPR / 26).toFixed(2)})` : '');
      }
      txt.push(`${si + 1}: index ${f.idx.toFixed(2)} curled ${f.curled}/3 ${h.mode === 'wipe' ? 'WIPING' : h.mode === 'write' ? 'WRITING' : 'up'}`);
    }
    this.handTxt = txt.join('   ') || 'no hands';
  }

  // ---------- frame ----------
  frame(now) {
    const gl = this.gl, P = this.P, dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now; this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * 0.05;
    if (this.fogBurstT > 0) this.fogBurstT -= dt;
    this.trackFace(now, dt);
    this.trackHands(now);

    // fog never returns on its own; it only thickens when you hold Fog, tap it, or blow (if Breath is on)
    if (this.cleanReq) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskA.f); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); this.cleanReq = false; this.fogAcc = 0; this.reveal = 'done'; }
    // breath: a little fog everywhere, a lot around the mouth, growing the longer the breath lasts
    const rate = (this.fogBurstT > 0 ? 3 : 0) + (this.fogHeld ? 1.4 : 0) + this.breath * 0.35;
    const localRate = this.breath * 2.6;
    const rad = Math.min(0.75, 0.16 + this.breathT * 0.35);   // breath cloud radius, as a fraction of screen height
    this.fogAcc += rate * dt;
    const steps = Math.floor(this.fogAcc * 255);
    // reveal: fog again re-arms it; writing arms it; after the delay the mirror fades clear
    // fogging again (breath / Fog button) stops a reveal in progress and re-arms it for the next message
    if ((this.reveal === 'done' || this.reveal === 'clearing' || this.reveal === 'paused') && (this.fogHeld || this.fogBurstT > 0 || this.breath > 0.3)) this.reveal = 'idle';
    if ((this.reveal === 'armed' || this.reveal === 'paused') && now >= this.revealAt) { this.reveal = 'clearing'; this.revealStart = now; }
    let clear = 0;
    if (this.reveal === 'clearing') {   // timed by the clock, so it takes the same time on any frame rate
      const p = Math.min(1, this.revealP0 + (now - this.revealStart) / 1000 / REVEAL_FADE), eased = 1 - Math.pow(1 - p, 1.8);   // clears a little faster at first, then tapers off
      this.revealP = p;
      clear = Math.max(0, eased - this.revealLeft); this.revealLeft = eased;
      if (p >= 1) { this.reveal = 'done'; clear = 1; }
    }
    if (steps > 0 || localRate > 0 || clear > 0) { // linear 1/255 steps on the GPU, so it never stalls or bands
      const dec = steps / 255; this.fogAcc -= dec;
      this.pass(P.decay, this.maskB, u => {
        this.bindTex(0, this.maskA.t, u.uT); gl.uniform1f(u.uDec, dec);
        gl.uniform1f(u.uLocal, localRate * dt); gl.uniform1f(u.uRad, rad); gl.uniform1f(u.uAspect, this.W / this.H);
        gl.uniform2f(u.uMouth, this.mouth.x, 1 - this.mouth.y); gl.uniform1f(u.uSeed, (now % 1000) * 0.37); gl.uniform1f(u.uClear, clear);
      });
      [this.maskA, this.maskB] = [this.maskB, this.maskA];
    }

    if (this.stamps.length) { // new strokes into the mask; MAX blending keeps overlaps smooth
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskA.f); gl.viewport(0, 0, this.MW, this.MH);
      gl.useProgram(P.stamp.p); gl.uniform2f(P.stamp.u.uM, this.MW, this.MH);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.stamps), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(P.stamp.loc); gl.vertexAttribPointer(P.stamp.loc, 4, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND);
      if (this.extMax) { gl.blendEquation(this.extMax.MAX_EXT); gl.blendFunc(gl.ONE, gl.ONE); }
      else { gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
      gl.drawArrays(gl.POINTS, 0, this.stamps.length / 4);
      gl.disable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); this.stamps.length = 0;
    }

    const v = this.video;
    const src = (this.camOn && v.readyState >= 2 && v.videoWidth)
      ? { s: v, w: v.videoWidth, h: v.videoHeight, mirror: true, live: true }
      : { s: this.scene, w: 1280, h: 800, mirror: false, live: false };
    if (src.live || this.srcDirty) { this.upload(this.srcTex, src.s); this.srcDirty = false; }
    const norm = ([x, y, w, h]) => [x / src.w, y / src.h, w / src.w, h / src.h];
    const coverCrop = norm(cover(src.w, src.h, this.W, this.H));
    const crop = (src.live && this.wide) ? norm(contain(src.w, src.h, this.W, this.H)) : coverCrop;
    this.dispCrop = crop;

    this.pass(P.down, this.blurA, u => { this.bindTex(0, this.srcTex, u.uSrc); gl.uniform4fv(u.uCrop, crop); gl.uniform4fv(u.uCover, coverCrop); gl.uniform1f(u.uMirror, src.mirror ? 1 : 0); });
    for (const r of [1, 2.2]) {
      this.pass(P.blur, this.blurB, u => { this.bindTex(0, this.blurA.t, u.uT); gl.uniform2f(u.uDir, r / this.blurA.w, 0); });
      this.pass(P.blur, this.blurA, u => { this.bindTex(0, this.blurB.t, u.uT); gl.uniform2f(u.uDir, 0, r / this.blurA.h); });
    }
    const fogging = this.fogHeld || this.fogBurstT > 0 || this.breath > 0.3;
    this.pass(P.comp, null, u => {
      this.bindTex(0, this.srcTex, u.uSrc); this.bindTex(1, this.blurA.t, u.uBlur); this.bindTex(2, this.maskA.t, u.uMask); this.bindTex(3, this.dropsTex, u.uDrops);
      gl.uniform4fv(u.uCrop, crop); gl.uniform1f(u.uMirror, src.mirror ? 1 : 0);
      gl.uniform2f(u.uMpx, 1 / this.MW, 1 / this.MH); gl.uniform2f(u.uRes, this.W, this.H); gl.uniform1f(u.uAspect, this.W / this.H);
      gl.uniform1f(u.uDens, Math.min(0.95, 0.56 + this.breath * 0.2 + (this.fogHeld ? 0.08 : 0)));
      gl.uniform1f(u.uDropsOn, fogging ? 1 : 0);
    });
    this.raf = requestAnimationFrame(t => this.frame(t));
  }

  // ================= public API =================

  /** Start the camera (and mic). Resolves to { camera, mic, error }. Call from a tap. */
  async startCamera() {
    try { this.actx = this.actx || new (window.AudioContext || window.webkitAudioContext)(); this.actx.resume(); } catch { /* ignore */ }
    // 4:3 is the iPad front camera's full sensor; 16:9 would crop the top and bottom off.
    const vc = { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1440 } };
    // Raw mic: noise suppression would filter out the sound of breath.
    const ac = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: vc, audio: ac });
      this.video.srcObject = new MediaStream(s.getVideoTracks()); await this.video.play(); this.camOn = true;
      await this.zoomOut(s.getVideoTracks()[0]);
      if (s.getAudioTracks()[0]) this.setupMic(s.getAudioTracks()[0]);
      this.loadTracker();
      return { camera: true, mic: !!this.micTrack };
    } catch {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: vc });
        this.video.srcObject = s; await this.video.play(); this.camOn = true;
        await this.zoomOut(s.getVideoTracks()[0]);
        this.loadTracker();
        return { camera: true, mic: false };
      } catch (e) { return { camera: false, mic: false, error: e }; }
    }
  }
  /** Ask the camera for its widest zoom (supported on recent iPadOS/Safari and Chrome). */
  async zoomOut(track) {
    try {
      const caps = track?.getCapabilities?.();
      if (caps && caps.zoom) {
        await track.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] });
        this.zoomInfo = `${caps.zoom.min}× (range ${caps.zoom.min}–${caps.zoom.max})`;
      } else this.zoomInfo = 'not adjustable';
    } catch { this.zoomInfo = 'not adjustable'; }
  }
  get trackerReady() { return this.trackerState === 'ready'; }
  /** true = show the whole camera frame, false = fill the screen (crops the edges). */
  setWide(on) { this.wide = on; }
  stopCamera() {
    if (this.recorder) this.recorder.stop();
    this.video.srcObject?.getTracks().forEach(t => t.stop()); this.micTrack?.stop();
    this.camOn = false; this.micTrack = null; this.resetHands();
  }
  /** Hold to keep fogging (true on press, false on release). */
  setFogHeld(on) { this.fogHeld = on; if (on) this.fogBurstT = 0.7; }
  fogUp() { this.fogBurstT = 0.7; }
  clean() { this.cleanReq = true; }
  get hasMic() { return !!this.micTrack; }
  /** Open-mouth breathing fogs the mirror (face tracking). */
  setBreath(on) { this.breathOn = on; return on; }

  /** PNG of exactly what's on the mirror. */
  snapshot() { return new Promise(res => this.canvas.toBlob(res, 'image/png')); }

  get isRecording() { return !!this.recorder; }
  get recordingSeconds() { return this.recorder ? (performance.now() - this.recStart) / 1000 : 0; }
  /** Records only the mirror canvas plus the mic. Calls opts.onRecordingDone(blob, ext) when stopped. */
  startRecording() {
    const type = pickRecordingType();
    if (type === null || !this.canvas.captureStream) return false;
    const stream = this.canvas.captureStream(30);
    if (this.micTrack && this.micTrack.readyState === 'live') stream.addTrack(this.micTrack.clone());
    let rec;
    try { rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 10e6 } : { videoBitsPerSecond: 10e6 }); }
    catch { rec = new MediaRecorder(stream); }
    const ext = (rec.mimeType || type).includes('mp4') ? 'mp4' : 'webm', chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunks, { type: rec.mimeType || 'video/' + ext });
      this.recorder = null; this.resize();
      this.opts.onRecordingDone?.(blob, ext);
    };
    rec.start(1000); this.recorder = rec; this.recStart = performance.now();
    return true;
  }
  stopRecording() { this.recorder?.stop(); }

  debugInfo() {
    return {
      fps: Math.round(this.fps), size: `${this.W}×${this.H}`, camera: this.camOn, mic: !!this.micTrack,
      hands: `${this.trackerState}  ${this.handTxt}`, zoom: this.zoomInfo, view: this.wide ? 'wide (whole frame)' : 'fill',
      video: this.camOn ? `${this.video.videoWidth}×${this.video.videoHeight}` : '–',
      breath: `${this.breathOn ? 'on' : 'off'}  face ${this.faceState}${this.mouth.seen ? '' : ' (no face)'}  mouth ${this.mouth.avg.toFixed(2)} (on>${MOUTH_ON})  ${this.breath > 0.3 ? 'BREATHING' : ''}`,
      reveal: this.reveal === 'armed' ? `starts clearing in ${Math.max(0, (this.revealAt - performance.now()) / 1000).toFixed(1)}s`
        : this.reveal === 'paused' ? `paused at ${Math.round(this.revealLeft * 100)}% (writing)`
        : this.reveal === 'clearing' ? `clearing ${Math.round(this.revealLeft * 100)}%` : this.reveal,
      recording: !!this.recorder, format: pickRecordingType() || '',
    };
  }

  destroy() {
    cancelAnimationFrame(this.raf); this.stopCamera();
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.onDown); c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerup', this.onUp); c.removeEventListener('pointercancel', this.onUp);
    document.removeEventListener('gesturestart', this.onGesture);
    removeEventListener('resize', this.onResize); window.visualViewport?.removeEventListener('resize', this.onResize);
  }
}
