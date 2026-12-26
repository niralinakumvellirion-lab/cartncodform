'use client';

/**
 * What a first-time seller sees on an empty list (Phase 34): what will appear here, and one thing to do next.
 *   <EmptyState title="No messages in this period" text="…" action={{ label: 'Set up Automation', href: '/admin/automation' }} />
 * action.href keeps the admin's query string (shop, host) so the embedded app stays signed in;
 * action.external opens a new tab (e.g. the storefront); action.onClick renders a button instead.
 */

export function adminHref(href, search) {
  if (!href || /^https?:\/\//.test(href)) return href;
  const qs = search !== undefined ? search : (typeof window !== 'undefined' ? window.location.search : '');
  const keep = new URLSearchParams(qs || '');
  const [path, own] = href.split('?');
  const out = new URLSearchParams();
  ['shop', 'host', 'embedded'].forEach((k) => { if (keep.get(k)) out.set(k, keep.get(k)); });
  new URLSearchParams(own || '').forEach((v, k) => out.set(k, v));
  const s = out.toString();
  return s ? `${path}?${s}` : path;
}

export default function EmptyState({ title, text, action, compact = false }) {
  return (
    <div className="lo-no" data-testid="empty-state" role="status" style={compact ? { minHeight: 0, padding: '24px 16px' } : undefined}>
      <b>{title}</b>
      {text ? <p>{text}</p> : null}
      {action ? (
        action.onClick ? <button type="button" className="lo-btn is-l" onClick={action.onClick}>{action.label}</button> : (
          <a className="lo-btn is-l" href={adminHref(action.href)} target={action.external ? '_blank' : undefined} rel={action.external ? 'noreferrer' : undefined}>
            {action.label}{action.external ? ' ↗' : ''}
          </a>
        )
      ) : null}
    </div>
  );
}
