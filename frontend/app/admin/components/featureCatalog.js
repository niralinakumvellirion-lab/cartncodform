// Phase F1: what the Features page lists. Only features that are in the app today, under the app's own names,
// in the menu's groups. Each one has 2–4 "how it works" steps and the screen its Open button goes to.
// Pictures live in featureVisuals.js (V[id] for the card, S[id][step] where a step has its own picture).

export const FEATURE_GROUPS = [
  ['home', 'Home'], ['customers', 'Customers'], ['messages', 'Messages'],
  ['widgets', 'Store widgets'], ['orders', 'Orders & offers'], ['settings', 'Settings'],
];

// Shown first, best first: the ones that bring in or save the most money (approved 2026-12-21).
export const POPULAR = ['cod', 'whatsapp', 'automation', 'prepaid', 'fake', 'upsell'];

export const FEATURES = [
  { id: 'money', g: 'home', name: 'Money earned', ic: 'money', to: '/admin/dashboard', steps: ['Our messages bring shoppers back to buy.', 'Orders they place are counted here, split by feature.', 'See it next to what your plan costs.'] },
  { id: 'ads', g: 'home', name: 'From ads', ic: 'ads', to: '/admin/dashboard', steps: ['Shoppers whose first visit came from an ad are marked.', 'See how many you can reach again.', 'See how many unlocked a price.'] },

  { id: 'customers', g: 'customers', name: 'Customers', ic: 'people', to: '/admin/customers', steps: ['Everyone who visited, signed up or bought.', 'Chips show how you can reach each one: push, email, WhatsApp.', 'Filter by date and export a list.'] },
  { id: 'profile', g: 'customers', name: 'Customer profile', ic: 'person', to: '/admin/customers', steps: ['Open anyone from Customers.', 'What they want: the products they keep looking at.', 'What’s happened: every visit, cart and order, in order.'] },

  { id: 'whatsapp', g: 'messages', name: 'WhatsApp', ic: 'chat', to: '/admin/whatsapp', isNew: true, needsWhatsApp: true, steps: ['Connect your own WhatsApp Business number.', 'Meta approves each message, usually in minutes.', 'Order confirmation goes out right after an order.', 'Abandoned cart: one reminder 5 minutes after checkout is left.'] },
  { id: 'automation', g: 'messages', name: 'Automation', ic: 'bolt', to: '/admin/automation', steps: ['Pick the moments that matter, like Cart left behind or Going quiet.', 'Turn each one on or off.', 'Send soon after, or at the best time for each customer.', 'Results show in Sent messages.'] },
  { id: 'sent', g: 'messages', name: 'Sent messages', ic: 'send', to: '/admin/messages', steps: ['Every message the app sent: push, email and WhatsApp.', 'See what happened next: opened, clicked, converted.'] },
  { id: 'queue', g: 'messages', name: 'Queue', ic: 'clock', to: '/admin/queue', steps: ['Messages waiting to go out.', 'See when each one is due and who gets it.', 'Once sent, it moves to Sent messages.'] },
  { id: 'festival', g: 'messages', name: 'Festival emails', ic: 'cal', to: '/admin/dashboard', steps: ['Festivals in the next 60 days show under Coming up.', 'Add an offer photo to the festival email.', 'It waits in Queue until it goes out.'] },
  { id: 'email', g: 'messages', name: 'Email templates', ic: 'mail', to: '/admin/email-templates', steps: ['The emails the app sends, and ones you send yourself.', 'Change the words, photo, colours and layout.', 'See it as shoppers will before you save.'] },
  { id: 'activity', g: 'messages', name: 'Activity', ic: 'pulse', to: '/admin/activity', steps: ['Added to cart, started checkout, purchased, revisited.', 'Pick today, yesterday or any range.'] },

  { id: 'popup', g: 'widgets', name: 'Popup', ic: 'popup', to: '/admin/popup', steps: ['Pick a style, or match your store.', 'Shoppers allow push, or leave an email or WhatsApp number.', 'Choose when it shows.', 'Give phones a different look if you like.'] },
  { id: 'playwin', g: 'widgets', name: 'Play & win', ic: 'game', to: '/admin/play-win', steps: ['Choose one of 10 games, like Spin the wheel or Scratch card.', 'Set the prizes.', 'It shows on product pages, under the price.', 'Winners get a code that works for the days you set.'] },
  { id: 'sticky', g: 'widgets', name: 'Sticky add to cart', ic: 'sticky', to: '/admin/sticky-cart', steps: ['Pick a ready-made look.', 'Add to cart stays on screen while shoppers scroll.', 'Choose phones, computers or both.'] },
  { id: 'size', g: 'widgets', name: 'Find my size', ic: 'ruler', to: '/admin/size-finder', steps: ['Add your size chart.', 'Shoppers enter their measurements and get their size.', 'Add try-on pictures: Slim, Average and Curvy.'] },
  { id: 'bis', g: 'widgets', name: 'Back in stock', ic: 'bell', to: '/admin/back-in-stock', steps: ['Sold-out sizes show a Notify me box.', 'See who is waiting.', 'When it’s back, WhatsApp shoppers hear first, then push, then email.'] },
  { id: 'pricedrop', g: 'widgets', name: 'Price drop', ic: 'tag', to: '/admin/price-drop', steps: ['Shoppers tap Notify me on a product.', 'When the price drops, they get a message.'] },
  { id: 'reviews', g: 'widgets', name: 'Product reviews', ic: 'star', to: '/admin/reviews', steps: ['Choose who can review: verified buyers, signed-in shoppers or anyone.', 'Allow photos and show a Verified owner badge.', 'Approve reviews first, or show them right away.'] },

  { id: 'otp', g: 'orders', name: 'Phone OTP & saved address', ic: 'otp', to: '/admin/cod?view=otp', isNew: true, steps: ['The shopper types their phone on the COD form.', 'A code arrives on WhatsApp, from your own number.', 'Right code: their saved address fills in.', 'Ask on all COD orders, or only above an amount.'] },
  { id: 'cod', g: 'orders', name: 'Cash on delivery', ic: 'cod', to: '/admin/cod', steps: ['Add the COD button to your product page.', 'Shoppers fill a short form and pay when it arrives.', 'Each one becomes a Shopify order.', 'See every COD order in one list.'] },
  { id: 'prepaid', g: 'orders', name: 'Prepaid offer', ic: 'card', to: '/admin/cod?view=prepaid', steps: ['Choose the discount for paying online.', 'Set a maximum and a minimum.', 'Shoppers see Pay online and save on the COD form.', 'See the results.'] },
  { id: 'partial', g: 'orders', name: 'Partial COD', ic: 'partial', to: '/admin/cod?view=partial', steps: ['Set the advance.', 'Shoppers pay it at your Shopify checkout.', 'They pay the rest in cash on delivery.'] },
  { id: 'fake', g: 'orders', name: 'Fake order check', ic: 'shield', to: '/admin/cod?view=fake', steps: ['Tap Parcel refused or Fake order on a COD order.', 'A later order from that phone or address is flagged.', 'Choose what happens: warn you, ask to pay online, or block COD.'] },
  { id: 'upsell', g: 'orders', name: 'Upsell offers', ic: 'stack', to: '/admin/discounts?tab=tiers', steps: ['Start from a template, like Volume discount or Buy X, get Y free.', 'Shoppers see the savings on the product page.', 'The discount applies at checkout.'] },
  { id: 'popupoffer', g: 'orders', name: 'Popup offer', ic: 'ticket', to: '/admin/discounts?tab=popup', steps: ['Set a discount for subscribing in your popup.', 'Each shopper gets their own code, so it can’t be shared.'] },
  { id: 'birthday', g: 'orders', name: 'Birthday gift', ic: 'gift', to: '/admin/discounts?tab=birthday', steps: ['Ask shoppers for their birthday.', 'A gift code goes out before the day.'] },
  { id: 'priceeditor', g: 'orders', name: 'Price editor', ic: 'pencil', to: '/admin/discounts?tab=prices', steps: ['Pick products.', 'Type one price.', 'Apply it to all of them.'] },

  { id: 'voice', g: 'settings', name: 'Your voice', ic: 'voice', to: '/admin/settings-page', steps: ['Choose a tone: friendly, direct or playful.', 'Pick the language: English, Hinglish, Hindi or Gujarati.', 'Every message is written in this voice.'] },
  { id: 'often', g: 'settings', name: 'How often', ic: 'moon', to: '/admin/settings-page', steps: ['Set the most messages a customer can get in a day and a week.', 'Set quiet hours. Nothing goes out at night.'] },
  { id: 'plans', g: 'settings', name: 'Plans and usage', ic: 'plan', to: '/admin/plans', steps: ['See this month’s usage.', 'Change your plan any time.'] },
];

