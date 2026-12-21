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

describe('cart reminder with the product photo (phase W7)', () => {
  const v1 = T.TEMPLATES.abandoned_cart;
  const v2 = T.CART_IMAGE;

  test('v2 is a new MARKETING template with the same words, made alongside v1 (no switch of its own)', () => {
    expect(v2).toMatchObject({ key: 'abandoned_cart_image', name: 'srb_abandoned_cart_v2', language: 'en', category: 'MARKETING', header: 'IMAGE' });
    expect(v2.body).toBe(v1.body);
    expect(v2.example).toEqual(v1.example);
    expect(v1.imageKey).toBe(v2.key);
    expect(T.ALL_TEMPLATES[v2.key]).toBe(v2);
    expect(T.KEYS).not.toContain(v2.key);
  });

  test('create body: IMAGE header with the uploaded example handle, then body and footer', () => {
    const body = T.createBody(v2, { headerHandle: '4::aW1hZ2U=' });
    expect(body).toMatchObject({ name: 'srb_abandoned_cart_v2', language: 'en', category: 'MARKETING' });
    expect(body.components).toEqual([
      { type: 'HEADER', format: 'IMAGE', example: { header_handle: ['4::aW1hZ2U='] } },
      { type: 'BODY', text: v1.body, example: { body_text: [v1.example] } },
      { type: 'FOOTER', text: 'Reply STOP to unsubscribe' },
    ]);
    expect(() => T.createBody(v2)).toThrow(/example image/);
    // v1 stays text only.
    expect(T.createBody(v1).components.map((c) => c.type)).toEqual(['BODY', 'FOOTER']);
  });

  test('the example image Meta reviews is a JPEG under 5 MB', () => {
    const bytes = require('fs').readFileSync(require('path').join(__dirname, '..', 'assets', 'whatsapp', v2.headerExample.file));
    expect(v2.headerExample.type).toBe('image/jpeg');
    expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    expect(bytes.length).toBeLessThan(5 * 1024 * 1024);
  });

  test('send components: the photo goes in the header, the words in the body', () => {
    const vars = ['Priya', 'Blue Kurta', 'Demo Store', 'https://demo-store.myshopify.com/cart'];
    const link = 'https://cdn.shopify.com/s/files/1/0001/files/kurta.jpg?v=1&width=1000';
    expect(T.sendComponents(vars, { image: link })).toEqual([
      { type: 'header', parameters: [{ type: 'image', image: { link } }] },
      { type: 'body', parameters: vars.map((text) => ({ type: 'text', text })) },
    ]);
    expect(T.sendComponents(vars).map((c) => c.type)).toEqual(['body']);
    expect(T.sendComponents(vars, { image: null }).map((c) => c.type)).toEqual(['body']);
  });

  describe('headerImageUrl', () => {
    test('a Shopify CDN jpg/png gets a 1000 px width; its own width is kept', () => {
      expect(T.headerImageUrl('https://cdn.shopify.com/s/files/1/0001/files/kurta.jpg?v=1699'))
        .toBe('https://cdn.shopify.com/s/files/1/0001/files/kurta.jpg?v=1699&width=1000');
      expect(T.headerImageUrl('//cdn.shopify.com/s/files/1/0001/products/Kurta.PNG'))
        .toBe('https://cdn.shopify.com/s/files/1/0001/products/Kurta.PNG?width=1000');
      expect(T.headerImageUrl('https://cdn.shopify.com/s/files/1/a.jpeg?width=600')).toBe('https://cdn.shopify.com/s/files/1/a.jpeg?width=600');
      expect(T.headerImageUrl('https://demo-store.com/cdn/shop/files/a.jpg?v=2')).toBe('https://demo-store.com/cdn/shop/files/a.jpg?v=2&width=1000');
    });

    test('another https jpg is used as it is', () => {
      expect(T.headerImageUrl(' https://images.example.com/p/kurta.jpg ')).toBe('https://images.example.com/p/kurta.jpg');
    });

    test('anything Meta may not fetch as a jpg/png is refused', () => {
      for (const bad of [
        null, undefined, '', 42, 'not a url', '/files/a.jpg',
        'http://cdn.shopify.com/s/files/1/a.jpg', // not https
        'https://cdn.shopify.com/s/files/1/a.webp',
        'https://cdn.shopify.com/s/files/1/a.gif',
        'https://cdn.shopify.com/s/files/1/a.avif',
        'https://cdn.shopify.com/s/files/1/a', // no file type
        'https://cdn.shopify.com/s/files/1/a.jpg.html',
        'https://user:pw@cdn.shopify.com/s/files/1/a.jpg',
        'data:image/jpeg;base64,AAAA',
        `https://cdn.shopify.com/s/files/1/${'x'.repeat(1000)}.jpg`,
      ]) {
        expect(T.headerImageUrl(bad)).toBeNull();
      }
    });
  });

  describe('cartProductId', () => {
    test('the product of the first named item, the one the message names', () => {
      expect(T.cartProductId({ line_items: [{ title: 'Blue Kurta', product_id: 632910392 }, { title: 'Dupatta', product_id: 7 }] })).toBe('632910392');
      expect(T.cartProductId({ line_items: [{ product_id: 1 }, { name: 'Blue Kurta', product_id: '555' }] })).toBe('555');
    });

    test('no product (custom item, odd id, empty cart): null', () => {
      expect(T.cartProductId({ line_items: [{ title: 'Gift wrap' }] })).toBeNull();
      expect(T.cartProductId({ line_items: [{ title: 'Gift wrap', product_id: 'gid://shopify/Product/1' }] })).toBeNull();
      expect(T.cartProductId({ line_items: [] })).toBeNull();
      expect(T.cartProductId(null)).toBeNull();
    });
  });
});
