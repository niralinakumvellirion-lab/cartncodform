'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiGet } from '../../../lib/api';
import { Seg } from '../look';
import InlineStyle from '../../components/InlineStyle';
import { displayFont, landingFont } from '../../components/landing/font';
import SetupGuideCard from '../components/SetupGuideCard';
import { getDateRange } from '../components/DateRangeFilter';
import { money } from '../components/money';
import { monthKey } from './MoneyCard';
import { getUpcomingFestivals } from './festivals';
import { ChannelDrawer } from './ChannelCards';
import FestivalEditor from './FestivalEditor';
import Guide from '../guide/Guide';
import { getGuide } from '../guide/guideApi';
import { Hero, NextGoals, Setup } from '../guide/HomeTop';
import { startTour } from '../guide/Tour';
import ResultsChart from './ResultsChart';
import { Head, HOME_CSS, HomeSkeleton, Icon, IconBox } from './homeParts';

const METRICS = [
  { key: 'sales', name: 'Sales from our messages' },
  { key: 'orders', name: 'Orders' },
  { key: 'sent', name: 'Messages sent' },
  { key: 'subscribers', name: 'New subscribers' },
];

// One plain name per message type (backend: services/moneySummary.js FEATURES).
const MESSAGE = {
  cart: ['cart', 'Cart reminder'], back_in_stock: ['bell', 'Back in stock alert'], price_drop: ['tag', 'Price drop alert'],
  browse: ['eye', 'Browsing reminder'], cod_to_prepaid: ['cod', 'Pay online offer'], winback: ['user', 'Follow-up message'],
  offers: ['tag', 'Offer after an order'], birthday: ['mail', 'Birthday offer'], campaigns: ['mail', 'Message you sent'], other: ['mail', 'Other message'],
};
const messageOf = (key) => MESSAGE[key] || MESSAGE.other;

const shoppers = (n) => `${n} ${n === 1 ? 'shopper' : 'shoppers'}`;
const SIGNAL_JOB = {
  cart_abandon: ['cart', (n) => `${shoppers(n)} left items in their cart`],
  checkout_abandon: ['cart', (n) => `${shoppers(n)} stopped at checkout`],
  high_intent: ['eye', (n) => `${shoppers(n)} keep${n === 1 ? 's' : ''} looking at a product`],
  lapsing: ['user', (n) => `${shoppers(n)} stopped visiting your store`],
};

const DAY = 24 * 60 * 60 * 1000;

/** Up to three jobs, most urgent first. Only things the seller can act on now. */
export function jobsFor({ reminder, planned, whatsappWaiting, signals, now = new Date() }) {
  const jobs = [];
  // Phase 191: a WhatsApp message planned in the Queue for today. The seller sends it, so it has to be seen on its day.
  const own = (planned || []).find((q) => q.channel === 'whatsapp' && q.status === 'approved' && new Date(q.scheduledAt).toDateString() === now.toDateString());
  if (own) jobs.push({ icon: 'chat', title: 'Send your WhatsApp message today', text: String(own.body || ''), action: 'Open Queue', to: '/admin/queue' });
  if (reminder && reminder.festival && reminder.state !== 'ready') {
    const { name, daysAway } = reminder.festival;
    const when = daysAway <= 0 ? 'It is today.' : daysAway === 1 ? 'It is tomorrow.' : `It is in ${daysAway} days.`;
    jobs.push(reminder.state === 'photo_missing' && reminder.template
      ? { icon: 'img', title: `Your ${name} email needs a photo`, text: when, action: 'Add photo', to: `/admin/email-templates?template=${encodeURIComponent(reminder.template.id)}&focus=photo` }
      : { icon: 'mail', title: `Make your ${name} email`, text: when, action: 'Make email', to: '/admin/email-templates' });
  }
  if (whatsappWaiting > 0) {
    jobs.push({ icon: 'chat', title: `${shoppers(whatsappWaiting)} said yes to WhatsApp`, text: 'You check the message and press send.', action: 'Open messages', open: 'whatsapp' });
  }
  for (const type of Object.keys(SIGNAL_JOB)) {
    const s = (signals || []).find((x) => x.type === type);
    if (!s || !s.count) continue;
    const [icon, title] = SIGNAL_JOB[type];
    const from = encodeURIComponent(new Date(now.getTime() - 60 * DAY).toISOString());
    jobs.push({ icon, title: title(s.count), text: 'See who they are and what they want.', action: 'See shoppers', to: `/admin/customers?signal=${type}&from=${from}&to=${encodeURIComponent(now.toISOString())}` });
  }
  return jobs.slice(0, 3);
}

