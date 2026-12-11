# Phase 100 — "Unlock your price" on product pages

Branch: `phase-100-unlock-price` (cut from `origin/main`, which already holds phases 98–99c).
Goal: every visitor, ad or regular, sees a real discounted price on the product page and can unlock it by leaving an email, WhatsApp number or allowing push. The discount only goes to shoppers we can reach again.

## Why
- Ads land on product pages. Today the popup never shows there (`ccf-push.js` returns early for `pageType === 'product'` in `initIntentTriggers`, and add-to-cart on a PDP is skipped too). The only PDP surface is `injectProductNudge`, and it hides when no capture discount is on.
- Capture codes are unique but not single use: `usageLimit: cfg.maxUses || 100` in `backend/routes/discounts.js` (generate path). A code can be shared on coupon sites.
- Capture codes set no `combinesWith`, so they never stack with the seller's offers (Phase 85–99 automatic discounts). "Get 5% more on top" is not true today.
- The ad source is never stored, so the seller can't see "ad visitors captured".

## Scope (this phase only)

### 1. Backend — `backend/routes/discounts.js`, `backend/models/DiscountConfig.js`
- Capture codes: `usageLimit: 1`, keep `appliesOncePerCustomer`, keep expiry.
- Add `combinesWith: { productDiscounts: true, orderDiscounts: false, shippingDiscounts: true }` so the unlock stacks with the seller's own product offers. Seller switch `unlock.stackWithOffers` (default on).
- New public config field (read by the storefront, no PII): `unlock: { enabled, headline, minPct }`. Default `enabled: true` when any capture discount is on.
- Save the profile link on generate: the code goes onto the profile (`upsertProfile` with email/phone + `discountCodes`), so orders using it join the right person.
- Rate limit `/generate` per IP + sessionId (it is public).
- Tests: single-use flag, combinesWith present, stacking switch off → false, no code when all rules off, rate limit.

### 2. Storefront — `extensions/cartncodform-embed/assets/ccf-push.js` (read line ranges only)
- **Price line on PDP** (new, inside or replacing `injectProductNudge`): reads the current variant price from the theme (`getProductMeta`), applies the best enabled capture % on top of any offer price already shown, and renders
  `~~₹1,499~~ ₹1,274 · Unlock this price`. Updates on variant change. Never shows a price the shopper won't get at checkout.
- **Reward-first sheet**: tapping it opens a bottom sheet (mobile) / small card (desktop): "Your 15% is ready. Where should we send it?" with the fields the seller turned on (email, WhatsApp, push button). Reuses `showSoftPrompt` capture + `handleDiscount` + `renderDiscountCode`, so the code applies via `/discount/CODE?redirect=` like today.
- **PDP soft trigger**: if the price line is ignored, open the sheet once per session after 20s dwell or 50% scroll, or on add-to-cart on a PDP. Lift the product-page block for these triggers only; page-load 1.5s pop stays off on PDP.
- **No push available** (Instagram/Facebook in-app browser, iPhone Safari): sheet shows email/WhatsApp only. If the seller turned both off, show email anyway for the unlock.
- **Already unlocked**: show "Your price: ₹1,274 · code applied" (existing `ccfGetClaim`), never the form.
- **Ad source**: on first page view store `utm_source/medium/campaign`, `fbclid`, `gclid` (first touch, 30 days) in localStorage; send with `/api/events` and the capture POST.

### 3. Backend — ad source on profile
- `routes/events.js` + `profileService.js`: save `firstTouch: { source, medium, campaign, clickId, at }` once per profile (never overwrite).
- Tests: first touch kept, later touch ignored, no PII logged.

### 4. Admin — Discounts screen (Polaris, fetch and render only)
- One card "Unlock price on product pages": on/off, headline, stack with my offers. Preview of the price line.
- Dashboard tile: "From ads: visitors / unlocked" using `firstTouch`.

### Out of this phase
Locking the seller's own automatic discounts or quantity tiers behind sign-up (custom-app functions only run on Shopify Plus, so the tier lock needs its own phase). WhatsApp sending stays seller-manual.

## Delivery
1. Work in a worktree from `origin/main`; `cd backend && npm test` before and after. Pre-audit and self-audit in `/audits/`.
2. Check on the live choli product (not dev snowboards) with the dev app: `shopify app deploy --config shopify.app.dev.toml`.
3. PR to `main` → Render (backend) and Vercel (admin) deploy from `main`.
4. Ship the embed from the `main` checkout (`.worktrees/review`):
   - Live app: `shopify app deploy --config shopify.app.toml --allow-updates`
   - Seller app T001: copy `shopify.app.t001.toml` in, `shopify app deploy --config t001`, remove the copy.
5. On the seller's store: price line shows on a product, unlock gives a single-use code, order lands on the right profile, ad visit shows `firstTouch`.

## Done when
- An ad visitor landing on a PDP sees the unlock price without any popup on load.
- Unlocking gives a one-use code that stacks with the seller's offer and is tied to their profile.
- iPhone and in-app browser visitors can unlock with email.
- Seller sees how many ad visitors unlocked.
