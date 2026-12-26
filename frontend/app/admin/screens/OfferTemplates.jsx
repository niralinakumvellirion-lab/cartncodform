'use client';

import { Icon } from '../look';

/**
 * OfferTemplates: ready-made upsell offers under the seller's own (Phase 86). Picking one opens the offer editor
 * already filled in, and the seller changes what they like. They become a normal offer when saved.
 * Props: onPick(offerValues), money (the store's currency), disabled
 */

export const TEMPLATES = [
  {
    key: 'volume',
    title: 'Volume discount',
    icon: 'price',
    tone: 'cart',
    says: () => '5%, 10%, then 15% off',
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
    icon: 'gift',
    tone: 'offer',
    says: () => 'Buy 1, get 1 free',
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
    icon: 'cart',
    tone: 'look',
    says: (money) => `Any 2 for ${money(999)}`,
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
    title: 'Discount and free shipping',
    icon: 'truck',
    tone: 'done',
    says: () => 'Buy 3, free shipping',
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
    title: 'Bigger gifts',
    icon: 'star',
    tone: 'back',
    says: () => 'Buy 2 or 3, get a gift',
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

export default function OfferTemplates({ onPick, money = String, disabled }) {
  return (
    <ul className={`ds-l${disabled ? ' ds-dis' : ''}`} aria-label="Offer templates">
      {TEMPLATES.map((t) => (
        <li key={t.key} className={`lo-ro t-${t.tone}`}>
          <div className="lo-rw">
            <span className="lo-sq"><Icon name={t.icon} /></span>
            <span className="ds-nv">
              <button type="button" className="lo-nm" disabled={disabled} aria-label={`Use template: ${t.title}`} onClick={() => onPick(t.offer)}>{t.title}</button>
              <span className="ds-v">{t.says(money)}</span>
            </span>
            <span className="ds-ar"><Icon name="next" /></span>
          </div>
        </li>
      ))}
    </ul>
  );
}
