import { DESC, LIST_GROUPS, featureById } from '../components/featureCatalog';

/**
 * Phase 150: search on the Features page. Finds a feature by its name, another word for it, a spelling mistake,
 * its first letters, or the seller's problem in their own words (English, Hinglish, Hindi or Gujarati).
 * Runs in the page: no request, no AI.
 */

// Other words sellers use for each feature.
const ALIASES = {
  cod: ['cod', 'order', 'cash on delivery', 'cod form', 'order form', 'cod button', 'cash', 'pay on delivery', 'buy now', 'checkout form'],
  otp: ['otp', 'verify phone', 'phone verification', 'verify number', 'saved address', 'autofill address', 'verification code'],
  prepaid: ['prepaid', 'pay online', 'online payment', 'upi discount', 'prepaid discount', 'upi', 'convert cod', 'reduce cod', 'less cod'],
  partial: ['partial cod', 'advance payment', 'partial payment', 'deposit', 'token amount', 'booking amount', 'advance'],
  fake: ['fake order', 'rto', 'refused parcel', 'block customer', 'blacklist', 'fraud', 'spam order', 'return to origin', 'risky order'],
  tracking: ['track order', 'order status', 'shipment', 'courier', 'awb', 'parcel status', 'delivery status', 'track'],
  upsell: ['upsell', 'bundle', 'volume discount', 'quantity discount', 'buy 2 get 1', 'bogo', 'combo', 'buy x get y', 'cross sell', 'free gift', 'mix and match', 'aov'],
  popupoffer: ['welcome discount', 'first order discount', 'coupon', 'coupon code', 'discount code', 'promo code', 'voucher', 'subscribe discount'],
  birthday: ['birthday', 'bday', 'anniversary', 'birthday discount', 'gift code'],
  priceeditor: ['bulk price', 'change price', 'edit price', 'price update', 'mass edit', 'bulk edit', 'set price'],
  whatsapp: ['whatsapp', 'wa', 'wp', 'order confirmation', 'whatsapp message', 'send whatsapp message', 'whatsapp business', 'meta'],
  automation: ['automation', 'automatic message', 'abandoned cart', 'cart recovery', 'reminder', 'push notification', 'win back', 'follow up', 'checkout left'],
  festival: ['festival', 'diwali', 'christmas', 'holi', 'eid', 'rakhi', 'navratri', 'new year', 'festive sale', 'campaign', 'calendar'],
  email: ['email', 'mail', 'newsletter', 'email design', 'email template', 'logo'],
  sent: ['sent messages', 'message history', 'delivered', 'opened', 'clicked', 'message report'],
  queue: ['queue', 'scheduled', 'pending message', 'upcoming message', 'waiting to send'],
  activity: ['activity', 'live visitors', 'traffic', 'visits', 'store events', 'visitors'],
  popup: ['popup', 'subscribe', 'subscriber', 'collect email', 'collect number', 'lead', 'signup form', 'allow notifications', 'exit intent'],
  reels: ['reels', 'instagram', 'video', 'ig', 'insta', 'story', 'shoppable video', 'youtube', 'shorts'],
  playwin: ['game', 'spin the wheel', 'spin wheel', 'scratch card', 'lucky draw', 'gamification', 'prize', 'win discount', 'wheel'],
  sticky: ['sticky cart', 'sticky bar', 'sticky button', 'add to cart', 'floating button', 'fixed button', 'atc'],
  size: ['size chart', 'size guide', 'size finder', 'measurement', 'fit', 'fitting', 'try on', 'size'],
  pincode: ['pincode', 'pin code', 'zip code', 'postal code', 'delivery date', 'delivery area', 'serviceable', 'estimated delivery', 'location', 'edd'],
  bis: ['back in stock', 'out of stock', 'sold out', 'restock', 'notify me', 'waitlist', 'stock alert', 'inventory'],
  pricedrop: ['price drop', 'price alert', 'price down', 'sale alert', 'wishlist'],
  reviews: ['review', 'rating', 'testimonial', 'feedback', 'star', 'customer photos', 'trust badge'],
  money: ['revenue', 'income', 'earnings', 'sales report', 'profit', 'roi', 'analytics', 'dashboard', 'report'],
  ads: ['ads', 'facebook ads', 'google ads', 'meta ads', 'fb', 'retarget', 'campaign traffic', 'advertisement', 'marketing'],
  customers: ['customer list', 'export customers', 'contacts', 'buyers', 'audience', 'csv', 'crm'],
  profile: ['customer history', 'customer detail', 'customer journey', 'timeline', 'interests'],
  voice: ['tone', 'language', 'hindi', 'gujarati', 'hinglish', 'brand voice', 'translate', 'wording'],
  often: ['frequency', 'limit messages', 'quiet hours', 'night', 'too many messages', 'message limit', 'do not disturb'],
  plans: ['plan', 'billing', 'subscription', 'upgrade', 'downgrade', 'cancel plan', 'pricing', 'usage', 'app charges'],
};

