'use client';

import { forwardRef } from 'react';
import { money } from '../components/money';
import { Glyph } from './parts';

/**
 * The seller's shop beside the setup steps: a product page that gains each part as it is switched on. Sample
 * product and people. parts: what is in the page; cards: what floats around it; ring: the COD button is the one
 * being talked about; low: (phone) show the lower half of the page.
 */
const PHOTO = '/guide/kurta.jpg';

/** One floating card. x, y: from the centre of the phone; px, py: the same on the phone layout. */
function Card({ id, cards, look, x, y, w, px, py, delay = 0, goes = false, children }) {
  return (
    <div className={`gd-fl ${look}${cards.has(id) ? ' is-on' : ''}${goes ? ' goes' : ''}`}
      style={{ '--x': `${x}px`, '--y': `${y}px`, '--px': `${px}px`, '--py': `${py}px`, '--d': `${delay}s`, width: w }}>
      <div>{children}</div>
    </div>
  );
}

const Slot = ({ id, parts, children }) => <div className={`gd-sl${parts.has(id) ? ' is-on' : ''}${id === 'cod' ? ' is-cod' : ''}`}><div>{children}</div></div>;

/** Four days from now, "Tue, 29 Dec", as the pincode box says it. */
const arrives = () => new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

/** The sample price in the store's money: about the same product everywhere. */
export const samplePrice = (big) => (big ? 1299 : 49);

const ShopPhone = forwardRef(function ShopPhone({ parts, cards, awake = true, low = false, ring = false, values, currency, big, message, joinPct }, ref) {
  const price = samplePrice(big);
  const cash = (n) => money(n, currency);
  const off = Math.min(Math.round((price * values.pct) / 100), values.max);
  const hasAdvance = values.adv && parts.has('cod') && values.advance !== null && values.advance < price;
  return (
    <div ref={ref} aria-hidden="true" className={`gd-shop${awake ? '' : ' is-asleep'}${low ? ' is-low' : ''}${hasAdvance ? ' has-adv' : ''}`}>
      <div className="gd-tilt">
        <div className="gd-ph"><div className="gd-scr">
          <header><span>Aarohi</span>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round"><path d="M5 8h14l1 12H4L5 8zM8.5 8V7a3.5 3.5 0 017 0v1" /></svg>
          </header>
          <div className="gd-photo" style={{ backgroundImage: `url(${PHOTO})` }} />
          <div className="gd-inf">
            <Slot id="stars" parts={parts}><p className="gd-strs"><b>★★★★★</b>128 reviews</p></Slot>
            <p className="gd-pt"><span>Indigo cotton kurta</span><span>{cash(price)}</span></p>
            <Slot id="size" parts={parts}><p className="gd-szl">Find my size</p></Slot>
            <Slot id="more" parts={parts}>
              <div className="gd-tiers"><span><b>1</b>{cash(price)}</span><span><b>Buy 2</b><em>Save {values.two}%</em></span><span><b>Buy 3</b><em>Save {values.three}%</em></span></div>
            </Slot>
            <div className="gd-b1">Add to cart</div>
            <Slot id="cod" parts={parts}>
              <div className={`gd-b2${ring ? ' is-hl' : ''}`}><span>Order with Cash on Delivery</span><small>{hasAdvance ? `${cash(values.advance)} now, ${cash(price - values.advance)} on delivery` : ''}</small></div>
            </Slot>
            <Slot id="pin" parts={parts}><p className="gd-pin"><Glyph name="truck" />Delivery to 395010 by {arrives()}</p></Slot>
          </div>
        </div></div>
        <Card id="edit" cards={cards} look="is-white gd-edit" x={-160} y={-20} px={-160} py={-30} w={320}>
          <p><span>Theme editor</span><b>Save</b></p>
          <p><span><img src="/logo.png" alt="" />ShopiReachBoost</span><s /></p>
        </Card>
        <Card id="flag" cards={cards} look="is-dark" x={26} y={-178} px={-72} py={-74} w={236} delay={-1} goes>
          <div className="gd-two"><span className="g-ic" style={{ '--c': '#DC2626' }}><Glyph name="shield" /></span><span><b>Order on hold</b><i>Refused 2 parcels before</i></span></div>
        </Card>
        <Card id="otp" cards={cards} look="is-white gd-otp" x={-286} y={-40} px={-162} py={42} w={236} delay={-2} goes>
          <div className="gd-pad"><b>Code from Aarohi</b><br />{'482915'.split('').map((n, i) => <i key={i}>{n}</i>)}</div>
        </Card>
        <Card id="note" cards={cards} look="is-white" x={-288} y={-224} px={-162} py={-74} w={236} delay={-3}>
          <div className="gd-two"><img src={PHOTO} alt="" /><span><b>Still in your cart</b><i>Your kurta is waiting</i></span></div>
        </Card>
        <Card id="join" cards={cards} look="is-white gd-join" x={34} y={-60} px={-66} py={32} w={228} delay={-1.5}>
          <div className="gd-pad"><span className="gd-big">{joinPct}% off your first order</span><u>Your email<b>Get it</b></u></div>
        </Card>
        <Card id="pay" cards={cards} look="is-white" x={62} y={-52} px={-38} py={20} w={200} delay={-4}>
          <div className="gd-pad"><span className="gd-big"><s>{cash(price)}</s>{cash(price - off)}</span><em>Pay online, save {cash(off)}</em></div>
        </Card>
        <Card id="chat" cards={cards} look="gd-chat" x={-290} y={-138} px={-162} py={-50} w={238} delay={-2.5}>
          <header><i>A</i>Aarohi<Glyph name="whatsapp" /></header>
          <p>{message === 'cart' ? 'Hi Priya, you left Indigo cotton kurta in your cart. Your items are saved.' : `Hi Priya, thank you for your order #1043. Your order total is ${cash(price)}. We are getting it ready.`}</p>
        </Card>
        <Card id="new" cards={cards} look="is-dark" x={36} y={-120} px={-60} py={-96} w={222} delay={-5}>
          <div className="gd-two"><span className="g-ic" style={{ '--c': '#E8590C' }}><Glyph name="cod" /></span><span><b>New COD order</b><i>#1043 · {cash(price)}</i></span></div>
        </Card>
      </div>
    </div>
  );
});
export default ShopPhone;
