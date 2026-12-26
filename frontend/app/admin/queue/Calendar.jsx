'use client';

// The Queue's calendar: a month with the festivals and the planned messages, and under it the day that is picked.
import { Button, Icon } from '../look';
import { dateOf, daysShown, farOff, longDay } from './dates';
import { MessageRow, WAYS, nameOf, useDragProps, wayOf } from './parts';

const PLUS = 'M12 5v14M5 12h14';

const festivalsOn = (festivals, day) => festivals.filter((f) => String(f.date).slice(0, 10) === day);

/**
 * days: Map of day to its messages. drag: { item, over, start, end, enter, leave, drop }.
 * A message can be dragged to another day, today or later; a sent one makes a new draft there.
 */
export function MonthGrid({ month, today, day, days, festivals, drag, onDay, onMessage }) {
  const dragProps = useDragProps({ onStart: drag.start, onEnd: drag.end });
  return (
    <div className={`qu-cal t-look${drag.item ? ' is-drag' : ''}`}>
      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <span key={d} className="qu-wd">{d}</span>)}
      {daysShown(month).map((d) => {
        const date = dateOf(d);
        const past = d < today;
        const items = days.get(d) || [];
        const named = festivalsOn(festivals, d);
        const says = [longDay(d), ...named.map((f) => f.name), items.length ? `${items.length} ${items.length === 1 ? 'message' : 'messages'}` : ''].filter(Boolean).join(', ');
        const cls = ['qu-c', date.getMonth() !== month.getMonth() && 'is-out', past && 'is-past', d === today && 'is-today', d === day && 'is-now', drag.over === d && 'is-over'].filter(Boolean).join(' ');
        const takes = !!drag.item && !past;
        return (
          <div key={d} className={cls}
            onDragOver={(e) => {
              if (!takes) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (drag.over !== d) drag.enter(d);
            }}
            onDragLeave={(e) => { if (drag.over === d && !e.currentTarget.contains(e.relatedTarget)) drag.leave(); }}
            onDrop={(e) => { e.preventDefault(); if (takes) drag.drop(d); }}>
            <button type="button" className="qu-cb" aria-label={says} aria-pressed={d === day} onClick={() => onDay(d)} />
            <b>{date.getDate()}</b>
            {named.map((f) => <span key={f.name} className="qu-f t-offer" data-testid="festival-name" title={f.name}>{f.name.replace(/\s*\(.*\)$/, '')}</span>)}
            {items.length ? (
              <span className="qu-is">
                {items.map((item) => {
                  const way = WAYS[wayOf(item)];
                  return (
                    <button type="button" key={item._id} tabIndex={-1} title={nameOf(item)} aria-label={`${way.name}: ${nameOf(item)}`}
                      className={`qu-i ${way.tone}${item.status === 'sent' || item.status === 'cancelled' ? ' is-done' : ''}${drag.item && drag.item._id === item._id ? ' is-off' : ''}`}
                      onClick={() => onMessage(d, item)} {...dragProps(item)}>
                      <Icon name={way.icon} /><i>{nameOf(item)}</i>
                    </button>
                  );
                })}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** The picked day: its festival, its messages, and adding one. x: MessageRow's, with write(way), pickFestival(). */
export function DayList({ day, items, festivals, picked, drag, x }) {
  const dragProps = useDragProps({ onStart: drag.start, onEnd: drag.end });
  const named = festivalsOn(festivals, day);
  const past = day < x.today;
  return (
    <section className="qu-day" aria-label={longDay(day)}>
      <h2 className="lo-h">{longDay(day)}<small>{farOff(day, x.today)}</small></h2>
      <ul>
        {named.map((f) => (
          <li key={f.name} className={`lo-ro t-offer${picked === f.name ? ' is-now' : ''}`}>
            <div className="lo-rw">
              <span className="lo-sq"><Icon name="gift" />{f.imageUrl ? <img src={f.imageUrl} alt="" onError={(e) => { e.target.style.display = 'none'; }} /> : null}</span>
              <button type="button" className="lo-nm" aria-pressed={picked === f.name} onClick={() => x.pickFestival(f)}>{f.name}</button>
              <span className="lo-co">Festival</span>
            </div>
          </li>
        ))}
        {items.map((item) => (
          <MessageRow key={item._id} item={item} on={picked === item._id} x={x} drag={dragProps(item)} moving={drag.item && drag.item._id === item._id} />
        ))}
        {past ? (items.length ? null : <li className="qu-none">Nothing was planned for this day.</li>) : (
          <li className="qu-add" role="group" aria-label="Add a message">
            <span className="lo-sq"><Icon d={PLUS} /></span><b>Add a message</b>
            {Object.entries(WAYS).map(([way, w]) => <Button key={way} kind="l" small onClick={() => x.write(way)}>{w.name}</Button>)}
          </li>
        )}
      </ul>
    </section>
  );
}
