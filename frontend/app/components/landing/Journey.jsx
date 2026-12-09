import SpinWheel from './SpinWheel';
import Icon from './icons';
import { Swatch, Card, ProductArt, TierBox, CartProgress } from './previews';
import PhoneFrame from './PhoneFrame';
import { CodScreen, LockScreen } from './screens';

// Five chapters of one shopper's visit. Each one shows a service at the moment it helps.
function Chapter({ n, kicker, title, text, points, children, flip = false, id }) {
  return (
    <section id={id} className="scroll-mt-20 border-b border-stone-200">
      <div className={`mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 sm:px-8 lg:gap-20 lg:py-28 ${flip ? 'lg:grid-cols-[1.15fr_1fr]' : 'lg:grid-cols-[1fr_1.15fr]'}`}>
        <div className={flip ? 'lg:order-2' : ''}>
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
        </div>
        <div className={flip ? 'lg:order-1' : ''}>{children}</div>
      </div>
    </section>
  );
}

const GAMES = ['Scratch card', 'Pick a gift box', 'Find the product', 'Tap the product'];

export default function Journey() {
  return (
    <div id="journey">
      {/* 01 Arrives: Play and win */}
      <Chapter
        id="chapter-1"
        n="01"
        kicker="The shopper arrives"
        title="Give a new visitor something to play for"
        text="A short game greets new visitors and gives a real discount code. They stay longer, and you get their email in return."
        points={['Five games to pick from', 'You choose the discount for each prize', 'Your product photos inside the game']}
      >
        <Swatch tone="marigold" className="px-6 py-10 sm:px-10">
          <SpinWheel />
          <div className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {GAMES.map((g) => (
              <div key={g} className="rounded-lg bg-white/70 px-3 py-2 text-center text-[12px] text-stone-800">
                {g}
              </div>
            ))}
          </div>
          <p className="mt-3 text-center text-[11px] text-stone-600">Try the wheel. This one is a demo, no real code is made.</p>
        </Swatch>
      </Chapter>

      {/* 02 Browses: Find my size + reviews */}
      <Chapter
        id="chapter-2"
        n="02"
        flip
        kicker="She browses"
        title="Answer “will it fit?” before she asks"
        text="The size finder asks for height and weight and gives the right size, with AI try-on pictures. Photo reviews from other buyers do the rest."
        points={['Size charts for lehenga, chaniya choli, kurti, dress and shirt', 'AI try-on pictures on your own products', 'Star ratings, photo reviews and a verified owner badge']}
      >
        <Swatch tone="leaf" className="p-6 sm:p-10">
          <div className="grid gap-4 sm:grid-cols-[1fr_0.9fr] sm:items-start">
            <Card className="p-5">
              <p className="text-[15px] font-medium text-stone-900">Find my size</p>
              <p className="mt-1 text-[12px] text-stone-500">Enter your height and weight</p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
                <div className="rounded-md border border-stone-200 px-3 py-2"><p className="text-[10px] text-stone-500">Height</p>5′ 4″</div>
                <div className="rounded-md border border-stone-200 px-3 py-2"><p className="text-[10px] text-stone-500">Weight</p>58 kg</div>
              </div>
              <div className="mt-4 flex items-center gap-4 rounded-lg bg-[#DDE7DF] p-4">
                <p className="font-display text-[56px] leading-none text-stone-900">M</p>
                <div className="text-[12px] leading-snug text-stone-700">
                  <p className="font-medium text-stone-900">Your size</p>
                  <p>Blouse fits your bust</p>
                  <p>Chaniya touches the floor at your height</p>
                </div>
              </div>
            </Card>
            <div className="space-y-3 sm:mt-10">
              <Card className="overflow-hidden">
                <ProductArt tone="rose" className="h-24" />
                <div className="p-3.5 text-[12px]">
                  <p className="text-[#C9822B]">★★★★★</p>
                  <p className="mt-1 text-stone-800">“Fit was perfect with the size it suggested. Mirror work is lovely.”</p>
                  <p className="mt-1.5 text-stone-500">Neha K. · Verified owner</p>
                </div>
              </Card>
              <Card className="flex items-center gap-3 p-3 text-[12px] text-stone-700">
                <span className="rounded-md bg-stone-900 px-2 py-1 text-[10px] text-white">AI</span>
                Try-on picture ready for size M
              </Card>
            </div>
          </div>
        </Swatch>
      </Chapter>

      {/* 03 Decides: Offers */}
      <Chapter
        id="chapter-3"
        n="03"
        kicker="She decides"
        title="Make the second item the easy choice"
        text="Quantity offers, buy X get Y free and bundles sit right on the product page, in your theme’s colours. In the cart, a progress bar shows how close the next saving is."
        points={['Buy more save more, buy 2 get 1 free, bundles', 'Cart progress bar with a small celebration when a step unlocks', 'Ready-made offer templates to start from']}
      >
        <Swatch tone="indigo" className="p-6 sm:p-10">
          <div className="grid gap-4 sm:grid-cols-[1.1fr_0.9fr]">
            <Card className="p-5">
              <p className="text-[13px] text-stone-500">Muslin cotton lehenga choli</p>
              <p className="mt-0.5 text-[15px] font-medium text-stone-900">Buy more, save more</p>
              <div className="mt-3">
                <TierBox picked={1} />
              </div>
              <div className="mt-4 rounded-md bg-brand py-2.5 text-center text-[13px] font-medium text-white">Add 2 to cart</div>
            </Card>
            <div className="space-y-4">
              <Card className="p-4">
                <p className="text-[12px] text-stone-500">Your cart</p>
                <div className="mt-2">
                  <CartProgress />
                </div>
              </Card>
              <Card className="p-4">
                <p className="inline-block rounded bg-[#F3E3C3] px-2 py-0.5 text-[11px] text-[#8C3B1F]">Offer</p>
                <p className="mt-2 text-[15px] font-medium text-stone-900">Buy 2 dupattas, get 1 free</p>
                <p className="mt-1 text-[12px] text-stone-600">The free one is added in the cart</p>
              </Card>
            </div>
          </div>
        </Swatch>
      </Chapter>

      {/* 04 Buys: COD + prepaid + sticky */}
      <Chapter
        id="chapter-4"
        n="04"
        flip
        kicker="She buys"
        title="Let her pay the way she trusts"
        text="A Cash on Delivery form opens right on the product page, with pincode and phone checks. A small prepaid discount nudges her to pay online, and the buy button stays on screen as she scrolls."
        points={['COD popup with pincode and phone checks', 'Prepaid offer to cut cash orders', 'Sticky add to cart on phones and computers']}
      >
        <Swatch tone="terracotta" className="flex justify-center px-6 py-10 sm:px-10">
          <PhoneFrame width={300}>
            <CodScreen />
          </PhoneFrame>
        </Swatch>
      </Chapter>

      {/* 05 Comes back: push, email, back in stock */}
      <Chapter
        id="chapter-5"
        n="05"
        kicker="She comes back"
        title="Bring her back without spamming her"
        text="Web push reaches visitors who never shared a phone number. Emails follow up abandoned carts. Back in stock and price drop alerts tell shoppers exactly what they were waiting for."
        points={['Quiet hours at night and a weekly limit per shopper', 'Message text written in your brand’s tone', 'Back in stock sign-up can take a WhatsApp number']}
      >
        <Swatch tone="rose" className="p-6 sm:p-10">
          <div className="grid gap-5 sm:grid-cols-[0.95fr_1.05fr] sm:items-center">
            <PhoneFrame width={250} mode="lock" className="mx-auto">
              <LockScreen />
            </PhoneFrame>
            <div className="space-y-4">
              <Card className="p-5">
                <p className="text-[11px] text-stone-500">From Rangrez Studio</p>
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
              <Card className="p-4 text-[12px]">
                <p className="font-medium text-stone-900">Sold out in M</p>
                <p className="mt-1 text-stone-600">Tell me when it’s back</p>
                <div className="mt-2 rounded-md border border-stone-200 px-3 py-2 text-stone-500">WhatsApp number</div>
              </Card>
            </div>
          </div>
        </Swatch>
      </Chapter>
    </div>
  );
}