// What sellers complain about -> the features that help, best first. `t` is shown on the page.
const PROBLEMS = [
  { t: 'Refused, returned or fake COD orders', ids: ['fake', 'otp', 'partial', 'prepaid'],
    say: ['fake order', 'refuse parcel', 'refuse order', 'refuse delivery', 'reject order', 'reject parcel', 'return parcel', 'order return', 'parcel return', 'rto high', 'too many return', 'too many rto', 'not accept parcel', 'not take parcel', 'not receive parcel', 'fake customer', 'fake address', 'fraud', 'cancel order', 'order cancel', 'cod loss', 'return loss', 'spam order', 'courier loss', 'loss', 'product return'] },
  { t: 'Wrong phone numbers or addresses', ids: ['otp', 'fake', 'cod'],
    say: ['wrong number', 'wrong phone', 'wrong address', 'fake number', 'incomplete address', 'invalid number', 'phone not reachable', 'verify customer'] },
  { t: 'Shoppers leave without buying', ids: ['automation', 'whatsapp', 'popup', 'playwin', 'sticky'],
    say: ['not buying', 'not buy', 'not purchase', 'visit not buy', 'leave without buying', 'leave site', 'leave website', 'leave store', 'visitor leave', 'only visit', 'only see', 'bounce', 'not convert', 'low conversion', 'conversion rate', 'conversion'] },
  { t: 'Carts left behind', ids: ['automation', 'whatsapp', 'sticky', 'prepaid'],
    say: ['abandon cart', 'abandoned', 'cart leave', 'leave cart', 'left cart', 'cart not buy', 'add cart not order', 'cart not checkout', 'checkout not complete', 'leave checkout', 'cart recover', 'recover cart', 'forgot cart', 'incomplete order'] },
  { t: 'Low sales', ids: ['cod', 'automation', 'upsell', 'popup', 'playwin'],
    say: ['low sale', 'no sale', 'less sale', 'sale down', 'sale drop', 'increase sale', 'more sale', 'grow sale', 'boost sale', 'sale not coming', 'no order', 'less order', 'low order', 'more order', 'increase order', 'order not coming', 'grow business', 'grow store', 'slow business', 'sale', 'more customer', 'get customer', 'new customer'] },
  { t: 'Small orders or unsold stock', ids: ['upsell', 'sticky', 'playwin'],
    say: ['small order', 'order value', 'average order', 'buy only one', 'buy one product', 'single product', 'buy more', 'sell more product', 'increase aov', 'low aov', 'buy together', 'clear stock', 'old stock', 'old stock not sell', 'dead stock'] },
  { t: 'Too much cash on delivery', ids: ['prepaid', 'partial'],
    say: ['too much cod', 'reduce cod', 'less cod', 'want online payment', 'too much cod online payment', 'increase prepaid', 'more prepaid', 'pay online', 'not pay online', 'cash flow', 'payment late', 'advance money', 'take advance', 'cod charge'] },
  { t: 'Shoppers want to pay cash', ids: ['cod', 'partial'],
    say: ['want cod', 'ask cod', 'no cod', 'start cod', 'add cod', 'not trust online', 'long checkout', 'checkout difficult', 'checkout hard', 'easy checkout', 'fast checkout', 'quick order'] },
  { t: 'Shoppers ask where their order is', ids: ['tracking', 'pincode', 'whatsapp'],
    say: ['where order', 'where parcel', 'when order come', 'when parcel come', 'order not reach', 'parcel not reach', 'order late', 'delivery late', 'late delivery', 'delivery delay', 'order delay', 'ask tracking', 'order not deliver', 'order not receive', 'shipping status'] },
  { t: 'Shoppers ask when it will arrive', ids: ['pincode', 'tracking'],
    say: ['when deliver', 'delivery time', 'delivery day', 'how many days', 'delivery available', 'not deliver area', 'deliver my area', 'deliver city', 'deliver village', 'shipping time', 'shipping area', 'shipping'] },
  { t: 'Wrong size, exchanges and returns', ids: ['size', 'reviews'],
    say: ['wrong size', 'size problem', 'size issue', 'size not fit', 'not fit', 'size confusion', 'which size', 'size return', 'size exchange', 'exchange', 'too small', 'too big', 'too tight', 'too loose', 'ask size'] },
  { t: 'Products sold out', ids: ['bis'],
    say: ['no stock', 'stock finish', 'stock over', 'stock end', 'stock khatam', 'product unavailable', 'not available', 'product not available', 'ask stock', 'size not available'] },
  { t: 'Shoppers don’t trust the store', ids: ['reviews', 'cod', 'tracking', 'reels'],
    say: ['not trust', 'no trust', 'build trust', 'trust', 'new store', 'think fake store', 'store look fake', 'scam', 'genuine', 'no review', 'bad review', 'quality doubt', 'product proof', 'social proof'] },
  { t: 'Shoppers say it’s expensive', ids: ['pricedrop', 'playwin', 'upsell', 'popupoffer'],
    say: ['expensive', 'costly', 'price high', 'high price', 'ask discount', 'want discount', 'bargain', 'cheaper', 'give discount', 'give offer', 'discount', 'offer'] },
  { t: 'Customers don’t come back', ids: ['automation', 'festival', 'birthday', 'email'],
    say: ['not come back', 'not return customer', 'repeat customer', 'repeat order', 'repeat purchase', 'old customer', 'customer again', 'loyal', 'loyalty', 'bring back', 'retention', 'inactive customer', 'forget store', 'lose customer', 'come again'] },
  { t: 'No way to contact visitors', ids: ['popup', 'popupoffer', 'customers'],
    say: ['no contact', 'collect email', 'collect phone', 'collect number', 'get number', 'get email', 'visitor detail', 'visitor number', 'customer data', 'more subscriber', 'no subscriber', 'list grow', 'capture lead'] },
  { t: 'Ad money is wasted', ids: ['ads', 'automation', 'popup'],
    say: ['ad waste', 'ads not work', 'ad cost', 'ad expensive', 'ad no sale', 'facebook not work', 'ad money', 'ad not convert', 'visitor from ad', 'instagram traffic'] },
  { t: 'Boring store or product page', ids: ['reels', 'playwin', 'reviews'],
    say: ['boring', 'more engage', 'engagement', 'attractive', 'show video', 'product video', 'add video', 'use instagram', 'instagram store', 'store look', 'time on site'] },
  { t: 'Add to cart is hard to find', ids: ['sticky'],
    say: ['button not see', 'button hide', 'button not visible', 'cart button', 'scroll button', 'button down', 'long page', 'button lost'] },
  { t: 'Too many messages', ids: ['often', 'automation', 'queue'],
    say: ['too many message', 'too much message', 'message spam', 'customer angry', 'customer complain message', 'message night', 'stop message', 'less message', 'unsubscribe', 'annoy', 'disturb'] },
  { t: 'Messages not reaching shoppers', ids: ['sent', 'queue', 'automation'],
    say: ['message not send', 'message not sent', 'message not go', 'message not reach', 'message not deliver', 'email not send', 'email not go', 'email not come', 'email not reach', 'notification not work', 'message stuck', 'push not work', 'message pending', 'message work'] },
  { t: 'Changing many prices', ids: ['priceeditor'],
    say: ['change price', 'update price', 'price many product', 'all product price', 'price all product', 'increase price', 'reduce price', 'decrease price', 'same price'] },
  { t: 'Is the app earning for you?', ids: ['money', 'sent', 'plans'],
    say: ['app earn', 'how much earn', 'app result', 'app benefit', 'see result', 'see sale', 'app worth', 'money back', 'sale report'] },
  { t: 'What the app costs', ids: ['plans'],
    say: ['app cost', 'app price', 'app charge', 'my bill', 'app expensive', 'cancel app', 'app payment', 'limit over', 'limit finish'] },
  { t: 'Messages in your language', ids: ['voice', 'email'],
    say: ['change language', 'message language', 'english not understand', 'local language', 'message hindi', 'message gujarati', 'change word', 'change message', 'message boring'] },
];

