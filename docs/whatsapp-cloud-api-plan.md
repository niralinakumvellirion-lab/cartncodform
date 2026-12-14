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
- `WHATSAPP_BETA_SHOPS`: comma-separated shop domains that see Settings > WhatsApp (W2). Empty = hidden
  for everyone. Remove once Embedded Signup (W4) is live.

Webhook URL for Meta: `https://api.shopireachboost.com/api/meta/whatsapp/webhook`

## W2: seller settings (done)
- Admin: Settings > WhatsApp (`frontend/app/admin/screens/WhatsAppSettings.jsx`), shown only for
  `WHATSAPP_BETA_SHOPS`.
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
  reminder; checkouts/create|update queues the reminder 60 min after the last update. The 30 s poller
  (`services/whatsappAutomation.processWhatsAppOutbox`) re-checks store, switch, template and consent,
  holds cart reminders in quiet hours, retries Meta rate-limit errors 3 times, and never resends a row
  that was mid-send. Rows are kept 14 days.
- Owner steps: subscribe the `message_template_status_update` webhook field in the Meta app; use a
  System User token that does not expire (a Graph API Explorer token stops working after about an hour).
