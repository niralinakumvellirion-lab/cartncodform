/**
 * Phase 36 — money on a COD order: the amount to collect and the one discount applied, in the store's
 * currency. Orders saved before Phase 36 have no `total`; for those the tier saving is taken off as before.
 */

/** "$20.79", "₹1,499.00", "€12.00"; INR when the currency is unknown. */
function formatMoney(n, currency) {
  const code = /^[A-Z]{3}$/.test(String(currency || '')) ? currency : 'INR';
  const v = Number(n) || 0;
  try {
    return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency', currency: code, minimumFractionDigits: 2, maximumFractionDigits: 2,
    }).format(v);
  } catch (e) {
    return `${code} ${v.toFixed(2)}`;
  }
}

/** Amount to collect for a COD order. */
function codTotal(order) {
  if (!order) return 0;
  if (order.total !== null && order.total !== undefined && Number.isFinite(Number(order.total))) return Number(order.total);
  const sub = (Number(order.productPrice) || 0) * (Number(order.quantity) || 1);
  const tierOff = Number(order.tierDiscount && order.tierDiscount.amount) || 0;
  return Math.max(0, Math.round((sub - tierOff) * 100) / 100);
}

/** { label, amount } for the discount applied, or null. */
function codDiscountLine(order) {
  const d = order && order.discount;
  if (d && d.source === 'code' && d.amount > 0) {
    return { label: `Code ${d.code}${d.percent ? ` (${d.percent}%)` : ''}`, amount: d.amount };
  }
  const t = order && order.tierDiscount;
  const amount = (d && d.source === 'tier' && d.amount) || (t && t.amount) || 0;
  if (amount > 0) {
    const pct = (d && d.source === 'tier' && d.percent) || (t && t.percent) || 0;
    return { label: pct ? `Quantity discount (${pct}%)` : 'Quantity discount', amount };
  }
  return null;
}

module.exports = { formatMoney, codTotal, codDiscountLine };