// Hinglish, Hindi and Gujarati words -> the English word the lists above use.
const WORDS_IN = {
  nakli: 'fake', farzi: 'fake', jhutha: 'fake', khota: 'fake', galat: 'wrong', khotu: 'wrong', paisa: 'money', paise: 'money', rupiya: 'money',
  kamai: 'earn', bikri: 'sale', vechan: 'sale', bechna: 'sale', dhandha: 'business', dhanda: 'business', grahak: 'customer', graahak: 'customer',
  kharid: 'buy', kharidna: 'buy', kharidte: 'buy', kharidta: 'buy', kharide: 'buy', leta: 'buy', lete: 'buy', wapas: 'return', vapas: 'return', wapis: 'return', pacha: 'return',
  nahi: 'not', nahin: 'not', nai: 'not', nathi: 'not', nhi: 'not', mat: 'not', mehnga: 'expensive', mehenga: 'expensive', mahenga: 'expensive', monghu: 'expensive',
  sasta: 'cheaper', sastu: 'cheaper', bhav: 'price', daam: 'price', kimat: 'price', keemat: 'price', kam: 'low', kami: 'low', ochhu: 'low', ochu: 'low', jyada: 'more', zyada: 'more', vadhare: 'more', badhana: 'increase', badhao: 'increase', vadharo: 'increase', vadharvu: 'increase',
  kahan: 'where', kaha: 'where', kya: 'where', kab: 'when', kyare: 'when', aayega: 'come', aavse: 'come', bharosa: 'trust', vishwas: 'trust', vishvas: 'trust',
  khatam: 'finish', puru: 'finish', maal: 'stock', naap: 'size', maap: 'size', bada: 'big', mota: 'big', chhota: 'small', chota: 'small', nanu: 'small', tohfa: 'gift', bhet: 'gift', khel: 'game', ramat: 'game',
  janamdin: 'birthday', janmdin: 'birthday', janmadivas: 'birthday', tyohar: 'festival', tehvar: 'festival', tahevar: 'festival', raat: 'night', ratre: 'night', sandesh: 'message', bhasha: 'language', chhod: 'leave', chod: 'leave', purana: 'old', juna: 'old', naya: 'new', rokad: 'cash', nakad: 'cash', nagad: 'cash', pata: 'address', sarnamu: 'address',
  'नकली': 'fake', 'फर्जी': 'fake', 'गलत': 'wrong', 'ऑर्डर': 'order', 'पार्सल': 'parcel', 'वापस': 'return', 'वापसी': 'return', 'ग्राहक': 'customer', 'बिक्री': 'sale', 'सेल': 'sale', 'नहीं': 'not', 'कम': 'low', 'दाम': 'price', 'कीमत': 'price', 'महंगा': 'expensive', 'साइज': 'size', 'साइज़': 'size', 'स्टॉक': 'stock', 'खत्म': 'finish', 'कहां': 'where', 'कहाँ': 'where', 'कब': 'when', 'भरोसा': 'trust', 'छूट': 'discount', 'डिस्काउंट': 'discount', 'पैसा': 'money', 'नकद': 'cash', 'जन्मदिन': 'birthday', 'त्योहार': 'festival', 'भाषा': 'language', 'मैसेज': 'message', 'व्हाट्सएप': 'whatsapp', 'रिव्यू': 'review', 'वीडियो': 'video', 'खेल': 'game', 'पता': 'address', 'डिलीवरी': 'delivery',
  'નકલી': 'fake', 'ખોટું': 'wrong', 'ખોટા': 'wrong', 'ખોટો': 'wrong', 'ઓર્ડર': 'order', 'પાર્સલ': 'parcel', 'પાછું': 'return', 'પાછા': 'return', 'રિટર્ન': 'return', 'ગ્રાહક': 'customer', 'ગ્રાહકો': 'customer', 'વેચાણ': 'sale', 'નથી': 'not', 'ઓછું': 'low', 'ઓછા': 'low', 'ભાવ': 'price', 'કિંમત': 'price', 'મોંઘું': 'expensive', 'સાઈઝ': 'size', 'માપ': 'size', 'સ્ટોક': 'stock', 'ક્યાં': 'where', 'ક્યારે': 'when', 'વિશ્વાસ': 'trust', 'ભરોસો': 'trust', 'ડિસ્કાઉન્ટ': 'discount', 'પૈસા': 'money', 'રોકડ': 'cash', 'જન્મદિવસ': 'birthday', 'તહેવાર': 'festival', 'ભાષા': 'language', 'મેસેજ': 'message', 'વોટ્સએપ': 'whatsapp', 'રિવ્યુ': 'review', 'વિડિઓ': 'video', 'રમત': 'game', 'સરનામું': 'address', 'ડિલિવરી': 'delivery',
};

