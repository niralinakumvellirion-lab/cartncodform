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
    const body = T.createBody(def, { headerHandle: 'handle' });
    expect(body).toMatchObject({ name: def.name, language: 'en', category: def.category });
    const words = body.components.slice(def.header === 'IMAGE' ? 1 : 0); // a shipping message starts with its photo
    expect(words[0]).toEqual({ type: 'BODY', text: def.body, example: { body_text: [def.example] } });
    expect(words[1]).toEqual({ type: 'FOOTER', text: 'Reply STOP to unsubscribe' });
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

describe("the seller's own message (phase W8)", () => {
  test('our ready-made words in editor form turn back into our exact Meta body', () => {
    for (const key of ['order_confirmation', 'abandoned_cart']) {
      const parsed = T.parseCustomText(key, T.readyMadeText(key));
      expect(parsed.error).toBeUndefined();
      const ours = key === 'order_confirmation' ? T.ORDER_IMAGE : T.TEMPLATES[key]; // phase 182: the one with photo and buttons
      expect(parsed.body).toBe(ours.body);
      expect(parsed.example).toEqual(ours.example.map((v) => v.replace(' (cash on delivery)', '')));
    }
  });

  test('fields in any case become numbered variables with example values', () => {
    const p = T.parseCustomText('abandoned_cart', ' Hi {customer NAME}, {Items} wait at {Store name}.\r\n\r\n\r\nFinish: {Cart link} now ');
    expect(p).toEqual({
      text: 'Hi {customer NAME}, {Items} wait at {Store name}.\n\nFinish: {Cart link} now',
      body: 'Hi {{1}}, {{2}} wait at {{3}}.\n\nFinish: {{4}} now',
      fields: ['customer_name', 'items', 'store_name', 'cart_link'],
      example: ['Priya', 'Blue Cotton Kurta', 'Demo Store', 'https://demo-store.myshopify.com/cart'],
    });
    // A field may repeat.
    expect(T.parseCustomText('order_confirmation', 'Hi {Total} and {Total} ok').fields).toEqual(['total', 'total']);
  });

  test("Meta's rules come back in plain words", () => {
    const err = (key, text) => T.parseCustomText(key, text).error;
    expect(err('order_confirmation', '  ')).toBe('Write your message.');
    expect(err('order_confirmation', 'Hi {Cart link} ok')).toMatch(/\{Cart link\} can't be used here/);
    expect(err('order_confirmation', '{Customer name}, thanks')).toMatch(/Start and end/);
    expect(err('order_confirmation', 'Thanks {Customer name}')).toMatch(/Start and end/);
    expect(err('order_confirmation', 'Hi {{1}} there')).toMatch(/\{ or \}/);
    expect(err('order_confirmation', 'Use code {SAVE10 today')).toMatch(/\{ or \}/);
    expect(err('order_confirmation', `Hi ${'x'.repeat(900)}`)).toMatch(/under 900/);
    expect(err('order_confirmation', `Hi ${'{Total} '.repeat(11)}ok`)).toMatch(/at most 10/);
    expect(err('cod_otp', 'Hi')).toMatch(/cannot be changed/);
  });

  test('a custom row becomes a Meta create body, with an IMAGE header when it has one', () => {
    const row = { message: 'order_confirmation', name: 'srb_order_confirmation_c2', language: 'en', category: 'UTILITY', text: 'Hi {Customer name}, order {Order number} is in.', header: 'none' };
    expect(T.createBody(T.customDef(row))).toEqual({
      name: 'srb_order_confirmation_c2', language: 'en', category: 'UTILITY',
      components: [
        { type: 'BODY', text: 'Hi {{1}}, order {{2}} is in.', example: { body_text: [['Priya', '#1001']] } },
        { type: 'FOOTER', text: 'Reply STOP to unsubscribe' },
      ],
    });
    const withImage = T.createBody(T.customDef({ ...row, header: 'offer' }), { headerHandle: '4::h' });
    expect(withImage.components[0]).toEqual({ type: 'HEADER', format: 'IMAGE', example: { header_handle: ['4::h'] } });
  });

  test('named values fill the fields in order; a missing value means this version cannot be used', () => {
    const values = { customer_name: 'Priya', order_number: '#1042', total: '₹1,299.00', store_name: 'Demo Store' };
    expect(T.namedComponents(['order_number', 'customer_name'], values)).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: '#1042' }, { type: 'text', text: 'Priya' }] },
    ]);
    expect(T.namedComponents(['cart_link'], values)).toBeNull();
    expect(T.namedComponents(['total'], null)).toBeNull();
    expect(T.namedComponents(['total'], values, { image: 'https://x.com/a.jpg' })[0].type).toBe('header');
  });

  test('order and cart values', () => {
    expect(T.orderValues({ name: '#1042', customer: { first_name: 'Priya' }, total_price: '1299', currency: 'INR' }, { shopName: 'Demo Store' }, SHOP))
      .toEqual({ customer_name: 'Priya', items: 'your items', order_number: '#1042', store_name: 'Demo Store', total: '₹1,299.00', total_line: '₹1,299.00' });
    expect(T.cartValues({ line_items: [{ title: 'Kurta' }], total_price: '999', currency: 'INR', abandoned_checkout_url: 'https://x.com/r' }, null, SHOP))
      .toEqual({ customer_name: 'there', items: 'Kurta', store_name: 'demo-store', cart_link: 'https://x.com/r', total: '₹999.00' });
    expect(T.cartValues({}, null, SHOP).total).toBe('as shown at checkout');
  });

  test('how the order is paid, next to the total (phase 182)', () => {
    const line = (o) => T.orderValues({ total_price: '799', currency: 'INR', ...o }, null, SHOP).total_line;
    expect(line({ financial_status: 'paid' })).toBe('₹799.00 (paid)');
    expect(line({ financial_status: 'pending', payment_gateway_names: ['Cash on Delivery (COD)'] })).toBe('₹799.00 (cash on delivery)');
    expect(line({ financial_status: 'pending', tags: 'CartnCodForm, COD' })).toBe('₹799.00 (cash on delivery)');
    expect(line({ financial_status: 'pending', payment_gateway_names: ['Bank Deposit'], tags: 'CODE10' })).toBe('₹799.00');
    expect(line({ financial_status: 'partially_paid', tags: 'COD' })).toBe('₹799.00');
    expect(line({ cod_payment: { paid: 99, due: 700 } })).toBe('₹799.00 (₹99.00 paid, ₹700.00 on delivery)');
    expect(line({ cod_payment: { paid: 0, due: 799 } })).toBe('₹799.00 (cash on delivery)');
  });

  test('the order message with photo and buttons, as Meta gets it (phase 182)', () => {
    const body = T.createBody(T.ORDER_IMAGE, { headerHandle: 'h1' });
    expect(body).toMatchObject({ name: 'srb_order_confirmation_v2', language: 'en', category: 'UTILITY' });
    expect(body.components.map((c) => c.type)).toEqual(['HEADER', 'BODY', 'FOOTER', 'BUTTONS']);
    const text = body.components[1].text;
    expect(text.match(/\{\{\d\}\}/g)).toEqual(['{{1}}', '{{2}}', '{{3}}', '{{4}}', '{{5}}']);
    expect(body.components[1].example.body_text[0]).toHaveLength(5);
    expect(T.ORDER_IMAGE.fields).toHaveLength(5);
    expect(text).not.toMatch(/^\{\{|\}\}$/);
    expect(body.components[3].buttons).toEqual([
      { type: 'URL', text: 'Track order', url: 'https://api.shopireachboost.com/go/track/{{1}}', example: ['https://api.shopireachboost.com/go/track/example'] },
      { type: 'URL', text: 'View product', url: 'https://api.shopireachboost.com/go/item/{{1}}', example: ['https://api.shopireachboost.com/go/item/example'] },
    ]);
    // The picture for a product without a photo is a file we really serve.
    const file = T.ORDER_IMAGE.fallbackImage.replace('https://api.shopireachboost.com', '');
    expect(require('fs').existsSync(require('path').join(__dirname, '..', 'public', file))).toBe(true);
  });

  test("Meta's rejection codes in plain words", () => {
    expect(T.plainRejection('INVALID_FORMAT')).toMatch(/format breaks its rules/);
    expect(T.plainRejection('PROMOTIONAL')).toMatch(/promotional/);
    expect(T.plainRejection('NONE')).toBe('Meta rejected it without a reason.');
    expect(T.plainRejection(null)).toBe('Meta rejected it without a reason.');
    expect(T.plainRejection('NEW_CODE')).toBe('Meta rejected it (new code).');
  });
});

