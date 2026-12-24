# WhatsApp Cloud API: build plan

Sellers send WhatsApp messages from **their own number** through Meta's WhatsApp Cloud API.
ShopiReachBoost is a Meta **Tech Provider**: each seller connects their WhatsApp Business
Account (WABA) with Embedded Signup, and Meta bills the seller for messages.

Meta app: ShopiReachBoost (app ID 2205743563355364), business portfolio "Shopi Reach Boost".

## Phases (one per prompt, branch `phase-wN-<slug>`)

| Phase | What | Needs |
|---|---|---|
| W1 | Backend foundation: models, Cloud API client, send gate (opt-out, connection), Meta webhook (delivery status, STOP/START), GDPR deletion | nothing live; inert until env is set |
| W2 | Seller screen: WhatsApp settings in the admin (connection status, test send, per-message toggles) + its `/api` routes | W1 |
| W3 | Sending: order confirmation (orders/create) and abandoned cart (poller), template choice and variables | W2, approved templates |
| W3b | Back in stock alerts sent automatically (today the seller sends them by hand from Back in stock) | W3 |
| W4 | "Connect WhatsApp" button: Embedded Signup (`config_id`), code exchange, webhook subscription, number registration, disconnect | Meta business verification, Embedded Signup configuration |
| W5 | Meta App Review screencasts for `whatsapp_business_messaging` and `whatsapp_business_management` | W1–W4 live |
| W6a | COD form OTP on WhatsApp (backend): AUTHENTICATION template `srb_cod_otp_v1` (copy-code button) in the seller's WABA, sent from the seller's number, Meta bills the seller; SMS limits kept + 500 a store a day | W4, COD OTP switch on |
| W6b | COD form: phone step first, the rest opens after the code; "Continue without code" after 30 s (order shows "Phone not verified") | W6a |
| W6c | Admin COD OTP screen: works with WhatsApp (no SMS), shows the OTP template status and that Meta bills per OTP | W6a |
| W6d | COD form OTP, the shopper sends the code (backend): `POST /otp/start` gives a wa.me link to the store's number with "Verify my number: 123456"; the Meta webhook verifies it when it comes from the typed number; `POST /otp/status` hands the form the token. No template, no messaging limit, no Meta charge | W6a, WhatsApp connected |
| W6e | COD form: the shopper-sends step (phone: open WhatsApp; desktop: QR + link), polling, "Continue without code"; the app picks it when the OTP template is not approved | W6d |
| W6f | Admin COD OTP screen: shows "Sent by the shopper on WhatsApp", the number and "Free" (no Meta template status); the COD row badge reads On only when a code is really asked; a code started before a reload is reused | W6e |
| W6g | Phone: the form makes the code itself, so "Verify on WhatsApp" is always a plain WhatsApp link (the first tap opens it in Safari, Chrome and in-app browsers); the tap sends the number, a message that arrives first is held 15 min and counts once the number lands (same number only); every COD form field 16px on phones (no iPhone zoom) | W6f |
| W7 | Cart reminder with the cart product's photo: template `srb_abandoned_cart_v2` (IMAGE header, same words), v1 stays the fallback | W3, `META_APP_ID` on Render |
| W8 | Seller's own wording and image per message (Meta review, current one keeps sending); Template Library support for the order confirmation, off until an entry is confirmed | W7, Cloudinary env |

## Rules
- Every send goes through `services/whatsappSender.js`. It refuses opted-out numbers (STOP reply,
  `WhatsAppOptOut`, or `Profile.channels.whatsapp.optedOutAt`) and disconnected accounts.
- Access tokens are stored only encrypted (`accessTokenEnc`, AES-256-GCM via `APP_CREDENTIALS_KEY`).
  Never log tokens, phone numbers or message text.
- Inbound message text is never stored; only the STOP/START decision is.
- Privacy policy section 5 promises: STOP honoured, token deleted within 30 days of disconnect.

## Backend env (Render)
- `META_APP_SECRET`: Meta app secret, verifies `X-Hub-Signature-256` on webhooks.
- `WHATSAPP_WEBHOOK_VERIFY_TOKEN`: any long random string; the same value goes into the Meta
  webhook settings.
- `APP_CREDENTIALS_KEY`: 32-byte key (64 hex chars) already used for early-access app secrets.
- `WHATSAPP_GRAPH_VERSION` (optional): defaults to `v25.0`.
- `WHATSAPP_BETA_SHOPS`: comma-separated test stores that can also connect by pasting an access token.
  Until W9 it was the list of stores that saw WhatsApp at all.
