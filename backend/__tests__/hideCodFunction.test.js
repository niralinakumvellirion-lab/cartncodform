'use strict';

/**
 * Phase AR9d — the payment customization function that hides Cash on Delivery on the Partial COD advance
 * checkout (extensions/hide-cod-advance), its extension config, and the scope it needs.
 */
const fs = require('fs');
const path = require('path');

const { run, isAdvanceCheckout, ADVANCE_TITLE } = require('../../extensions/hide-cod-advance/src/run');
const cso = require('../services/codShopifyOrder');
const adv = require('../services/advanceCheckout');
const hideCod = require('../services/hideCodCustomization');

const EXT = path.join(__dirname, '../../extensions/hide-cod-advance');
const toml = fs.readFileSync(path.join(EXT, 'shopify.extension.toml'), 'utf8');
const query = fs.readFileSync(path.join(EXT, 'src/cart_payment_methods_transform_run.graphql'), 'utf8');

const CARD = { id: 'gid://shopify/PaymentCustomizationPaymentMethod/1', name: 'Credit card' };
const COD = { id: 'gid://shopify/PaymentCustomizationPaymentMethod/2', name: 'Cash on Delivery (COD)' };
const PAYPAL = { id: 'gid://shopify/PaymentCustomizationPaymentMethod/3', name: 'PayPal' };

const advanceLine = { merchandise: { __typename: 'CustomProduct', title: ADVANCE_TITLE } };
const productLine = { merchandise: { __typename: 'ProductVariant' } };
const input = (cart, methods = [CARD, COD, PAYPAL]) => ({ cart, paymentMethods: methods });
const hidden = (out) => out.operations.map((o) => o.paymentMethodHide.paymentMethodId);

describe('hide-cod-advance function', () => {
  it('advance checkout (edit draft): hides Cash on Delivery only', () => {
    const out = run(input({ advanceAttr: { value: '6b2615ea8b2684b55766b3f7' }, lines: [advanceLine] }));
    expect(out).toEqual({ operations: [{ paymentMethodHide: { paymentMethodId: COD.id } }] });
  });

  it('Plus deposit draft (the product, no advance line): the attribute alone is enough', () => {
    expect(hidden(run(input({ advanceAttr: { value: 'abc' }, lines: [productLine] })))).toEqual([COD.id]);
  });

  it('advance line without the attribute still counts', () => {
    expect(hidden(run(input({ advanceAttr: null, lines: [productLine, advanceLine] })))).toEqual([COD.id]);
  });

  it('a normal checkout is left alone', () => {
    expect(run(input({ advanceAttr: null, lines: [productLine] }))).toEqual({ operations: [] });
    expect(run(input({ advanceAttr: { value: '  ' }, lines: [productLine] }))).toEqual({ operations: [] });
    expect(run(input({ lines: [{ merchandise: { __typename: 'CustomProduct', title: 'Gift wrap' } }] }))).toEqual({ operations: [] });
  });

  it('phase 186, an offer for the next order paid online: hides it too, but never the only way to pay', () => {
    const cart = { advanceAttr: null, lines: [productLine], discountApplications: [{ payOnline: null }, { payOnline: { value: 'true' } }] };
    expect(hidden(run(input(cart)))).toEqual([COD.id]);
    expect(run(input(cart, [COD]))).toEqual({ operations: [] });
    expect(run(input({ ...cart, discountApplications: [{ payOnline: { value: 'false' } }, {}] }))).toEqual({ operations: [] });
    expect(query).toContain('metafield(namespace: "cartncodform", key: "pay-online")');
    expect(require('../services/orderOffers').PAY_ONLINE).toEqual({ namespace: 'cartncodform', key: 'pay-online' });
  });

  it.each([
    ['Cash on Delivery (COD)'], ['Cash on delivery'], ['COD'], ['Pay by COD'], ['cash  on  delivery'],
  ])('hides "%s"', (name) => {
    const m = { id: 'gid://shopify/PaymentCustomizationPaymentMethod/9', name };
    expect(hidden(run(input({ advanceAttr: { value: 'x' } }, [CARD, m])))).toEqual([m.id]);
  });

  it.each([['Credit card'], ['PayPal'], ['Bank Deposit'], ['Codes and gift cards'], ['Shop Pay']])('keeps "%s"', (name) => {
    const m = { id: 'gid://shopify/PaymentCustomizationPaymentMethod/9', name };
    expect(run(input({ advanceAttr: { value: 'x' } }, [m]))).toEqual({ operations: [] });
  });

  it('several COD methods are all hidden; no methods or bad input -> nothing', () => {
    const cod2 = { id: 'gid://shopify/PaymentCustomizationPaymentMethod/4', name: 'COD' };
    expect(hidden(run(input({ advanceAttr: { value: 'x' } }, [COD, CARD, cod2])))).toEqual([COD.id, cod2.id]);
    expect(run(input({ advanceAttr: { value: 'x' } }, []))).toEqual({ operations: [] });
    expect(run({ cart: { advanceAttr: { value: 'x' } } })).toEqual({ operations: [] });
    expect(run(null)).toEqual({ operations: [] });
    expect(isAdvanceCheckout(null)).toBe(false);
  });

  it('uses the same attribute and line title as the backend', () => {
    expect(ADVANCE_TITLE).toBe(cso.ADVANCE_TITLE);
    expect(query).toContain(`attribute(key: "${adv.ATTR}")`);
    expect(query).toMatch(/advanceAttr:\s*attribute/);
    expect(query).toMatch(/\.\.\. on CustomProduct\s*\{\s*title/);
    expect(query).toMatch(/paymentMethods\s*\{\s*id\s+name/);
  });
});

describe('hide-cod-advance extension config', () => {
  it('is a payment customization function with the export the code has', () => {
    expect(toml).toMatch(/^type\s*=\s*"function"\s*$/m);
    expect(toml).toMatch(/target\s*=\s*"cart\.payment-methods\.transform\.run"/);
    expect(toml).toMatch(/input_query\s*=\s*"src\/cart_payment_methods_transform_run\.graphql"/);
    expect(toml).toMatch(/export\s*=\s*"cart-payment-methods-transform-run"/);
    expect(typeof require('../../extensions/hide-cod-advance/src/index').cartPaymentMethodsTransformRun).toBe('function');
  });

  it('handle and name match what the backend creates and looks for', () => {
    expect(toml).toMatch(new RegExp(`^handle\\s*=\\s*"${hideCod.FUNCTION_HANDLE}"\\s*$`, 'm'));
    expect(toml).toMatch(new RegExp(`^name\\s*=\\s*"${hideCod.FUNCTION_TITLE}"\\s*$`, 'm'));
  });

  it('opens the app\'s Cash on delivery screen from Settings > Payments', () => {
    expect(toml).toMatch(/^\[extensions\.ui\.paths\]\s*$/m);
    expect(toml).toMatch(/^create\s*=\s*"\/admin\/cod"\s*$/m);
    expect(toml).toMatch(/^details\s*=\s*"\/admin\/cod"\s*$/m);
  });

  it('the app asks for write_payment_customizations (live and dev toml)', () => {
    for (const f of ['shopify.app.toml', 'shopify.app.dev.toml']) {
      const app = fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
      expect(app).toMatch(/^scopes\s*=\s*"[^"]*\bwrite_payment_customizations\b[^"]*"/m);
    }
  });
});
