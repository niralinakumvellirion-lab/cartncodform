'use client';

// The parts every admin page is made of (phase 191): the Automation page's look, so all pages belong together.
// Styles: look/styles.js, loaded once in app/admin/layout.js. A page:
//   <Page title="Reels" right={<Switch …/>} tabs={[{ id, name, icon, tone }]} tab={tab} onTab={setTab} side={<Side>…</Side>}>…</Page>
import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { SaveBar as BridgeSaveBar } from '@shopify/app-bridge-react';
import InlineStyle from '../../components/InlineStyle';
import { iconPath } from '../automation/model';
import { Phone } from '../automation/parts';
import { PHONE_CSS } from '../automation/styles';
import { adminHref } from '../components/EmptyState';

/** The Automation page's line icons, by name (automation/model.js), or a path of your own in `d`. */
export function Icon({ name, d }) {
  const p = d ? { d } : iconPath(name);
  return (
    <svg className="lo-ic" viewBox="0 0 24 24" aria-hidden="true" fill={p.filled ? 'currentColor' : 'none'} stroke={p.filled ? 'none' : 'currentColor'}
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={p.d} /></svg>
  );
}

export const Switch = ({ on, label, onChange, disabled, ...more }) => (
  <button type="button" className={`lo-sw${on ? ' on' : ''}`} role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} {...more} />
);

/** kind: '' (black, the main one), 'l' (outline), 'w' (white, on the dark side), 'bad' (delete). href: a page of the app or a full address. */
export function Button({ kind = '', small, href, external, className = '', children, ...more }) {
  const cls = `lo-btn${kind ? ` is-${kind}` : ''}${small ? ' is-s' : ''}${className ? ` ${className}` : ''}`;
  if (href && (external || /^https?:/.test(href))) return <a className={cls} href={href} target="_blank" rel="noreferrer" {...more}>{children}</a>;
  if (href) return <Link className={cls} href={adminHref(href)} {...more}>{children}</Link>;
  return <button type="button" className={cls} {...more}>{children}</button>;
}

/** Two to four choices in one pill. list: [[value, name]] */
export const Seg = ({ label, value, list, onChange }) => (
  <div className="lo-seg" role="group" aria-label={label}>
    {list.map(([v, name]) => <button type="button" key={v} className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>{name}</button>)}
  </div>
);

/** A choice written as words with an arrow. list: [[value, name]] */
export const Pick = ({ label, value, list, onChange, className = '', ...more }) => (
  <select aria-label={label} className={`lo-sel ${className}`.trim()} value={value} onChange={(e) => onChange(e.target.value)} {...more}>
    {list.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
  </select>
);

/** The one thing to do next, or what went wrong. */
export const Note = ({ bad, icon, onClose, closeLabel = 'Close', action, children }) => (
  <div className={`lo-nx${bad ? ' is-bad' : ''}`} role={bad ? 'alert' : undefined}>
    <Icon name={icon || (bad ? 'price' : 'done')} /><p>{children}</p>{action}
    {onClose ? <button type="button" className="lo-xx" aria-label={closeLabel} onClick={onClose}><Icon name="close" /></button> : null}
  </div>
);

/** Phones: the tabs scroll sideways, on one line. Shows the open one (a link can open the last). open: what it depends on. */
export function useOpenTab(open) {
  const row = useRef(null);
  useEffect(() => {
    const el = row.current; const on = el && el.querySelector('.on');
    if (on && el.scrollWidth > el.clientWidth) el.scrollLeft = Math.max(0, on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2);
  }, [open]);
  return row;
}

function Tabs({ tabs, tab, onTab, label }) {
  const row = useOpenTab(tab);
  return (
    <div className="lo-tabs" ref={row} role="group" aria-label={label}>
      {tabs.map((t) => (
        <button type="button" key={t.id} className={`lo-tb${t.tone ? ` t-${t.tone}` : ''}${t.id === tab ? ' on' : ''}`} aria-pressed={t.id === tab} onClick={() => onTab(t.id)}>
          {t.icon ? <Icon name={t.icon} /> : null}{t.name}{t.count != null ? <small>{t.count}</small> : null}
        </button>
      ))}
    </div>
  );
}

/** The white sheet: tabs on top (or none), the work on the left, the dark side on the right (or none). */
export function Sheet({ tabs, tab, onTab, label, side, children, ...more }) {
  const first = tabs && tabs[0].id === tab;
  return (
    <div className={`lo-wk${tabs ? '' : ' is-bare'}${first ? ' is-first' : ''}`} {...more}>
      <div className="lo-bg" aria-hidden="true"><b /></div>
      {tabs ? <Tabs tabs={tabs} tab={tab} onTab={onTab} label={label} /> : null}
      <div className={`lo-b${side ? ' has-side' : ''}`}><div className="lo-l">{children}</div>{side}</div>
    </div>
  );
}

/** back: { label, href } or { label, onClick } on a page inside another one. beside: next to the title. right: at the far end.
 *  bare: the children bring their own sheets. */
export function Page({ title, back, beside, right, note, bare, tabs, tab, onTab, side, children, ...more }) {
  const arrow = <Icon name="left" />;
  return (
    <div className="lo" {...more}>
      {side ? <InlineStyle css={PHONE_CSS} /> : null}
      <div className="lo-in">
        <header className={`lo-top${back ? ' is-sub' : ''}`}>
          {back ? back.onClick
            ? <button type="button" className="lo-bk" aria-label={`Back to ${back.label}`} onClick={back.onClick}>{arrow}</button>
            : <Link className="lo-bk" aria-label={`Back to ${back.label}`} href={adminHref(back.href)}>{arrow}</Link> : null}
          <h1>{title}</h1>{beside}
          {right ? <div className="lo-r">{right}</div> : null}
        </header>
        {note}
        {bare ? children : <Sheet tabs={tabs} tab={tab} onTab={onTab} label={title} side={side}>{children}</Sheet>}
      </div>
    </div>
  );
}

/** The dark side. auto: as tall as what stands in it. */
export const Side = ({ auto, children, ...more }) => <div className={`lo-dk${auto ? ' is-auto' : ''}`} {...more}>{children}</div>;

/** Round choices on the dark side: where the customer sees it, phone or desktop. list: [[value, name]] */
export const Places = ({ label, value, list, onChange }) => (
  <div className="lo-pc" role="group" aria-label={label}>
    {list.map(([v, name]) => <button type="button" key={v} className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}><i />{name}</button>)}
  </div>
);

