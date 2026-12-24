'use client';
import { useEffect, useMemo, useState } from 'react';
import { apiGet } from '../../../lib/api';
import InlineStyle from '../../components/InlineStyle';
import _eng from '../lib/emailEngine';
import { GOOGLE_FONTS_HREF, draftFromTemplate } from '../screens/emailStudio/lib';
import { festivalDraft, isFestivalEmail, sortForFestival, READY_DESIGNS } from '../lib/festivalEmail';

const { renderEmail, designFromTemplate } = _eng || {};
const FIRST = 6; // each card draws a real email, so not all at once

function MiniEmail({ draft, store }) {
  const doc = useMemo(() => {
    const out = renderEmail(designFromTemplate(draft, store, { placeholder: false }));
    return `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${GOOGLE_FONTS_HREF}"><style>${out.css}</style></head><body style="margin:0;overflow:hidden">${out.body}</body></html>`;
  }, [draft, store]);
  // sandbox: only a picture of the email, no scripts and no clicks
  return <span className="fep-mini" aria-hidden="true"><iframe title="" sandbox="" tabIndex={-1} srcDoc={doc} /></span>;
}

/** Phase 163: the festival popup's Email side. Every template shown as its email with the picked words. */
export default function FestivalEmailPicker({ festival, kind, offer, code, shop, onOpen }) {
  const [templates, setTemplates] = useState(null);
  const [failed, setFailed] = useState(false);
  const [store, setStore] = useState({ shopDomain: shop });
  const [all, setAll] = useState(false);

  function load() {
    setFailed(false);
    apiGet('/api/email-templates').then((d) => setTemplates((d && d.templates) || [])).catch(() => setFailed(true));
  }
  useEffect(() => {
    load();
    apiGet(`/api/profiles/${encodeURIComponent(shop)}/settings`)
      .then((d) => setStore({ shopName: d.shopName || '', logoUrl: d.logoUrl || null, primaryColor: d.primaryColor || null, shopDomain: shop }))
      .catch(() => {});
  }, [shop]); // eslint-disable-line react-hooks/exhaustive-deps

  const cards = useMemo(() => {
    if (!templates) return [];
    const list = templates.length ? sortForFestival(templates, festival) : READY_DESIGNS;
    return list.map((t) => {
      const saved = isFestivalEmail(t, festival);
      return { t, saved, draft: saved ? draftFromTemplate(t) : festivalDraft(t, festival, kind, { offer, code }, shop) };
    });
  }, [templates, festival, kind, offer, code, shop]);

  return (
    <div className="fep">
      <InlineStyle css={CSS} />
      <div className="fep-q">Pick an email template</div>
      <p className="fep-help">Click one to open it. You can change everything there before you send.</p>
      {failed ? (
        <p className="fep-help" role="alert">Your templates could not be loaded. <button type="button" className="fep-link" onClick={load}>Try again</button></p>
      ) : !templates ? <p className="fep-help" role="status">Loading your templates…</p> : (
        <>
          <div className="fep-grid">
            {(all ? cards : cards.slice(0, FIRST)).map(({ t, saved, draft }) => (
              <button type="button" key={t._id} className="fep-card" onClick={() => onOpen(t._id)}>
                <MiniEmail draft={draft} store={store} />
                <span className="fep-name"><b>{t.name}</b><small>{saved ? `Your saved ${festival.name} email` : 'Opens as a new email'}</small></span>
              </button>
            ))}
          </div>
          {!all && cards.length > FIRST ? <button type="button" className="fep-link" onClick={() => setAll(true)}>Show all {cards.length} templates</button> : null}
        </>
      )}
    </div>
  );
}

const CSS = `
.fep *{box-sizing:border-box}
.fep-q{font-size:13px;font-weight:650;color:#303030}
.fep-help{font-size:12px;line-height:16px;color:#616161;margin:2px 0 10px}
.fep-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}
.fep-card{display:flex;flex-direction:column;padding:0;border:1px solid #E3E3E3;border-radius:12px;background:#fff;overflow:hidden;cursor:pointer;text-align:left;font-family:inherit;transition:border-color .15s,box-shadow .15s}
.fep-card:hover{border-color:#303030;box-shadow:0 4px 12px rgba(0,0,0,.1)}
.fep-card:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.fep-mini{display:block;position:relative;height:230px;overflow:hidden;background:#F3F4F6;border-bottom:1px solid #EBEBEB}
.fep-mini iframe{position:absolute;top:0;left:0;width:200%;height:460px;border:0;transform:scale(.5);transform-origin:0 0;pointer-events:none}
.fep-name{padding:10px 12px;min-width:0}
.fep-name b{display:block;font-size:13px;line-height:18px;font-weight:600;color:#303030;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fep-name small{display:block;font-size:12px;line-height:16px;color:#616161}
.fep-link{border:0;background:none;padding:0;margin-top:10px;font:inherit;font-size:13px;font-weight:600;color:#005BD3;cursor:pointer}
`;
