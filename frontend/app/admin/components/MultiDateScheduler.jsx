'use client';

import { useState, useEffect } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { Button, Field, Icon, Option, Seg } from '../look';

const MONTH_ABBR = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

// Formats a raw "YYYY-MM-DDTHH:mm" string for the preview list without ever
// constructing a Date — these are local values the merchant picked (or the
// range generated); parsing them as a Date would risk reinterpreting them in
// the browser's own timezone for no reason, since the preview only needs the
// digits that are already right there.
function shortDateLabel(localDateTimeStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(localDateTimeStr || '');
  if (!m) return '';
  return `${MONTH_ABBR[(+m[2]) - 1]} ${+m[3]}`;
}

/**
 * "Send it on more dates": shared by the Dashboard's festival editor
 * (creating new items) and the Queue's edit form
 * (adding dates to an existing item's group). See audits/
 * multi-date-festival-audit.txt design (a) and audits/queue-multi-date-
 * audit.txt for how each caller wires the result into its own save call.
 *
 * Off by default. The caller keeps rendering its own single date input as
 * always (untouched) and passes its current value in as `firstDate` —
 * that's individual mode's date #1. This component owns only the "add
 * more dates" state; remounting it (give it a `key` tied to whatever
 * identifies the thing being edited/created) resets it cleanly, which is
 * how both callers reset between items instead of an imperative API.
 *
 * Calls onDatesChange(dates) on every change: null while the toggle is
 * off (caller should submit `firstDate` alone, today's single-date
 * shape), or the resolved array of "YYYY-MM-DDTHH:mm" strings while on
 * (possibly empty — the caller is expected to block submission on an
 * empty array, same as the zero-date validation below shows inline).
 */
export default function MultiDateScheduler({ firstDate, onDatesChange }) {
  const [multiDateMode, setMultiDateMode] = useState(false);
  const [multiDateSubMode, setMultiDateSubMode] = useState('individual'); // 'individual' | 'range'
  // Individual mode: firstDate is the first date; these are the rest.
  const [extraDates, setExtraDates] = useState(['']);
  // Range mode: date-only start/end, a shared time-of-day, and the
  // interval in days between occurrences.
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const [rangeTime, setRangeTime] = useState('09:00');
  const [rangeIntervalDays, setRangeIntervalDays] = useState(1);

  // The resolved list of dates that will actually be submitted when
  // multiDateMode is on. Individual mode: firstDate plus every non-empty
  // extra row. Range mode: every rangeStart..rangeEnd date (inclusive)
  // stepped by rangeIntervalDays, at the shared rangeTime — empty if the
  // range/interval produces nothing (end before start, or an interval too
  // long), which the UI below blocks submission on.
  function computeMultiDates() {
    if (multiDateSubMode === 'individual') {
      return [firstDate, ...extraDates].filter(Boolean);
    }
    if (!rangeStart || !rangeEnd || !rangeTime) return [];
    const interval = Math.max(1, parseInt(rangeIntervalDays, 10) || 0);
    const start = new Date(`${rangeStart}T00:00:00`);
    const end = new Date(`${rangeEnd}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return [];
    const dates = [];
    const cur = new Date(start);
    while (cur <= end) {
      const y = cur.getFullYear();
      const mo = String(cur.getMonth() + 1).padStart(2, '0');
      const d = String(cur.getDate()).padStart(2, '0');
      dates.push(`${y}-${mo}-${d}T${rangeTime}`);
      cur.setDate(cur.getDate() + interval);
    }
    return dates;
  }

  const multiDatePreview = multiDateMode ? computeMultiDates() : [];
  const multiDateEmpty = multiDateMode && multiDatePreview.length === 0;

  // Notify the caller on every change — deliberately re-runs on every
  // relevant keystroke rather than only on submit, since the caller needs
  // multiDateEmpty's live value to gate its own save button.
  useEffect(() => {
    onDatesChange(multiDateMode ? multiDatePreview : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multiDateMode, multiDateSubMode, firstDate, JSON.stringify(extraDates), rangeStart, rangeEnd, rangeTime, rangeIntervalDays]);

  const setExtra = (i, v) => setExtraDates((all) => all.map((d, n) => (n === i ? v : d)));
  return (
    <div className="md">
      <InlineStyle css={CSS} />
      <Option type="checkbox" checked={multiDateMode} onChange={(e) => setMultiDateMode(e.target.checked)}>Send it on more dates too</Option>
      {multiDateMode ? (
        <>
          <Seg label="More dates" value={multiDateSubMode} list={[['individual', 'Pick the dates'], ['range', 'Every few days']]} onChange={setMultiDateSubMode} />
          {multiDateSubMode === 'individual' ? (
            <div className="md-l">
              {extraDates.map((d, i) => (
                <div key={i}>
                  <input type="datetime-local" className="lo-i" aria-label={`Date ${i + 1}`} value={d || ''} onChange={(e) => setExtra(i, e.target.value)} />
                  <button type="button" className="lo-xx" aria-label="Remove this date" onClick={() => setExtraDates((all) => all.filter((_, n) => n !== i))}><Icon name="close" /></button>
                </div>
              ))}
              <Button kind="l" small onClick={() => setExtraDates((all) => [...all, ''])}>Add a date</Button>
            </div>
          ) : (
            <div className="md-r">
              <Field label="First day"><input type="date" className="lo-i" value={rangeStart} onChange={(e) => setRangeStart(e.target.value)} /></Field>
              <Field label="Last day"><input type="date" className="lo-i" value={rangeEnd} onChange={(e) => setRangeEnd(e.target.value)} /></Field>
              <Field label="Time"><input type="time" className="lo-i" value={rangeTime} onChange={(e) => setRangeTime(e.target.value)} /></Field>
              <Field label="Every"><span className="lo-ix"><input type="number" min="1" className="lo-i" value={rangeIntervalDays} onChange={(e) => setRangeIntervalDays(e.target.value)} /><span>{Number(rangeIntervalDays) === 1 ? 'day' : 'days'}</span></span></Field>
            </div>
          )}
          {/* Exactly what will be created. */}
          <p className="lo-q" role="status">
            {multiDateEmpty ? (multiDateSubMode === 'range' && rangeStart && rangeEnd ? 'No dates fit. Check the first and the last day.' : 'Pick at least one date.')
              : `${multiDatePreview.length} notification${multiDatePreview.length !== 1 ? 's' : ''}: ${multiDatePreview.map(shortDateLabel).join(', ')}`}
          </p>
          {multiDatePreview.length > 10 ? <p className="lo-er">That is {multiDatePreview.length} notifications. Please check that you want this many.</p> : null}
        </>
      ) : null}
    </div>
  );
}

const CSS = `
.md{display:grid;gap:14px;justify-items:start}.md p{margin:0}
.md-l{display:grid;gap:8px;justify-items:start}.md-l>div{display:flex;align-items:center;gap:4px}.md-l .lo-i{width:230px}
.md-r{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;width:100%}
`;
