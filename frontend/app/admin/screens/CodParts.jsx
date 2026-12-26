'use client';

// What the tabs of the Cash on delivery page share (phase 191). The frame itself is in look/.
import { useEffect, useRef, useState } from 'react';
import { apiGet } from '../../../lib/api';
import InlineStyle from '../../components/InlineStyle';
import { Button, Field, Foot, Icon, Note, Switch } from '../look';

export const TITLE = 'Cash on delivery';
export const HEX = /^#[0-9a-fA-F]{6}$/;

/** The words and colours the seller gave the COD form, for the previews (undefined: the form's own). */
export function useFormDesign(shop) {
  const [design, setDesign] = useState();
  useEffect(() => {
    if (!shop) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => apiGet(`/api/cod/${encodeURIComponent(shop)}/design`))
      .then((d) => { if (live && d && d.design) setDesign(d.design); })
      .catch(() => {});
    return () => { live = false; };
  }, [shop]);
  return design;
}

/** At the end of the title line: the switch, saved at once like on every page. name: what it does, in full. status: why it is on but does nothing yet. */
export const OnOff = ({ status, name, on, disabled, onChange, children }) => (
  <>
    {status ? <span className="lo-ch is-wait">{status}</span> : null}
    <span className="lo-on">{children}<Switch on={on} label={name || children} disabled={disabled} onChange={onChange} /></span>
  </>
);

/** Save, only while there is something to save, and what happened to the last one (the switch saves by itself). */
export const SaveFoot = ({ error, saved, dirty, saving, onSave }) => (dirty || error || saved ? (
  <Foot stick>
    {error ? <p role="alert" className="lo-er">{error}</p>
      : saved ? <p role="status" className="cf-ok">Saved.</p> : <p>Unsaved changes.</p>}
    {dirty ? <Button onClick={() => onSave()} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button> : null}
  </Foot>
) : null);

/** Something the store's plan does not have. */
export const PlanNote = ({ name, data }) => (
  <Note icon="lock" action={<Button small href="/admin/plans">See plan</Button>}>
    {name} is included in the {data.upgradePlanName} plan. You are on the {data.planName} plan.
  </Note>
);

/** What a feature does, while it is off and has nothing to set. */
export const Off = ({ title, children }) => <div className="cf-off"><b>{title}</b><p>{children}</p></div>;

/** On the dark side: the order the preview is worked out for. */
export const Try = ({ label, name, sign, value, onChange }) => (
  <label className="cf-try">{label}<span><i>{sign}</i><input aria-label={name} type="number" min="1" value={value} onChange={(e) => onChange(e.target.value)} /></span></label>
);

/** An amount with its sign in the field. name: the label in full, for screen readers. */
export const Amount = ({ label, name, hint, sign, suffix, ...input }) => (
  <Field label={label} hint={hint}>
    <span className="lo-ix">{sign ? <span>{sign}</span> : null}<input className="lo-i" type="number" aria-label={name || label} {...input} />{suffix ? <span>{suffix}</span> : null}</span>
  </Field>
);

