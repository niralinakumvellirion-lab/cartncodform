# CLAUDE.md — CartnCodForm

Claude Code reads this automatically. Keep it short and current.

## What this is
Embedded Shopify app. Retention engine for small Indian D2C stores: web push + email, per-visitor decision engine, AI-written copy, COD order form. Single store per install. WhatsApp Cloud API sending (from the seller's own number, we are a Meta Tech Provider) is being built in phases: `docs/whatsapp-cloud-api-plan.md`. Order confirmation and abandoned cart send automatically since W3 (every store since W9); Back in stock WhatsApp alerts are still sent by the seller by hand (wa.me link) until W3b. SMS only for the phone OTP on the COD form (MSG91, phase 113): no other SMS.

Product plan: `docs/cartncodform-v2-product-plan.md`. Target UI: `docs/cartncodform-v2-prototype.jsx`. Handover for chat: `CHAT_HANDOVER_V2.md`.

## Stack
- `backend/` — Express, Mongoose, MongoDB Atlas. Deployed on Render. Poller for scheduled jobs runs inside `server.js`.
- `frontend/` — Next.js 14 App Router, App Bridge. Deployed on Vercel. Admin lives at `app/admin/`. `app/page.js` is the marketing site, leave it alone.
- `extensions/cartncodform-embed/` — theme App Embed block. Storefront tracking + push prompt.
- Push: own keys, `backend/utils/webPush.js` (FCM only for shoppers who signed up before phase 170). Email: Resend. Tests: Jest in `backend/__tests__/`.

## Rules
- Run `cd backend && npm test` before and after every change. Never leave tests failing. Add tests for new logic.
- Every new `/api` route uses `requireAuth` + `requireStoreOwner` from `backend/middleware/`. Scope by `shopDomain`, never by email.
- Never log PII: no webhook bodies, profiles, emails, phones in `console.log`.
- Business logic in `backend/`. React components fetch and render only.
- No `localStorage` in the admin (iframe). Storefront `localStorage` is fine.
- LLM calls go through `backend/utils/ai.js`, are cached in Mongo, and are never made per-customer at send time.
- Message copy resolves in the poller at send time, not when the job is scheduled.
- Every admin page has one look, the Automation page's (the website's): build with the parts in `frontend/app/admin/look/` (`Page`, tabs, the white sheet, the dark side, `Section`, `Field`, `Window`…), never with Polaris. New colours: `var(--ac)`, the tones `.t-look` to `.t-offer`.
- Forms save in Shopify's own bar: `SaveBar` from `look/` (`dirty`, `onSave`, `onDiscard`), never a Save button of our own; before our code leaves a form (a tab, Back, `router.push`): `leaveFirst(go)`. A tab changes only what is below it: a tab's own switch is `TabSwitch`, first in the sheet, and `right` and `note` of `Page` are the same on every tab. Texts at least 4.5:1 (nothing lighter than `#6F6862` on white) (Built for Shopify rules, phase 193).
- One phase per prompt. Branch `phase-<x>-<slug>`. Don't start the next phase.
- Audit files go in `/audits/`. Pre-audit before edits, self-audit after. Stop after writing the self-audit.

## Efficiency rules
- Prefer reading a line range over a whole file. Settings.jsx and ccf-push.js are both 2000+ lines — never read either in full unless the task genuinely spans the file.
- Never re-read a file you already read this session unless you edited it.
- Run only the test suite affected by the change: frontend-only edits don't need `npm test`; backend-only edits don't need `npm run build`.
- Comment-only or string-only changes need a syntax check, not a build.
- Only spin up a temp route + next dev when a change is genuinely visual and can't be verified by reading. Say so when you skip it.
- Audit files: match length to the change. A one-line fix gets a five-line audit.

## Out of scope — do not add
Flow builder · campaigns · email editor · segments UI · multi-store · SMS (beyond the COD form phone OTP) · ScriptTags · NextAuth

