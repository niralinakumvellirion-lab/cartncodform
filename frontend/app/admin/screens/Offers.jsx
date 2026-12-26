'use client';

import { useState, useEffect, useCallback } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { apiGet, apiSend } from '../../../lib/api';
import { useMoney } from '../components/money';
import { Button, Icon, Loading, Note, Page, Side, Switch, Window } from '../look';
import QuantityTiers, { OfferSeen } from './QuantityTiers';
import OfferTemplates, { TEMPLATES } from './OfferTemplates';
import { PARTS_CSS } from './discountParts';

/**
 * Offers: the list of upsell offers (Phase 85), the first tab of Discounts. Each one is a "Buy more, save more" offer
 * on all products or on picked products. Opens the QuantityTiers editor in place of the list to create or edit one.
 * Props: shopDomain, frame (the page's title and tabs), onOffers(list)
 */

export function whereText(offer) {
  const t = offer && offer.target;
  if (!t || t.mode !== 'products') return 'All products';
  const n = (t.products || []).length;
  if (n === 1) return t.products[0].title || '1 product';
  return `${n} products`;
}

/** What kind of offer it is, for the list: "Buy X, get Y free" or "Buy more, save more". */
export function kindText(offer) {
  if (offer && offer.discountType === 'bundle') return 'Buy N for a set price';
  return offer && (offer.discountType === 'free' || offer.discountType === 'bxgy') ? 'Buy X, get Y free' : 'Buy more, save more';
}

/** What shoppers get at each step. money writes an amount in the store's currency. */
export function tiersText(offer, money = String) {
  const tiers = (offer && offer.tiers) || [];
  if (!tiers.length) return 'No tiers';
  return tiers
    .map((t) => {
      if (offer.discountType === 'free') return `Buy ${t.minQty - t.freeQty}, get ${t.freeQty} free`;
      if (offer.discountType === 'bxgy') return `Buy ${t.minQty}, pick ${t.freeQty} free`;
      if (offer.discountType === 'amount') return `Buy ${t.minQty}, save ${money(t.amount)}`;
      if (offer.discountType === 'bundle') return `Any ${t.minQty} for ${money(t.price)}`;
      return `Buy ${t.minQty}, ${t.percent}% off`;
    })
    .join(' · ');
}

const lookOf = (o) => (o.discountType === 'bundle' ? ['cart', 'look'] : kindText(o) === 'Buy X, get Y free' ? ['gift', 'offer'] : ['price', 'cart']);

