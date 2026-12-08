// FogEngine: everything that isn't UI.
// WebGL fog rendering, hand pinch tracking, touch / mouse input, mic, photos and canvas recording.
// The React components only call the public methods at the bottom of the class.
import { QUAD_VS, SH, STAMP_VS, STAMP_FS } from './shaders.js';

const MS = 0.5;      // mask resolution relative to the canvas
const PEN = 4.6;     // base line width for touch / mouse, CSS px
const AIR = 7;       // base line width for pinch drawing, CSS px
// Pinch is calibrated per person (see trackHands); these are the outer limits, in real-world metres.
const CLOSE_MIN = 0.024, CLOSE_MAX = 0.05, OPEN_MAX = 0.078;
const CONFIRM = 2;   // frames a pinch must hold before ink starts (ignores accidental touches)
const RELEASE = 2;   // frames it must stay open before the stroke ends (rides out side-view jitter)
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
    this.stampFn = (x, y, r, hard) => this.stamps.push(x * MS, y * MS, Math.min(this.maxPoint, r * 2 * MS), hard);

    // state
    this.camOn = false; this.srcDirty = true;
    this.fogHeld = false; this.fogBurstT = 0; this.fogAcc = 0; this.cleanReq = false;
    this.breathOn = false; this.breath = 0; this.blowT = 0; this.micRms = 0; this.micFlat = 0; this.noiseFloor = null; this.micLevel = 0;
    this.wide = true; this.zoomInfo = 'n/a';
    this.actx = null; this.analyser = null; this.micTrack = null;
    this.recorder = null; this.recStart = 0;
    this.ptrs = new Map();
    // camera hand tracking
    this.landmarker = null; this.trackerState = 'off'; this.lastVT = -1; this.slots = [null, null]; this.handTxt = '–';
    this.cal = { lo: null, hi: null };   // learned pinched / open distances for this person
    this.cursors = opts.cursors || [];
    this.dispCrop = [0, 0, 1, 1];
    this.fps = 60; this.last = performance.now();

    this.bindInput();
    this.onResize = () => this.resize();
    addEventListener('resize', this.onResize); window.visualViewport?.addEventListener('resize', this.onResize);
    this.resize();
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
    if (old) this.pass(this.P.decay, this.maskA, u => { this.bindTex(0, old.t, u.uT); gl.uniform1f(u.uDec, 0); });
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

  // ---------- mic ----------
  setupMic(track) {
    this.micTrack = track;
    try {
      const ac = this.actx || new (window.AudioContext || window.webkitAudioContext)(); this.actx = ac; ac.resume();
      const an = ac.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.3;
      ac.createMediaStreamSource(new MediaStream([track])).connect(an);
      this.analyser = an; this.tbuf = new Float32Array(an.fftSize); this.fdb = new Float32Array(an.frequencyBinCount);
    } catch { /* no audio analysis */ }
  }
  // Breath detection. Blowing on a mic is loud, steady, noise-like sound (a "hiss"), while speech is
  // made of tones. So: loud compared with the room (adaptive noise floor) + spectrally flat + held ~0.15s.
  listen(dt) {
    const an = this.analyser;
    if (!an) { this.breath = Math.max(0, this.breath - dt); this.micLevel = 0; return; }
    an.getFloatTimeDomainData(this.tbuf);
    let sum = 0; for (let i = 0; i < this.tbuf.length; i++) sum += this.tbuf[i] * this.tbuf[i];
    const rms = Math.sqrt(sum / this.tbuf.length); this.micRms = rms;
    an.getFloatFrequencyData(this.fdb);
    const hz = an.context.sampleRate / an.fftSize, lo = Math.max(1, Math.round(80 / hz)), hi = Math.min(this.fdb.length - 1, Math.round(5000 / hz));
    let logSum = 0, linSum = 0, n = 0;
    for (let i = lo; i <= hi; i++) { const p = Math.pow(10, Math.max(-140, this.fdb[i]) / 10) + 1e-14; logSum += Math.log(p); linSum += p; n++; }
    const flat = n ? Math.exp(logSum / n) / (linSum / n) : 0; this.micFlat = flat;
    // the room's background level, learned only while it's quiet
    if (this.noiseFloor == null || this.noiseFloor < 1e-4) this.noiseFloor = Math.max(rms, 1e-4);
    else if (rms < this.noiseFloor * 2.5) this.noiseFloor += (rms - this.noiseFloor) * Math.min(1, dt * 0.8);
    else this.noiseFloor += (rms - this.noiseFloor) * Math.min(1, dt * 0.01);   // a loud room slowly raises it; a blow doesn't
    const thr = Math.max(0.02, this.noiseFloor * 4);
    this.micLevel = Math.min(1, rms / (thr * 1.6));
    const blowing = rms > thr && flat > 0.18;
    this.blowT = blowing ? this.blowT + dt : Math.max(0, this.blowT - dt * 2);
    const active = this.breathOn && this.blowT > 0.15;
    this.breath = active ? Math.min(1, this.breath + dt * 4) : Math.max(0, this.breath - dt * 1.2);
    const lvl = Math.round(this.micLevel * 20) / 20;   // drives the Breath button's meter without re-rendering React
    if (lvl !== this._lvl) { this._lvl = lvl; document.documentElement.style.setProperty('--mic', lvl); }
    if (blowing !== this._blowing) { this._blowing = blowing; document.documentElement.classList.toggle('blowing', blowing); }
  }

  // ---------- camera hand tracking: pinch thumb + index to wipe ----------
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
      try { this.landmarker = await V.HandLandmarker.createFromOptions(fs, opts('GPU')); }
      catch { this.landmarker = await V.HandLandmarker.createFromOptions(fs, opts('CPU')); }
      this.trackerState = 'ready';
    } catch { this.trackerState = 'failed'; }
  }
  newSlot() {
    return { fx: new OneEuro(0.9, 0.025), fy: new OneEuro(0.9, 0.025), s: new Stroker(this.stampFn), pinched: false, conf: 0, rel: 0, q: [],
      palm: null, v: 0, last: null, miss: 0, x: 0, y: 0, d: 0 };
  }
  endStroke(h) { h.q.length = 0; h.s.reset(); }   // drop held-back samples: that's the release flick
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
      // Pinch distance in real-world metres (independent of how close the hand is or how it's angled).
      // In a pen grip seen from the side, the thumb pad often meets the index finger just behind the tip,
      // so count thumb tip to index tip, thumb tip to the index's last joint, and thumb joint to index tip.
      const Wl = res.worldLandmarks?.[i];
      let d;
      if (Wl) {
        const D3 = (a, b) => Math.hypot(Wl[a].x - Wl[b].x, Wl[a].y - Wl[b].y, Wl[a].z - Wl[b].z);
        d = Math.min(D3(4, 8), D3(4, 7) * 1.15, D3(3, 8) * 1.25);
      } else { // fallback: 2D distance relative to palm size, scaled to roughly match metres
        const D = (a, b) => Math.hypot((L[a].x - L[b].x) * vw, (L[a].y - L[b].y) * vh), hs = D(0, 9) || 1;
        d = (Math.min(D(4, 8), D(4, 7) * 1.15) / hs) * 0.09;
      }
      const pt = toScreen((L[4].x + L[8].x) / 2, (L[4].y + L[8].y) / 2);   // exactly where thumb and index meet
      return { palm, d, pt };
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
      const [h, f] = next[si]; h.miss = 0; h.palm = f.palm; h.d = f.d; this.slots[si] = h;
      const x = h.fx.f(f.pt[0], t), y = h.fy.f(f.pt[1], t);
      if (h.last) { const sp = Math.hypot(x - h.last.x, y - h.last.y) / this.DPR / Math.max(0.01, t - h.last.t); h.v += (sp - h.v) * 0.3; }
      h.last = { x, y, t }; h.x = x; h.y = y;
      // Auto-calibrate: follow this person's pinched (low) and open (high) distances.
      const c = this.cal;
      if (c.lo == null) { c.lo = Math.min(f.d, 0.03); c.hi = Math.max(f.d, 0.07); }
      c.lo += (f.d - c.lo) * (f.d < c.lo ? 0.4 : 0.004);
      c.hi += (f.d - c.hi) * (f.d > c.hi ? 0.4 : 0.004);
      const span = Math.max(0.03, c.hi - c.lo);
      const closeT = Math.min(CLOSE_MAX, Math.max(CLOSE_MIN, c.lo + span * 0.3));
      const openT = Math.min(OPEN_MAX, Math.max(closeT + 0.012, c.lo + span * 0.55));
      const ink = () => {
        h.q.push({ x, y, r: AIR * this.DPR * Math.max(0.7, Math.min(1.15, 1.12 - h.v / 2500)), h: 0.5 });
        while (h.q.length > LAG) h.s.add(h.q.shift());
      };
      if (!h.pinched) {
        if (f.d < closeT) { if (++h.conf >= CONFIRM) { h.pinched = true; h.rel = 0; ink(); } }
        else h.conf = 0;
      } else if (f.d > openT) {
        if (++h.rel >= RELEASE) { this.endStroke(h); h.pinched = false; h.conf = 0; h.rel = 0; }   // drops the release frames too
        else ink();
      } else { h.rel = 0; ink(); }
      h.closeT = closeT; h.openT = openT;
      // cursor: an HTML ring over the canvas, so it never shows up in recordings
      const el = this.cursors[si];
      if (el) { el.style.opacity = 1; el.style.transform = `translate(${x / this.DPR}px, ${y / this.DPR}px)`; el.classList.toggle('pinch', h.pinched); }
      txt.push(`${si + 1}: ${(f.d * 100).toFixed(1)}cm ${h.pinched ? 'PINCH' : 'open'} (on<${(h.closeT * 100).toFixed(1)} off>${(h.openT * 100).toFixed(1)})`);
    }
    this.handTxt = txt.join('   ') || 'no hands';
  }

  // ---------- frame ----------
  frame(now) {
    const gl = this.gl, P = this.P, dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now; this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * 0.05;
    if (this.fogBurstT > 0) this.fogBurstT -= dt;
    this.listen(dt);
    this.trackHands(now);

    // fog never returns on its own; it only thickens when you hold Fog, tap it, or blow (if Breath is on)
    if (this.cleanReq) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskA.f); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); this.cleanReq = false; this.fogAcc = 0; }
    const rate = (this.fogBurstT > 0 ? 3 : 0) + (this.fogHeld ? 1.4 : 0) + (this.breathOn ? this.breath * 2.2 : 0);
    this.fogAcc += rate * dt;
    const steps = Math.floor(this.fogAcc * 255);
    if (steps > 0) { // linear 1/255 steps on the GPU, so it never stalls or bands
      const dec = steps / 255; this.fogAcc -= dec;
      this.pass(P.decay, this.maskB, u => { this.bindTex(0, this.maskA.t, u.uT); gl.uniform1f(u.uDec, dec); });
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
    this.camOn = false; this.analyser = null; this.micTrack = null; this.breathOn = false; this.resetHands();
  }
  /** Hold to keep fogging (true on press, false on release). */
  setFogHeld(on) { this.fogHeld = on; if (on) this.fogBurstT = 0.7; }
  fogUp() { this.fogBurstT = 0.7; }
  clean() { this.cleanReq = true; }
  get hasMic() { return !!this.analyser; }
  setBreath(on) { this.actx?.resume(); this.breathOn = on && !!this.analyser; return this.breathOn; }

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
      breath: `${this.breathOn ? 'on' : 'off'}  level ${this.micRms.toFixed(3)}  floor ${(this.noiseFloor || 0).toFixed(3)}  hiss ${this.micFlat.toFixed(2)}  ${this.blowT > 0.15 ? 'BLOWING' : ''}`,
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
