import { useEffect, useMemo } from 'react';

const canShareFile = f => { try { return !!(navigator.canShare && navigator.canShare({ files: [f] })); } catch { return false; } };

/** Preview a photo or recording, then save it (share sheet on iPad, download elsewhere). */
export default function ReviewSheet({ kind, blob, ext, onClose }) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  const file = useMemo(() => {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    return new File([blob], `fog-mirror-${stamp}.${ext}`, { type: blob.type || (kind === 'video' ? `video/${ext}` : 'image/png') });
  }, [blob, ext, kind]);
  const share = canShareFile(file);

  const save = async () => {
    if (share) { try { await navigator.share({ files: [file], title: 'Fog Mirror' }); } catch { /* cancelled */ } return; }
    const a = document.createElement('a'); a.href = url; a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
  };

  const text = kind === 'video'
    ? (share ? 'Tap Save video, then choose “Save Video” to put it in Photos.' : 'Download the clip to keep it.')
    : (share ? 'Tap Save photo, or press and hold the picture.' : 'Download the photo to keep it.');

  return (
    <div className="review" role="dialog" aria-label={kind === 'video' ? 'Your recording' : 'Your photo'}>
      {kind === 'video'
        ? <video src={url} playsInline controls />
        : <img src={url} alt="Your fog mirror photo" />}
      <p>{text}</p>
      <div className="row">
        <button className="pink" type="button" onClick={save}>{share ? (kind === 'video' ? 'Save video' : 'Save photo') : 'Download'}</button>
        <button type="button" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