## Key files
- `backend/routes/webhooks.js` — all Shopify webhooks, HMAC verified
- `backend/utils/automationEngine.js` — scheduling (being replaced by `brain.js` in Phase C)
- `backend/server.js` — app setup + job poller
- `backend/services/whatsappSender.js` — the only WhatsApp Cloud API send path (opt-out + connection gates)
- `backend/routes/whatsappWebhook.js` — Meta webhook: delivery status, STOP/START, disconnect
- `backend/routes/whatsappCloud.js` — seller WhatsApp settings API (every store since W9; pasting a token: `WHATSAPP_BETA_SHOPS` only); UI in `frontend/app/admin/screens/WhatsAppSettings.jsx`
- `backend/services/whatsappAutomation.js` — automatic WhatsApp messages: templates in the seller's WABA, `WhatsAppOutbox` queue, poller sender; the order message goes out at once (`confirmOrder`, phase 194)
- `backend/services/whatsappCustom.js` — the seller's own wording/image per automatic WhatsApp message (Meta review, switch-over on approval; phase W8)
- `backend/utils/orderLink.js` + `backend/routes/messageLinks.js` — Track order and View product under the WhatsApp order message: `https://api.shopireachboost.com/go/…` with a signed code, sent on to the seller's store. The address (and `/wa/order-confirmed.jpg`) is inside templates Meta approved in sellers' accounts, so it has to keep working for good (phase 182)
- `backend/services/visitorLinks.js` + `backend/utils/visitLink.js` — a customer who opens an email or WhatsApp link on another phone or browser is recognised there: the link says whose message it was (`ccf_me`, or `ccf_job` of one customer), only the first browser counts, and `profileService` takes the browser off again when another email or phone shows up there (`identifiers.linkSessions`). Home's "Visitors you know": `visitorsKnown` in `services/dashboardHome.js` (phase 195)
- `backend/services/codShopifyOrder.js` — COD form orders become real Shopify orders (draft order completed as payment pending, at once with `pushNow`, the poller takes what is left; phases AR8, 194); Partial COD advance orders are edited there (phase AR9)
- `backend/services/advanceCheckout.js` — Partial COD advance paid at Shopify checkout: draft order (Plus: deposit), orders/create link, unpaid clean-up (phase AR9)
- `extensions/hide-cod-advance/` + `backend/services/hideCodCustomization.js` — payment customization function that hides Cash on Delivery on the advance checkout; the app turns it on per store (phase AR9d)
- `backend/utils/prepaidButton.js` — the prepaid offer on the COD form: look, movement, words and the only discount rule, used by the form, the server and the admin preview; after an edit run `npm run sync:prepaid` in `frontend/` (phase 162)
- `backend/utils/smsExtra.js` — code SMS above the plan's 500 a month, ₹0.60 each: packs by UPI for early access stores (`services/smsTopups.js`, the owner confirms in Beta sellers), a usage charge on the Shopify bill for the rest (`services/smsBilling.js`, event handle `extra_sms` in the plan) (phase 179)
- `backend/utils/pincodeChecker.js` — pincode checker rules and delivery dates (India time); `codRefusal` also makes the COD form refuse blocked pincodes, and never blocks an order on an error (phase 130)
- `backend/services/instagram.js` — Reels Connect Instagram on Meta's Unified Login; a Meta app of its own (`INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_CONFIG_ID`), never the WhatsApp one (phase 132)
- `backend/utils/safeDownload.js` — the only way to download from a link a seller typed: https, public addresses only, size limit (phase 134). Videos reach Shopify Files through `reelFiles.importVideo`; `fileCreate` refuses outside video links
- `backend/services/orderTracking.js` + `backend/utils/orderTracking.js` — order tracking page at `/apps/cartncodform/track`: public lookup by order number and phone with its limits (every miss answers the same), and the seller's shipped orders; the page itself is `backend/utils/trackingPage.js` (phase 144)
- `backend/models/` — one file per model
- `frontend/app/admin/page.js` — current admin (being split per screen in Phase G)
- `backend/services/dashboardHome.js` + `frontend/app/admin/dashboard/DashboardHome.jsx` — the Dashboard in one call (`GET /api/dashboard/:shop/home`); a new store gets the setup guide first (phase 180). Channels, ads and custom dates: "More details" (`DashboardScreen.jsx` at `/admin/dashboard/details`) (phase 157)
- `frontend/app/admin/guide/` + `backend/services/setupGuide.js` — the setup guide: asks what the seller wants from the app, sets up only that, then walks through the real pages (`Tour.jsx` in the admin layout; the part to light up has `data-tour`). Its goals, steps and apps are in `guideData.js`, its look (the website's) in `styles.js`. Picks are in `Store.onboarding.guide` and show in the owner panel's Stores (phase 180)
- `backend/services/automaticMessages.js` — one rule for every automatic message: may it go out, on which ways, in whose words, is the customer over the store's limit. `SignalConfig` holds the seller's switches and words per message (phase 184)
- `backend/services/shippingUpdates.js` — Shipped, Out for delivery and Delivered: the `orders/updated` webhook notes an order in `Shipment`, the poller asks Shopify about open ones every few hours and tells the customer each stage once, only while it is news. Names, words and defaults: `utils/orderUpdates.js`, `utils/signalCopy.js` (never the AI's), `utils/whatsappTemplates.js` (phase 185)
- `backend/services/orderOffers.js` — offers after an order: orders/create promises one (`OfferGrant`), it opens right away, when it ships or on delivery, reminds halfway and the day before it ends, and stops when used, cancelled or refunded. The one-time Shopify code is made when it opens. What an offer may be, its steps and words: `utils/orderOffers.js`; the Offers tab: `services/offersPage.js` + `automation/Offers.jsx`, `offerModel.js`, `useOffers.js`; the link that applies the code: `routes/orderOfferProxy.js` (`/go/offer/…` in WhatsApp messages, for good) (phase 186)
- `backend/services/automationPage.js` + `frontend/app/admin/automation/` — the Automation page: every automatic message by event or platform with its words, timing, ways, limits and numbers (`/api/automation/:shop/page`, `/messages/:id`). Its look (the website's) is in `styles.js`, words and sums in `model.js`. Price drop and Back in stock keep their own settings and senders; the page edits those
- `frontend/app/admin/look/` — the one look of the admin (phase 191): `index.jsx` has the parts every page is made of, `styles.js` their styles (classes `lo-`), put on the page once by `layout.js`. The dark side shows what the shopper sees
- `frontend/app/admin/components/AdminNav.jsx` + `navStyles.js` — the open menu item's pages as a slim list beside Shopify's sidebar, or a menu at the top below 1100 px. Shopify's own menu can't nest (phase 184)
- `frontend/lib/api.js` — session-token fetch helper; use it for every admin call
- `extensions/cartncodform-embed/blocks/push-notifications.liquid` — storefront tracking + prompt
