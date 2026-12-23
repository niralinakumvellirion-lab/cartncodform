'use client';

import useEmbedSetup from './useEmbedSetup';

/**
 * Dashboard setup card for a store that already has results but whose theme switch (app embed) is off. Hidden
 * while loading, on an error, and once the step is done. (A new store sees the same step in FirstVisit.jsx.)
 */
export default function SetupGuideCard({ shop }) {
  const { done, opened, saving, error, openEditor, markDone } = useEmbedSetup(shop);
  if (!shop || done !== false) return null;

  return (
    <section style={ui.card} aria-labelledby="ccf-setup-guide">
      <div style={ui.text}>
        <div style={ui.eyebrow}>Setup guide</div>
        <h2 id="ccf-setup-guide" style={ui.title}>Turn on the storefront block</h2>
        <p style={ui.sub}>
          Tracking and the notification prompt need the app embed on in your theme. The theme editor opens with
          it switched on: click <strong>Save</strong> there, then come back.
        </p>
        {error ? <p role="alert" style={ui.error}>{error}</p> : null}
      </div>
      <div style={ui.actions}>
        <button type="button" onClick={openEditor} style={ui.primary}>Turn on in theme editor ↗</button>
        <button type="button" onClick={markDone} disabled={saving} style={{ ...ui.secondary, ...(opened ? null : ui.quiet) }}>
          {saving ? 'Saving…' : "I've turned it on"}
        </button>
      </div>
    </section>
  );
}

const ui = {
  card: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', background: '#fff', borderRadius: 12, padding: 16, margin: '16px 20px 0', boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)' },
  text: { flex: '1 1 320px', minWidth: 0 },
  eyebrow: { fontSize: 11, fontWeight: 600, letterSpacing: '.04em', textTransform: 'uppercase', color: '#6B7280' },
  title: { fontSize: 14, lineHeight: '20px', fontWeight: 650, color: '#303030', margin: '2px 0 4px' },
  sub: { fontSize: 13, color: '#4B5563', margin: 0, lineHeight: 1.5 },
  error: { fontSize: 12, color: '#B91C1C', margin: '6px 0 0' },
  actions: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  primary: { fontSize: 13, fontWeight: 550, color: '#fff', background: '#303030', border: 'none', borderRadius: 8, padding: '9px 14px', cursor: 'pointer', whiteSpace: 'nowrap' },
  secondary: { fontSize: 13, fontWeight: 500, color: '#374151', background: '#fff', border: '1px solid #D1D5DB', borderRadius: 8, padding: '8px 14px', cursor: 'pointer', whiteSpace: 'nowrap' },
  quiet: { color: '#6B7280' },
};
