import WaveStream from './WaveStream';
import { GAMES } from './gameScreens';
import SizePlayground from './SizePlayground';
import ShopperInsights from './ShopperInsights';
import Icon from './icons';
import { Swatch, Card, ProductArt } from './previews';
import PhoneFrame from './PhoneFrame';
import WhatsAppChat from './WhatsAppChat';
import { OfferScreen, CodScreen, LockScreen } from './screens';

// The features in order of how much they help a small Indian D2C store (owner's priority, 2026-12-15):
// COD first, then winning back lost carts, bigger orders, knowing each shopper, fewer returns, first visits.
// Headlines talk to the seller ("you", "your shoppers"), never "she": the reader is the seller, and not every
// store sells to women.
// WaveStream's phones link to these ids. Pictures with a phone and cards stack them at lg (1024–1279 px),
// where the picture column is too narrow to put readable cards beside the phone.
export const CHAPTER_IDS = ['cod', 'comes-back', 'offers', 'shoppers', 'size-finder', 'first-visits'];

function ChapterText({ n, kicker, title, text, points }) {
  return (
    <>
      <p className="flex items-baseline gap-3 text-sm text-stone-500">
        <span className="font-display text-[28px] leading-none text-stone-300">{n}</span>
        {kicker}
      </p>
      <h2 className="mt-4 font-display text-[38px] leading-[1.05] text-stone-900 sm:text-[48px]">{title}</h2>
      <p className="mt-5 max-w-md text-[17px] leading-relaxed text-stone-600">{text}</p>
      <ul className="mt-7 space-y-2.5">
        {points.map((p) => (
          <li key={p} className="flex items-start gap-2.5 text-[15px] text-stone-800">
            <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            {p}
          </li>
        ))}
      </ul>
    </>
  );
}

// `stack`: the text on top, then the picture across the full width (the games strip).
function Chapter({ n, kicker, title, text, points, children, flip = false, wide = false, stack = false, id }) {
  const words = { n, kicker, title, text, points };
  if (stack) {
    return (
      <section id={id} className="scroll-mt-20 border-b border-stone-200 py-20 lg:py-28">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <ChapterText {...words} />
        </div>
        <div className="mt-12">{children}</div>
      </section>
    );
  }
  return (
    <section id={id} className="scroll-mt-20 border-b border-stone-200">
      <div className={`mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 sm:px-8 lg:gap-20 lg:py-28 ${wide ? (flip ? 'lg:grid-cols-[1.5fr_0.8fr] lg:gap-14' : 'lg:grid-cols-[0.8fr_1.5fr] lg:gap-14') : flip ? 'lg:grid-cols-[1.15fr_1fr]' : 'lg:grid-cols-[1fr_1.15fr]'}`}>
        <div className={flip ? 'lg:order-2' : ''}>
          <ChapterText {...words} />
        </div>
        <div className={flip ? 'lg:order-1' : ''}>{children}</div>
      </div>
    </section>
  );
}

