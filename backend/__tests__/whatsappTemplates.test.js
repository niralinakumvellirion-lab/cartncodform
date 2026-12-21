// Phase W3: template definitions and send-time variables (utils/whatsappTemplates.js).
const T = require('../utils/whatsappTemplates');

const SHOP = 'demo-store.myshopify.com';

describe('template definitions follow Meta rules', () => {
  test.each(T.KEYS)('%s: numbered variables, not at the start or end, one example each', (key) => {
    const def = T.TEMPLATES[key];
    const nums = [...def.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
    expect(nums).toEqual(nums.map((_, i) => i + 1));
    expect(def.body.trim().startsWith('{{')).toBe(false);
    expect(def.body.trim().endsWith('}}')).toBe(false);
    expect(def.example).toHaveLength(nums.length);
    expect(def.name).toMatch(/^[a-z0-9_]+$/);
    const body = T.createBody(def);
    expect(body).toMatchObject({ name: def.name, language: 'en', category: def.category });
    expect(body.components[0]).toEqual({ type: 'BODY', text: def.body, example: { body_text: [def.example] } });
    expect(body.components[1]).toEqual({ type: 'FOOTER', text: 'Reply STOP to unsubscribe' });
  });

  test('order confirmation is a utility message, the cart reminder is marketing', () => {
    expect(T.TEMPLATES.order_confirmation.category).toBe('UTILITY');
    expect(T.TEMPLATES.abandoned_cart.category).toBe('MARKETING');
  });
});

describe('cleanVar', () => {
  test('removes newlines, tabs, line separators and extra spaces (Meta refuses them)', () => {
    expect(T.cleanVar('  Blue\n\tKurta  XL   size ')).toBe('Blue Kurta XL size');
  });
  test('caps the length with an ellipsis', () => {
    const out = T.cleanVar('x'.repeat(100), 20);
    expect(out).toHaveLength(20);
    expect(out.endsWith('…')).toBe(true);
  });
  test('empty for null', () => expect(T.cleanVar(null)).toBe(''));
});

describe('orderVars', () => {
  const order = {
    name: '#1042',
    customer: { first_name: 'Priya Sharma' },
    current_total_price_set: { shop_money: { amount: '1299.00', currency_code: 'INR' } },
  };
  test('first name, order number, store name, total with currency', () => {
    expect(T.orderVars(order, { shopName: 'Demo Store' }, SHOP)).toEqual(['Priya', '#1042', 'Demo Store', '₹1,299.00']);
  });
  test('falls back sensibly when fields are missing', () => {
    expect(T.orderVars({ order_number: 7, total_price: '10', currency: 'usd' }, null, SHOP)).toEqual(['there', '#7', 'demo-store', '10.00']);
  });
});

describe('cartVars', () => {
  const checkout = {
    billing_address: { first_name: 'Ravi' },
    line_items: [{ title: 'Blue Kurta' }, { title: 'Dupatta' }, { title: 'Bag' }],
    abandoned_checkout_url: 'https://demo-store.myshopify.com/123/checkouts/abc/recover?key=k',
  };
  test('first name, items, store, recovery link', () => {
    expect(T.cartVars(checkout, { shopName: 'Demo' }, SHOP)).toEqual([
      'Ravi', 'Blue Kurta and 2 more items', 'Demo', checkout.abandoned_checkout_url,
    ]);
  });
  test('only an https link goes into a message', () => {
    const vars = T.cartVars({ ...checkout, abandoned_checkout_url: 'javascript:alert(1)' }, {}, SHOP);
    expect(vars[3]).toBe(`https://${SHOP}/cart`);
    expect(T.cartVars({ line_items: [] }, {}, SHOP)[1]).toBe('your items');
  });
});

test('sendComponents makes one body component with text parameters', () => {
  expect(T.sendComponents(['a', 'b'])).toEqual([{ type: 'body', parameters: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] }]);
});

describe('testVars (phase W4d)', () => {
  test('order #TEST of 1 in the store currency, or a test item for the cart message', () => {
    expect(T.testVars('order_confirmation', { shopName: 'Demo Store', currencyCode: 'USD' }, 'demo.myshopify.com'))
      .toEqual(['there', '#TEST', 'Demo Store', '$1.00']);
    expect(T.testVars('order_confirmation', null, 'demo.myshopify.com')).toEqual(['there', '#TEST', 'demo', '₹1.00']);
    expect(T.testVars('abandoned_cart', { shopName: 'Demo Store' }, 'demo.myshopify.com'))
      .toEqual(['there', 'a test item', 'Demo Store', 'https://demo.myshopify.com/cart']);
  });
});
