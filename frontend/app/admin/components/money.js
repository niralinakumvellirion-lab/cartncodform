'use client';

import { createContext, useCallback, useContext } from 'react';

/** ₹48,250 / ₹1,199.50 / $19.99 — the store's currency (INR when not known yet). */
export function money(n, currency) {
  const code = /^[A-Z]{3}$/.test(String(currency || '')) ? currency : 'INR';
  const v = Number(n) || 0;
  try {
    return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency', currency: code, maximumFractionDigits: v % 1 ? 2 : 0,
    }).format(v);
  } catch (e) {
    return `${code} ${v}`;
  }
}

/** The symbol alone (₹, $, €) for labels such as "Total spent (₹)". */
export function currencySymbol(currency) {
  const code = /^[A-Z]{3}$/.test(String(currency || '')) ? currency : 'INR';
  try {
    const part = new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: code })
      .formatToParts(0).find((p) => p.type === 'currency');
    return part ? part.value : code;
  } catch (e) {
    return code;
  }
}

/** The store currency (ISO code or null), provided by PlanGate from GET /api/billing/:shop/usage. */
export const CurrencyContext = createContext(null);

export function useCurrency() {
  return useContext(CurrencyContext);
}

/** fmt(1499) → "₹1,499" in the store's currency. */
export function useMoney() {
  const currency = useContext(CurrencyContext);
  return useCallback((n) => money(n, currency), [currency]);
}
