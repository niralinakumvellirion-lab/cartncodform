'use client';
import { useEffect, useMemo, useState } from 'react';
import { apiGet } from '../../../lib/api';
import InlineStyle from '../../components/InlineStyle';
import { Button, Note } from '../look';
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
      <div className="fep-q">Pick an email to change and send</div>
      {failed ? (
        <Note bad action={<Button small onClick={load}>Try again</Button>}>Your templates could not be loaded.</Note>
      ) : !templates ? <div className="fep-grid" role="status" aria-label="Loading your templates">{[0, 1, 2].map((n) => <div key={n} className="fep-wait"><div className="lo-wr" /></div>)}</div> : (
        <>
          <div className="fep-grid">
            {(all ? cards : cards.slice(0, FIRST)).map(({ t, saved, draft }) => (
              <button type="button" key={t._id} className="fep-card" onClick={() => onOpen(t._id)}>
                <MiniEmail draft={draft} store={store} />
                <span className="fep-name"><b>{t.name}</b><small>{saved ? `Your saved ${festival.name} email` : 'Opens as a new email'}</small></span>
              </button>
            ))}
          </div>
          {!all && cards.length > FIRST ? <Button kind="l" small onClick={() => setAll(true)}>Show all {cards.length} templates</Button> : null}
        </>
      )}
    </div>
  );
}

const CSS = `
.fep{display:grid;gap:12px;justify-items:start}.fep-q{font-weight:550;color:#1C1917}
.fep-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;width:100%}
.fep-card{display:flex;flex-direction:column;border-radius:14px;overflow:hidden;border:1px solid #E1DFDB;transition:border-color .16s}.fep-card:hover{border-color:#A8A29E}
.fep-mini{display:block;position:relative;height:230px;overflow:hidden;background:#F4F3F0}.fep-mini iframe{position:absolute;top:0;left:0;width:200%;height:460px;border:0;transform:scale(.5);transform-origin:0 0;pointer-events:none}
.fep-name{padding:10px 14px 12px;min-width:0}.fep-name b{display:block;font-weight:550;color:#0B0B12;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fep-name small{display:block;font-size:13px;line-height:18px;color:#6B6560}
.fep-wait{display:grid;align-items:end;height:288px;padding:20px 14px;border:1px solid #E1DFDB;border-radius:14px}.fep-wait .lo-wr{width:60%}
`;
