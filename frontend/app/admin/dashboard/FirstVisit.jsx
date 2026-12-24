'use client';

import { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import useEmbedSetup from '../components/useEmbedSetup';
import OnOffSwitch from '../components/OnOffSwitch';
import { Head, Icon, IconBox } from './homeParts';

const STARTERS = [
  { key: 'cart', icon: 'cart', name: 'Cart reminders', text: 'Reminds shoppers who added a product but did not buy.' },
  { key: 'cod', icon: 'cod', name: 'Cash on delivery form', text: 'Shoppers order in one short form, and pay when it arrives.' },
  { key: 'popup', icon: 'tag', name: 'Welcome popup', text: 'Invites new visitors to hear from you, so you can message them later.' },
];

/** Each switch saves through its own feature's route, so the feature's page always agrees. */
async function saveStarter(shop, key, on) {
  const s = encodeURIComponent(shop);
  if (key === 'cart') {
    // The rows are saved whole: keep the send time the store already has.
    const { rows: now } = await apiGet(`/api/automation/${s}/events`);
    const rows = now.filter((r) => r.key === 'cart_abandon' || r.key === 'checkout_abandon')
      .map(({ key: k, when, minutes }) => ({ key: k, on, when, minutes }));
    return apiSend(`/api/automation/${s}/events`, 'PUT', on ? { enabled: true, rows } : { rows });
  }
  if (key === 'cod') return apiSend(`/api/cod/${s}/switch`, 'PUT', { on });
  return apiSend(`/api/profiles/${s}/popup`, 'PATCH', { enabled: on });
}

const SUBTITLE = [
  'Everything is ready. Your store now brings shoppers back by itself.',
  'One small step, then your store starts bringing shoppers back by itself.',
  'Two small steps, then your store starts bringing shoppers back by itself.',
];

function Step({ n, state, title, children }) {
  return (
    <li className={state === 'now' ? 'is-now' : undefined} aria-current={state === 'now' ? 'step' : undefined}>
      <span className={`dh-circ is-${state}`}>{state === 'done' ? <Icon name="check" color="#fff" size={15} /> : n}</span>
      {state === 'done'
        ? <span className="dh-sub" style={{ lineHeight: '24px' }}>{title}<span style={{ position: 'absolute', clip: 'rect(0 0 0 0)' }}> (done)</span></span>
        : <div style={{ flex: 1, minWidth: 0 }}><h3>{title}</h3>{children}</div>}
    </li>
  );
}

/**
 * The Dashboard until the setup steps are done: what to do, what shoppers get, first features.
 * onDone: every step is done and saved, so the normal Dashboard can open.
 */
export default function FirstVisit({ shop, starters, link, results, onDone }) {
  const embed = useEmbedSetup(shop);
  const [on, setOn] = useState({ cart: starters.cart, popup: starters.popup, cod: starters.cod.on });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(0);

  const flip = (key, next) => {
    setOn((o) => ({ ...o, [key]: next }));
    setError('');
    setSaving((n) => n + 1);
    saveStarter(shop, key, next).catch(() => {
      setOn((o) => ({ ...o, [key]: !next }));
      setError('Could not save. Please try again.');
    }).finally(() => setSaving((n) => n - 1));
  };

  const themeDone = embed.done === true;
  const featureDone = on.cart || on.popup || on.cod;
  const left = (themeDone ? 0 : 1) + (featureDone ? 0 : 1);
  const ready = left === 0 && saving === 0;

  useEffect(() => { if (ready) onDone(); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <img src="/logo.png" alt="" width="48" height="48" style={{ borderRadius: 12, display: 'block' }} />
        <div>
          <h1>Welcome to ShopiReachBoost</h1>
          <p className="dh-sub" style={{ marginTop: 2, fontSize: 14 }}>{SUBTITLE[left]}</p>
        </div>
      </div>

      <div className="dh-row" style={{ alignItems: 'stretch' }}>
        <section className="dh-card dh-main" aria-label="Set up your store" style={{ gap: 0 }}>
          <div style={{ padding: '18px 20px 16px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '6px 16px', alignItems: 'baseline' }}>
              <h2>Set up your store</h2><span className="dh-sub">{3 - left} of 3 done</span>
            </div>
            <div role="progressbar" aria-valuenow={3 - left} aria-valuemin={0} aria-valuemax={3} aria-label="Setup progress" style={{ marginTop: 12, height: 6, borderRadius: 3, background: '#E8E8E8' }}>
              <div style={{ width: `${((3 - left) / 3) * 100}%`, height: 6, borderRadius: 3, background: '#29845A', transition: 'width .3s' }} />
            </div>
          </div>
          <ol className="dh-steps" style={{ padding: '0 8px 8px' }}>
            <Step n={1} state="done" title="Install the app" />
            <Step n={2} state={themeDone ? 'done' : 'now'} title="Switch the app on in your theme">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px 24px', justifyContent: 'space-between' }}>
                <div style={{ flex: '1 1 230px', minWidth: 0 }}>
                  <p style={{ margin: '4px 0 14px', color: '#4A4A4A' }}>We open your theme with the switch already on. You only press <b>Save</b>, then come back here.</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button type="button" className="dh-btn is-pri" onClick={embed.openEditor}>Open my theme</button>
                    <button type="button" className="dh-btn" onClick={embed.markDone} disabled={embed.saving}>{embed.saving ? 'Saving…' : 'I pressed Save'}</button>
                  </div>
                  {embed.error ? <p role="alert" style={{ marginTop: 8, color: '#8E1F0B' }}>{embed.error}</p> : null}
                </div>
                <div aria-hidden="true" style={{ alignSelf: 'flex-start', flex: '0 1 220px', minWidth: 200, background: '#fff', borderRadius: 10, boxShadow: '0 0 0 1px #DEDEDE', overflow: 'hidden', fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderBottom: '1px solid #EBEBEB' }}>
                    <span className="dh-sub">Theme editor</span><span style={{ background: '#303030', color: '#fff', fontWeight: 600, borderRadius: 6, padding: '2px 10px' }}>Save</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 12 }}>
                    <b>ShopiReachBoost</b>
                    <span style={{ width: 32, height: 18, borderRadius: 9, background: '#29845A', position: 'relative' }}><span style={{ position: 'absolute', top: 2, right: 2, width: 14, height: 14, borderRadius: '50%', background: '#fff' }} /></span>
                  </div>
                </div>
              </div>
            </Step>
            <Step n={3} state={featureDone ? 'done' : themeDone ? 'now' : 'next'} title={featureDone ? 'Your first features are on. You can change them below.' : 'Turn on your first feature'}>
              <span className="dh-sub">Pick any one from the list below.</span>
            </Step>
          </ol>
        </section>

        <section className="dh-gets" aria-label="What your shoppers will get" style={{ flex: '1 1 310px', minWidth: 0 }}>
          <div><h2>What your shoppers will get</h2><p style={{ marginTop: 2, color: '#4A5A52' }}>When someone leaves without buying, we remind them.</p></div>
          <ul style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <li><IconBox name="bell" /><div style={{ minWidth: 0 }}><span className="dh-sub" style={{ fontSize: 12 }}>Notification on their phone</span><b>Still in your cart</b><span className="dh-sub">Your lehenga choli is waiting for you.</span><span style={{ display: 'block', marginTop: 4, fontWeight: 600, color: '#005BD3' }}>Complete my order</span></div></li>
            <li><IconBox name="mail" /><div style={{ minWidth: 0 }}><span className="dh-sub" style={{ fontSize: 12 }}>Email</span><b>It’s back in your size</b><span className="dh-sub">The product you asked about is here again.</span><span style={{ display: 'block', marginTop: 4, fontWeight: 600, color: '#005BD3' }}>Shop now</span></div></li>
          </ul>
        </section>
      </div>

      <section className="dh-card" aria-label="Best features to start with">
        <Head title="Best features to start with" sub="Use the switch to turn one on or off, any time.">{link('/admin/features', 'All features')}</Head>
        {error ? <p role="alert" style={{ padding: '0 16px 12px', color: '#8E1F0B' }}>{error}</p> : null}
        <ul>
          {STARTERS.map((f) => (
            <li className="dh-feat" key={f.key}>
              <IconBox name={f.icon} />
              <div style={{ flex: 1, minWidth: 0 }}><b>{f.name}</b><span className="dh-sub">{f.text}</span></div>
              {/* The COD form needs its button on the product page first: its own page walks through that. */}
              {f.key === 'cod' && !starters.cod.seen
                ? link('/admin/cod', 'Set up', 'Set up the cash on delivery form')
                : <OnOffSwitch checked={on[f.key]} onChange={(v) => flip(f.key, v)} label={f.name} />}
            </li>
          ))}
        </ul>
      </section>

      <section className="dh-card" aria-label="Results">
        <Head title="Your results will show here" sub="They start at zero. When a message brings its first order, you will see it here." />
        <div style={{ display: 'flex', flexWrap: 'wrap', paddingBottom: 8 }}>{results}</div>
      </section>
      <p className="dh-sub" style={{ textAlign: 'center' }}>Need help? Write to <a href="mailto:support@shopireachboost.com">support@shopireachboost.com</a></p>
    </>
  );
}