describe('Meta Template Library version (phase W8)', () => {
  const live = T.LIBRARY.order_confirmation;
  afterEach(() => { T.LIBRARY.order_confirmation = live; });

  test('phase 177: the order confirmation uses Meta\'s order_confirmed, unchanged, with two values', () => {
    const def = T.defFor('order_confirmation_library');
    expect(T.createBody(def)).toEqual({
      name: 'srb_order_confirmed_ready_v1', language: 'en_US', category: 'UTILITY', library_template_name: 'order_confirmed',
    });
    expect(live.params).toEqual(['customer_name', 'order_number']);
  });

  test('null switches it off', () => {
    T.LIBRARY.order_confirmation = null;
    expect(T.defFor('order_confirmation_library')).toBeNull();
    expect(T.defByName('srb_order_confirmed_ready_v1')).toBeNull();
  });

  test('a configured entry is created with library_template_name as UTILITY', () => {
    T.LIBRARY.order_confirmation = {
      library: 'order_confirmation_x', name: 'srb_order_confirmation_lib', language: 'en_US', params: ['customer_name', 'order_number'],
      buttonInputs: [{ type: 'URL', url: { base_url: 'https://demo.myshopify.com/{{1}}', url_suffix_example: 'https://demo.myshopify.com/orders' } }],
    };
    const def = T.defFor('order_confirmation_library');
    expect(def).toMatchObject({ key: 'order_confirmation_library', message: 'order_confirmation', name: 'srb_order_confirmation_lib', category: 'UTILITY' });
    expect(T.defByName('srb_order_confirmation_lib')).toMatchObject({ key: 'order_confirmation_library' });
    expect(T.createBody(def)).toEqual({
      name: 'srb_order_confirmation_lib', language: 'en_US', category: 'UTILITY', library_template_name: 'order_confirmation_x',
      library_template_button_inputs: T.LIBRARY.order_confirmation.buttonInputs,
    });
  });
});

