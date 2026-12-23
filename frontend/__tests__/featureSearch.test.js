// Phase 150: what sellers type -> the feature they should see.
import { searchFeatures, edits, root, EXAMPLES } from '../app/admin/lib/featureSearch';
import { FEATURES, DESC, LIST_GROUPS } from '../app/admin/components/featureCatalog';

const find = (q, o) => searchFeatures(q, { whatsappAvailable: true, ...o });
const ids = (q, o) => find(q, o).items.map((x) => x.f.id);

test.each(FEATURES.map((f) => [f.name, f.id]))('its own name puts it first: %s', (name, id) => {
  expect(ids(name)[0]).toBe(id);
});

test.each([
  ['whatsap', 'whatsapp'], ['watsapp', 'whatsapp'], ['whats app', 'whatsapp'], ['wattsapp', 'whatsapp'],
  ['reveiw', 'reviews'], ['reviw', 'reviews'], ['stiky cart', 'sticky'], ['automaton', 'automation'], ['otomation', 'automation'],
  ['pincod', 'pincode'], ['pin code', 'pincode'], ['pincode cheker', 'pincode'], ['popap', 'popup'], ['pop up', 'popup'],
  ['partial code', 'partial'], ['parsal cod', 'partial'], ['fek order', 'fake'], ['fack order', 'fake'], ['upsel', 'upsell'], ['birtday', 'birthday'], ['bithday gift', 'birthday'],
  ['festivel', 'festival'], ['order traking', 'tracking'], ['oder tracking', 'tracking'], ['instgram', 'reels'], ['reals', 'reels'], ['spin whel', 'playwin'],
  ['sizechart', 'size'], ['backinstock', 'bis'], ['cash on delivary', 'cod'], ['prepaid ofer', 'prepaid'], ['custmer', 'customers'], ['emial templete', 'email'], ['langauge', 'voice'],
])('spelling: %s', (q, id) => { expect(ids(q)[0]).toBe(id); });

test.each([
  ['customers refuse the parcel', 'fake'], ['too many fake orders', 'fake'], ['my RTO is very high', 'fake'], ['people reject cod order', 'fake'], ['parcels are coming back returned', 'fake'],
  ['wrong phone number on orders', 'otp'], ['customers not buying', 'automation'], ['people visit but don’t buy', 'automation'], ["customer add to cart but don't order", 'automation'], ['customers leave cart', 'automation'],
  ['low sales', 'cod'], ['how to increase my sales?', 'cod'], ['i am not getting orders', 'cod'], ['customers ask where is my order', 'tracking'], ['delivery is late', 'tracking'], ['how many days for delivery', 'pincode'],
  ['size does not fit', 'size'], ['returns because of wrong size', 'size'], ['product is out of stock', 'bis'], ['stock is finished', 'bis'], ['customers dont trust my store', 'reviews'],
  ['customers say price is too high', 'pricedrop'], ['customers do not come back', 'automation'], ['too many messages', 'often'], ['customers are angry about messages at night', 'often'], ['messages are not sending', 'sent'],
  ['change price of many products', 'priceeditor'], ['too much cod want online payment', 'prepaid'], ['take advance payment', 'partial'], ['people buy only one product', 'upsell'], ['ads are not working', 'ads'],
  ['how much does the app cost', 'plans'], ['collect phone numbers', 'popup'], ['show instagram videos on my store', 'reels'], ['add to cart button is not visible', 'sticky'], ['change message language', 'voice'],
  ['fake order aa rahe hai', 'fake'], ['nakli order', 'fake'], ['grahak wapas nahi aata', 'automation'], ['bikri kam hai', 'cod'], ['mera order kahan hai', 'tracking'], ['stock khatam', 'bis'], ['bharosa nahi', 'reviews'], ['customer kharidte nahi', 'automation'],
  ['નકલી ઓર્ડર', 'fake'], ['ભાવ', 'priceeditor'], ['नकली ऑर्डर', 'fake'], ['जन्मदिन', 'birthday'],
])('problem: %s', (q, id) => { expect(ids(q)[0]).toBe(id); });

