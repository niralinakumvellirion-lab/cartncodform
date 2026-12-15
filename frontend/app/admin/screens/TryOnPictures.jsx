'use client';

import InlineStyle from '../../components/InlineStyle';
import { useEffect, useRef, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';

/**
 * Try-on pictures (phase 47): the seller uploads their own Slim / Average / Curvy photos of a product.
 * Shoppers see the one closest to their body in Find my size. Free — no AI. The browser only shrinks the photo
 * before upload; the server checks it.
 */
export const BODIES = [
  { id: 'slim', label: 'Slim' },
  { id: 'average', label: 'Average' },
  { id: 'curvy', label: 'Curvy' },
];
const MAX_BYTES = 380 * 1024;

// Shrinks a photo to ≤ 800 px wide as WebP (JPEG where the browser can't make WebP), under the size limit.
export async function shrinkPhoto(file) {
  if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Use a JPG, PNG or WebP picture.');
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('Could not open this picture. Try another one.'));
      im.src = src;
    });
    for (const [w, q] of [[800, 0.82], [800, 0.7], [640, 0.7], [520, 0.62]]) {
      const width = Math.min(w, img.naturalWidth || w);
      const height = Math.round((img.naturalHeight || w) * (width / (img.naturalWidth || w)));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      let url = canvas.toDataURL('image/webp', q);
      if (url.indexOf('data:image/webp') !== 0) url = canvas.toDataURL('image/jpeg', q);
      if (Math.floor((url.length - url.indexOf(',') - 1) * 0.75) <= MAX_BYTES) return url;
    }
    throw new Error('The picture is too big. Try a smaller one.');
  } finally {
    URL.revokeObjectURL(src);
  }
}

