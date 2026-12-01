/**
 * Phase 36 — the admin COD list shows the amount to collect (one discount applied), not price × quantity.
 */
import { orderTotal } from '../app/admin/screens/CodOrders';

describe('orderTotal', () => {
  it('uses the saved total (popup code applied)', () => {
    expect(orderTotal({ productPrice: 20.79, quantity: 2, total: 35.34 })).toBe(35.34);
  });
  it('older orders: price × quantity minus the quantity discount', () => {
    expect(orderTotal({ productPrice: 20.79, quantity: 2, tierDiscount: { amount: 4.16 } })).toBe(37.42);
  });
  it('no discount: price × quantity', () => {
    expect(orderTotal({ productPrice: 10, quantity: 3 })).toBe(30);
  });
  it('a total of 0 is kept (fully discounted)', () => {
    expect(orderTotal({ productPrice: 10, quantity: 1, total: 0 })).toBe(0);
  });
});
