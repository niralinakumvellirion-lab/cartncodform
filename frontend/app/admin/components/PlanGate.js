'use client';

import { Fragment, useState, useEffect, useCallback, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { apiGet } from '../../../lib/api';
import PlanChooser from './PlanChooser';
import { tierFromHandle } from '../screens/Plans';
import { CurrencyContext } from './money';
import { adminHref } from './EmptyState';

function currentShop() {
  if (typeof window === 'undefined') return '';
  const fromUrl = new URLSearchParams(window.location.search).get('shop');
  if (fromUrl) return fromUrl;
  return (window.shopify && window.shopify.config && window.shopify.config.shop) || '';
}

const PAUSED = {
  codOrders: 'the COD form is paused',
  subscribers: 'new push sign-ups are paused',
  messages: 'automated messages are paused',
  emails: 'emails to your customers are paused',
};

export function limitMessage(planName, reached) {
  const parts = reached.map((k) => PAUSED[k]).filter(Boolean);
  if (!parts.length) return '';
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `You have reached a limit of the ${planName || 'current'} plan: ${list}.`;
}

// Phase 161: a store without a plan (new install, or its subscription ended) sees the plan screen instead of the
// app until Shopify confirms the plan. The server decides (needsPlanChoice); stores from before that phase and
// early access stores are never asked. Fails open: on any error the app shows, and the server still refuses. While
// the check runs (at most CHECK_TIMEOUT_MS) the page loads but stays hidden, so it never flashes before the plan
// screen.
export const CHECK_TIMEOUT_MS = 3000;
// Back from Shopify's plan page: how often to ask again while Shopify does not show the new plan yet.
export const CONFIRM_EVERY_MS = 2500;
export const CONFIRM_TRIES = 8;

const usageUrl = (shop, refresh) => `/api/billing/${encodeURIComponent(shop)}/usage${refresh ? '?refresh=1' : ''}`;
const planName = (u) => (u && u.tier && u.plan && u.plan.name) || '';
const chooserFor = (u) => ({ offer: u.offer, upgradeUrl: u.upgradeUrl });
const onPlansPage = () => typeof window !== 'undefined' && window.location.pathname.startsWith('/admin/plans');

/** The merchant just came back from Shopify's plan page (its welcome link). */
function backFromShopify() {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.has('plan_handle') || params.has('charge_id');
}
/** ... with a paid plan, as far as the link says. */
const boughtPlan = () => backFromShopify()
  && tierFromHandle(new URLSearchParams(window.location.search).get('plan_handle')) !== 'free';

/**
 * Phase 181: Shopify's welcome link opens the Plans page. Once the plan they picked is there, they go on to Home (a new
 * store gets the setup guide); until then the Plans page says it is not confirmed yet.
 */
function onToHome(u) {
  if (!onPlansPage() || !backFromShopify()) return false;
  const picked = tierFromHandle(new URLSearchParams(window.location.search).get('plan_handle'));
  return picked ? picked === u.tier : !!u.tier && !['free', 'none'].includes(u.tier);
}

export default function PlanGate({ children }) {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const pathname = usePathname() || '';
  const [leaving, setLeaving] = useState(false); // on the way from the Plans page to Home: the page stays empty
  const [checking, setChecking] = useState(true);
  // The page is not loaded yet: back from Shopify it waits for the plan check, or its own calls would be refused.
  const [waiting, setWaiting] = useState(true);
  const [notice, setNotice] = useState('');
  const [chooser, setChooser] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [plansHref, setPlansHref] = useState('/admin/plans');
  const [activated, setActivated] = useState(''); // name of the plan just confirmed with Shopify
  const [epoch, setEpoch] = useState(0); // a new number loads the page again
  const recheckRef = useRef(null);
  const checkingRef = useRef(true);
  const refusedRef = useRef(false); // the server refused a call of the page (402 PLAN_REQUIRED)
  // The store currency for money on every admin screen (null = not known yet → INR).
  const [currency, setCurrency] = useState(null);

  const goHome = useCallback(() => {
    setLeaving(true);
    routerRef.current.replace(adminHref('/admin/dashboard'));
  }, []);
  useEffect(() => { if (leaving && !pathname.startsWith('/admin/plans')) setLeaving(false); }, [leaving, pathname]);

  /** Ask Shopify again. -> true when the store has a plan (the plan screen closes). */
  const recheck = useCallback(() => {
    const shop = currentShop();
    if (!shop) return Promise.resolve(false);
    if (recheckRef.current) return recheckRef.current;
    const p = apiGet(usageUrl(shop, true))
      .then((u) => {
        if (!u) return false;
        if (u.needsPlanChoice === true && u.offer) {
          setChooser(chooserFor(u));
          return false;
        }
        setChooser(null);
        setConfirming(false);
        setEpoch((n) => n + 1);
        if (onToHome(u)) goHome();
        else if (!onPlansPage()) setActivated(planName(u));
        return true;
      })
      .catch(() => false)
      .finally(() => { recheckRef.current = null; });
    recheckRef.current = p;
    return p;
  }, [goHome]);

  const choosing = !!chooser;

  // The plan screen shows: look again when the merchant comes back to it.
  useEffect(() => {
    if (!choosing) return undefined;
    const onShow = () => { if (document.visibilityState !== 'hidden') recheck(); };
    window.addEventListener('pageshow', onShow);
    window.addEventListener('focus', onShow);
    document.addEventListener('visibilitychange', onShow);
    return () => {
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('focus', onShow);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [choosing, recheck]);

  // ... and a few times by itself when they just started the plan and Shopify does not show it yet.
  useEffect(() => {
    if (!choosing || !confirming) return undefined;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (tries >= CONFIRM_TRIES) { clearInterval(timer); setConfirming(false); }
      recheck();
    }, CONFIRM_EVERY_MS);
    return () => clearInterval(timer);
  }, [choosing, confirming, recheck]);

  // The server refused a call because the store has no plan: the plan ended while the app was open.
  useEffect(() => {
    const onRefused = () => {
      if (checkingRef.current) refusedRef.current = true; // the first check is still running and decides
      else recheck();
    };
    window.addEventListener('ccf:plan-required', onRefused);
    return () => window.removeEventListener('ccf:plan-required', onRefused);
  }, [recheck]);

  useEffect(() => {
    let cancelled = false;
    const done = () => {
      if (cancelled) return;
      setChecking(false);
      setWaiting(false);
    };
    const shop = currentShop();
    setPlansHref(`/admin/plans${window.location.search || ''}`);
    if (!shop) { checkingRef.current = false; done(); return undefined; }
    const timer = setTimeout(done, CHECK_TIMEOUT_MS);
    // Back from Shopify's plan page (welcome link): confirm the new plan with Shopify right away.
    const back = backFromShopify();
    if (!back) setWaiting(false);
    apiGet(usageUrl(shop, back))
      .then((u) => {
        if (cancelled || !u) return;
        if (typeof u.currency === 'string') setCurrency(u.currency);
        if (u.needsPlanChoice === true && u.offer) {
          setConfirming(boughtPlan());
          setChooser(chooserFor(u));
          return;
        }
        if (refusedRef.current) setEpoch((n) => n + 1);
        if (onToHome(u)) { goHome(); return; }
        if (onPlansPage()) return; // the Plans page shows the plan and its limits itself
        if (back) setActivated(planName(u));
        if (Array.isArray(u.reached)) setNotice(limitMessage(u.plan && u.plan.name, u.reached));
      })
      .catch(() => {})
      .finally(() => { clearTimeout(timer); checkingRef.current = false; done(); });
    return () => { cancelled = true; clearTimeout(timer); };
  }, [goHome]);

  if (chooser) return <PlanChooser {...chooser} confirming={confirming} />;

  return (
    <CurrencyContext.Provider value={currency}>
      {activated ? (
        <div role="status" style={{ ...ui.bar, ...ui.ok }}>
          <strong>Your {activated} plan is active.</strong>
          <button type="button" onClick={() => setActivated('')} aria-label="Dismiss" style={ui.close}>×</button>
        </div>
      ) : null}
      {notice ? (
        <div role="status" style={{ ...ui.bar, ...ui.warn }}>
          <span>{notice}</span>
          <a href={plansHref} style={ui.link}>See plan</a>
        </div>
      ) : null}
      <div aria-busy={checking || undefined} style={checking ? { visibility: 'hidden' } : undefined}>
        {waiting || leaving ? null : <Fragment key={epoch}>{children}</Fragment>}
      </div>
    </CurrencyContext.Provider>
  );
}

const ui = {
  bar: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '10px 20px',
    fontSize: '14px', lineHeight: 1.5, fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  ok: { background: '#ECFDF3', borderBottom: '1px solid #ABEFC6', color: '#054F31' },
  warn: { background: '#FFF5EA', borderBottom: '1px solid #FFD79D', color: '#4A2C00', flexWrap: 'wrap' },
  link: { color: '#005BD3', fontWeight: 700, textDecoration: 'none' },
  close: { background: 'none', border: 'none', color: '#054F31', fontSize: '18px', lineHeight: 1, cursor: 'pointer', padding: '0 4px' },
};