const AS = { ways: { whatsapp: {}, push: {}, email: {} } };
/** A message on the customer's phone, as on the Automation page. way: push | email | whatsapp. store: { name, logoUrl } */
export const MessagePhone = ({ way, title, body, photo, store, off, link, buttons }) => (
  <div className="lo-fo">
    <Phone m={{ id: '', ways: { ...AS.ways, whatsapp: { buttons } } }} way={way} words={{ title: title || '', body: body || '' }} photo={photo || null} store={store} off={off} link={link} />
  </div>
);

/** back: { label, onClick } when it stands one step inside a tab, e.g. one offer of the list. */
export const Section = ({ title, note, right, back, children, ...more }) => (
  <section className="lo-se" {...more}>
    {title ? (
      <div className="lo-h">
        {back ? <button type="button" className="lo-bk" aria-label={`Back to ${back.label}`} onClick={back.onClick}><Icon name="left" /></button> : null}
        <h2>{title}</h2>{note ? <small>{note}</small> : null}{right ? <span className="lo-r">{right}</span> : null}
      </div>
    ) : null}
    {children}
  </section>
);

/** A tab's own on/off, first in the sheet: the line above the tabs stays the same on all of them (phase 193). children: what
 *  it does. status: why it is on but does nothing yet. title and back: when it belongs to one thing of a list, e.g. one offer. */
export const TabSwitch = ({ children, title, back, name, status, on, ...more }) => (
  <Section title={title || children} back={back} right={<>{status ? <span className="lo-ch is-wait">{status}</span> : null}{title ? children : null}<Switch on={on} label={name || children} {...more} /></>} />
);

/** Back or Cancel on the left, the main button on the right, on one line. stick: stays in view under a long form. */
export const Foot = ({ stick, children, ...more }) => <div className={`lo-foot${stick ? ' is-stick' : ''}`} {...more}>{children}</div>;

/* Saving (phase 193): Shopify wants every form to use its own bar at the top of the admin. While it shows, Shopify
   keeps the seller on the page (its menu, our links, reloading), so nothing typed is lost. */
const never = () => () => {};
const hasBar = () => !!(window.shopify && window.shopify.saveBar && window.shopify.saveBar.show);
/** Is Shopify's save bar there? Not in the tests, and not when a page is opened outside Shopify. */
export const useShopifyBar = () => useSyncExternalStore(never, hasBar, () => false);