/** "Today, 11:20 am" / "Yesterday" / "21 Dec". */
export function whenText(ts, now = new Date()) {
  const d = new Date(ts);
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((start(now) - start(d)) / DAY);
  if (ago === 0) return `Today, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
  if (ago === 1) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** Short axis numbers in the store's currency: 60K. */
function compact(n, currency) {
  const code = /^[A-Z]{3}$/.test(String(currency || '')) ? currency : 'INR';
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1, ...(currency === null ? null : { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }) }).format(n);
}
const count = (n) => (Number(n) || 0).toLocaleString('en-IN');
/** 312 of 918 -> "34%"; a few of very many -> "<1%", never a wrong 0% or 100%. */
export const share = (n, of) => (n > 0 && n / of < 0.01 ? '<1%' : `${n < of ? Math.min(99, Math.round((n / of) * 100)) : 100}%`);

function Change({ pct }) {
  if (pct === null || pct === undefined || pct === 0) return null;
  return <span className={pct > 0 ? 'dh-up' : 'dh-down'}><span aria-hidden="true">{pct > 0 ? '↑' : '↓'}</span><span style={{ position: 'absolute', clip: 'rect(0 0 0 0)' }}>{pct > 0 ? 'up' : 'down'}</span> {Math.abs(pct)}%</span>;
}

/** The empty chart of a store without results: only its shape. */
const BARS = [34, 46, 40, 58, 52, 66, 61, 74, 70, 86, 80, 94];

/**
 * /admin/dashboard (phase 157): what the app earned this month, in plain words. A new store first gets the setup
 * guide over the whole page (phase 180, ../guide/Guide.jsx), then this page with its setup on it; the tables come
 * with the first message or sale. Channel lists, ads and custom dates are on "More details" (DashboardScreen.jsx).
 * All numbers: GET /api/dashboard/:shop/home; the setup: GET /api/onboarding/:shop/guide.
 */
export default function DashboardHome({ shop }) {
  const router = useRouter();
  const [which, setWhich] = useState('this');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [metric, setMetric] = useState('sales');
  const [reminder, setReminder] = useState(null);
  const [festivals, setFestivals] = useState([]);
  const [planned, setPlanned] = useState([]); // the Queue
  const [festival, setFestival] = useState(null); // its message popup is open
  const [whatsapp, setWhatsapp] = useState(null); // the WhatsApp list is open: its dates
  const [guide, setGuide] = useState(undefined); // the setup guide's state; null: could not be loaded
  const [guideOpen, setGuideOpen] = useState(''); // opened from this page: 'add' or one goal's id
  const [guideLeft, setGuideLeft] = useState(false); // the first setup was finished or skipped just now
  const [onEmail, setOnEmail] = useState(false); // the popup starts on Email (link with &channel=email)

  // Links: ?festival=<name> opens that festival's message, ?open=whatsapp the WhatsApp list. Once each.
  const linked = useRef(false);
  useEffect(() => {
    if (linked.current || new URLSearchParams(window.location.search).get('open') !== 'whatsapp') return;
    linked.current = true;
    setWhatsapp(getDateRange('7d'));
  }, []);
  const openLinkedFestival = (all) => {
    const p = new URLSearchParams(window.location.search);
    const f = !linked.current && all.find((x) => x.name === p.get('festival'));
    if (!f) return;
    linked.current = true;
    setOnEmail(p.get('channel') === 'email');
    setFestival(f);
  };

  useEffect(() => {
    if (!shop) return undefined;
    let live = true;
    setLoading(true);
    setFailed(false);
    apiGet(`/api/dashboard/${encodeURIComponent(shop)}/home?month=${monthKey(which === 'last' ? -1 : 0)}`)
      .then((d) => { if (live) setData(d); })
      .catch(() => { if (live) setFailed(true); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [shop, which, retry]);

  const latest = useRef(guide);
  latest.current = guide;

  // Without the guide the page still shows every number.
  const loadGuide = () => getGuide(shop)
    .then((g) => setGuide((old) => (g && Array.isArray(g.goals) ? g : old || null)))
    .catch(() => setGuide((old) => old || null));
  useEffect(() => { if (shop) loadGuide(); }, [shop]); // eslint-disable-line react-hooks/exhaustive-deps

  // Extras: the page is complete without them, so a failure only leaves its row out.
  useEffect(() => {
    if (!shop) return undefined;
    let live = true;
    apiGet('/api/email-templates/festival-reminder').then((d) => { if (live) setReminder((d && d.reminder) || null); }).catch(() => {});
    Promise.all([
      apiGet('/api/push/festivals'),
      apiGet(`/api/queue/${encodeURIComponent(shop)}/festival`).catch(() => null),
    ]).then(([all, queue]) => {
      if (live) setPlanned((queue && queue.items) || []);
      if (!live || !Array.isArray(all)) return;
      openLinkedFestival(all);
      const queued = new Set(((queue && queue.items) || []).filter((q) => q.status === 'draft' || q.status === 'approved').map((q) => q.festival));
      setFestivals(getUpcomingFestivals(all.filter((f) => !queued.has(f.name)), 3));
    }).catch(() => {});
    return () => { live = false; };
  }, [shop]);

  const href = (path) => {
    const host = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('host') : null;
    return `${path}${path.includes('?') ? '&' : '?'}shop=${encodeURIComponent(shop)}${host ? `&host=${encodeURIComponent(host)}` : ''}`;
  };
  const go = (path) => router.push(href(path));
  const link = (path, text, label) => (
    <a className="dh-link" href={href(path)} aria-label={label} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(path); }}>{text}</a>
  );

  const frame = (children) => (
    <div className={`dh ${landingFont.className} ${displayFont.variable}`}><InlineStyle css={HOME_CSS} /><div className="dh-in">{children}</div></div>
  );

  if (!data || guide === undefined) {
    return frame(
      <>
        <h1>Dashboard</h1>
        {failed && !loading ? (
          <section className="dh-card" role="alert" style={{ padding: 22 }}>
            <h2>We could not load your numbers</h2>
            <p className="dh-sub" style={{ margin: '4px 0 14px' }}>Your store is fine. Please check your internet and try again.</p>
            <button type="button" className="dh-btn is-pri" onClick={() => setRetry((n) => n + 1)}>Try again</button>
          </section>
        ) : <HomeSkeleton />}
      </>
    );
  }

  const cur = data.currency;
  const show = (key, n) => (key === 'sales' ? money(n, cur) : count(n));
  const kpi = (m) => (
    <>
      <span>{m.name}</span>
      <span className="n"><span>{show(m.key, data.metrics[m.key].total)}</span><Change pct={data.metrics[m.key].changePct} /></span>
    </>
  );

  const popups = (
    <>
      {festival ? (
        <FestivalEditor key={festival.name} shop={shop} festival={festival} initialChannel={onEmail ? 'email' : 'push'}
          onClose={() => { setFestival(null); setOnEmail(false); }}
          onQueued={(name) => setFestivals((all) => all.filter((f) => f.name !== name))} navigate={go} />
      ) : null}
      {whatsapp ? (
        <ChannelDrawer shop={shop} channel="whatsapp" initialStatus="pending" from={whatsapp.from} to={whatsapp.to}
          isMobileView={window.innerWidth <= 768} onClose={() => { setWhatsapp(null); setRetry((n) => n + 1); }} />
      ) : null}
    </>
  );

  const first = !!data.showGuide && !guideLeft;
  if (guide && (guideOpen || first)) {
    return (
      <Guide key={guideOpen || 'first'} shop={shop} guide={guide} setGuide={setGuide} mode={guideOpen || 'first'}
        onEnd={(finished) => {
          if (first) { setGuideLeft(true); if (finished) startTour(latest.current); }
          setGuideOpen('');
          loadGuide();
        }} />
    );
  }
  // Not twice: "Your setup" (when it shows) has the same step while it was never done.
  const offCard = (setupShows) => (setupShows && !guide.done.includes('theme') ? null : <SetupGuideCard shop={shop} />);
  const band = (slim) => <Hero guide={guide} slim={slim} as={slim ? 'h2' : 'h1'} onTour={() => startTour(guide)} onAdd={() => setGuideOpen('add')} />;

  if (guide && !data.hasActivity) {
    return (
      <>
        {frame(
          <>
            {band(false)}
            {offCard(true)}
            <div className="dh-first">
              <section className="dh-card dh-res" aria-label="Results" data-tour="results">
                <div className="dh-kp3">
                  <div>Earned<b>{show('sales', data.metrics.sales.total)}</b></div>
                  <div>COD orders<b>{count(data.codOrders)}</b></div>
                  <div>Messages<b>{show('sent', data.metrics.sent.total)}</b></div>
                </div>
                <div className="dh-bars" aria-hidden="true">{BARS.map((h) => <i key={h} style={{ height: `${h}%` }} />)}</div>
              </section>
              <Setup guide={guide} onFinish={setGuideOpen} />
            </div>
            <NextGoals guide={guide} onPick={setGuideOpen} />
          </>
        )}
        {popups}
      </>
    );
  }

  const [y, mo] = data.month.split('-').map(Number);
  const monthName = new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString('en-IN', { month: 'long', timeZone: 'UTC' });
  const jobs = jobsFor({ reminder, planned, whatsappWaiting: data.whatsappWaiting, signals: data.signals });
  const sel = METRICS.find((m) => m.key === metric);
  const monthEnd = new Date(Math.min(Date.now(), Date.UTC(y, mo, 1) - 1)).toISOString();
  const orders = data.metrics.orders.total;

  const page = frame(
    <>
      <div className="dh-top">
        <h1>Dashboard</h1>
        <Seg label="Month" value={which} list={[['this', 'This month'], ['last', 'Last month']]} onChange={setWhich} />
      </div>
      {guide ? band(true) : null}
      {offCard(!!guide && guide.picked)}
      {failed ? <p role="alert" style={{ color: '#B91C1C' }}>Could not load that month. Please try again.</p> : null}

      <section className="dh-card" aria-label="Results" data-tour="results" aria-busy={loading} style={{ opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
        <div className="dh-kpis">
          {METRICS.map((m) => <button type="button" className="dh-kpi" key={m.key} aria-pressed={metric === m.key} onClick={() => setMetric(m.key)}>{kpi(m)}</button>)}
        </div>
        <ResultsChart metric={data.metrics[metric]} days={data.daysInMonth} month={data.month} isCurrent={data.isCurrent} name={sel.name}
          format={(n) => show(metric, n)} tick={(n) => compact(n, metric === 'sales' ? cur || 'INR' : null)} />
      </section>

      <div className="dh-row">
        <div className="dh-main">
          <section className="dh-card" aria-label="Orders we brought back">
            <Head title="Orders we brought back">
              {orders > 0 ? link(`/admin/activity?type=purchase&from=${encodeURIComponent(`${data.month}-01T00:00:00.000Z`)}&to=${encodeURIComponent(monthEnd)}`, `See all ${count(orders)}`) : null}
            </Head>
            {data.recentOrders.length ? (
              <table className="dh-t">
                <thead><tr>
                  <th scope="col">Shopper</th><th scope="col" className="dh-wide">Why they came back</th>
                  <th scope="col" className="dh-wide" style={{ width: '20%' }}>When</th><th scope="col" className="r dh-amt">Order</th>
                </tr></thead>
                <tbody>
                  {data.recentOrders.map((o) => {
                    const [icon, why] = messageOf(o.feature);
                    return (
                      <tr key={o.id}>
                        <th scope="row"><span style={{ fontWeight: 500 }}>{o.shopper || (o.order ? `Order ${o.order}` : 'A shopper')}</span>
                          {o.product ? <small>{o.product}</small> : null}<small className="dh-ph">After: {why}</small></th>
                        <td className="dh-wide"><span className="dh-chip"><Icon name={icon} color="#57534E" size={16} />{why}</span></td>
                        <td className="dh-wide">{whenText(o.ts)}</td>
                        <td className="r"><b>{money(o.amount, cur)}</b><small className="dh-ph">{whenText(o.ts)}</small></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : <p className="dh-empty">No orders from messages in {monthName} yet. When a message brings one, it shows here.</p>}
          </section>

          <section className="dh-card" aria-label="Which message sells the most">
            <Head title="Which message sells the most" />
            {data.byFeature.length ? (
              <table className="dh-t">
                <thead><tr><th scope="col" style={{ width: '44%' }}>Message</th><th scope="col" className="r dh-wide">Sent</th><th scope="col" className="r">Orders</th><th scope="col" className="r">Sales</th></tr></thead>
                <tbody>
                  {data.byFeature.map((f) => (
                    <tr key={f.key}>
                      <th scope="row"><span className="dh-chip"><Icon name={messageOf(f.key)[0]} color="#57534E" size={16} /><b>{messageOf(f.key)[1]}</b></span></th>
                      <td className="r dh-wide">{count(f.sent)}</td><td className="r">{count(f.orders)}</td><td className="r"><b>{money(f.revenue, cur)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="dh-empty">No messages went out in {monthName} yet.</p>}
          </section>
        </div>

        <aside className="dh-side">
          {guide && guide.picked ? <Setup guide={guide} onFinish={setGuideOpen} /> : null}
          <section className="dh-card" aria-label="To do" style={{ padding: '18px 22px 6px' }}>
            <h2>To do</h2>
            {jobs.length ? null : <p className="dh-sub" style={{ padding: '2px 0 14px' }}>Nothing needs you right now.</p>}
            <ul className="dh-jobs">
              {jobs.map((j, i) => (
                <li key={j.title}><IconBox name={j.icon} />
                  <div style={{ flex: 1, minWidth: 0 }}><b>{j.title}</b><span className="dh-sub">{j.text}</span>
                    <div style={{ marginTop: 10 }}><button type="button" className={`dh-btn${i === 0 ? ' is-pri' : ''}`} onClick={() => (j.open ? setWhatsapp(getDateRange('7d')) : go(j.to))}>{j.action}</button></div></div>
                </li>
              ))}
            </ul>
          </section>
          {data.visitors && data.visitors.total ? (
            <section className="dh-card dh-know" aria-label="Visitors you know">
              <h2>Visitors you know</h2>
              <p><b>{share(data.visitors.known, data.visitors.total)}</b>
                <span className="dh-sub">{count(data.visitors.known)} of {count(data.visitors.total)} in 30 days</span></p>
              <div className="dh-meter" aria-hidden="true"><i style={{ width: `${(data.visitors.known / data.visitors.total) * 100}%` }} /></div>
            </section>
          ) : null}
          {festivals.length ? (
            <section className="dh-card" aria-label="Next festivals" style={{ padding: '18px 22px 6px' }}>
              <h2 style={{ marginBottom: 4 }}>Next festivals</h2>
              <ul className="dh-fest">
                {festivals.map((f) => (
                  <li key={f.name}><span><span style={{ fontWeight: 500 }}>{f.name}</span><small>{f.fDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}</small></span>
                    <button type="button" className="dh-link" aria-label={`Plan a message for ${f.name}`} onClick={() => setFestival(f)}>Plan</button></li>
                ))}
              </ul>
            </section>
          ) : null}
          <section className="dh-card" aria-label="More details" style={{ padding: '10px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span className="dh-sub">Channels and ads</span>{link('/admin/dashboard/details', 'More details')}
          </section>
        </aside>
      </div>
      {guide ? <NextGoals guide={guide} onPick={setGuideOpen} /> : null}
    </>
  );

  return <>{page}{popups}</>;
}
