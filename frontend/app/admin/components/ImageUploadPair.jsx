'use client';

import InlineStyle from '../../components/InlineStyle';
import { Icon } from '../look';

// The photo of a notification, one for phones and one for computers: used by the Queue and by the Dashboard's festival
// message. Each side reads a local file into a data: address; the backend puts it on Cloudinary when the message goes
// out (backend/routes/push.js, uploadToCloudinary), so this only hands the parent a data: or an https address.
function readFileAsDataUrl(file, onChange) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => onChange(ev.target.result);
  reader.readAsDataURL(file);
}

function Photo({ name, value, onChange }) {
  return (
    <div className="iu-b">
      <label className="iu-a">
        {value ? <img src={value} alt="" /> : <span><Icon d="M12 16V5M7.5 9.5 12 5l4.5 4.5M5 19h14" />Add a photo</span>}
        <input type="file" accept="image/*" aria-label={`${name} photo`} onChange={(e) => { readFileAsDataUrl(e.target.files?.[0], onChange); e.target.value = ''; }} />
      </label>
      <div className="iu-l">{name}{value ? <button type="button" className="lo-a" aria-label={`Remove the ${name.toLowerCase()} photo`} onClick={() => onChange('')}>Remove</button> : null}</div>
    </div>
  );
}

export function ImageUploadPair({ mobileImageUrl, desktopImageUrl, onMobileChange, onDesktopChange, error }) {
  return (
    <div className="lo-f" role="group" aria-label="Photo">
      <InlineStyle css={CSS} />
      Photo
      <div className="iu">
        <Photo name="Phone" value={mobileImageUrl} onChange={onMobileChange} />
        <Photo name="Computer" value={desktopImageUrl} onChange={onDesktopChange} />
      </div>
      {error ? <small className="lo-er" role="alert">{error}</small> : <small>Twice as wide as it is high, like 720 × 360. JPG or PNG, under 1 MB.</small>}
    </div>
  );
}

const CSS = `
.iu{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;max-width:612px;font-weight:400}.iu-b{min-width:0}
.iu-a{position:relative;display:grid;place-items:center;aspect-ratio:2/1;border:1px solid #D6D3CE;border-radius:12px;overflow:hidden;color:#57534E;cursor:pointer;transition:border-color .16s}.iu-a:hover{border-color:#B9B5AF}.iu-a:focus-within{outline:2px solid #0B0B12;outline-offset:2px}
.iu-a span{display:grid;justify-items:center;gap:4px;font-weight:500}.iu-a img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.iu-a input{position:absolute;opacity:0;width:1px;height:1px}
.iu-l{display:flex;justify-content:space-between;gap:8px;margin-top:6px;font-size:13px;line-height:18px;color:#6B6560}
`;