export const featureById = Object.fromEntries(FEATURES.map((f) => [f.id, f]));

/** Does a feature match the search? Every word must appear in its name, steps or group. */
export function matchesQuery(f, q) {
  const words = String(q || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const group = (FEATURE_GROUPS.find((g) => g[0] === f.g) || [])[1] || '';
  const text = `${f.name} ${f.steps.join(' ')} ${group}`.toLowerCase();
  return words.every((w) => text.includes(w));
}

/**
 * The page's sections in order: Most popular (not while searching), then each menu group with what is left.
 * A feature shows once. WhatsApp shows only when sending is available for the store.
 */
export function featureSections({ q = '', whatsappAvailable = false } = {}) {
  const usable = FEATURES.filter((f) => !f.needsWhatsApp || whatsappAvailable);
  const found = usable.filter((f) => matchesQuery(f, q));
  const top = String(q || '').trim() ? [] : POPULAR.map((id) => found.find((f) => f.id === id)).filter(Boolean);
  const out = [];
  if (top.length) out.push({ key: 'popular', label: 'Most popular', items: top });
  FEATURE_GROUPS.forEach(([key, label]) => {
    const rest = found.filter((f) => f.g === key && !top.includes(f));
    // New ones first inside a group.
    const items = rest.filter((f) => f.isNew).concat(rest.filter((f) => !f.isNew));
    if (items.length) out.push({ key, label, items });
  });
  return out;
}
