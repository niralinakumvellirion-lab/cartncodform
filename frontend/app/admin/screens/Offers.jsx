'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import QuantityTiers from './QuantityTiers';
import OfferTemplates from './OfferTemplates';

/**
 * Offers — the list of upsell offers (Phase 85). Each offer is a "Buy more, save more" quantity-tier
 * offer on all products or on picked products. Opens the QuantityTiers editor to create or edit one.
 * Props: shopDomain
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

export function tiersText(offer) {
  const tiers = (offer && offer.tiers) || [];
  if (!tiers.length) return 'No tiers';
  return tiers
    .map((t) => {
      if (offer.discountType === 'free') return `Buy ${t.minQty - t.freeQty}, get ${t.freeQty} free`;
      if (offer.discountType === 'bxgy') return `Buy ${t.minQty}, pick ${t.freeQty} free`;
      if (offer.discountType === 'amount') return `Buy ${t.minQty}, save ${t.amount}`;
      if (offer.discountType === 'bundle') return `Any ${t.minQty} for ${t.price}`;
      return `Buy ${t.minQty}, ${t.percent}% off`;
    })
    .join(' · ');
}

export default function Offers({ shopDomain, startTemplate, onTemplateUsed, onEditingChange }) {
  const [offers, setOffers] = useState(null);
  const [limits, setLimits] = useState({ maxOffers: 10 });
  const [themeColor, setThemeColor] = useState('');
  const [popupAsks, setPopupAsks] = useState(false); // the popup asks for an email or phone
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState(null);   // null = list; template values = new offer; offer = edit
  const [picking, setPicking] = useState(false);  // template gallery (Phase 86)
  const [busyId, setBusyId] = useState('');
  const [rowError, setRowError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  // Phase 93c: the page widens while an offer is open, so the preview and the settings sit side by side.
  useEffect(() => { if (onEditingChange) onEditingChange(!!editing); }, [editing, onEditingChange]);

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

  // Phase 86: a template picked on the Discounts page opens the editor already filled in.
  useEffect(() => {
    if (!startTemplate) return;
    setPicking(false);
    setEditing({ ...startTemplate });
    if (onTemplateUsed) onTemplateUsed();
  }, [startTemplate, onTemplateUsed]);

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

  if (picking) {
    return (
      <OfferTemplates
        onBack={() => setPicking(false)}
        onPick={(values) => { setPicking(false); setEditing({ ...values }); }}
      />
    );
  }

  if (editing) {
    return (
      <QuantityTiers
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

  return (
    <section data-tour="offers" style={styles.section} aria-label="Upsell offers">
      <div style={styles.headerRow}>
        <div>
          <p style={styles.title}>Upsell offers</p>
          <p style={styles.sub}>
            Offers shoppers see on the product page, the COD form and at checkout. Use one offer for all products,
            and add offers for picked products that need different tiers.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPicking(true)}
          disabled={!offers || atLimit}
          style={{ ...styles.primaryBtn, opacity: !offers || atLimit ? 0.5 : 1 }}
        >
          Create offer
        </button>
      </div>

      {atLimit && <p style={styles.hint}>You have {limits.maxOffers} offers, the most allowed. Delete one to add another.</p>}
      {loadError && (
        <p style={styles.error} role="alert">
          {loadError} <button type="button" onClick={load} style={styles.linkBtn}>Try again</button>
        </p>
      )}
      {rowError && <p style={styles.error} role="alert">{rowError}</p>}

      {offers === null && !loadError && <p style={styles.hint}>Loading offers…</p>}

      {offers && offers.length === 0 && (
        <div style={styles.empty}>
          <p style={styles.emptyTitle}>No offers yet</p>
          <p style={styles.sub}>Create a &quot;Buy more, save more&quot; offer: shoppers save more when they buy more of the same product.</p>
          <button type="button" onClick={() => setPicking(true)} style={styles.primaryBtn}>Create offer</button>
        </div>
      )}

      {offers && offers.length > 0 && (
        <div style={styles.card}>
          {offers.map((o, i) => (
            <div key={o.id} style={{ ...styles.row, borderTop: i ? '1px solid #E5E7EB' : 'none' }}>
              <div style={styles.rowMain}>
                <p style={styles.rowName}>
                  {o.name}
                  <span style={{ ...styles.badge, ...(o.enabled ? styles.badgeOn : styles.badgeOff) }}>{o.enabled ? 'On' : 'Off'}</span>
                </p>
                <p style={styles.rowMeta}>{kindText(o)} · {whereText(o)}</p>
                <p style={styles.rowMeta}>{tiersText(o)}</p>
                {o.lastSyncError && <p style={styles.error}>Shopify sync failed: {o.lastSyncError}</p>}
              </div>
              <div style={styles.actions}>
                <button type="button" onClick={() => setEditing(o)} style={styles.secondaryBtn} disabled={busyId === o.id}>Edit</button>
                <button type="button" onClick={() => toggle(o)} style={styles.secondaryBtn} disabled={busyId === o.id} aria-label={`${o.enabled ? 'Turn off' : 'Turn on'} ${o.name}`}>
                  {o.enabled ? 'Turn off' : 'Turn on'}
                </button>
                <button type="button" onClick={() => setConfirmDelete(o)} style={styles.dangerBtn} disabled={busyId === o.id} aria-label={`Delete ${o.name}`}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {confirmDelete && (
        <div style={styles.confirm} role="dialog" aria-label="Delete offer">
          <p style={{ margin: 0 }}>
            Delete <strong>{confirmDelete.name}</strong>? Its discount is removed from Shopify too. This cannot be undone.
          </p>
          <div style={styles.actions}>
            <button type="button" onClick={() => setConfirmDelete(null)} style={styles.secondaryBtn}>Cancel</button>
            <button type="button" onClick={() => remove(confirmDelete)} style={styles.dangerFilled}>Delete offer</button>
          </div>
        </div>
      )}
    </section>
  );
}

const styles = {
  section: { display: 'flex', flexDirection: 'column', gap: 16, marginTop: 32 },
  headerRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 },
  title: { fontWeight: 600, fontSize: 15, margin: 0 },
  sub: { fontSize: 13, color: '#6B7280', margin: '4px 0 0' },
  hint: { fontSize: 12, color: '#6B7280', margin: 0 },
  error: { fontSize: 12, color: '#DC2626', margin: '4px 0 0' },
  card: { background: '#fff', border: '1px solid #E5E7EB', borderRadius: 8 },
  empty: { background: '#fff', border: '1px dashed #D1D5DB', borderRadius: 8, padding: 24, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8 },
  emptyTitle: { fontWeight: 600, fontSize: 14, margin: 0 },
  // On a phone the buttons go under the offer, so its name keeps the full width.
  row: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px 16px', padding: '14px 20px' },
  rowMain: { flex: '1 1 240px', minWidth: 0 },
  rowName: { fontWeight: 600, fontSize: 14, margin: 0, display: 'flex', alignItems: 'center', gap: 8 },
  rowMeta: { fontSize: 12, color: '#6B7280', margin: '2px 0 0' },
  badge: { fontSize: 11, borderRadius: 10, padding: '1px 8px', fontWeight: 500 },
  badgeOn: { background: '#D1FAE5', color: '#065F46' },
  badgeOff: { background: '#F3F4F6', color: '#6B7280' },
  actions: { display: 'flex', gap: 8, flexShrink: 0 },
  primaryBtn: { background: '#303030', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' },
  secondaryBtn: { background: '#fff', color: '#303030', border: '1px solid #D1D5DB', borderRadius: 8, padding: '6px 12px', fontSize: 13, cursor: 'pointer' },
  dangerBtn: { background: '#fff', color: '#B91C1C', border: '1px solid #FCA5A5', borderRadius: 8, padding: '6px 12px', fontSize: 13, cursor: 'pointer' },
  dangerFilled: { background: '#B91C1C', color: '#fff', border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' },
  linkBtn: { background: 'none', border: 'none', color: '#005BD3', cursor: 'pointer', fontSize: 12, padding: 0 },
  confirm: { background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: 8, padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 },
};
