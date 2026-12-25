'use client';

import { useState, useEffect, useCallback } from 'react';
import { platformFetch } from '../../../lib/platformApi';
import { usePlatformStaff } from '../../../lib/platformContext';
import { relativeTime, fmtDate } from '../../../lib/platformFmt';

const INPUT =
  'rounded-lg border border-[#E1E4EA] px-3 py-2 text-sm text-[#171A22] placeholder:text-[#5A6070] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]';
const BTN_PRIMARY =
  'min-h-[44px] rounded-lg bg-[#4F46E5] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]';
const count = (n) => Number(n || 0).toLocaleString('en-IN');
const BTN_SMALL =
  'whitespace-nowrap rounded-lg border border-[#E1E4EA] px-3 py-1 text-xs font-semibold text-[#5A6070] hover:bg-[#F3F4F7] disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]';

const EMPTY_FORM = { shopDomain: '', clientId: '', clientSecret: '', appHandle: '' };

const STATUS = {
  off:         { label: 'Turned off',          tone: 'text-[#5A6070]', dot: 'bg-[#E1E4EA]' },
  waiting:     { label: 'Waiting for install', tone: 'text-[#B45309]', dot: 'bg-[#F59E0B]' },
  trial:       { label: 'Free trial',          tone: 'text-[#3730A3]', dot: 'bg-[#4F46E5]' },
  active:      { label: 'Paid',                tone: 'text-[#1F8A5B]', dot: 'bg-[#1F8A5B]' },
  payment_due: { label: 'Payment due (locked)', tone: 'text-[#B3261E]', dot: 'bg-[#B3261E]' },
};
const METHODS = [['upi', 'UPI'], ['razorpay', 'Razorpay'], ['bank', 'Bank transfer'], ['cash', 'Cash'], ['other', 'Other']];
const TIERS = [['starter', 'Starter'], ['growth', 'Growth'], ['pro', 'Pro']];

function shortDate(d) {
  return d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
}

