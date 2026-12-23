const { SWITCH_IDS, statusFromDocs } = require('../utils/featureStatus');

describe('featureStatus.statusFromDocs', () => {
  test('a new store: only the switches that start on are on', () => {
    const s = statusFromDocs({});
    expect(Object.keys(s).sort()).toEqual([...SWITCH_IDS].sort());
    const onIds = Object.keys(s).filter((k) => s[k]).sort();
    expect(onIds).toEqual(['automation', 'fake', 'popup', 'reviews']);
  });

  test('reads each saved switch', () => {
    const s = statusFromDocs({
      store: { codFormSeenAt: new Date(), popup: { enabled: false } },
      otp: { enabled: true }, prepaid: { enabled: true }, partial: { enabled: false }, fake: { enabled: false },
      discount: { emailDiscount: { enabled: true }, birthdayDiscount: { enabled: true } },
      whatsapp: { status: 'connected' }, automation: { enabled: false }, game: { enabled: true },
      sticky: { enabled: true }, size: { enabled: false }, restock: { enabled: true }, priceDrop: { enabled: true }, reviews: { enabled: false }, pincode: { enabled: true }, tracking: { enabled: true },
    });
    expect(s).toMatchObject({ cod: true, popup: false, otp: true, prepaid: true, partial: false, fake: false,
      popupoffer: true, birthday: true, upsell: false, whatsapp: true, automation: false, playwin: true,
      sticky: true, size: false, bis: true, pricedrop: true, reviews: false, pincode: true, tracking: true });
  });

  test('upsell is on with an active offer or the quantity tiers', () => {
    expect(statusFromDocs({ hasOffer: { _id: 'x' } }).upsell).toBe(true);
    expect(statusFromDocs({ discount: { quantityTiers: { enabled: true } } }).upsell).toBe(true);
  });

  test('reels: on when there is a reel and the switch is not off', () => {
    expect(statusFromDocs({}).reels).toBe(false);
    expect(statusFromDocs({ hasReel: { _id: 'x' } }).reels).toBe(true);
    expect(statusFromDocs({ hasReel: { _id: 'x' }, reelConfig: { enabled: false } }).reels).toBe(false);
  });

  test('WhatsApp only counts when connected', () => {
    expect(statusFromDocs({ whatsapp: { status: 'in_review' } }).whatsapp).toBe(false);
  });
});