- `META_APP_ID`: the Meta app ID (2205743563355364). Public; W4.
- `WHATSAPP_ES_CONFIG_ID`: the Embedded Signup configuration ID (29556832653958576). Public; W4. The
  Connect WhatsApp button shows only when META_APP_ID, WHATSAPP_ES_CONFIG_ID and META_APP_SECRET are set.
  With all three set every store can use WhatsApp (W9); without one, only the test stores.

Webhook URL for Meta: `https://api.shopireachboost.com/api/meta/whatsapp/webhook`

## W2: seller settings (done)
- Admin: Settings > WhatsApp (`frontend/app/admin/screens/WhatsAppSettings.jsx`), shown to
  every store since W9 (before: `WHATSAPP_BETA_SHOPS` only).
- Routes `routes/whatsappCloud.js` at `/api/whatsapp-cloud/:shopDomain` (requireAuth + requireStoreOwner):
  `GET` status, `PUT /messages` switches (orderConfirmation, abandonedCart, backInStock; stored on
  `WhatsAppAccount.messages`, default off, read by W3), `POST /test` (Meta's `hello_world`, en_US,
  5 per hour), `POST /connect-token`, `POST /disconnect`.
- Connect with an access token (beta bridge until W4): the seller pastes WABA ID, phone number ID and
  a token in their own admin. The backend checks the number belongs to the WABA
  (`GET /{waba}/phone_numbers`), subscribes our app to the WABA (`POST /{waba}/subscribed_apps`) and
  stores the token encrypted. W4 replaces this with Embedded Signup and the same storage.

## W3: automatic sending (done)
- Templates (`utils/whatsappTemplates.js`): `srb_order_confirmation_v1` (UTILITY) and
  `srb_abandoned_cart_v1` (MARKETING), language `en`, 4 body variables, footer "Reply STOP to
  unsubscribe". Created in the seller's WABA (`POST /{waba}/message_templates`) when the seller turns
  the message on; an existing one with the same name is adopted. Status (`WhatsAppTemplate`) follows
  Meta: synced on the settings screen (at most once a minute) and from the
  `message_template_status_update` webhook field. Only APPROVED templates send. A changed wording
  needs a new name (`_v2`), since Meta reviews each template once.
- Consent: a message is queued and sent only to the number on a profile with
  `channels.whatsapp.consentedAt` set and not opted out (the WhatsApp tick box on the storefront).
  Numbers that replied STOP are refused again by `whatsappSender`.
- Queue: `WhatsAppOutbox`, one row per (shop, kind, order id / checkout token), so Shopify retries
  never send twice. orders/create queues the confirmation at once and skips that checkout's cart
  reminder; checkouts/create|update queues the reminder 5 min after the last update. The 30 s poller
  (`services/whatsappAutomation.processWhatsAppOutbox`) re-checks store, switch, template and consent,
  holds cart reminders in quiet hours, retries Meta rate-limit errors 3 times, and never resends a row
  that was mid-send. Rows are kept 14 days.
- Owner steps: subscribe the `message_template_status_update` webhook field in the Meta app; use a
  System User token that does not expire (a Graph API Explorer token stops working after about an hour).

## W4: Connect WhatsApp button (built, not live)
- Meta: Facebook Login for Business configuration 29556832653958576, made from Meta's template "WhatsApp
  embedded sign-up configuration with 60-day expiry token" (system-user token, WhatsApp accounts,
  whatsapp_business_management + whatsapp_business_messaging).
