'use client';

// The tabs of the Settings page (phase 191). Settings.jsx holds the values and saves them.
import { Icon, MessagePhone, Pick, Seg, Side, Switch } from '../look';
import { Line, TimezoneCombobox } from './fields';

const TONES = [['friendly', 'Warm'], ['direct', 'Direct'], ['playful', 'Playful']];
const LANGS = [['en', 'English'], ['hinglish', 'Hinglish'], ['hi', 'Hindi'], ['gu', 'Gujarati']];
const HOURS = Array.from({ length: 24 }, (_, h) => [h, `${String(h).padStart(2, '0')}:00`]);
const EXAMPLE = { back: ['look', 't-look'], cart: ['cart', 't-cart'], price: ['price', 't-offer'], quiet: ['clock', 't-back'] };

export const SETTINGS_TABS = [
  { id: 'voice', name: 'Your voice', d: 'M20.500 11.500a8 8 0 01-11.800 7L4 20l1.600-4.600a8 8 0 1114.900-3.900z' },
  { id: 'often', name: 'How often', tone: 'cart', d: 'M12 20.500a8.500 8.500 0 100-17 8.500 8.500 0 000 17zM12 7.500V12l3 2' },
  { id: 'channels', name: 'Channels', tone: 'done', d: 'M20.500 3.500L10.500 13.500M20.500 3.500l-6 17-4-7-7-4z' },
];

/** The message as it reaches the customer: its first sentence is the title. */
const words = (msg) => {
  const m = msg.match(/^(.+?[.?!])\s+(.+)$/);
  return { title: m ? m[1] : msg, body: m ? m[2] : '' };
};

export function VoiceTab({ voice, setVoice, examples, example, onExample }) {
  const set = (k, v) => setVoice((o) => ({ ...o, [k]: v }));
  return (
    <>
      <div className="st-li">
        <Line label="Tone"><Seg label="Tone" value={voice.tone} list={TONES} onChange={(v) => set('tone', v)} /></Line>
        <Line label="Language"><Seg label="Language" value={voice.lang} list={LANGS} onChange={(v) => set('lang', v)} /></Line>
        <Line label="Emoji"><Switch on={voice.emoji} label="Emoji" onChange={(v) => set('emoji', v)} /></Line>
        <Line label="Sign off as"><input className="lo-i" aria-label="Sign off as" value={voice.signOff || ''} placeholder="The team at your store" onChange={(e) => set('signOff', e.target.value)} /></Line>
      </div>
      <h2 className="lo-h st-x">Examples</h2>
      <ul>
        {examples.map((e) => {
          const [icon, tone] = EXAMPLE[e.id];
          return (
            <li key={e.id} className={`lo-ro${e.id === example ? ' is-now' : ''}`}>
              <div className="lo-rw">
                <span className={`lo-sq ${tone}`}><Icon name={icon} /></span>
                <button type="button" className="lo-nm" aria-pressed={e.id === example} onClick={() => onExample(e.id)}>{e.signal}<small>{e.msg}</small></button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** The 24 hours of a day: messages go out in the filled ones. */
function Day({ start, end }) {
  const quiet = (h) => (start === end ? false : start < end ? h >= start && h < end : h >= start || h < end);
  return (
    <div className="st-day" role="img" aria-label={`Messages go out from ${HOURS[end][1]} to ${HOURS[start][1]}`}>
      <div>{HOURS.map(([h]) => <i key={h} className={quiet(h) ? '' : 'on'} />)}</div>
      <p>{[0, 6, 12, 18].map((h) => <span key={h}>{HOURS[h][1]}</span>)}<span>24:00</span></p>
    </div>
  );
}

export function OftenTab({ caps, setCaps, quietHours, setQuietHours, timezone, setTimezone }) {
  const start = quietHours.start ?? 22;
  const end = quietHours.end ?? 8;
  return (
    <>
      <div className="st-li">
        <Line label="Most messages a day, per customer"><Seg label="Most messages a day" value={caps.perDay} list={[1, 2, 3].map((n) => [n, n])} onChange={(n) => setCaps((c) => ({ ...c, perDay: n }))} /></Line>
        <Line label="Most messages a week, per customer"><Seg label="Most messages a week" value={caps.perWeek} list={[2, 3, 5, 7].map((n) => [n, n])} onChange={(n) => setCaps((c) => ({ ...c, perWeek: n }))} /></Line>
        <Line label="Stop notifications after"><b>{caps.maxUnopenedPush || 5} not opened in a row</b></Line>
        <Line label="Time zone"><TimezoneCombobox value={timezone || 'Asia/Kolkata'} onChange={setTimezone} /></Line>
        <Line label="No messages between">
          <Pick label="No messages from" value={start} list={HOURS} onChange={(v) => setQuietHours((q) => ({ ...q, start: Number(v) }))} />
          <span>and</span>
          <Pick label="No messages until" value={end} list={HOURS} onChange={(v) => setQuietHours((q) => ({ ...q, end: Number(v) }))} />
        </Line>
      </div>
      <Day start={start} end={end} />
    </>
  );
}

export function ChannelsTab({ pushCount, emailCount, way, onWay }) {
  const list = [
    { id: 'push', name: 'Notifications', icon: 'push', tone: 't-look', count: `${pushCount || 0} ${pushCount === 1 ? 'subscriber' : 'subscribers'}` },
    { id: 'email', name: 'Email', icon: 'mail', tone: 't-cart', count: `${emailCount || 0} ${emailCount === 1 ? 'address' : 'addresses'}` },
  ];
  return (
    <ul>
      {list.map((c) => (
        <li key={c.id} className={`lo-ro${c.id === way ? ' is-now' : ''}`}>
          <div className="lo-rw">
            <span className={`lo-sq ${c.tone}`}><Icon name={c.icon} /></span>
            <button type="button" className="lo-nm" aria-pressed={c.id === way} onClick={() => onWay(c.id)}>{c.name}</button>
            <span className="lo-co">{c.count}</span>
            <span className="lo-ch is-ok">Working</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function MessageSide({ message, way, from }) {
  const { title, body } = words(message.msg);
  return <Side><MessagePhone way={way} title={title} body={body} store={{ name: from }} /></Side>;
}

export const GENERAL_CSS = `
.lo-h.st-x{margin:22px 12px 8px}
.st-day{margin-top:auto;padding:24px 12px 8px}.st-day>div{display:flex;align-items:flex-end;gap:5px;height:96px;border-bottom:1px solid #E1DFDB}.st-day i{flex:1;height:6px;border-radius:4px 4px 0 0;background:#E7E5E1;transition:height .3s var(--ease)}.st-day i.on{height:100%;background:linear-gradient(var(--c),color-mix(in srgb,var(--c) 66%,#fff))}
.st-day p{display:flex;justify-content:space-between;margin-top:8px;font-size:13px;color:#6B6560;font-variant-numeric:tabular-nums}
@media (min-width:1620px){.st-day>div{height:190px;gap:8px}.st-day i{border-radius:6px 6px 0 0}.lo-h.st-x{margin-top:28px}}
@media (max-width:759px){.st-li .lo-seg button{padding:0 10px}.lo-ro .lo-nm small{white-space:normal;padding-bottom:2px}.st-li .st-ln:has(.lo-seg){flex-wrap:wrap;gap:6px 16px;padding:10px 0}}
`;