test('one letter: features whose name has a word starting with it, names starting with it first', () => {
  const s = find('s');
  expect(s.kind).toBe('letter');
  s.items.forEach((x) => expect(x.f.name.toLowerCase()).toMatch(/(^|[^a-z])s/));
  expect(s.items[0].f.name[0]).toBe('S');
  expect(ids('p')).toEqual(expect.arrayContaining(['prepaid', 'partial', 'popup', 'pincode', 'pricedrop', 'plans']));
  expect(ids('i')).toContain('reels'); // no name with i: Instagram
  expect(ids('re')).toEqual(expect.arrayContaining(['reels', 'reviews']));
});

test('still typing a name is not treated as a mistake', () => {
  ['wh', 'wha', 'what', 'whats', 'whatsa'].slice(3).concat('wha').forEach((q) => {
    expect(ids(q)).toContain('whatsapp');
    expect(find(q).corrected).toBe('');
  });
});

test('says what it understood', () => {
  expect(find('reveiw').corrected).toBe('review');
  expect(find('review').corrected).toBe('');
  expect(find('customers refuse parcel')).toMatchObject({ kind: 'problem', problem: 'Refused, returned or fake COD orders' });
  expect(find('Popup').kind).toBe('match');
});

test('nothing invented for things the app does not do; empty is empty', () => {
  ['invoice', 'gst', 'zzzz', 'qwertyuiop', '!!!', ''].forEach((q) => expect(find(q)).toMatchObject({ items: [], kind: 'none' }));
});

test('WhatsApp features stay hidden until sending is on; every example finds something', () => {
  expect(ids('whatsapp', { whatsappAvailable: false })).not.toContain('whatsapp');
  expect(ids('wrong phone number', { whatsappAvailable: false })).not.toContain('otp');
  EXAMPLES.forEach((q) => expect(ids(q, { whatsappAvailable: false }).length).toBeGreaterThan(0));
});

test('odd input is safe and quick', () => {
  expect(() => find('<img src=x onerror=1> (a+)+$ \\')).not.toThrow();
  const t = Date.now(); find('wrng custmer adres '.repeat(40)); expect(Date.now() - t).toBeLessThan(1500);
});

test('edits and root', () => {
  expect(edits('cdo', 'cod')).toBe(1);
  expect(edits('popup', 'popup')).toBe(0);
  expect(['refuse', 'refused', 'refusing'].map(root)).toEqual([root('refuse'), root('refuse'), root('refuse')]);
});

describe('subtitles (phase 152)', () => {
  test.each(Object.entries(DESC))('%s: its subtitle puts it first, in full, without punctuation and half typed', (id, line) => {
    const w = line.split(' ');
    [line, line.toUpperCase().replace(/[.,]/g, ''), w.slice(0, 5).join(' '), w.slice(0, -1).join(' ')].forEach((q) => expect(ids(q)[0]).toBe(id));
  });
  test.each(FEATURES.flatMap((f) => f.steps.map((t) => [t, f.id])))('step: %s', (t, id) => { expect(ids(t)[0]).toBe(id); });
  test('a misspelt subtitle, or one with a word missing, still finds it', () => {
    expect(ids('take a smal advanse online the rest in cash')[0]).toBe('partial');
    expect(ids('small advance online rest cash')[0]).toBe('partial');
    expect(ids('carts checkouts orders return visits')[0]).toBe('activity');
  });
  test('a group title or subtitle shows that group', () => {
    LIST_GROUPS.forEach((g) => expect(ids(g.sub)).toEqual(g.ids));
    expect(ids('Offers & discounts')).toEqual(['upsell', 'popupoffer', 'birthday', 'priceeditor']);
  });
});