// Words that say nothing about which feature is meant. "not" and "no" stay: "not buying" is a problem.
const STOP = new Set(('a an the is are was be been am i we me my our us you your it its this that these those and or of to in on at for from with by as so if '
  + 'do does did doing done can could will would should must have has had how what why who whom which there their they them he she his her any some very just also but '
  + 'want need please pls help show give get getting got make making use using set work working feature features option problem problems issue issues facing face trouble solution solve fix because about into up out '
  + 'people person shopper shoppers user users someone everyone always every day time store shop website site app shopify '
  + 'hai ho hota hoti hote raha rahe rahi rha rhe ka ki ke ko se me mein mera mere meri mujhe hum hamare karna karo kare kaise chahiye wala bahut bohot aur par pe bhi to che chhe nu na no ni ne ma mare maru mari kevi rite joie joiye thay thai ghana ave aave aata aate aati').split(' '));
['no', 'not'].forEach((w) => STOP.delete(w));

// Real words that are not a feature here: never "corrected" into one.
const LEAVE = new Set(['invoice', 'refund', 'refunds', 'gst', 'tax', 'taxes', 'domain', 'theme', 'blog', 'seo', 'sms', 'loan', 'staff', 'print', 'label', 'barcode', 'product', 'products', 'payout', 'bank', 'font', 'menu', 'supplier', 'dropship', 'currency', 'password', 'login',
  'say', 'says', 'said', 'tell', 'told', 'call', 'calls', 'compare', 'comparing', 'here', 'today', 'yesterday', 'money', 'more', 'most', 'when', 'where', 'then', 'than', 'only', 'other', 'another', 'after', 'before', 'nobody', 'knows', 'know', 'look', 'looks', 'like', 'please', 'boys', 'girls', 'kids', 'women', 'men', 'shoes', 'saree', 'dress', 'jewellery', 'colour', 'color', 'help', 'slow', 'error', 'loading', 'speed', 'mobile', 'laptop']);