function StatusDot({ app }) {
  const s = STATUS[app.status] || STATUS.waiting;
  let detail = '';
  if (app.status === 'trial' && app.trialEndsAt) detail = `ends ${shortDate(app.trialEndsAt)}`;
  else if (app.status === 'active' && app.paidUntil) detail = `until ${shortDate(app.paidUntil)}`;
  else if (app.status === 'payment_due') detail = app.paidUntil ? `since ${shortDate(app.paidUntil)}` : `trial ended ${shortDate(app.trialEndsAt)}`;
  return (
    <div title={app.installedAt ? `Installed ${fmtDate(app.installedAt)}` : ''}>
      <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${s.tone}`}>
        <span className={`h-2 w-2 flex-shrink-0 rounded-full ${s.dot}`} />
        {s.label}
      </span>
      {detail && <div className="text-xs text-[#5A6070]">{detail}</div>}
      {app.lastPayment && (
        <div className="text-xs text-[#5A6070]">
          Last paid ₹{app.lastPayment.amount} ({app.lastPayment.months} mo) {relativeTime(app.lastPayment.paidAt)}
        </div>
      )}
    </div>
  );
}

function PayForm({ busy, onSave, onCancel }) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('upi');
  const [months, setMonths] = useState('1');
  const [note, setNote] = useState('');
  const small = 'rounded-lg border border-[#E1E4EA] bg-white px-2 py-1 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]';
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); onSave({ amount: Number(amount), method, months: Number(months), note: note.trim() }); }}
      className="flex flex-wrap items-center gap-1.5"
    >
      <input type="number" min="0" step="1" required value={amount} onChange={(e) => setAmount(e.target.value)}
        placeholder="₹ amount" aria-label="Amount in rupees" className={`${small} w-24`} />
      <select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment method" className={small}>
        {METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <select value={months} onChange={(e) => setMonths(e.target.value)} aria-label="Months paid for" className={small}>
        {[1, 2, 3, 6, 12].map((m) => <option key={m} value={m}>{m} month{m > 1 ? 's' : ''}</option>)}
      </select>
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note / UTR (optional)"
        aria-label="Note" maxLength={200} className={`${small} w-40`} />
      <button type="submit" disabled={busy || amount === ''}
        className="rounded-lg bg-[#1F8A5B] px-3 py-1 text-xs font-semibold text-white hover:bg-[#17704A] disabled:opacity-60">
        {busy ? 'Saving…' : 'Save payment'}
      </button>
      <button type="button" onClick={onCancel} disabled={busy} className={BTN_SMALL}>Cancel</button>
    </form>
  );
}

/** Phase 179: where early access sellers pay for extra SMS. Empty = extra SMS are not on sale. */
function UpiForm({ value, onSaved }) {
  const [upiId, setUpiId] = useState(value || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await platformFetch('/api/platform/beta-apps/upi', { method: 'PUT', body: JSON.stringify({ upiId: upiId.trim() }) });
      setUpiId(r.upiId);
      onSaved(r.upiId);
    } catch (err) {
      setError(err.message || 'Failed to save.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="mb-6 flex flex-wrap items-center gap-2">
      <label htmlFor="upi-id" className="text-sm font-semibold text-[#171A22]">UPI ID for extra SMS</label>
      <input id="upi-id" value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="name@bank"
        autoComplete="off" spellCheck={false} className={`${INPUT} w-56`} />
      <button type="submit" disabled={busy || upiId.trim() === (value || '')} className={`${BTN_SMALL} py-2`}>{busy ? 'Saving…' : 'Save'}</button>
      {error && <span role="alert" className="text-xs text-[#B3261E]">{error}</span>}
    </form>
  );
}

function Field({ label, hint, children }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-[#171A22]">{label}</span>
      {children}
      {hint && <span className="text-xs text-[#5A6070]">{hint}</span>}
    </label>
  );
}

export default function BetaScreen() {
  const me = usePlatformStaff();
  const isOwner = me?.role === 'owner';

  const [data, setData] = useState(null); // { apps, nextCode, keyConfigured }
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState(null);
  const [justAdded, setJustAdded] = useState(null);

  const [payFor, setPayFor] = useState(null); // app id with the "Mark paid" form open
  const [secretFor, setSecretFor] = useState(null); // app id with the "new secret" box open
  const [newSecret, setNewSecret] = useState('');
  const [rowBusy, setRowBusy] = useState(null);
  const [rowErrors, setRowErrors] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setData(await platformFetch('/api/platform/beta-apps'));
    } catch (e) {
      setLoadError(e.message || 'Failed to load beta sellers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!me) return;
    if (!isOwner) { setLoading(false); return; }
    load();
  }, [me, isOwner, load]);

  const setField = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const clearRowError = (id) => setRowErrors((r) => { const n = { ...r }; delete n[id]; return n; });

  async function handleAdd(e) {
    e.preventDefault();
    setAdding(true);
    setAddError(null);
    try {
      const body = {
        shopDomain: form.shopDomain.trim(),
        clientId: form.clientId.trim(),
        clientSecret: form.clientSecret.trim(),
      };
      if (form.appHandle.trim()) body.appHandle = form.appHandle.trim();
      const created = await platformFetch('/api/platform/beta-apps', { method: 'POST', body: JSON.stringify(body) });
      setForm(EMPTY_FORM);
      setAddOpen(false);
      setJustAdded(created);
      await load();
    } catch (e) {
      setAddError(e.message || 'Failed to add beta seller.');
    } finally {
      setAdding(false);
    }
  }

  async function patchApp(app, body, { method = 'PATCH', path = '' } = {}) {
    setRowBusy(app.id);
    clearRowError(app.id);
    try {
      const updated = await platformFetch(`/api/platform/beta-apps/${app.id}${path}`, { method, body: JSON.stringify(body) });
      setData((d) => ({ ...d, apps: d.apps.map((a) => (a.id === app.id ? updated : a)) }));
      return true;
    } catch (e) {
      setRowErrors((r) => ({ ...r, [app.id]: e.message || 'Failed to save.' }));
      return false;
    } finally {
      setRowBusy(null);
    }
  }

  async function savePayment(app, body) {
    if (await patchApp(app, body, { method: 'POST', path: '/payments' })) setPayFor(null);
  }

  /** Phase 179: the seller says they paid for extra SMS; add them, or the money never came. */
  async function answerTopup(app, add) {
    await patchApp(app, { add }, { method: 'POST', path: `/sms-topups/${app.smsTopup.id}` });
  }

  async function extendTrial(app) {
    await patchApp(app, { days: 3 }, { method: 'POST', path: '/extend-trial' });
  }

  async function saveSecret(app) {
    if (await patchApp(app, { clientSecret: newSecret.trim() })) {
      setSecretFor(null);
      setNewSecret('');
    }
  }

  if (!me || (isOwner && loading)) {
    return (
      <div className="space-y-2">
        <div className="animate-pulse h-7 w-40 rounded bg-[#E1E4EA]" />
        {[...Array(3)].map((_, i) => (
          <div key={i} className="animate-pulse h-12 rounded-xl border border-[#E1E4EA] bg-white" />
        ))}
      </div>
    );
  }

  if (!isOwner) {
    return (
      <div>
        <h1 className="text-2xl font-extrabold text-[#171A22] mb-2">Beta sellers</h1>
        <p className="text-sm text-[#5A6070]">Only the owner can manage beta sellers.</p>
      </div>
    );
  }

  const apps = data?.apps || [];
  const nextCode = data?.nextCode || 'T001';

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start gap-4">
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-extrabold text-[#171A22] mb-0.5">Beta sellers</h1>
          <p className="text-sm text-[#5A6070]">
            Early-access stores. Each one runs its own app (ShopiReachBoost AI T001, T002, …) on this same system.
          </p>
        </div>
        <button
          onClick={() => { setAddOpen((o) => !o); setAddError(null); setJustAdded(null); }}
          disabled={data && !data.keyConfigured}
          className={BTN_PRIMARY}
        >
          {addOpen ? 'Cancel' : 'Add beta seller'}
        </button>
      </div>

      {data && !data.keyConfigured && (
        <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-[#92400E]">
          APP_CREDENTIALS_KEY is not set on the backend, so app secrets cannot be saved. Add it on Render first.
        </p>
      )}

      {addOpen && (
        <form onSubmit={handleAdd} className="mb-6 rounded-xl border border-[#E1E4EA] bg-white p-5 space-y-4">
          <h2 className="text-sm font-extrabold text-[#171A22]">New beta seller: {nextCode}</h2>
          <ol className="list-decimal pl-5 text-xs text-[#5A6070] space-y-0.5">
            <li>In the Partner Dashboard, create an app named <b>ShopiReachBoost AI {nextCode}</b>.</li>
            <li>Set Distribution → Custom distribution → the seller&apos;s store, and copy the install link.</li>
            <li>Copy the app&apos;s Client ID and Client secret into this form.</li>
          </ol>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Store address" hint="The xxx.myshopify.com address, not their own domain.">
              <input value={form.shopDomain} onChange={setField('shopDomain')} required
                placeholder="seller-store.myshopify.com" className={INPUT} />
            </Field>
            <Field label="App handle (optional)" hint={`Default: shopireachboost-ai-${nextCode.toLowerCase()}`}>
              <input value={form.appHandle} onChange={setField('appHandle')}
                placeholder={`shopireachboost-ai-${nextCode.toLowerCase()}`} className={INPUT} />
            </Field>
            <Field label="Client ID">
              <input value={form.clientId} onChange={setField('clientId')} required
                autoComplete="off" spellCheck={false} className={`${INPUT} font-mono`} />
            </Field>
            <Field label="Client secret" hint="Saved encrypted. It is never shown again.">
              <input type="password" value={form.clientSecret} onChange={setField('clientSecret')} required
                autoComplete="new-password" spellCheck={false} className={`${INPUT} font-mono`} />
            </Field>
          </div>
          {addError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-[#B3261E]">{addError}</p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddOpen(false)} className={BTN_SMALL + ' px-4 py-2 text-sm'}>Cancel</button>
            <button type="submit" disabled={adding} className={BTN_PRIMARY}>{adding ? 'Adding…' : `Add ${nextCode}`}</button>
          </div>
        </form>
      )}

      {justAdded && (
        <div className="mb-6 rounded-xl border border-green-200 bg-green-50 px-5 py-4 text-sm text-[#14532D] space-y-1">
          <p className="font-semibold">{justAdded.code} added for {justAdded.shopDomain}.</p>
          <p>Next: deploy the app ({`shopify app deploy`} with its config) and send the seller the install link.
            The status changes to Installed once they install it.</p>
        </div>
      )}

      {data && <UpiForm value={data.upiId} onSaved={(upiId) => setData((d) => ({ ...d, upiId }))} />}

      {/* Phase 179: above the table, so the owner sees it on a phone too. */}
      {apps.filter((a) => a.smsTopup).length > 0 && (
        <ul className="mb-6 divide-y divide-[#E1E4EA] rounded-xl border border-[#E1E4EA] bg-white">
          {apps.filter((a) => a.smsTopup).map((app) => (
            <li key={app.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
              <span className="text-sm text-[#171A22]">
                <b>{app.code}</b> {app.shopName || app.shopDomain} paid ₹{count(app.smsTopup.amount)}? · {relativeTime(app.smsTopup.at)}
              </span>
              <span className="flex gap-1.5">
                <button onClick={() => answerTopup(app, false)} disabled={rowBusy === app.id} className={BTN_SMALL}>Not paid</button>
                <button onClick={() => answerTopup(app, true)} disabled={rowBusy === app.id}
                  className="whitespace-nowrap rounded-lg bg-[#1F8A5B] px-3 py-1 text-xs font-semibold text-white hover:bg-[#17704A] disabled:opacity-60">
                  Add {count(app.smsTopup.sms)} SMS
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {loadError ? (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-4 text-sm text-[#B3261E]">
          {loadError}
          <button onClick={load} className="ml-2 underline font-semibold">Retry</button>
        </div>
      ) : apps.length === 0 ? (
        <p className="rounded-xl border border-[#E1E4EA] bg-white px-5 py-8 text-center text-sm text-[#5A6070]">
          No beta sellers yet.
        </p>
      ) : (
        <div className="rounded-xl border border-[#E1E4EA] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-[#E1E4EA] bg-[#F3F4F7]">
                  {['Code', 'Store', 'Plan', 'Status', 'Actions'].map((h) => (
                    <th key={h} scope="col" className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold text-[#5A6070]">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1E4EA]">
                {apps.map((app) => {
                  const busy = rowBusy === app.id;
                  return (
                    <tr key={app.id} className="align-top hover:bg-[#F3F4F7]">
                      <td className="px-4 py-3 font-bold text-[#171A22]">{app.code}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#171A22]">{app.shopName || '—'}</div>
                        <div className="text-xs text-[#5A6070]">{app.shopDomain}</div>
                      </td>
                      <td className="px-4 py-3">
                        <select value={app.planTier} disabled={busy} aria-label={`Plan for ${app.code}`}
                          onChange={(e) => patchApp(app, { planTier: e.target.value })}
                          className="rounded-lg border border-[#E1E4EA] bg-white px-2 py-1 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]">
                          {TIERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                        <div className="mt-1 font-mono text-[10px] text-[#5A6070]" title={app.clientId}>{app.clientId.slice(0, 8)}…</div>
                      </td>
                      <td className="px-4 py-3"><StatusDot app={app} /></td>
                      <td className="px-4 py-3">
                        {payFor === app.id ? (
                          <PayForm busy={busy} onSave={(body) => savePayment(app, body)} onCancel={() => setPayFor(null)} />
                        ) : secretFor === app.id ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input type="password" value={newSecret} onChange={(e) => setNewSecret(e.target.value)}
                              placeholder="New client secret" autoComplete="new-password"
                              className="rounded-lg border border-[#E1E4EA] px-2 py-1 text-xs font-mono focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]" />
                            <button onClick={() => saveSecret(app)} disabled={busy || !newSecret.trim()}
                              className="rounded-lg bg-[#4F46E5] px-3 py-1 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60">
                              {busy ? 'Saving…' : 'Save'}
                            </button>
                            <button onClick={() => { setSecretFor(null); setNewSecret(''); }} disabled={busy} className={BTN_SMALL}>Cancel</button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {app.active && app.status !== 'waiting' && (
                              <button onClick={() => { setPayFor(app.id); setSecretFor(null); clearRowError(app.id); }} disabled={busy}
                                className="rounded-lg bg-[#1F8A5B] px-3 py-1 text-xs font-semibold text-white hover:bg-[#17704A] disabled:opacity-60">
                                Mark paid
                              </button>
                            )}
                            {app.active && (app.status === 'trial' || app.status === 'payment_due') && (
                              <button onClick={() => extendTrial(app)} disabled={busy} className={BTN_SMALL}>
                                +3 days trial
                              </button>
                            )}
                            <button onClick={() => { setSecretFor(app.id); setNewSecret(''); clearRowError(app.id); }}
                              disabled={busy} className={BTN_SMALL}>
                              Replace secret
                            </button>
                            <button onClick={() => patchApp(app, { active: !app.active })} disabled={busy}
                              className={`rounded-lg border px-3 py-1 text-xs font-semibold disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
                                app.active ? 'border-[#B3261E] text-[#B3261E] hover:bg-red-50' : 'border-[#1F8A5B] text-[#1F8A5B] hover:bg-green-50'
                              }`}>
                              {busy ? '…' : app.active ? 'Turn off' : 'Turn on'}
                            </button>
                          </div>
                        )}
                        {rowErrors[app.id] && <p className="mt-1 text-xs text-[#B3261E]">{rowErrors[app.id]}</p>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="mt-4 text-xs text-[#5A6070]">
        Each store gets a free trial from its first install. When the trial or paid period ends, the store is paused
        automatically (sending stops; its COD form keeps working) until you mark it paid. Payments are taken outside
        Shopify. Turning an app off stops it working on that store straight away.
      </p>
    </div>
  );
}
