'use client';

import InlineStyle from '../../components/InlineStyle';
import { useEffect, useRef, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { Button, Icon, Note, Section } from '../look';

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

export default function TryOnPictures({ shop }) {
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
      setNotice('Saved');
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
      setNotice('Picture deleted');
      loadList();
    } catch (e) {
      setError(e.message || 'Could not delete the picture. Try again.');
    } finally {
      setBusy('');
    }
  }

  const count = Object.keys(images).length;
  const nameOf = (p) => p.productTitle || `Product ${p.productId}`;
  // A product that was just chosen stands on top until its first picture puts it in the list.
  const isListed = !current || products.some((p) => p.productId === current.productId);
  const rows = isListed ? products : [{ ...current, bodies: [] }, ...products];

  return (
    <section aria-label="Try-on pictures">
      <InlineStyle css={CSS} />
      <Section title="Try-on pictures" note={products.length > 0 ? <span>{products.length} of {max} products</span> : null}
        right={<Button kind="l" small onClick={chooseProduct}>Choose product</Button>}>
        <p className="lo-q">Your own photos of a product on a slim, an average and a curvy model. Shoppers see the one closest to them.</p>
        {error && <Note bad>{error}</Note>}
        {rows.length > 0 && (
          <ul className="ton-l" aria-label="Products with try-on pictures">
            {rows.map((p) => {
              const isOpen = !!current && current.productId === p.productId;
              return (
                <li key={p.productId} className={`lo-ro${isOpen ? ' is-now' : ''}`}>
                  <div className="lo-rw">
                    <button type="button" className="lo-nm" aria-expanded={isOpen} onClick={() => (isOpen ? setCurrent(null) : open(p))}>{nameOf(p)}</button>
                    {isOpen && notice && !error ? <span className="lo-ch is-ok" role="status">{notice}</span> : null}
                    <span className="lo-co">{!isOpen ? `${p.bodies.length} of 3 pictures` : busy === 'load' ? 'Loading…' : `${count} of 3 pictures`}</span>
                    <span className="sf-ar" aria-hidden="true"><Icon name="next" /></span>
                  </div>
                  {isOpen && (
                    <div className="ton-bd">
                      <div className="ton-slots">
                        {BODIES.map((b) => {
                          const img = images[b.id];
                          return (
                            <div key={b.id}>
                              <div className={`ton-pic${img ? '' : ' is-empty'}`}>
                                {img ? <img src={img} alt={`${b.label} model wearing ${current.productTitle || 'the product'}`} /> : <Icon name="look" />}
                                {busy === b.id && <span className="ton-busy">Saving…</span>}
                              </div>
                              <input ref={(el) => { inputs.current[b.id] = el; }} type="file" accept="image/jpeg,image/png,image/webp"
                                className="ton-file" aria-label={`Upload ${b.label} picture`} disabled={!!busy}
                                onChange={(e) => upload(b.id, e.target.files && e.target.files[0])} />
                              <div className="ton-ac">
                                <b>{b.label}</b>
                                {img && <button type="button" className="lo-xx" disabled={!!busy} onClick={() => remove(b.id)} aria-label={`Delete ${b.label} picture`}><Icon name="bin" /></button>}
                                <Button kind="l" small disabled={!!busy} onClick={() => inputs.current[b.id] && inputs.current[b.id].click()}>{img ? 'Replace' : 'Upload'}</Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <p className="lo-q">Tall, full-length photos work best. Only one picture? Upload it as Average and every shopper sees it.</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </section>
  );
}

const CSS = `
.ton-l{margin:10px -12px 0}.ton-l>li:not(.is-now){box-shadow:none}.ton-l .lo-co{color:#6B6560}
.ton-bd{display:grid;gap:14px;padding:2px 12px 18px;animation:lo-in .26s var(--ease)}
.ton-slots{display:grid;grid-template-columns:repeat(3,minmax(0,190px));gap:14px}
.ton-pic{position:relative;aspect-ratio:3/4;border-radius:12px;overflow:hidden;background:#F4F3F0}
.ton-pic img{width:100%;height:100%;object-fit:cover;object-position:50% 12%;display:block}
.ton-pic.is-empty{display:grid;place-items:center;color:#C9C4BC}.ton-pic.is-empty .lo-ic{width:26px;height:26px}
.ton-busy{position:absolute;inset:0;display:grid;place-items:center;background:rgba(255,255,255,.75);font-size:13px;font-weight:600}
.ton-file{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.ton-ac{display:flex;align-items:center;gap:4px;margin-top:8px;min-height:34px}.ton-ac b{flex:1;font-weight:600}.ton-ac .lo-xx .lo-ic{width:17px;height:17px}
@media (max-width:759px){.ton-slots{gap:8px}.ton-ac{flex-wrap:wrap}.ton-ac b{flex:1 0 100%}}
`;
