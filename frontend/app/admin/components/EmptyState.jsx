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
    <div data-testid="empty-state" role="status" style={{ ...ui.box, padding: compact ? '24px 16px' : '40px 20px' }}>
      <div style={ui.icon} aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A8A8A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 10h18" />
        </svg>
      </div>
      <div style={ui.title}>{title}</div>
      {text ? <div style={ui.text}>{text}</div> : null}
      {action ? (
        action.onClick ? (
          <button type="button" onClick={action.onClick} style={ui.btn}>{action.label}</button>
        ) : (
          <a
            href={adminHref(action.href)}
            target={action.external ? '_blank' : undefined}
            rel={action.external ? 'noreferrer' : undefined}
            style={ui.btn}
          >
            {action.label}{action.external ? ' ↗' : ''}
          </a>
        )
      ) : null}
    </div>
  );
}

const ui = {
  box: { textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 },
  icon: { width: 40, height: 40, borderRadius: 10, background: '#F1F1F1', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  title: { fontSize: 14, fontWeight: 650, color: '#303030' },
  text: { fontSize: 13, color: '#616161', maxWidth: 420, lineHeight: 1.5 },
  btn: {
    marginTop: 8, display: 'inline-block', background: '#fff', color: '#303030', border: '1px solid #8A8A8A', borderRadius: 8,
    padding: '6px 14px', fontSize: 13, fontWeight: 600, textDecoration: 'none', cursor: 'pointer', fontFamily: 'inherit',
  },
};