/** A colour: the picker and its code in one field. */
export const Colour = ({ label, picker, name, value, shown, bad, action, ...input }) => (
  <div className="lo-f">
    <span className="cf-lb">{label}{action}</span>
    <span className="lo-ix cf-co">
      <input type="color" aria-label={picker} value={HEX.test(shown || '') ? shown : '#000000'} onChange={(e) => input.onChange(e.target.value.toUpperCase())} />
      <input type="text" className="lo-i" aria-label={name || label} aria-invalid={!!bad} maxLength={7} value={value} placeholder={input.placeholder} onChange={(e) => input.onChange(e.target.value.trim())} />
    </span>
    {bad ? <small className="lo-er">Type a full colour code, like #15803D.</small> : null}
  </div>
);

/** The tab's own icon, so all six stay one family. */
const TAB_ICONS = {
  home: 'M4 5.500h16v13H4zM4 14h4.500l1.500 2h4l1.500-2H20',
  design: 'M6 3.500h12v17H6zM9 8h6M9 11.500h6M9 16h6',
  otp: 'M7.500 2.500h9a1.500 1.500 0 0 1 1.500 1.500v16a1.500 1.500 0 0 1-1.500 1.500h-9A1.500 1.500 0 0 1 6 20V4a1.500 1.500 0 0 1 1.500-1.500zM9.500 12l1.800 1.800 3.400-3.600',
  fake: 'M12 3l8 3v6c0 4.500-3.400 8.200-8 9-4.600-.8-8-4.500-8-9V6zM12 8v5M12 16.500v.01',
  partial: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v9l6.400 6.400',
  prepaid: 'M3.500 5.500h17a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1zM2.500 10h19M6 15h4',
};
/** state: { tone: 'ok' | 'wait' | 'lock', text } shown as a dot (or a lock) after the name, or null. */
export function TabName({ id, open, state, children }) {
  // On a phone the tabs scroll sideways: keep the open one in view (a link can open the last of them).
  const at = useRef(null);
  useEffect(() => {
    const tab = open && at.current && at.current.parentElement;
    const row = tab && tab.parentElement;
    if (row) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [open]);
  return (
    <>
      <i ref={at} hidden /><Icon d={TAB_ICONS[id]} />{children}
      {!state ? null : state.tone === 'lock'
        ? <span className="cf-lk" title={state.text}><Icon name="lock" /><i>({state.text})</i></span>
        : <span className={`cf-dot is-${state.tone}`} title={state.text}><i>({state.text})</i></span>}
    </>
  );
}

export const CodStyle = () => <InlineStyle css={CSS} />;

const CSS = `
.cf-dot{display:block;flex:none;width:7px;height:7px;margin-left:-1px;border-radius:50%;background:#16A34A}.cf-dot.is-wait{background:#E8900C}
.cf-dot>i,.cf-lk>i,.cf-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.cf-lk{display:block}.lo-tb .cf-lk .lo-ic{display:block;width:14px;height:14px;color:#78716C}
.lo-foot>p.cf-ok{color:#15703A}.lo-foot>p.lo-er{color:#B42318}
.cf-off{display:grid;align-content:center;justify-items:center;gap:6px;flex:1;min-height:240px;padding:32px 24px;text-align:center;color:#57534E}
.cf-off b{font-family:var(--disp);font-weight:600;font-size:19px;line-height:26px;letter-spacing:-.025em;color:#0B0B12}.cf-off p{max-width:400px;text-wrap:balance}
.cf-off+.lo-se{border-top:1px solid #EFEDE9}
.cf-try{display:flex;align-items:center;gap:12px;font-weight:500;color:rgba(255,255,255,.76)}
.cf-try>span{display:flex;align-items:center;height:32px;padding:0 4px 0 12px;border-radius:99px;background:rgba(255,255,255,.12);color:#fff}.cf-try>span:focus-within{box-shadow:0 0 0 2px #fff}.cf-try i{font-style:normal;opacity:.7}
.cf-try input{width:76px;height:32px;padding:0 6px;border:0;outline:0!important;background:none;color:#fff;font-weight:550;-moz-appearance:textfield}.cf-try input::-webkit-inner-spin-button{display:none}
.cf-say{max-width:380px;text-align:center;color:rgba(255,255,255,.76);text-wrap:balance}
.cf-lb{display:flex;align-items:baseline;justify-content:space-between;gap:8px;white-space:nowrap}.cf-lb .lo-a{font-size:13px}
.cf-co>input[type=color]{flex:none;width:26px;height:26px;margin-left:8px;padding:0;border:0;border-radius:8px;background:none;cursor:pointer}
.cf-co>input[type=color]::-webkit-color-swatch-wrapper{padding:0}.cf-co>input[type=color]::-webkit-color-swatch{border:1px solid rgba(11,11,18,.14);border-radius:8px}
.cf-co>.lo-i{height:38px;padding:0 10px}
.lo-top .lo-ch:not(.is-ok):not(.is-wait){background:#E6E4E0}
.lo-g.cf-g{grid-template-columns:repeat(auto-fit,minmax(180px,1fr))}.lo-g.cf-g.is-3{grid-template-columns:repeat(auto-fit,minmax(138px,1fr))}
.cf-ops{display:flex;flex-wrap:wrap;gap:12px 26px}.cf-ops.is-col{display:grid;gap:10px}.cf-ops.is-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(134px,1fr));gap:12px}
.lo-g+.lo-g,.cf-ops+.lo-g,.lo-g+.cf-ops{margin-top:16px}
.cf-p{color:#57534E;max-width:620px}.lo-g+.cf-p,.cf-p+.cf-p{margin-top:12px}
.cf-win{max-width:400px}
@media (min-width:1620px){.cf-win{max-width:430px;zoom:1.08}}
@media (max-width:759px){.cf-co>.lo-i{height:42px}.cf-off{min-height:180px;padding:24px 12px}.cf-try input{font-size:16px}.cf-win{margin:0 auto}}
`;