const clean = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/n['’]t\b/g, ' not').replace(/['’`]/g, '')
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const tokens = (s) => clean(s).split(' ').filter(Boolean);

/** Rough word root, so "refusing", "refused" and "refuse" meet. */
const IRREGULAR = { left: 'leave', leaving: 'leave', bought: 'buy', lost: 'lose', came: 'come', coming: 'come', sold: 'sell', selling: 'sell', went: 'go', going: 'go', sent: 'send', didnt: 'not', dont: 'not', doesnt: 'not', cant: 'not', cannot: 'not', wont: 'not', without: 'not', never: 'not', client: 'customer', clients: 'customer', buyer: 'customer', buyers: 'customer', visitors: 'visitor', package: 'parcel', packages: 'parcel', product: 'product', item: 'product', items: 'product', rate: 'price', rates: 'price', high: 'high', msg: 'message', msgs: 'message', sms: 'message', notifications: 'notification', reject: 'refuse', rejected: 'refuse', rejecting: 'refuse', deny: 'refuse', denied: 'refuse', reached: 'reach', arrive: 'come', arrived: 'come', arrives: 'come', less: 'low', decrease: 'reduce', lower: 'low', selected: 'select', sales: 'sale', mobile: 'phone', no: 'not', shop: 'store', website: 'store', site: 'store' };
export function root(w) {
  const s = strip(IRREGULAR[w] || w);
  return IRREGULAR[s] ? strip(IRREGULAR[s]) : s;
}
function strip(w) {
  let s = w;
  if (s.length > 5 && s.endsWith('ing')) s = s.slice(0, -3);
  else if (s.length > 4 && s.endsWith('ied')) s = `${s.slice(0, -3)}y`;
  else if (s.length > 4 && s.endsWith('ies')) s = `${s.slice(0, -3)}y`;
  else if (s.length > 4 && s.endsWith('ed')) s = s.slice(0, -2);
  else if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1);
  if (s.length > 4 && /([b-df-hj-np-tv-z])\1$/.test(s) && !/(ll|ss)$/.test(s)) s = s.slice(0, -1);
  if (s.length > 3 && s.endsWith('e')) s = s.slice(0, -1);
  return s;
}
const roots = (s) => tokens(s).map(root);

/** Edits between two words (a swap of two letters counts once); stops early past `max`. */
export function edits(a, b, max = 3) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = []; let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    if (Math.min(...row) > max) return max + 1;
    before = prev; prev = row;
  }
  return prev[b.length];
}

/* ── Index, built once ─────────────────────────────────────────────────── */
const ORDER = LIST_GROUPS.flatMap((g) => g.ids);
const WEIGHT = { name: 10, alias: 7, desc: 3, step: 1.5 };
const STOP_ROOTS = new Set([...STOP].map(root).filter((r) => r !== 'not'));
const NO_INDEX = new Set([...STOP_ROOTS, 'not']);
const DOCS = ORDER.map((id) => {
  const f = featureById[id];
  const words = new Map(); // root -> best weight
  const add = (text, w) => roots(text).forEach((r) => { if (!NO_INDEX.has(r) && (words.get(r) || 0) < w) words.set(r, w); });
  add(f.name, WEIGHT.name);
  (ALIASES[id] || []).forEach((a) => add(a, WEIGHT.alias));
  add(DESC[id], WEIGHT.desc);
  f.steps.forEach((s) => add(s, WEIGHT.step));
  return { id, f, words, phrases: [f.name, ...(ALIASES[id] || [])].map(clean),
    lines: [DESC[id], ...f.steps].map((t) => ({ text: ` ${clean(t)} `, roots: new Set(roots(t)) })) };
});
const DF = new Map();
DOCS.forEach((d) => d.words.forEach((_, r) => DF.set(r, (DF.get(r) || 0) + 1)));
// A word many features share ("order", "message") tells less than a rare one.
const rarity = (r) => { const n = DF.get(r) || 1; return n <= 2 ? 1 : Math.max(0.3, 1 - Math.log2(n / 2) * 0.22); };
const CASES = PROBLEMS.map((p) => ({ ...p, says: p.say.map((s) => [...new Set(roots(s))]) }));

// Words a misspelling can be corrected to, with how much we'd like to pick each.
const VOCAB = new Map();
const know = (text, w) => tokens(text).forEach((t) => { if (t.length > 2 && (VOCAB.get(t) || 0) < w) VOCAB.set(t, w); });
DOCS.forEach((d) => {
  know(d.f.name, 10); (ALIASES[d.id] || []).forEach((a) => know(a, 8)); know(DESC[d.id], 2); d.f.steps.forEach((s) => know(s, 1));
});
PROBLEMS.forEach((p) => p.say.forEach((s) => know(s, 5)));
const ROOTS = new Set([...VOCAB.keys()].map(root));
// "sizechart", "backinstock": phrases typed without spaces.
const JOINED = new Map();
DOCS.forEach((d) => d.phrases.forEach((p) => { if (p.includes(' ')) JOINED.set(p.replace(/ /g, ''), p); }));

const isKnown = (t) => VOCAB.has(t) || ROOTS.has(root(t)) || STOP.has(t) || LEAVE.has(t) || !!WORDS_IN[t] || !!IRREGULAR[t] || /^\d+$/.test(t);
const startsAWord = (t) => t.length >= 2 && [...VOCAB.keys()].some((v) => v.startsWith(t));

function closest(t) {
  if (t.length < 3 || !/^[a-z]+$/.test(t)) return '';
  const max = t.length < 6 ? 1 : t.length < 10 ? 2 : 3;
  let best = ''; let bestScore = Infinity;
  const consider = (v, want, out) => {
    const d = edits(t, v, max);
    if (t.length === 3 && v.length === 3 && [...t].sort().join('') !== [...v].sort().join('')) return; // "boy" is not "buy"
    if (d > max || (t[0] !== v[0] && (d > (t.length < 8 ? 1 : 2) || t.length < 5))) return;
    const score = d * 10 - want + (t[0] === v[0] ? 0 : 4) + Math.abs(t.length - v.length) * 0.5;
    if (score < bestScore) { bestScore = score; best = out; }
  };
  VOCAB.forEach((want, v) => consider(v, want, v));
  JOINED.forEach((p, v) => consider(v, 6, p));
  return best;
}

/** The words as we understood them: joined words split, other languages read, spelling fixed. */
function understand(q) {
  const raw = tokens(q);
  const seen = []; // what to show the seller
  const out = [];
  let fixed = false;
  for (let i = 0; i < raw.length; i += 1) {
    const t = raw[i];
    const pair = i + 1 < raw.length ? t + raw[i + 1] : '';
    if (pair.length > 4 && (VOCAB.get(pair) >= 10 || (VOCAB.get(pair) >= 8 && !(VOCAB.has(t) && VOCAB.has(raw[i + 1]))))) { // "whats app"
      seen.push(pair); out.push(pair); i += 1;
    } else if (WORDS_IN[t]) { seen.push(t); out.push(WORDS_IN[t]);
    } else if (JOINED.has(t)) { const p = JOINED.get(t); seen.push(p); out.push(...p.split(' '));
    } else if (isKnown(t)) { seen.push(t); out.push(t);
    } else if (startsAWord(t) && i === raw.length - 1) { seen.push(t); out.push(t); // still typing
    } else {
      const c = closest(t);
      if (c) { fixed = true; seen.push(c); out.push(...c.split(' ')); } else { seen.push(t); out.push(t); }
    }
  }
  return { words: out, corrected: fixed ? seen.join(' ') : '' };
}

/** How well the typed words are the feature's own subtitle (or a step): as written, half typed, or with a word missing. */
function lineScore(d, says, count) {
  if (count < 2) return 0;
  let best = 0;
  d.lines.forEach(({ text, roots: own }, i) => {
    const step = i > 0;
    if (step && count < 3) return;
    says.forEach((say) => {
      if (text.startsWith(` ${say}`)) best = Math.max(best, step ? 70 : 100);
      else if (text.includes(` ${say}`)) best = Math.max(best, count < 3 ? 25 : step ? 60 : 90);
      else if (count >= 4) {
        const rs = roots(say);
        const share = rs.filter((r) => own.has(r)).length / rs.length;
        if (share >= 0.75) best = Math.max(best, share * (step ? 45 : 65));
      }
    });
  });
  return best;
}

/** A group's title or subtitle on the page ("Offers & discounts", "Help shoppers buy more") -> its features. */
function wholeGroup(typed, docs) {
  const g = LIST_GROUPS.find((x) => {
    const label = clean(x.label);
    if (typed === label && !docs.some((d) => d.phrases[0] === label)) return true;
    return typed.split(' ').length >= 3 && [x.sub, x.subNoWhatsApp].some((t) => t && clean(t).startsWith(typed));
  });
  return g ? g.ids.map((id) => docs.find((d) => d.id === id)).filter(Boolean) : [];
}

const byPrefix = (docs, q) => {
  const names = docs.map((d) => { const ws = tokens(d.f.name).filter((w) => !['in', 'to', 'and', 'my'].includes(w)); return { d, at: ws.findIndex((w) => w.startsWith(q)) }; }).filter((x) => x.at >= 0);
  if (names.length) return names.sort((a, b) => (a.at > 0) - (b.at > 0)).map((x) => x.d);
  return docs.filter((d) => d.phrases.some((p) => p.startsWith(q)));
};

/**
 * q -> { items: [{ f, helps }], kind: 'letter' | 'problem' | 'match' | 'none', corrected, problem }
 * `corrected` is the query as we read it when a spelling was fixed; `helps` is the problem that brought a feature in.
 */
export function searchFeatures(q, { whatsappAvailable = false, max = 8 } = {}) {
  const docs = DOCS.filter((d) => !d.f.needsWhatsApp || whatsappAvailable);
  const typed = clean(q);
  const none = { items: [], kind: 'none', corrected: '', problem: '' };
  if (!typed) return none;

  if (typed.length === 1) {
    const items = byPrefix(docs, typed).map((d) => ({ f: d.f, helps: '' }));
    return items.length ? { ...none, items, kind: 'letter' } : none;
  }

  const { words, corrected } = understand(typed);
  const group = wholeGroup(typed, docs);
  if (group.length) return { ...none, items: group.map((d) => ({ f: d.f, helps: '' })), kind: 'match' };
  const says = [...new Set([typed, clean(corrected)].filter(Boolean))];
  const count = typed.split(' ').length;

  let useful = words.filter((w) => !STOP.has(w) && !STOP_ROOTS.has(root(w)));
  if (!useful.length) useful = words;
  const rs = [...new Set(useful.map(root))];
  const meaning = useful.filter((w) => root(w) !== 'not');
  if (!meaning.length && words.length > 1 && !docs.some((d) => lineScore(d, says, count))) return none; // "not working" alone names nothing
  const lastTyped = meaning[meaning.length - 1] || useful[useful.length - 1];
  const score = new Map(); const helps = new Map();
  const give = (id, n) => score.set(id, (score.get(id) || 0) + n);

  // 1. Words in the feature's name, its other names, its line and steps.
  docs.forEach((d) => {
    let hit = 0;
    rs.forEach((r) => {
      let best = (d.words.get(r) || 0) * rarity(r);
      const typing = root(lastTyped) === r && lastTyped.length >= 2;
      if (typing) d.words.forEach((w, word) => { if (word !== r && word.startsWith(lastTyped)) best = Math.max(best, w * 0.8 * rarity(word)); });
      if (best) { hit += 1; give(d.id, best); }
    });
    const said = (meaning.length ? meaning : useful).join(' ');
    if (d.phrases[0] === typed || d.phrases[0] === said || d.phrases[0] === clean(corrected)) give(d.id, 60);
    else if (d.phrases[0].startsWith(typed) || d.phrases[0].startsWith(said)) give(d.id, 25);
    else if (d.phrases.includes(typed) || d.phrases.includes(said) || d.phrases.includes(clean(corrected))) give(d.id, 20);
    else if (d.phrases.some((p) => p.startsWith(said))) give(d.id, d.phrases[1].startsWith(said) ? 10 : 6);
    if (rs.length > 1 && hit === rs.length) give(d.id, 6);
  });

  // 2. The seller's problem: every word of one of its phrases was typed.
  const typedRoots = new Set(words.map(root));
  const has = (r) => typedRoots.has(r) || (r.length >= 5 && rs.some((t) => t.length >= 5 && (t.startsWith(r) || r.startsWith(t))));
  let problem = null; let strongest = 0;
  CASES.forEach((c) => {
    let s = 0;
    c.says.forEach((say) => { if (say.every(has)) s = Math.max(s, say.length * 11 + say.reduce((n, r) => n + rarity(r) * 2, 0)); });
    if (!s) return;
    if (s < 15 && meaning.length > 1) s *= 0.4; // one word of several: a weak sign
    if (s > strongest) { strongest = s; problem = c; }
    c.ids.forEach((id, i) => {
      if (!docs.some((d) => d.id === id)) return;
      const worth = s * (1 - i * 0.12);
      if (!helps.has(id) || helps.get(id).worth < worth) helps.set(id, { t: c.t, worth });
    });
  });

  helps.forEach((h, id) => give(id, h.worth)); // the best-fitting problem only, so two weak ones don't add up
  let line = 0;
  docs.forEach((d) => { const n = lineScore(d, says, count); if (n) give(d.id, n); line = Math.max(line, n); });
  const ranked = docs.filter((d) => score.get(d.id) > 0).sort((a, b) => score.get(b.id) - score.get(a.id));
  if (!ranked.length) return { ...none, corrected: '' };
  const floor = Math.max(1.2, score.get(ranked[0].id) * 0.3);
  const items = ranked.filter((d) => score.get(d.id) >= floor).slice(0, max)
    .map((d) => ({ f: d.f, helps: helps.has(d.id) ? helps.get(d.id).t : '' }));
  // A name typed in full is a match, even when its words also describe a problem.
  const named = docs.some((d) => d.phrases[0] === typed || d.phrases[0] === clean(corrected));
  const asProblem = problem && !named && line < 40 && items[0].helps;
  return { items: asProblem ? items : items.map((x) => ({ ...x, helps: '' })), kind: asProblem ? 'problem' : 'match', corrected, problem: asProblem ? problem.t : '' };
}

/** Shown when nothing matches: problems a seller can tap. */
export const EXAMPLES = ['Fake orders', 'Low sales', 'Wrong size', 'Out of stock', 'Where is my order'];