export default function Offers({ shopDomain, frame, onOffers }) {
  const fmt = useMoney();
  const [offers, setOffers] = useState(null);
  const [limits, setLimits] = useState({ maxOffers: 10 });
  const [themeColor, setThemeColor] = useState('');
  const [popupAsks, setPopupAsks] = useState(false); // the popup asks for an email or phone
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState(null);   // null = list; template values = new offer; offer = edit
  const [busyId, setBusyId] = useState('');
  const [rowError, setRowError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [picked, setPicked] = useState('');       // the offer that stands on the dark side
  const [phone, setPhone] = useState(false);     // no dark side there: pressing an offer opens it
  useEffect(() => {
    const check = () => setPhone(window.innerWidth < 760);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);
  // The page's tabs say whether an offer is on.
  useEffect(() => { if (onOffers) onOffers(offers); }, [offers, onOffers]);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const res = await apiGet(`/api/offers/${shopDomain}`);
      setOffers(Array.isArray(res.offers) ? res.offers : []);
      if (res.limits) setLimits(res.limits);
      if (typeof res.themeColor === 'string') setThemeColor(res.themeColor);
      setPopupAsks(res.popupAsks === true);
    } catch (err) {
      setLoadError(err.message || 'Could not load offers');
    }
  }, [shopDomain]);

  useEffect(() => { if (shopDomain) load(); }, [shopDomain, load]);

  async function toggle(offer) {
    setBusyId(offer.id);
    setRowError('');
    try {
      const res = await apiSend(`/api/offers/${shopDomain}/${offer.id}`, 'PATCH', { enabled: !offer.enabled });
      if (res.offer) setOffers((list) => list.map((o) => (o.id === offer.id ? res.offer : o)));
      if (!res.synced && res.syncError) setRowError(`Saved, but Shopify sync failed: ${res.syncError}`);
    } catch (err) {
      setRowError(err.message || 'Could not change the offer');
    } finally {
      setBusyId('');
    }
  }

  async function remove(offer) {
    setConfirmDelete(null);
    setBusyId(offer.id);
    setRowError('');
    try {
      await apiSend(`/api/offers/${shopDomain}/${offer.id}`, 'DELETE', {});
      setOffers((list) => list.filter((o) => o.id !== offer.id));
    } catch (err) {
      setRowError(err.message || 'Could not delete the offer');
    } finally {
      setBusyId('');
    }
  }

  const open = (values) => {
    setEditing({ ...values });
    if (typeof window !== 'undefined' && window.scrollTo) window.scrollTo(0, 0);
  };

  if (editing) {
    return (
      <QuantityTiers
        frame={frame}
        themeColor={themeColor}
        popupAsks={popupAsks}
        key={editing.id || 'new'}
        offer={Object.keys(editing).length ? editing : null}
        shopDomain={shopDomain}
        onBack={() => { setEditing(null); load(); }}
        onSaved={(saved) => {
          setEditing(saved);
          setOffers((list) => {
            const rest = (list || []).filter((o) => o.id !== saved.id);
            return [...rest, saved].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
          });
        }}
      />
    );
  }

  const atLimit = offers && offers.length >= (limits.maxOffers || 10);
  const now = offers && (offers.find((o) => o.id === picked) || offers.find((o) => o.enabled) || offers[0]);
  const shown = now || TEMPLATES[0].offer;

  return (
    <Page
      title="Discounts"
      {...frame}
      note={loadError
        ? <Note bad action={<Button small onClick={load}>Try again</Button>}>{loadError}</Note>
        : rowError ? <Note bad onClose={() => setRowError('')}>{rowError}</Note> : null}
      side={offers && !phone ? (
        <Side auto>
          <OfferSeen key={shown.id || 'new'} offer={shown} store={shopDomain} themeColor={themeColor} popupAsks={popupAsks} />
          <Button kind="w" onClick={() => open(shown)}>{now ? 'Open offer' : 'Create offer'}</Button>
        </Side>
      ) : null}
    >
      <InlineStyle css={PARTS_CSS + CSS} />
      {!offers ? (loadError ? null : <Loading label="Loading your offers" />) : (
        <section data-tour="offers" aria-label="Upsell offers">
          {offers.length ? (<>
            <div className="lo-hd of"><span>Offer</span><span>Products</span><span>Shoppers get</span></div>
            <ul>
              {offers.map((o) => {
                const [icon, tone] = lookOf(o);
                const on = !phone && now && now.id === o.id;
                return (
                  <li key={o.id} className={`lo-ro t-${tone}${on ? ' is-now' : ''}`}>
                    <div className="lo-rw of">
                      <span className="lo-sq"><Icon name={icon} />{o.target && o.target.mode === 'products' && o.target.products && o.target.products[0] && o.target.products[0].image ? <img src={o.target.products[0].image} alt="" /> : null}</span>
                      <button type="button" className="lo-nm" aria-pressed={phone ? undefined : !!on} onClick={() => (phone ? open(o) : setPicked(o.id))}>{o.name}<small>{whereText(o)} · {tiersText(o, fmt)}</small></button>
                      <span className="of-w">{whereText(o)}</span>
                      <span className="of-g">{tiersText(o, fmt)}</span>
                      <button type="button" className="lo-xx" aria-label={`Delete ${o.name}`} disabled={busyId === o.id} onClick={() => setConfirmDelete(o)}><Icon name="bin" /></button>
                      <Switch on={o.enabled} label={`${o.enabled ? 'Turn off' : 'Turn on'} ${o.name}`} disabled={busyId === o.id} onChange={() => toggle(o)} />
                    </div>
                    {o.lastSyncError ? <p className="lo-er of-e">Shopify sync failed: {o.lastSyncError}</p> : null}
                  </li>
                );
              })}
            </ul>
          </>) : null}
          <h2 className="ds-h">{atLimit ? `You have ${limits.maxOffers || 10} offers, the most allowed. Delete one to add another.` : offers.length ? 'Create another offer' : 'Create your first offer'}</h2>
          <OfferTemplates money={fmt} disabled={!!atLimit} onPick={open} />
        </section>
      )}
      {confirmDelete ? (
        <Window title="Delete offer" onClose={() => setConfirmDelete(null)} footer={<>
          <Button kind="l" onClick={() => setConfirmDelete(null)}>Cancel</Button>
          <Button kind="bad" onClick={() => remove(confirmDelete)}>Delete offer</Button>
        </>}>
          <p>Delete <b>{confirmDelete.name}</b>? Its discount is removed from Shopify too. This cannot be undone.</p>
        </Window>
      ) : null}
    </Page>
  );
}

const CSS = `
.of .lo-nm{flex:0 0 210px}.of .lo-nm small{display:none}.of-w{flex:0 0 130px;color:#57534E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.of-g{flex:1;min-width:0;color:#57534E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lo-hd.of>:nth-child(1){flex:0 0 254px}.lo-hd.of>:nth-child(2){flex:0 0 130px}
.of-e{margin-top:-4px;padding:0 16px 12px 56px;font-size:13px;line-height:18px}
.ds-dis{opacity:.45}
@media (max-width:1619px){.of .lo-nm{flex:1}.of .lo-nm small{display:block}.of-w,.of-g,.lo-hd.of{display:none}}
`;