- Admin (`WhatsAppSettings.jsx`, `lib/whatsappEmbeddedSignup.js`): opens Meta's dialog itself from the
  click (`https://www.facebook.com/<v>/dialog/oauth` with `config_id`, `response_type=code`,
  `override_default_response_type=true`, `extras={"setup":{}}`, `display=popup`, a random 32-hex `state`)
  and the fixed `redirect_uri` https://app.shopireachboost.com/whatsapp-connected (`app/whatsapp-connected`:
  posts `{type:'SRB_WA_SIGNIN', state, code|error}` to `window.opener` for our own origin only, wipes the
  query, closes). Not the JS SDK: its code is tied to the SDK's random xd_arbiter relay address, which the
  backend cannot repeat (live 2026-12-16: 100/36008 without it, 191 with the page address). The popup's
  `WA_EMBEDDED_SIGNUP` window message (origin facebook.com or *.facebook.com only) gives `waba_id` and
  `phone_number_id`; the code and both IDs go to `POST /api/whatsapp-cloud/:shop/connect-embedded`.
  The message does not come when a returning seller clicks "Continue" on Meta's "You've previously linked"
  screen (live test 2026-12-16): then the button sends the code alone and the backend reads the WABA from
  `debug_token` `granular_scopes` (`whatsapp_business_management` target_ids, newest first; the shop's
  own WABA wins) and the number from `GET /{waba}/phone_numbers` (the only one, or the shop's own).
  None, or several numbers on a first connect: the seller is told to click again and choose "Edit settings".
  The access-token form stays behind "Connect with an access token instead".
- Backend: swaps the code (`GET /oauth/access_token` with exactly that `redirect_uri` and `locale=en_US`;
  the code lives 5 minutes), checks with `debug_token` that
  the token is ours and reads its end date (`tokenExpiresAt`), checks the number is in the WABA, refuses a
  number another store has, subscribes our app, registers the number (`POST /{phone_number_id}/register`
  with a 6-digit PIN kept encrypted as `registrationPinEnc`, reused on reconnect; skipped for the
  WhatsApp Business app flow), saves `connectedVia: 'embedded_signup'`. A failed registration is saved
  as `status: 'error'` with a plain reason.
- 60-day token: Meta documents no refresh for it. The screen warns 14 days before the end date and offers
  Reconnect WhatsApp; once past, the sender refuses (`token_expired`) and the screen says messages stopped.
- Tech Provider: no credit line to share. The seller adds a payment method in WhatsApp Manager.
- Owner steps in Meta before it works: Facebook Login for Business > Settings: Client OAuth login, Web
  OAuth login, Enforce HTTPS, Embedded Browser OAuth Login, Strict Mode, Login with the JavaScript SDK all
  Yes; https://app.shopireachboost.com/whatsapp-connected exactly in Valid OAuth Redirect URIs; the
  `account_update` webhook field subscribed. Then META_APP_ID and WHATSAPP_ES_CONFIG_ID on Render.
- Until App Review (W5) only people with a role on the Meta app can finish the popup.

## W4b: number stays on the WhatsApp Business app (coexistence)
- The dialog's `extras` is `{"setup":{},"featureType":"whatsapp_business_app_onboarding","sessionInfoVersion":"3"}`
  (opt-in on Embedded Signup v4). Meta's number step still takes a new number; a number already on the
  seller's Business app (version 2.24.17+) goes through Meta's QR scan and stays on the phone with its chats.
- The popup ends with `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING` (`waba_id`, maybe no `phone_number_id`: the
  backend then reads the number from the WABA). v5's `messaging_account_ids` / `is_on_biz_app` are read too.
- Such a number must not be registered. Besides the popup's flow, `connect-embedded` asks Meta
  (`GET /{phone_number_id}?fields=is_on_biz_app,platform_type`); `is_on_biz_app: true` skips registration.
- Not done on purpose: contacts/history sync (`POST /{id}/smb_app_data`, once, within 24 h) and the
  `history`, `smb_app_state_sync`, `smb_message_echoes` webhook fields. They copy the seller's chats and
  contacts to us; we only send order and cart messages.
- On these numbers: 20 messages a second; broadcast lists read-only; disappearing messages, view-once and
  live location off; group chats not shared. Messages the seller sends from the phone app stay free.

## W4c / W4d: number code and Meta's review hold
- W4c: a number Meta's popup did not verify (`code_verification_status` not VERIFIED, or register 133006)
  gets an SMS code: `needs_code`, then `verify-code` / `resend-code` (30 s apart, 5 a day, 5 tries a code).
- W4d: Meta can hold a new WhatsApp account made in a new portfolio (`account_review_status` PENDING /
  DEFERRED); its number cannot register (#100 "Phone not linked to WABA - Unverified WABA", in the seller's
  Facebook language). Unverified businesses can register normally (2 numbers, 250 a day), so this is a review
  hold, not a verification rule. Such a connection is saved `in_review` (token and PIN kept). The card says
  "Meta is reviewing your WhatsApp account".
- The poller (`services/whatsappRegistration.js`) reads the review hourly and registers once Meta stops
  holding: on the next tick after the `account_review_update` webhook says APPROVED, otherwise at most every
  8 h and 6 times in 72 h (Meta allows 10). REJECTED fails with a plain text; 133016 waits a day.
- Owner step in Meta: App Dashboard > WhatsApp > Configuration > Webhook fields: subscribe
  `account_review_update`. Without it the hourly poller still registers the number, only later.
- Meta can be slow to register: `/register` waits 60 s. A timeout reads the number's `status`; CONNECTED is
  saved as connected, anything else is retried by the poller after 2 minutes. The routes answer
  `{ settingUp: true }` after 15 s (the admin gives up at 30 s), and the card says "Meta is still setting up your
  number" while it finishes.
- Send test uses one of our templates Meta approved in the seller's WABA (order confirmation first) with sample
  values (`#TEST`, 1 in the store currency). Meta's `hello_world` goes out only from Meta's test numbers (131058).
  Until one is approved the card shows "Test available once Meta approves your messages" with Send test off.

## W7: cart reminder with the product photo (built, not live)
- New template `srb_abandoned_cart_v2` (key `abandoned_cart_image`, MARKETING, `en`): IMAGE header, then the v1 body
  and footer. No switch of its own: `ensureTemplate(shop, 'abandoned_cart')` makes v1 and v2, so switching the
  cart reminder on and connecting WhatsApp make both. Sellers already sending v1 get v2 asked for by the poller on
  their next cart reminder (and again a day after a failed create). A v2 deleted in WhatsApp Manager is left alone.
- Creating v2 first uploads `backend/assets/whatsapp/cart-image-example.jpg` with Meta's Resumable Upload API
  (`POST /{META_APP_ID}/uploads`, then `/upload:<id>`, the seller's token in the header) for `header_handle`.
- Sending: the outbox row keeps the first named item's `product_id` (checkout webhooks carry no image). At send
  time the poller looks up the product's photo (`utils/productImage`, 3 s cap, 24 h cache). v2 goes only when
  Meta approved it and the photo is an https .jpg/.jpeg/.png (`width=1000` added on Shopify's CDN); otherwise
  v1. Only v2 approved and no photo: skipped `no_image`. v2 never goes out without its header.
- Meta reports a photo it can't fetch (131053) only on the status webhook, so the send-time URL check is strict.

## W8: ready-made and custom messages (built, not live)
- **Template Library.** Meta's docs (developers.facebook.com/documentation/business-messaging/whatsapp/templates/
  template-library) say library templates are pre-written UTILITY or AUTHENTICATION templates and that a customised one
  "will have to go through review"; they do not say an uncustomised one is approved instantly. The library has no
  MARKETING templates, so the cart reminder stays ours. **Phase 177:** `utils/whatsappTemplates`
  `LIBRARY.order_confirmation` is Meta's `order_confirmed` (first name + order number, no button), created unchanged
  with `library_template_name` next to ours. It goes out only while ours isn't approved, so a new store's orders are
  confirmed without the wait (if Meta approves it at once, as its docs' example answer shows). `null` switches it off.
  Other entries: `node scripts/whatsappLibraryLookup.js <shop> ORDER_CONFIRMATION en_US`. The COD OTP keeps `srb_cod_otp_v1`: it is
  already Meta's preset authentication layout (code + copy-code button), which the library adds nothing to.
- **Custom messages** (order confirmation, cart reminder). "Customise" opens inline under the message in Messages >
  WhatsApp: the words with `{Customer name}`-style fields (order: name, order number, total, store; cart: also items
  and cart link), and an image header: none, the product's own photo (looked up per send, like W7) or the seller's
  offer image. Submit creates `srb_<message>_c<n>` in the seller's WABA at once (`WhatsAppCustomTemplate`, 20 a day).
  The ready-made (or the last approved own) message keeps sending until Meta approves; `message_template_status_update`
  switches it over, with a poller fallback every 10 minutes for versions in review. A rejection shows Meta's reason in
  plain words and changes nothing. "Use ready-made" stops using them (rows kept, so names never repeat).
- **Offer image**: stored on our Cloudinary (`POST /offer-image`, JPG/PNG up to 5 MB), the same storage as email
  photos. No new Shopify scope. Meta's example is the image itself (Resumable Upload API); each send links it.
- **Send order** in the poller: the seller's approved version, then ours (W7 photo logic for the cart), then an approved
  library version (phase 177). Each falls through when it can't be filled; rows queued before W8 (no named `values`) use ours.

