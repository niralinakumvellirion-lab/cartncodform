'use client';

import InlineStyle from '../../components/InlineStyle';
import React, { useState } from 'react';
import { priceLabel } from './Plans';
import PrepaidTour from './PrepaidTour';
import { useMoney } from '../components/money';
import { Button, Icon, Note, Page, Section, Side } from '../look';
import { CodStyle, TITLE } from './CodParts';

/*
 * A store on the old Free plan (phase 161): what the Prepaid offer does, a locked preview of it and the way to unlock
 * it. The animated tour (PrepaidTour.jsx) opens first. Phase 191: a tab of the Cash on delivery page.
 */
const SAMPLE = { price: 999, save: 49.95 };

const BENEFITS = [
  { title: 'Fewer refused parcels', text: 'Customers who pay first rarely refuse the delivery.' },
  { title: 'Get paid sooner', text: 'Money arrives through Shopify, not later from the courier.' },
  { title: 'You set the rules', text: 'Choose a percentage or a fixed amount off, a maximum and a minimum order.' },
];

const STEPS = [
  { title: 'Customer opens your COD form', text: 'From the COD button on your product page.' },
  { title: 'They see the saving', text: '"Pay online and save" with the exact amount, just above Place order.' },
  { title: 'They pay at checkout', text: 'A one-time code is already applied to their order.' },
];

/** The Prepaid offer on the old Free plan: what it does, a locked preview of it, and the way to unlock it. */
export default function PrepaidLocked({ data, frame = {} }) {
  const inr = useMoney(); // the store's currency
  // The animated tour opens first; "See what is included" re-opens it on the plan step.
  const [tour, setTour] = useState({ open: true, start: 0 });
  const plan = data.upgradePlan || null;
  const planName = plan ? plan.name : 'All-in-one';

  function upgrade() {
    if (data.upgradeUrl) window.open(data.upgradeUrl, '_top');
  }

  return (
    <Page
      title={TITLE}
      {...frame}
      note={(
        <div role="status">
          <Note icon="lock" action={<Button kind="l" small onClick={() => setTour({ open: true, start: 6 })}>See what is included</Button>}>
            <b>Included in the {planName} plan.</b> You are on the {data.planName} plan.
          </Note>
        </div>
      )}
      side={(
        <Side>
          <div className="lo-win cf-win pl-win" role="img" aria-label="Locked preview">
            <div className="pl-of">
              <div><b>Pay online and save</b><i>Save {inr(SAMPLE.save)}</i></div>
              <small>Pay now by UPI, card or wallet.</small>
              <div className="pl-pay">Pay online · {inr(Math.round((SAMPLE.price - SAMPLE.save) * 100) / 100)}<s>{inr(SAMPLE.price)}</s></div>
            </div>
            <p><Icon name="lock" />Unlocks on {planName}{plan ? ` (${priceLabel(plan.price)}/month)` : ''}</p>
          </div>
        </Side>
      )}
    >
      <CodStyle />
      <InlineStyle css={CSS} />
      <Section title="Turn COD orders into prepaid orders">
        <ul className="pl-l">
          {BENEFITS.map((b) => <li key={b.title}><Icon d="M6 12.500l4 4 8-9" /><span><b>{b.title}</b>{b.text}</span></li>)}
        </ul>
        <div className="pl-go"><Button onClick={upgrade}>Switch to {planName}</Button><span className="lo-q">Billed by Shopify · Cancel anytime</span></div>
      </Section>
      <Section title="How it works">
        <ol className="pl-l">
          {STEPS.map((x, i) => <li key={x.title}><i>{i + 1}</i><span><b>{x.title}</b>{x.text}</span></li>)}
        </ol>
      </Section>

      {tour.open ? (
        <PrepaidTour
          key={tour.start}
          plan={plan}
          startAt={tour.start}
          onUpgrade={upgrade}
          onClose={() => setTour({ open: false, start: 0 })}
        />
      ) : null}
    </Page>
  );
}

const CSS = `
.pl-l{display:grid;gap:14px}.pl-l li{display:flex;gap:12px;color:#57534E}.pl-l b{display:block;font-weight:600;color:#0B0B12}.pl-l .lo-ic{margin-top:1px;color:#16A34A}
.pl-l i{flex:none;width:22px;height:22px;border-radius:50%;background:#F1F0ED;font-style:normal;font-size:13px;line-height:22px;font-weight:600;text-align:center;color:#0B0B12}
.pl-go{display:flex;align-items:center;flex-wrap:wrap;gap:10px 16px;margin-top:20px}
.pl-win{margin:auto;padding:16px}.pl-of{padding:14px;border:1px solid color-mix(in srgb,var(--ac) 28%,#fff);border-radius:12px}
.pl-of>div:first-of-type{display:flex;align-items:center;justify-content:space-between;gap:8px}.pl-of b{font-weight:600}.pl-of i{padding:0 8px;border-radius:7px;background:#E3F5E9;color:#15703A;font-style:normal;font-size:12px;line-height:20px;font-weight:600}
.pl-of small{display:block;margin:2px 0 12px;font-size:12.5px;color:#6B6560}.pl-pay{display:flex;align-items:center;justify-content:center;gap:7px;height:42px;border-radius:10px;background:var(--ac);color:#fff;font-weight:600}.pl-pay s{opacity:.7;font-weight:400}
.pl-win p{display:flex;align-items:center;gap:10px;margin-top:14px;font-weight:550;color:#57534E}
`;