/** Before a button of ours leaves a form (a tab, Back): with unsaved changes Shopify's bar shakes and `go` waits. */
export function leaveFirst(go) {
  const bar = typeof window !== 'undefined' && window.shopify && window.shopify.saveBar;
  if (bar && bar.leaveConfirmation) bar.leaveConfirmation().then(go);
  else go();
}

/** Shopify's bar alone; nothing where it is missing. */
export function ShopifyBar({ open, saving, disabled, onSave, onDiscard }) {
  const id = `save-${useId().replace(/:/g, '')}`;
  if (!useShopifyBar()) return null;
  return (
    <BridgeSaveBar id={id} open={!!open}>
      <button type="button" variant="primary" disabled={!!(saving || disabled)} loading={saving ? '' : undefined} onClick={() => onSave()}>Save</button>
      <button type="button" disabled={!!saving} onClick={() => onDiscard()}>Discard</button>
    </BridgeSaveBar>
  );
}

/** Save and Discard of a form, while something is not saved yet. What went wrong stays on the page, in view.
 *  saved: say that it worked, for a page without its own "Saved". Without Shopify's bar both buttons stand under the form. */
export function SaveBar({ dirty, saving, disabled, error, saved, onSave, onDiscard, ...more }) {
  const shopify = useShopifyBar();
  const done = !!saved && !dirty && !error;
  useEffect(() => {
    if (shopify && done && window.shopify.toast) window.shopify.toast.show('Saved');
  }, [shopify, done]);
  const wrong = error ? <p className="lo-er" role="alert">{error}</p> : null;
  if (shopify) return <><ShopifyBar open={dirty} saving={saving} disabled={disabled} onSave={onSave} onDiscard={onDiscard} />{wrong ? <Foot stick {...more}>{wrong}</Foot> : null}</>;
  if (!dirty) return wrong || done ? <Foot stick {...more}>{wrong || <p role="status">Saved.</p>}</Foot> : null;
  return (
    <Foot stick role="region" aria-label="Unsaved changes" {...more}>
      <Button kind="l" onClick={() => onDiscard()} disabled={saving}>Discard</Button>{wrong}
      <Button onClick={() => onSave()} disabled={saving || disabled}>{saving ? 'Saving…' : 'Save'}</Button>
    </Foot>
  );
}

/** A label with its field: <Field label="Heading"><input className="lo-i" …/></Field>. hint only when the field can't be understood without it. */
export const Field = ({ label, hint, error, children, ...more }) => (
  <label className="lo-f" {...more}>{label}{children}{error ? <small className="lo-er" role="alert">{error}</small> : hint ? <small>{hint}</small> : null}</label>
);

/** One choice of a few (or a tick box with type="checkbox"). box: an outlined card around it. */
export const Option = ({ box, hint, type = 'radio', children, ...input }) => (
  <label className={`lo-rd${box ? ' is-box' : ''}`}><input type={type} {...input} /><span>{children}{hint ? <small>{hint}</small> : null}</span></label>
);

/** items: [{ name, value, good }] */
export const Numbers = ({ items }) => (
  <dl className="lo-nu">{items.map((n) => <div key={n.name} className={n.good ? 'is-gr' : ''}><dt>{n.name}</dt><dd>{n.value}</dd></div>)}</dl>
);

export const Empty = ({ title, children, action }) => (
  <div className="lo-no" data-testid="empty-state" role="status"><b>{title}</b>{children ? <p>{children}</p> : null}{action}</div>
);

export const Loading = ({ label = 'Loading' }) => (
  <div className="lo-wt" role="status" aria-label={label}><div className="lo-wr" /><div className="lo-wr" /><div className="lo-wr" /><div className="lo-wr" /></div>
);

/** A window on top of the page; a sheet from the bottom on a phone. */
export function Window({ title, onClose, wide, footer, children }) {
  const id = useId();
  const box = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const back = document.activeElement;
    const onKey = (e) => {
      if (e.key === 'Escape') { close.current(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const all = [...box.current.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')];
      const [a, z] = [all[0], all[all.length - 1]];
      if (!a) return;
      if (e.shiftKey && (document.activeElement === a || document.activeElement === box.current)) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey);
    if (box.current) box.current.focus();
    return () => { document.removeEventListener('keydown', onKey); if (back && back.focus) back.focus(); };
  }, []);
  return (
    <div className="lo-mb" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className={`lo-md${wide ? ' is-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} ref={box}>
        <header><h2 id={id}>{title}</h2><button type="button" className="lo-xx" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
        <div>{children}</div>
        {footer ? <footer>{footer}</footer> : null}
      </section>
    </div>
  );
}
