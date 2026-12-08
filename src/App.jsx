import { useCallback, useEffect, useRef, useState } from 'react';
import FogEngine from './fogEngine.js';
import StartScreen from './components/StartScreen.jsx';
import Toolbar from './components/Toolbar.jsx';
import Countdown from './components/Countdown.jsx';
import ReviewSheet from './components/ReviewSheet.jsx';
import Readout from './components/Readout.jsx';
import { useHint } from './components/Hint.jsx';

const isTablet = () => matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) >= 700;

export default function App() {
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const engineRef = useRef(null);
  const cursorA = useRef(null);
  const cursorB = useRef(null);

  const [started, setStarted] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [counting, setCounting] = useState(false);
  const [breathOn, setBreathOn] = useState(false);
  const [wide, setWide] = useState(true);
  const [review, setReview] = useState(null); // { kind: 'photo'|'video', blob, ext }
  const [debug, setDebug] = useState(false);
  const [glError, setGlError] = useState(null);
  const [hint, showHint] = useHint();

  // Create the engine once; it owns the canvas, input, fog and recording.
  useEffect(() => {
    let engine;
    try {
      engine = new FogEngine(canvasRef.current, videoRef.current, {
        onRecordingDone: (blob, ext) => { setRecording(false); setReview({ kind: 'video', blob, ext }); },
        cursors: [cursorA.current, cursorB.current],
      });
    } catch (e) { setGlError(e.message); return; }
    engineRef.current = engine;
    if (new URLSearchParams(location.search).has('debug')) window.fogEngine = engine;   // for testing in the console
    return () => { engine.destroy(); engineRef.current = null; };
  }, []);

  // Keep the screen awake while the mirror is open.
  useEffect(() => {
    if (!started) return;
    let lock = null, alive = true;
    const req = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not supported */ } };
    const onVis = () => { if (alive && document.visibilityState === 'visible') req(); };
    req(); document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; document.removeEventListener('visibilitychange', onVis); lock?.release?.(); };
  }, [started]);

  // Recording timer.
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setRecSeconds(engineRef.current?.recordingSeconds ?? 0), 250);
    return () => clearInterval(id);
  }, [recording]);

  const start = useCallback(async (useCamera) => {
    setStarted(true);
    const tablet = isTablet();
    if (!useCamera) { showHint(tablet ? 'Wipe the fog with your finger' : 'Wipe the fog with your finger or mouse'); return; }
    const res = await engineRef.current.startCamera();
    if (res.mic) setBreathOn(engineRef.current.setBreath(true));   // breath is on by default when there's a mic
    if (res.camera && res.mic) showHint('Hold your hand like a pen, pinky side to the camera, and pinch thumb and index to write · blow to fog it up', 9000);
    else if (res.camera) showHint('No mic, so the recording will be silent.');
    else showHint(location.protocol === 'https:' || location.hostname === 'localhost'
      ? 'Camera isn’t available here — you can still write on the fog.'
      : 'The camera needs an https link — you can still write on the fog.', 9000);
  }, [showHint]);

  const exit = useCallback(() => {
    engineRef.current?.stopCamera();
    setRecording(false); setBreathOn(false); setStarted(false);
  }, []);

  const toggleRecord = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || counting) return;
    if (engine.isRecording) { engine.stopRecording(); return; }
    setCounting(true);
    await new Promise(r => setTimeout(r, 2400)); // 3-2-1 countdown (shown by <Countdown/>)
    setCounting(false);
    if (engine.startRecording()) { setRecSeconds(0); setRecording(true); showHint('Recording — only the mirror is in the video.', 2500); }
    else showHint('This browser can’t record. Try Safari on iPad or Chrome.');
  }, [counting, showHint]);

  const takePhoto = useCallback(async () => {
    const blob = await engineRef.current?.snapshot();
    if (blob) setReview({ kind: 'photo', blob, ext: 'png' });
  }, []);

  const toggleBreath = useCallback(() => {
    const engine = engineRef.current;
    if (!engine?.hasMic) { showHint('Breath needs the microphone — start with the camera and allow the mic.'); return; }
    const on = engine.setBreath(!breathOn); setBreathOn(on);
    showHint(on ? 'Blow steadily on the mic (top edge of the iPad) to fog it up.' : 'Breath off.', 3500);
  }, [breathOn, showHint]);

  const toggleWide = useCallback(() => {
    const next = !wide; setWide(next); engineRef.current?.setWide(next);
    showHint(next ? 'Wide: the whole camera picture.' : 'Fill: camera fills the screen.', 2500);
  }, [wide, showHint]);

  // Keyboard shortcuts (handy with an iPad keyboard): R record, space fog, C clean, S photo, D readouts, Esc exit.
  useEffect(() => {
    const down = e => {
      if (review) { if (e.key === 'Escape') setReview(null); return; }
      if (!started) return;
      if (e.repeat && e.code !== 'Space') return;
      const engine = engineRef.current;
      if (e.code === 'Space') { e.preventDefault(); engine?.setFogHeld(true); }
      else if (e.key === 'r' || e.key === 'R') toggleRecord();
      else if (e.key === 's' || e.key === 'S') takePhoto();
      else if (e.key === 'c' || e.key === 'C') engine?.clean();
      else if (e.key === 'd' || e.key === 'D') setDebug(d => !d);
      else if (e.key === 'Escape') exit();
    };
    const up = e => { if (e.code === 'Space') engineRef.current?.setFogHeld(false); };
    addEventListener('keydown', down); addEventListener('keyup', up);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); };
  }, [review, started, toggleRecord, takePhoto, exit]);

  if (glError) return <p className="gl-error">This browser can’t draw the mirror (WebGL is off).</p>;

  return (
    <div className={recording ? 'app rec' : 'app'}>
      <canvas ref={canvasRef} className="mirror" aria-label="Fog mirror. Pinch your thumb and index finger in front of the camera to wipe the fog." />
      <div ref={cursorA} className="cursor" aria-hidden="true" />
      <div ref={cursorB} className="cursor" aria-hidden="true" />
      <video ref={videoRef} className="cam" playsInline muted autoPlay />

      {started && <>
        <div className="hint" style={{ opacity: hint.visible ? 1 : 0 }}>{hint.text}</div>
        <Toolbar
          recording={recording} recSeconds={recSeconds} breathOn={breathOn} wide={wide} onWide={toggleWide}
          onRecord={toggleRecord}
          onFogHold={on => engineRef.current?.setFogHeld(on)}
          onClean={() => engineRef.current?.clean()}
          onPhoto={takePhoto}
          onBreath={toggleBreath}
          onExit={exit}
        />
      </>}

      {counting && <Countdown />}
      {debug && <Readout engineRef={engineRef} />}
      {review && <ReviewSheet {...review} onClose={() => setReview(null)} />}
      {!started && <StartScreen onStart={() => start(true)} onNoCamera={() => start(false)} />}
    </div>
  );
}