export default function Journey() {
  return (
    <div id="journey">
      {/* 01 Cash on Delivery: COD form + WhatsApp order confirmation + prepaid + sticky */}
      <Chapter
        id="cod"
        n="01"
        kicker="Cash on Delivery"
        title="Take COD orders right on the product page"
        text="Your shoppers order Cash on Delivery from a short form that opens over the product page: name, phone, address and pincode. It takes only real mobile numbers and pincodes on India Post’s list, and fills in the city from the pincode. A small prepaid discount nudges them to pay online, and the buy button stays on screen as they scroll. Shoppers who ticked the WhatsApp box get the order confirmation on WhatsApp."
        points={['COD form in a popup, without leaving the product page', 'Pincode and phone checks, with the city filled in', 'Order confirmation on WhatsApp, from your own number', 'Prepaid offer to cut cash orders', 'Sticky add to cart on phones and computers']}
      >
        <Swatch tone="terracotta" className="p-6 sm:p-8">
          <div className="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-center lg:grid-cols-1 xl:grid-cols-[auto_1fr]">
            <PhoneFrame width={240} className="mx-auto">
              <CodScreen />
            </PhoneFrame>
            <WhatsAppChat kind="order_confirmation" />
          </div>
        </Swatch>
      </Chapter>

      {/* 02 Cart reminders and alerts: WhatsApp, push, email, back in stock, price drop */}
      <Chapter
        id="comes-back"
        n="02"
        flip
        kicker="Cart reminders and alerts"
        title="Win back carts on WhatsApp, push and email"
        text="Shoppers who ticked the WhatsApp box get their cart reminder on WhatsApp. Web push reaches visitors who never shared a phone number, and emails follow up the rest. Back in stock and price drop alerts tell shoppers exactly what they were waiting for."
        points={['WhatsApp cart reminder 5 minutes after checkout, from your own number', 'Quiet hours at night and a weekly limit per shopper', 'Message text written in your brand’s tone', 'Back in stock sign-up can take a WhatsApp number']}
      >
        <Swatch tone="rose" className="p-6 sm:p-10">
          <div className="grid gap-5 sm:grid-cols-[0.95fr_1.05fr] sm:items-center lg:grid-cols-1 xl:grid-cols-[0.95fr_1.05fr]">
            <PhoneFrame width={250} mode="lock" className="mx-auto">
              <LockScreen />
            </PhoneFrame>
            <div className="space-y-4">
              <Card className="p-5">
                <p className="text-[11px] text-stone-500">From My store</p>
                <p className="mt-1 text-[15px] font-medium text-stone-900">You left something in your cart</p>
                <div className="mt-3 flex gap-3">
                  <ProductArt tone="marigold" className="h-14 w-14 shrink-0 rounded-md" />
                  <div className="text-[12px] text-stone-700">
                    <p>Muslin cotton lehenga choli</p>
                    <p className="text-stone-900">₹2,499</p>
                  </div>
                </div>
                <div className="mt-3 w-fit rounded-md bg-stone-900 px-4 py-2 text-[12px] text-white">Return to cart</div>
              </Card>
              <WhatsAppChat kind="abandoned_cart" />
              <Card className="p-4 text-[12px]">
                <p className="font-medium text-stone-900">Sold out in M</p>
                <p className="mt-1 text-stone-600">Tell me when it’s back</p>
                <div className="mt-2 rounded-md border border-stone-200 px-3 py-2 text-stone-500">WhatsApp number</div>
              </Card>
            </div>
          </div>
        </Swatch>
      </Chapter>

      {/* 03 Bigger orders: quantity offers, bundles, cart progress */}
      <Chapter
        id="offers"
        n="03"
        kicker="Bigger orders"
        title="Get bigger orders from the same visitors"
        text="Quantity offers, buy X get Y free and bundles sit right on your product page, in your theme’s colours. In the cart, a progress bar shows shoppers how close the next saving is."
        points={['Buy more save more, buy 2 get 1 free, bundles', 'Cart progress bar with a small celebration when a step unlocks', 'Ready-made offer templates to start from']}
      >
        <Swatch tone="indigo" className="flex justify-center px-6 py-10 sm:px-10">
          <PhoneFrame width={300}>
            <OfferScreen />
          </PhoneFrame>
        </Swatch>
      </Chapter>

      {/* 04 Know every shopper: timeline + Insights (seller side) */}
      <ShopperInsights n="04" />

      {/* 05 Fewer returns: size finder + reviews */}
      <Chapter
        id="size-finder"
        n="05"
        wide
        kicker="Fewer returns"
        title="Cut wrong-size returns before they start"
        text="Your size finder asks shoppers for their height and weight and gives the right size, with AI try-on pictures. Photo reviews from other buyers do the rest."
        points={['Size charts for lehenga, chaniya choli, kurti, dress and shirt', 'AI try-on pictures on your own products', 'Star ratings, photo reviews and a verified owner badge']}
      >
        <Swatch tone="leaf" className="p-5 sm:p-8">
          <SizePlayground />
        </Swatch>
      </Chapter>

      {/* 06 First visits: play and win */}
      <Chapter
        id="first-visits"
        n="06"
        stack
        kicker="First visits"
        title="Turn new visitors into email sign-ups"
        text="A short game greets new visitors and gives them a real discount code. They stay longer, and you get their email in return."
        points={['Seven games: three of luck, four of skill', 'You choose the discount for each prize', 'Your product photo inside the game']}
      >
        {/* All seven games at once, moving like the hero's phones, so visitors see there are games to play. */}
        <WaveStream steps={GAMES} label="The seven Play and win games" />
      </Chapter>
    </div>
  );
}
