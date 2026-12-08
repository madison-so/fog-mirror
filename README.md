# Fog Mirror (React)

A foggy mirror for iPad: your front camera under soft fog, Apple Pencil writes through it, and **Record** captures only the mirror (camera + fog + writing) with your voice. Made for "signing off" vlogs.

## Run it on your computer

```bash
npm install
npm run dev
```

Open the `localhost` link it prints. (On a phone/iPad on the same Wi-Fi, the camera won't work over the `http://192.168…` link, because Safari needs https. Use the GitHub Pages link below for the iPad.)

## Put it on GitHub Pages (automatic)

1. Create a new **public** repo on GitHub, for example `fog-mirror`.
2. Upload everything in this folder (not `node_modules`), including the hidden `.github` folder. Easiest with GitHub Desktop or:
   ```bash
   git init && git add . && git commit -m "Fog Mirror"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/fog-mirror.git
   git push -u origin main
   ```
3. On GitHub, open **Settings, then Pages**, and set **Source** to **GitHub Actions**.
4. Open the **Actions** tab and wait for "Deploy to GitHub Pages" to go green (about a minute).
5. Your link is `https://YOUR-NAME.github.io/fog-mirror/`. Open it in Safari on the iPad, tap **Start**, and allow the camera and microphone.

Every push to `main` redeploys automatically.

## How it's organised

| File | What it does |
|---|---|
| `src/fogEngine.js` | All the non-UI work: WebGL fog, Apple Pencil/touch input, mic, photos, recording |
| `src/shaders.js` | The GLSL shaders (blur, fog, stroke stamping) |
| `src/App.jsx` | App state, keyboard shortcuts, wires the engine to the UI |
| `src/components/` | `StartScreen`, `Toolbar`, `Countdown`, `ReviewSheet`, `Readout`, `Hint` |
| `src/styles.css` | All styles |

### Engine API (used by `App.jsx`)

```js
const engine = new FogEngine(canvas, video, { onRecordingDone: (blob, ext) => {} });
await engine.startCamera();     // { camera, mic, error }
engine.stopCamera();
engine.setFogHeld(true|false);  // hold to fog
engine.fogUp();                 // quick fog burst
engine.clean();                 // clear all the fog
engine.setBreath(true|false);   // blow on the mic to fog it up
await engine.snapshot();        // PNG Blob of the mirror
engine.startRecording();        // canvas + mic only, no UI
engine.stopRecording();         // calls onRecordingDone
engine.destroy();
```

## Behaviour notes

- Once the Apple Pencil touches the screen, fingers and palms are ignored. Before that, one finger or a mouse can write.
- The fog never comes back on its own, so your writing stays for the whole take. Hold **Fog**, tap **Clean**, or turn on **Breath** to change it.
- The video size is locked while recording, so don't rotate the iPad mid-take.
- Shortcuts with a keyboard: R record, space fog, C clean, S photo, D readouts, Esc exit.