export default function TryOnPictures({ shop, cardStyle }) {
  const [products, setProducts] = useState([]);
  const [max, setMax] = useState(50);
  const [current, setCurrent] = useState(null); // { productId, productTitle }
  const [images, setImages] = useState({}); // body → data URL
  const [busy, setBusy] = useState(''); // body being saved / deleted, or 'load'
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const inputs = useRef({});

  function loadList() {
    return apiGet(`/api/size-finder/${shop}/tryon`)
      .then((d) => { setProducts(d.products || []); if (d.maxProducts) setMax(d.maxProducts); })
      .catch(() => setError('Could not load the try-on pictures.'));
  }
  useEffect(() => { if (shop) loadList(); }, [shop]); // eslint-disable-line react-hooks/exhaustive-deps

  async function open(p) {
    setCurrent(p);
    setImages({});
    setError('');
    setNotice('');
    setBusy('load');
    try {
      const d = await apiGet(`/api/size-finder/${shop}/tryon/${p.productId}`);
      const next = {};
      (d.images || []).forEach((x) => { next[x.body] = x.image; });
      setImages(next);
    } catch (e) {
      setError('Could not load this product’s pictures.');
    } finally {
      setBusy('');
    }
  }

  async function chooseProduct() {
    setError('');
    const picker = typeof window !== 'undefined' && window.shopify && window.shopify.resourcePicker;
    if (!picker) { setError('The product picker opens inside Shopify admin only.'); return; }
    try {
      const picked = await window.shopify.resourcePicker({ type: 'product', action: 'select', multiple: false });
      const item = picked && picked[0];
      const id = item && String(item.id || '').split('/').pop();
      if (!id || !/^\d{1,20}$/.test(id)) return;
      await open({ productId: id, productTitle: item.title || '' });
    } catch (e) {
      setError('Could not open the product picker. Please try again.');
    }
  }

  async function upload(body, file) {
    if (!current || !file) return;
    setError('');
    setNotice('');
    setBusy(body);
    try {
      const image = await shrinkPhoto(file);
      await apiSend(`/api/size-finder/${shop}/tryon/${current.productId}/${body}`, 'PUT', { image, productTitle: current.productTitle });
      setImages((m) => ({ ...m, [body]: image }));
      setNotice('Saved. Shoppers see it in Find my size.');
      loadList();
    } catch (e) {
      setError(e.message || 'Could not save the picture. Try again.');
    } finally {
      setBusy('');
      if (inputs.current[body]) inputs.current[body].value = '';
    }
  }

  async function remove(body) {
    if (!current) return;
    setError('');
    setNotice('');
    setBusy(body);
    try {
      await apiSend(`/api/size-finder/${shop}/tryon/${current.productId}/${body}`, 'DELETE');
      setImages((m) => { const n = { ...m }; delete n[body]; return n; });
      setNotice('Picture deleted.');
      loadList();
    } catch (e) {
      setError(e.message || 'Could not delete the picture. Try again.');
    } finally {
      setBusy('');
    }
  }

  const count = Object.keys(images).length;

  return (
    <section style={cardStyle} aria-label="Try-on pictures">
      <InlineStyle css={CSS} />
      <div className="ton-head">
        <div>
          <h2 className="ton-title">Try-on pictures</h2>
          <p className="ton-text">
            Show shoppers your product on a model like them. Upload photos of the product on a slim, an average and a curvy
            model. Each shopper sees the closest one in Find my size. Products without pictures show the drawn avatar.
          </p>
        </div>
        <button type="button" className="ton-btn ton-primary" onClick={chooseProduct}>Choose product</button>
      </div>

      {products.length > 0 && (
        <div className="ton-list" aria-label="Products with try-on pictures">
          {products.map((p) => (
            <button key={p.productId} type="button" onClick={() => open(p)}
              className={`ton-chip${current && current.productId === p.productId ? ' is-on' : ''}`}>
              <span className="ton-chipname">{p.productTitle || `Product ${p.productId}`}</span>
              <span className="ton-chipcount">{p.bodies.length}/3</span>
            </button>
          ))}
          <span className="ton-limit">{products.length} of {max} products</span>
        </div>
      )}

      {error && <div className="ton-msg is-error" role="alert">{error}</div>}
      {notice && !error && <div className="ton-msg" role="status">{notice}</div>}

      {current && (
        <div className="ton-edit">
          <div className="ton-prod">
            {current.productTitle || `Product ${current.productId}`}
            <span className="ton-sub">{busy === 'load' ? 'Loading…' : `${count} of 3 pictures`}</span>
          </div>
          <div className="ton-slots">
            {BODIES.map((b) => {
              const img = images[b.id];
              const working = busy === b.id;
              return (
                <div key={b.id} className="ton-slot">
                  <div className="ton-slotname">{b.label}</div>
                  <div className={`ton-pic${img ? '' : ' is-empty'}`}>
                    {img ? <img src={img} alt={`${b.label} model wearing ${current.productTitle || 'the product'}`} />
                      : <span>No picture</span>}
                    {working && <span className="ton-busy">Saving…</span>}
                  </div>
                  <input ref={(el) => { inputs.current[b.id] = el; }} type="file" accept="image/jpeg,image/png,image/webp"
                    className="ton-file" aria-label={`Upload ${b.label} picture`} disabled={!!busy}
                    onChange={(e) => upload(b.id, e.target.files && e.target.files[0])} />
                  <div className="ton-actions">
                    <button type="button" className="ton-btn" disabled={!!busy}
                      onClick={() => inputs.current[b.id] && inputs.current[b.id].click()}>{img ? 'Replace' : 'Upload'}</button>
                    {img && (
                      <button type="button" className="ton-btn ton-danger" disabled={!!busy}
                        onClick={() => remove(b.id)} aria-label={`Delete ${b.label} picture`}>Delete</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <ul className="ton-tips">
            <li>Full-length photo, standing straight, plain background, tall (portrait) shape.</li>
            <li>Only one picture? Upload it as Average — every shopper sees it.</li>
            <li>JPG, PNG or WebP. Big photos are made smaller for you.</li>
          </ul>
        </div>
      )}
    </section>
  );
}

const CSS = `
.ton-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
.ton-title{font-size:14px;font-weight:650;margin:0 0 4px;color:#303030}
.ton-text{font-size:13px;color:#616161;margin:0;max-width:560px;line-height:1.45}
.ton-btn{font:inherit;font-size:13px;font-weight:550;padding:6px 12px;border-radius:8px;border:1px solid #D4D4D4;background:#fff;color:#303030;cursor:pointer;white-space:nowrap}
.ton-btn:hover:not(:disabled){background:#F7F7F7}
.ton-btn:disabled{opacity:.5;cursor:default}
.ton-btn:focus-visible,.ton-chip:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.ton-primary{background:#303030;border-color:#303030;color:#fff}
.ton-primary:hover:not(:disabled){background:#1a1a1a}
.ton-danger{color:#B42318}
.ton-list{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:14px}
.ton-chip{font:inherit;display:inline-flex;align-items:center;gap:8px;max-width:280px;padding:6px 10px;border-radius:999px;border:1px solid #E3E3E3;background:#FAFAFA;cursor:pointer;font-size:12.5px;color:#303030}
.ton-chip.is-on{border-color:#303030;background:#fff}
.ton-chipname{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ton-chipcount{font-size:11px;font-weight:650;color:#616161;background:#EFEFEF;border-radius:999px;padding:1px 6px}
.ton-limit{font-size:12px;color:#8A8A8A}
.ton-msg{margin-top:12px;font-size:13px;padding:8px 12px;border-radius:8px;background:#EAF8EF;color:#14532D}
.ton-msg.is-error{background:#FEE9E7;color:#8E1F0B}
.ton-edit{margin-top:16px;border-top:1px solid #EBEBEB;padding-top:16px}
.ton-prod{font-size:13.5px;font-weight:600;color:#303030;display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;margin-bottom:12px}
.ton-sub{font-size:12px;font-weight:400;color:#616161}
.ton-slots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.ton-slotname{font-size:12.5px;font-weight:600;color:#303030;margin-bottom:6px}
.ton-pic{position:relative;aspect-ratio:3/4;border-radius:10px;overflow:hidden;background:#F1F1F1;border:1px solid #E3E3E3}
.ton-pic img{width:100%;height:100%;object-fit:cover;object-position:50% 12%;display:block}
.ton-pic.is-empty{display:flex;align-items:center;justify-content:center;border-style:dashed;color:#8A8A8A;font-size:12px}
.ton-busy{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.75);font-size:12px;font-weight:600;color:#303030}
.ton-file{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.ton-actions{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
.ton-tips{margin:14px 0 0;padding-left:18px;font-size:12.5px;color:#616161;line-height:1.6}
@media (max-width:560px){.ton-head{flex-direction:column}.ton-slots{gap:8px}.ton-btn{padding:5px 9px;font-size:12px}}
`;
