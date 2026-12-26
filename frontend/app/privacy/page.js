import LegalLayout from '../components/landing/LegalLayout';
import { PHONE_HREF, PHONE_DISPLAY } from '../components/landing/contact';

export const metadata = {
  title: 'Privacy Policy — ShopiReachBoost AI',
  description: 'How ShopiReachBoost AI collects, uses, and protects data for merchants and their shoppers.',
};

export default function PrivacyPage() {
  return (
    <LegalLayout>
      <article className="prose prose-gray max-w-none">
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-900 mb-2">
          Privacy Policy
        </h1>
        <p className="text-sm text-gray-500 mb-8">
          Effective: December 25, 2026 &nbsp;·&nbsp; ShopiReachBoost AI (operated by ShopiReachBoost), Surat, Gujarat, India
        </p>

        <Section title="1. About This Policy">
          <p>
            ShopiReachBoost AI is a Shopify app that helps merchants send web push, email, and
            WhatsApp messages, collect orders through a Cash on Delivery (COD) form, and add offers,
            product reviews, stock and price alerts, shoppable videos, and order tracking to their
            store. This policy explains what data we collect, how we use it, and how it is deleted.
          </p>
          <p>
            We act as a data processor for the merchants (Shopify store owners) who install the app.
            We process shopper data on their behalf and under their instructions, as established
            through Shopify's platform agreement.
          </p>
        </Section>

        <Section title="2. Data We Collect">
          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">From merchants</h3>
          <p>
            When a merchant installs the app, Shopify provides us with the store's domain, the
            merchant's email address, the shop name, and the store's timezone. We also receive a
            Shopify API access token, which we store securely and use only to make Shopify Admin API
            calls on behalf of that merchant. We store subscription and billing event records (plan
            changes, subscription status) for billing analytics; these contain no shopper PII.
          </p>
          <p>
            We also keep what the merchant adds in the app: what they tell us they want from the app,
            settings, message text, images, and reels. A reel video the merchant uploads is saved in the merchant's own Shopify Files. We
            keep its link, caption, linked products, and view and tap counts.
          </p>

          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">From shoppers (visitors to the merchant's store)</h3>
          <p>
            The app embeds a script on the merchant's storefront that may collect the following on
            the merchant's behalf, depending on which app features are active:
          </p>
          <ul>
            <li>
              <strong>Email address and phone number</strong> — collected when a shopper enters them in
              the app's popup, the COD order form, a stock or price alert, or the Play &amp; win game
              (email only), or received from Shopify when the shopper checks out. The first name given
              at checkout is used in WhatsApp order and cart messages.
            </li>
            <li>
              <strong>Name and email from Google</strong> — received only when a shopper chooses
              &quot;Continue with Google&quot; in the popup.
            </li>
            <li>
              <strong>Phone number, email address, name, and delivery address</strong> — collected
              when a shopper places a COD order through the app's order form. If the shopper confirms
              their phone number with a one-time code, we save these details for their next order at
              the same store and show them again only after a new code.
            </li>
            <li>
              <strong>WhatsApp phone number</strong> — collected when a shopper enters it in the popup
              or in a stock or price alert.
            </li>
            <li>
              <strong>Stock and price alerts</strong> — when a shopper taps &quot;Notify me&quot;, the
              product and size they want and the email address, WhatsApp number, or push token they
              choose for the alert.
            </li>
            <li>
              <strong>Product reviews</strong> — the rating, text, photos, and name a shopper submits.
              Approved reviews are shown publicly on the product page. If the shopper gives an email
              address to show they bought the product, we store only a one-way code made from it,
              never the address itself.
            </li>
            <li>
              <strong>Cart contents</strong> — product titles, quantities, prices, and product IDs,
              captured from the shopper's Shopify cart.
            </li>
            <li>
              <strong>Push notification token (FCM token)</strong> — stored when a shopper grants
              push notification permission through their browser's native permission prompt.
            </li>
            <li>
              <strong>Session and cart identifiers</strong> — anonymous tokens generated by
              Shopify's storefront (cart token, session ID) used to link events to a browsing session.
            </li>
            <li>
              <strong>Birthday month and day</strong> — collected only when a shopper voluntarily
              enters it in an optional popup.
            </li>
            <li>
              <strong>Clothing size</strong> — the size and fit found by &quot;Find my size&quot;, saved
              only if the shopper ticks &quot;Remember my size&quot;. Height and weight are never
              stored.
            </li>
            <li>
              <strong>Order history</strong> — purchase amounts, order counts, and timestamps,
              received via Shopify webhooks when a shopper places an order.
            </li>
            <li>
              <strong>Orders on their way</strong> — after an order is shipped, the shopper&apos;s first
              name, their WhatsApp number if they agreed to messages, what they ordered, and the
              delivery status from Shopify, to tell them when it is shipped, out for delivery, and
              delivered. The name, number, and order details are removed once the order has arrived.
            </li>
            <li>
              <strong>Offers after an order</strong> — when the merchant gives an offer with an order: the
              shopper&apos;s first name, their WhatsApp number if they agreed to messages, what they
              ordered, their discount code, and whether they used it. The name and number are removed
              once the offer is over.
            </li>
            <li>
              <strong>Browsing and cart activity</strong> — page views, product views, cart events,
              checkout steps, and the ad or link that first brought the shopper to the store, recorded
              to determine the best time and content for messages.
            </li>
            <li>
              <strong>Opened message links</strong> — when a customer opens a link in an email or
              WhatsApp message from the store, the visit is added to that customer&apos;s record, also on
              another phone or browser. It follows the store&apos;s privacy banner, and the note of who
              opened which message is deleted after 90 days.
            </li>
          </ul>
          <p>
            On the order tracking page, a shopper enters an order number and phone number. We use them
            to find the order in Shopify and do not store them. To stop guessing, we keep scrambled
            counters for up to 15 minutes.
          </p>

          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">Browser storage</h3>
          <p>
            The app's storefront script stores small pieces of data in the shopper's browser
            (localStorage and sessionStorage) to manage the push prompt, track message attribution,
            and cache discount configuration. Examples include the shopper's push subscription status,
            an attribution identifier from a push notification click, and recently viewed product IDs.
            This data stays in the shopper's own browser; portions of it are transmitted to our servers
            as part of standard event tracking calls. The last pincode typed in the pincode checker is
            also kept in the browser.
          </p>
        </Section>

        <Section title="3. How We Use This Data">
          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">Merchant data</h3>
          <ul>
            <li>To authenticate the app and make Shopify Admin API calls on the merchant's behalf.</li>
            <li>To configure and personalize the app experience for the merchant's store.</li>
            <li>To manage billing and subscription status.</li>
          </ul>

          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">Shopper data</h3>
          <ul>
            <li>
              To send web push notifications to shoppers who have granted browser push permission.
            </li>
            <li>
              To send emails for the merchant: abandoned-cart reminders, the stock and price alerts a
              shopper asked for, birthday messages, and the merchant's own offers and updates.
            </li>
            <li>
              To fulfill Cash on Delivery orders placed through the app's order form.
            </li>
            <li>
              To send birthday messages when a shopper has voluntarily provided their birth month
              and day.
            </li>
            <li>
              To send WhatsApp messages from the merchant's own number, as described in section 5.
            </li>
            <li>
              To confirm a shopper's phone number with a one-time code on the COD order form.
            </li>
            <li>
              To help a merchant spot risky COD orders. When a merchant marks an order as refused or
              fake, later orders at the same store from the same phone number or address are flagged.
              The merchant can choose to ask for online payment or to refuse Cash on Delivery for them.
              This information is never shared between stores.
            </li>
            <li>
              To show product reviews and mark reviews from shoppers who bought the product.
            </li>
            <li>
              To determine the best time and content for messages, using anonymized browsing
              patterns and engagement history.
            </li>
            <li>
              To generate AI-written message copy. We send store context (shop name, product title,
              cart value) to an AI API; individual shopper names, email addresses, and phone numbers
              are not included in these requests.
            </li>
          </ul>
        </Section>

        <Section title="4. Third Parties We Share Data With">
          <p>
            We use the following third-party services to operate the app. Each has its own privacy
            policy governing how it handles data.
          </p>
          <ul>
            <li>
              <strong>MongoDB Atlas</strong> — database provider where all collected data is stored.
            </li>
            <li>
              <strong>Browser push services (Google, Mozilla, Microsoft, Apple)</strong> — used to
              deliver web push notifications. The service is the one built into the shopper&apos;s own
              browser. It receives the shopper&apos;s push subscription and an encrypted message (title,
              body, image URL, click URL). Shoppers who signed up before 25 December 2026 may still be
              reached through Firebase (Google). No shopper name, email, or phone is sent for delivery.
            </li>
            <li>
              <strong>Resend</strong> — email delivery service. A shopper's email address and the
              message content are sent to Resend to deliver the emails described in section 3. When a
              COD order is placed, the merchant&apos;s new-order email, with the shopper&apos;s
              delivery details, is also sent through Resend.
            </li>
            <li>
              <strong>MSG91</strong> — SMS service in India. When a merchant asks shoppers to verify
              their phone on the COD form and the code goes by SMS, the shopper&apos;s phone number and
              the one-time code are sent to MSG91 to deliver that SMS.
            </li>
            <li>
              <strong>Google Sign-In</strong> — used only when a shopper chooses &quot;Continue with
              Google&quot; in the popup. Google gives us their name and email address. We never receive
              their Google password.
            </li>
            <li>
              <strong>Anthropic</strong> — AI service used to generate message copy. Store context
              (shop name, product title, cart value) and store totals for the merchant's reports are
              sent. Shopper email, phone, and name are not included in these requests. Generated copy
              is cached so the AI service is not
              called once per individual message send.
            </li>
            <li>
              <strong>Cloudinary</strong> — image hosting for message images uploaded by merchants and
              for photos shoppers add to a product review. No shopper name, email, or phone is sent to
              Cloudinary.
            </li>
            <li>
              <strong>Render</strong> — cloud platform hosting the app's backend server. All data
              in transit passes through Render's infrastructure.
            </li>
            <li>
              <strong>Vercel</strong> — cloud platform hosting the app's frontend. No shopper PII
              is stored by Vercel.
            </li>
            <li>
              <strong>GitHub</strong> — stores an encrypted nightly backup of our database for 30 days.
              The backup cannot be read without our key.
            </li>
            <li>
              <strong>Meta Platforms (WhatsApp Business Platform and Instagram)</strong> — used only
              when a merchant connects their WhatsApp Business Account or Instagram account, or pastes
              an Instagram reel link. For WhatsApp, the shopper&apos;s WhatsApp number and the message
              content are sent to Meta to deliver WhatsApp messages. For a connected Instagram account,
              we only read the merchant&apos;s own posts. A pasted reel link plays in Instagram&apos;s own
              player in the shopper&apos;s browser. See sections 5 and 6.
            </li>
            <li>
              <strong>Shopify</strong> — the platform through which merchants install the app and
              through which shopper data (orders, cart events) originates. Data flows from Shopify
              to us per Shopify's platform agreements. COD orders placed through the app are also
              created as orders in the merchant's Shopify store.
            </li>
          </ul>
        </Section>

        <Section title="5. WhatsApp Business Platform (Meta)">
          <p>
            A merchant can choose to connect their own WhatsApp Business Account to ShopiReachBoost
            AI through Meta&apos;s sign-up flow (Facebook Login for Business). This section applies
            only to merchants who do so, and to their shoppers.
          </p>

          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">What we receive from Meta</h3>
          <p>
            When a merchant connects, Meta gives us the WhatsApp Business Account ID, the phone
            number ID, the business phone number and display name, and an access token. We store
            the token securely and use it only to send WhatsApp messages and manage message
            templates for that merchant&apos;s account. We never receive the merchant&apos;s Facebook
            password.
          </p>

          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">What we send to Meta</h3>
          <p>
            To deliver a WhatsApp message, we send Meta the shopper&apos;s WhatsApp phone number and
            the message content, which may include the shopper&apos;s first name, order number,
            product names, prices, and links to the merchant&apos;s store. Messages are sent from the
            merchant&apos;s own WhatsApp number, not from a ShopiReachBoost number.
          </p>

          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">What Meta sends back</h3>
          <p>
            Meta tells us whether each message was sent, delivered, read, or failed, and passes on
            replies that shoppers send to the merchant&apos;s WhatsApp number. We use this to show the
            merchant their message results and to stop messaging shoppers who opt out.
          </p>

          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">Who receives WhatsApp messages</h3>
          <p>
            Messages are sent only to shoppers who gave their WhatsApp number to the merchant&apos;s
            store and agreed to receive WhatsApp messages from it. A shopper can stop these messages
            at any time by replying STOP, by asking the merchant, or by blocking the merchant&apos;s
            number in WhatsApp.
          </p>

          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">How we use this data</h3>
          <p>
            We use data received from Meta only to provide the app&apos;s WhatsApp features to the
            merchant who connected it. We do not sell it, use it for advertising, or share it with
            anyone other than the service providers listed in section 4. Meta handles WhatsApp
            messages under its own{' '}
            <a
              href="https://www.facebook.com/privacy/policy/"
              className="text-brand hover:underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              Privacy Policy
            </a>{' '}
            and the{' '}
            <a
              href="https://www.whatsapp.com/legal/business-policy/"
              className="text-brand hover:underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              WhatsApp Business Policy
            </a>
            .
          </p>

          <h3 id="meta-data-deletion" className="scroll-mt-24 text-base font-semibold text-gray-800 mt-4 mb-1">Disconnecting and deleting Meta data</h3>
          <p>
            A merchant can disconnect WhatsApp at any time by removing ShopiReachBoost under
            Business integrations in their Facebook settings, or by emailing us at the address in
            section 11. When a merchant disconnects, uninstalls the app, or asks us by email, we
            delete their WhatsApp access token and account details within 30 days. Shopper data,
            including WhatsApp numbers and message records, follows the deletion rules in section 8.
          </p>
          <p>
            A merchant can disconnect Instagram at any time in the app, under Reels. Disconnecting
            there, or uninstalling the app, deletes the saved Instagram account details and access
            token at once. A merchant can also remove our app in their Meta Business settings, under
            Integrations, then Connected apps. That ends our access, and we delete the saved details
            the next time the app tries to use them. If a merchant asks us by email, we delete them
            within 30 days. Reels already copied to the merchant&apos;s Shopify Files stay there until
            the merchant deletes them.
          </p>
        </Section>

        <Section title="6. Instagram (Meta)">
          <p>
            A merchant can show Instagram reels in their store in two ways: by connecting their own
            Instagram Business or Creator account to ShopiReachBoost AI through Meta&apos;s login, or by
            pasting a reel link. This section applies only to merchants who do so, and to their
            shoppers.
          </p>

          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">What we receive from Instagram</h3>
          <p>
            When a merchant connects, Meta gives us the account ID and username of each Instagram
            account they share, and an access token. When the merchant opens the reel picker, we read
            the details of their posts: caption, video, thumbnail, link, and date. We never receive
            the merchant&apos;s Instagram or Facebook password.
          </p>

          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">What we store</h3>
          <p>
            We store the account ID, the username, and the access token, which is encrypted. The
            reels the merchant picks are copied into the merchant&apos;s own Shopify Files, and we save
            each picked reel&apos;s Instagram ID, caption, thumbnail, and link. We do not store the
            merchant&apos;s other posts.
          </p>

          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">How we use Instagram data</h3>
          <p>
            We use it only to show the merchant their own reels and to add the ones they pick to their
            store. We only read from Instagram. We never post, send messages, or change anything on
            the account. We do not sell this data, use it for advertising, or share it with anyone
            other than the service providers listed in section 4. To disconnect or delete it, see{' '}
            <a href="#meta-data-deletion" className="text-brand hover:underline">
              Disconnecting and deleting Meta data
            </a>
            .
          </p>

          <h3 className="text-base font-semibold text-gray-800 mt-4 mb-1">Pasted reel links</h3>
          <p>
            When a merchant pastes an Instagram reel link, we save the link and do not read anything
            from Instagram. When a shopper opens that reel in the store, it plays in Instagram&apos;s own
            player. The shopper&apos;s browser then connects to Instagram directly, so Instagram can
            receive details such as their IP address and may set cookies. Instagram handles this data
            under Meta&apos;s{' '}
            <a
              href="https://www.facebook.com/privacy/policy/"
              className="text-brand hover:underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              Privacy Policy
            </a>
            .
          </p>
        </Section>

        <Section title="7. Data Retention">
          <p>
            These records are deleted automatically, counted from the day they are created:
          </p>
          <ul>
            <li>
              <strong>90 days:</strong> storefront events, message attribution, scheduled message
              records, WhatsApp delivery records, and Play &amp; win game rounds.
            </li>
            <li>
              <strong>1 year:</strong> records of offers after an order.
            </li>
            <li>
              <strong>180 days:</strong> stock and price alert requests.
            </li>
            <li>
              <strong>60 days:</strong> records of orders on their way.
            </li>
            <li>
              <strong>14 days:</strong> WhatsApp messages waiting to be sent.
            </li>
            <li>
              <strong>3 days:</strong> COD orders waiting for an advance payment.
            </li>
            <li>
              <strong>1 day:</strong> one-time phone codes.
            </li>
          </ul>
          <p>
            All other shopper data (abandoned cart records, COD orders, saved delivery details, product
            reviews, purchase records used to mark verified buyers, push tokens, profiles, and click
            records) is retained until a deletion request is processed.
          </p>
          <p>
            Data that has been deleted can remain in our encrypted backups for up to 30 days.
          </p>
        </Section>

        <Section title="8. Data Deletion and Shopper Rights">
          <p>
            ShopiReachBoost AI processes shopper data on behalf of the merchant. Shoppers who wish
            to have their data deleted, or to receive a copy of their data, should contact the
            merchant (the Shopify store owner) directly. The merchant can submit a deletion request
            through Shopify's admin tools.
          </p>
          <p>
            When Shopify sends us a shopper deletion webhook, we process it as follows within 48
            hours:
          </p>
          <ul>
            <li>
              <strong>Deleted:</strong> abandoned cart records, browsing and cart events, push
              notification subscriptions, push click records, attribution events, shopper profile
              (including push token, email, phone, birthday, size, and order history), Signal records
              linked to the profile, saved delivery details, one-time phone codes, stock and price
              alerts, product reviews and purchase records, records of orders on their way, and WhatsApp
              message records.
            </li>
            <li>
              <strong>Anonymised (not deleted):</strong> scheduled notification records (merchant
              analytics are preserved; personal identifiers are removed) and COD orders (name,
              phone, email, and address are removed; the city, pincode, and order details are retained
              for merchant records).
            </li>
          </ul>
          <p>
            Deleting a review removes it from the store. To also have a review photo&apos;s file removed
            from Cloudinary, write to us at the email below.
          </p>
          <p>
            When a merchant uninstalls the app, Shopify sends a shop deletion webhook 48 hours
            later. At that point we delete all shopper data associated with that store, including
            profiles, orders, reviews, alerts, events, and subscriptions, and the store&apos;s
            configuration. We keep billing event records, our own staff activity log, and a record of
            the deletion request. None of these contain shopper PII. Reel videos stay in the
            merchant&apos;s own Shopify Files.
          </p>
          <p>
            Merchants who uninstall the app may contact us at the email below to request deletion
            of all data associated with their store.
          </p>
        </Section>

        <Section title="9. Children">
          <p>
            The app is not directed at children under 13. We do not knowingly collect personal data
            from children under 13.
          </p>
        </Section>

        <Section title="10. Changes to This Policy">
          <p>
            We may update this policy from time to time. Updated versions will be posted at this
            URL with a new effective date. Continued use of the app after an update constitutes
            acceptance of the updated policy.
          </p>
        </Section>

        <Section title="11. Contact">
          <p>
            ShopiReachBoost AI (operated by ShopiReachBoost)<br />
            253, Abhishek Arcade, Yogi Chowk, Punagam<br />
            Surat, Gujarat 395010, India<br />
            Udyam Registration No. UDYAM-GJ-22-0705742<br />
            <a href={PHONE_HREF} className="text-brand hover:underline">
              {PHONE_DISPLAY}
            </a>
            <br />
            <a
              href="mailto:niralinakum.vellirion@gmail.com"
              className="text-brand hover:underline"
            >
              niralinakum.vellirion@gmail.com
            </a>
          </p>
        </Section>
      </article>
    </LegalLayout>
  );
}

function Section({ title, children }) {
  return (
    <section className="mt-10">
      <h2 className="text-xl font-bold text-gray-900 mb-3">{title}</h2>
      <div className="text-gray-700 leading-relaxed space-y-3 text-sm sm:text-base [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5">{children}</div>
    </section>
  );
}
