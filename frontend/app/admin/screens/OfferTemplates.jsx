'use client';

/**
 * OfferTemplates — the gallery shown by "Create offer" (Phase 86). Each card is a ready-made upsell
 * offer; picking one opens the offer editor already filled in, and the seller changes what they like.
 * Templates are presets only: they become a normal volume offer when saved.
 * Props: onPick(offerValues), onBack()
 */

export const TEMPLATES = [
  {
    key: 'volume',
    title: 'Volume discount',
    text: 'Buy more, pay less for each item.',
    example: ['Buy 2 · 5% off', 'Buy 3 · 10% off', 'Buy 5 · 15% off'],
    offer: {
      name: 'Volume discount',
      heading: 'Buy more, save more',
      discountType: 'percent',
      tiers: [
        { minQty: 2, percent: 5, badge: '', subtitle: '' },
        { minQty: 3, percent: 10, badge: 'Most popular', subtitle: '' },
        { minQty: 5, percent: 15, badge: '', subtitle: 'Best value' },
      ],
    },
  },
  {
    key: 'bogo',
    title: 'Buy X, get Y free',
    text: 'Some items are free when the shopper buys more.',
    example: ['Buy 1 get 1 free', 'Buy 2 get 3 free'],
    offer: {
      name: 'Buy 1, get 1 free',
      heading: 'Buy more, get more free',
      discountType: 'free',
      tiers: [
        { minQty: 2, freeQty: 1, percent: 0, badge: '', subtitle: 'Pay for 1, get 2' },
        { minQty: 5, freeQty: 3, percent: 0, badge: 'Best value', subtitle: 'Pay for 2, get 5' },
      ],
    },
  },
  {
    key: 'bundle',
    title: 'Mix & match set price',
    text: 'Any N items for one price. Shoppers mix products and the cart shows the next price to unlock.',
    example: ['Any 2 for ₹999', 'Any 3 for ₹1,399'],
    offer: {
      name: 'Mix & match',
      heading: 'Mix & match',
      discountType: 'bundle',
      tiers: [
        { minQty: 2, price: 999, percent: 0, badge: '', subtitle: '' },
        { minQty: 3, price: 1399, percent: 0, badge: 'Best value', subtitle: '' },
      ],
    },
  },
  {
    key: 'shipping',
    title: 'Quantity breaks + free shipping',
    text: 'A discount on each step, and free delivery on the bigger ones.',
    example: ['Buy 2 · 5% off', 'Buy 3 · 10% off + free shipping'],
    offer: {
      name: 'Quantity breaks + free shipping',
      heading: 'Buy more, save more',
      discountType: 'percent',
      tiers: [
        { minQty: 2, percent: 5, badge: '', subtitle: '' },
        { minQty: 3, percent: 10, badge: 'Free shipping', subtitle: '', freeShipping: true },
      ],
    },
  },
  {
    key: 'gifts',
    title: 'Progressive gifts',
    text: 'Each bigger step unlocks a bigger free gift. Pick the gifts in the next screen.',
    example: ['Buy 2 · 5% off + gift', 'Buy 3 · 10% off + bigger gift'],
    offer: {
      name: 'Progressive gifts',
      heading: 'Buy more, unlock free gifts',
      discountType: 'percent',
      tiers: [
        { minQty: 2, percent: 5, badge: '', subtitle: 'Free gift included' },
        { minQty: 3, percent: 10, badge: 'Bigger gift', subtitle: 'Bigger free gift' },
      ],
    },
  },
];

export default function OfferTemplates({ onPick, onBack }) {
  return (
    <section style={styles.section} aria-label="Offer templates">
      <button type="button" onClick={onBack} style={styles.backBtn}>← All upsell offers</button>
      <h2 style={styles.title}>Choose a template</h2>
      <p style={styles.hint}>Pick one to start. You can change everything on the next screen.</p>
      <div style={styles.grid}>
        {TEMPLATES.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => onPick(t.offer)}
            style={styles.card}
            aria-label={`Use template: ${t.title}`}
          >
            <span style={styles.cardTitle}>{t.title}</span>
            <span style={styles.cardText}>{t.text}</span>
            <span style={styles.examples}>
              {t.example.map((e) => <span key={e} style={styles.example}>{e}</span>)}
            </span>
            <span style={styles.use}>Use this template</span>
          </button>
        ))}
      </div>
    </section>
  );
}

const styles = {
  section: { display: 'flex', flexDirection: 'column', gap: 12 },
  backBtn: { alignSelf: 'flex-start', background: 'none', border: 'none', color: '#2C6ECB', cursor: 'pointer', padding: 0, fontSize: 14 },
  title: { margin: 0, fontSize: 18, fontWeight: 650, color: '#1A1C1D' },
  hint: { margin: 0, fontSize: 13, color: '#6D7175' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 12 },
  card: {
    display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'left', padding: 16, cursor: 'pointer',
    background: '#fff', border: '1px solid #E1E3E5', borderRadius: 12, font: 'inherit',
  },
  cardTitle: { fontSize: 15, fontWeight: 650, color: '#1A1C1D' },
  cardText: { fontSize: 13, color: '#6D7175' },
  examples: { display: 'flex', flexDirection: 'column', gap: 4 },
  example: { fontSize: 12, color: '#1A1C1D', background: '#F6F6F7', borderRadius: 6, padding: '4px 8px' },
  use: { marginTop: 'auto', fontSize: 13, fontWeight: 600, color: '#2C6ECB' },
};
