# Phase 126: Shoppable reels (Phase 1 of 3)

Branch: `phase-126-reels` (planned as 101; that number was already used). Reference app: Reelora (apps.shopify.com/reelora-shoppable-video-reels).

## Goal
A seller uploads short product videos, tags products, and shoppers watch them on the store as
stories or a carousel. Tap opens a full-screen reel with **Add to cart**. Nothing else in this phase.

## In scope
1. Upload video (mp4/mov, max 60 s, max 100 MB) from the admin.
2. Tag 1 to 3 products per reel.
3. Two storefront layouts: **Stories** (round bubbles) and **Carousel** (vertical 9:16 cards).
4. Full-screen player: swipe up/down, mute toggle, product card, variant picker, Add to cart.
5. On/off per reel, drag to reorder, show on Home and/or Product pages.
6. Basic counters only: views, product taps, add-to-carts (full stats are Phase 3).

## Out of scope (later phases)
Product-page "video of this product" widget, floating video, brand colours editor, full analytics,
Instagram import, AI captions, reel-to-push follow-up.

## Video storage: Shopify Files
- Videos go into the **store's own Shopify Files** (`stagedUploadsCreate` then `fileCreate`,
  `contentType: VIDEO`). Shopify transcodes and serves from its CDN: no hosting or bandwidth cost.
- Needs the new scope `write_files` (includes read). **Every existing store must re-approve** the app on next
  open. Ship the scope change on its own first, so beta sellers re-approve before the feature.
- The browser uploads straight to the staged URL; the backend never holds the video bytes.
- Poll `fileStatus` until `READY`, keep the video's preview image as the poster.
- Not Cloudinary: video bandwidth there would cost us per view.

## Backend
- `backend/models/Reel.js`: `shopDomain`, `fileId`, `videoUrl`, `posterUrl`, `durationSec`,
  `status` (processing/ready/failed), `productIds[]`, `position`, `enabled`, `pages[]`,
  `views`, `productTaps`, `addToCarts`, timestamps. Index `{ shopDomain, position }`.
- `backend/models/ReelConfig.js`: `shopDomain`, `enabled`, `layout` (stories/carousel), `title`.
- `backend/routes/reels.js` (admin, `requireAuth` + `requireStoreOwner`, scoped by `shopDomain`):
  - `POST /api/reels/upload-target`: returns a staged upload URL.
  - `POST /api/reels`: creates the file in Shopify and the Reel record.
  - `GET /api/reels`, `PATCH /api/reels/:id`, `DELETE /api/reels/:id` (also deletes the Shopify file).
  - `POST /api/reels/reorder`, `GET/PUT /api/reels/config`.
- `backend/routes/reelsProxy.js` (App Proxy, signature verified, like `reviewsProxy.js`):
  - `GET /apps/cartncodform/reels?page=home|product`: enabled, ready reels plus product data
    (title, price, compare-at price, image, variants, available). Cache 60 s.
  - `POST /apps/cartncodform/reels/event`: `{ reelId, type: view|tap|cart }`, increments the counter.
    Rate-limited per IP. No PII stored.
- Plan limit in `utils/reels.js`: free 5, starter 25, growth 100, pro unlimited. Matches `routes/billing.js`.

## Admin screen (Polaris): `frontend/app/admin/reels/`
- Empty state with an **Upload reel** button.
- Upload modal: pick file, progress bar, then product picker (App Bridge resource picker), pages checkboxes.
- List: poster thumbnail, tagged products, status badge (Processing/Ready), on/off toggle, drag handle,
  views/taps/carts, delete.
- Settings card: layout (Stories/Carousel), section title, master on/off.
- Fetch through `frontend/lib/api.js`. No business logic in components. No `localStorage`.

## Storefront: `extensions/cartncodform-embed/blocks/reels.liquid` + `assets/ccf-reels.js`
- App block (not the embed) so the seller places it on Home/Product in the theme editor.
- Loads reels from the proxy on view, lazy-loads videos (`preload="none"`, poster first).
- Stories: horizontal row of 72 px circles. Carousel: horizontal scroll of 9:16 cards, autoplay muted when visible.
- Full-screen player: one `<video>` at a time, swipe/arrow keys, close on Esc, body scroll locked.
- Add to cart via `/cart/add.js`, then refresh the cart drawer/count (`cart:refresh` event + fallback to `/cart`).
- Sends view/tap/cart events with `navigator.sendBeacon`.
- Must not slow the page: script `defer`, under 15 KB gzipped, no libraries.

## Tests (`backend/__tests__/reels.test.js`)
- Routes reject without auth and reject another shop's reel.
- Plan limit blocks the 6th reel on free.
- Proxy returns only enabled + ready reels for that shop and page.
- Event endpoint increments only the right counter and ignores unknown types.
- Delete removes the record and calls Shopify `fileDelete`.

## Done when
- A seller uploads a video on the dev store, tags a product, and sees it in Stories and Carousel on the
  live theme.
- Tap → full-screen → Add to cart adds the right variant and the cart count updates.
- Counters go up in the admin list.
- `npm test` passes; Lighthouse performance on the home page drops by no more than 3 points.

## Risks
- Scope change forces re-approval for every store (see storage section).
- Big phone videos: show a clear "max 100 MB / 60 s" message before upload.
- Theme cart drawers differ: fallback is a small "Added to cart · View cart" toast.