describe('messages about an order on its way (phase 185)', () => {
  test.each([['order_shipped', 'Track order'], ['order_arriving', 'Track order'], ['order_delivered', 'View product']])('%s: news with a photo and one button', (key, button) => {
    const def = T.TEMPLATES[key];
    expect(def).toMatchObject({ category: 'UTILITY', header: 'IMAGE', fallbackImage: expect.stringMatching(/\/wa\/order-(shipped|arriving|delivered)\.jpg$/) });
    const { components } = T.createBody(def, { headerHandle: 'handle' });
    expect(components.find((c) => c.type === 'BUTTONS').buttons.map((b) => b.text)).toEqual([button]);
    expect(T.buttonsOf(key).map((b) => b.text)).toEqual([button]);
    // Every field has a value, so Meta never gets an empty one.
    const values = { ...T.orderValues({ name: '#7', total_price: '10', currency: 'INR', line_items: [] }, { shopName: 'Demo' }, SHOP), arriving: 'soon' };
    const sent = T.namedComponents(def.fields, values, { image: 'https://x.test/a.jpg', linkCode: 'code', buttons: def.buttons });
    sent.find((c) => c.type === 'body').parameters.forEach((p) => expect(p.text).toBeTruthy());
    expect(sent.filter((c) => c.type === 'button')).toHaveLength(1);
    expect(require('fs').existsSync(require('path').join(__dirname, '../public/wa', def.fallbackImage.split('/').pop()))).toBe(true);
  });

  test('a Partial COD order says what is still to pay', () => {
    const o = { currency: 'INR', total_price: '1299.00', total_outstanding: '1100.00', financial_status: 'partially_paid', payment_gateway_names: ['Cash on Delivery (COD)'] };
    expect(T.orderValues(o, {}, SHOP).total_line).toBe('₹1,299.00 (₹199.00 paid, ₹1,100.00 on delivery)');
  });
});
