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

Webhook URL for Meta: `https://api.shopireachboost.com/api/meta/whatsapp/webhook`
