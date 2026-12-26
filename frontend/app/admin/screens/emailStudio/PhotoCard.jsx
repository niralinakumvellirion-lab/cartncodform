'use client';
import { useState, useRef, useCallback } from 'react';
import { Button, Icon } from '../../look';
import _eng from '../../lib/emailEngine';

const { layoutInfo, DEFAULT_LAYOUT_BY_TYPE } = _eng || {};

const MAX_BYTES = 7 * 1024 * 1024; // 7 MB — safe ceiling given global body parser limit
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(new Error('Could not read file'));
    fr.readAsDataURL(file);
  });
}

const PHOTO = 'M4 5h16v14H4zM4 16l5-5 4.500 4.500 2.500-2.500 4 4M15.500 9h.01';

export default function PhotoCard({ draft, uploading, photoError, onUpload, onRemove, onClearError }) {
  const [dragging, setDragging] = useState(false);
  const [localThumb, setLocalThumb] = useState(null);
  const [localFile, setLocalFile] = useState(null); // { name, width, height }
  const inputRef = useRef(null);

  const effectiveLayout = draft.layout || (DEFAULT_LAYOUT_BY_TYPE && DEFAULT_LAYOUT_BY_TYPE[draft.type]) || 'letter';
  const layoutHint = layoutInfo ? layoutInfo(effectiveLayout) : null;

  const hasPhoto = !!(localThumb || draft.imageUrl);
  const thumbSrc = localThumb || draft.imageUrl;
  const size = localFile || (draft.imgW ? { width: draft.imgW, height: draft.imgH } : null);

  async function handleFile(file) {
    if (!file) return;
    onClearError();
    if (!ACCEPT.includes(file.type)) {
      onUpload(null, null, 'Only JPEG, PNG, or WebP images are accepted.');
      return;
    }
    if (file.size > MAX_BYTES) {
      onUpload(null, null, `Image is too large. Maximum is ${Math.round(MAX_BYTES / (1024 * 1024))} MB.`);
      return;
    }
    let dataUrl;
    try {
      dataUrl = await readFileAsDataUrl(file);
    } catch {
      onUpload(null, null, 'Could not read the selected file.');
      return;
    }
    // Show local thumbnail immediately
    const img = new window.Image();
    img.onload = () => {
      setLocalThumb(dataUrl);
      setLocalFile({ name: file.name, width: img.naturalWidth, height: img.naturalHeight });
      onUpload(dataUrl, file);
    };
    img.onerror = () => {
      setLocalThumb(dataUrl);
      setLocalFile({ name: file.name, width: null, height: null });
      onUpload(dataUrl, file);
    };
    img.src = dataUrl;
  }

  function handleInputChange(e) {
    handleFile(e.target.files && e.target.files[0]);
    e.target.value = '';
  }

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragging(false);
    handleFile(e.dataTransfer.files && e.dataTransfer.files[0]);
  }, []);

  function handleRemove() {
    setLocalThumb(null);
    setLocalFile(null);
    if (inputRef.current) inputRef.current.value = '';
    onRemove();
  }

  const choose = () => inputRef.current && inputRef.current.click();
  return (
    <div className="es-ph">
      {hasPhoto ? (
        <>
          <div className="es-im">
            <img src={thumbSrc} alt="Offer photo" />
            {uploading ? <span role="status">Uploading…</span> : null}
          </div>
          <div className="es-pa">
            <Button kind="l" small disabled={uploading} onClick={choose}>Replace</Button>
            <Button kind="bad" small disabled={uploading} onClick={handleRemove}>Remove</Button>
            {size && size.width ? <span className="lo-co">{`${size.width} × ${size.height}`}</span> : null}
            {size && size.width && size.width < 800 ? <span className="lo-ch is-wait">Small photo, may look blurry</span> : null}
          </div>
        </>
      ) : (
        <button type="button" className={`es-dr${dragging ? ' on' : ''}`} onClick={choose} onDrop={handleDrop}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}>
          <Icon d={PHOTO} />
          <b>Drop a photo here or choose one</b>
          <small>{`JPEG, PNG or WebP, up to 7 MB${layoutHint ? `. Best size ${layoutHint.w} × ${layoutHint.h}` : ''}`}</small>
        </button>
      )}
      {photoError ? <p className="lo-er" role="alert">{photoError}</p> : null}
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Offer photo" onChange={handleInputChange} />
    </div>
  );
}
