'use client';

import { APPS, appsOn, goalsLeft, stepById } from './guideData';
import { AppMark, Glyph, Pill } from './parts';

/** The dark band on Home: how many apps are on, and the walkthrough. title: the heading's tag. */
export function Hero({ guide, slim = false, as: Title = 'h1', onTour, onAdd }) {
  const on = appsOn(guide);
  const n = on.length;
  return (
    <section className={`gh${slim ? ' is-slim' : ''}`} aria-label="Your apps">
      <div>
        <Title className="gh-t">{n ? `${n} ${n === 1 ? 'app' : 'apps'} on.` : `All ${APPS.length} apps are yours.`} <span>{n ? `${APPS.length - n} more when you need them.` : 'Pick one to start.'}</span></Title>
        <div className="gh-acts">
          <Pill onClick={onTour}>Show me around</Pill>
          {goalsLeft(guide).length ? <button type="button" className="g-ghost gh-more" onClick={onAdd}>Add more</button> : null}
        </div>
      </div>
      <div className="gh-apps" aria-hidden="true">
        {APPS.map(([id, name, icon, color]) => <AppMark key={id} icon={icon} color={color} off={!on.includes(id)} title={name} />)}
      </div>
    </section>
  );
}

/** What the seller picked, step by step: on, waiting for Meta, or still to finish. */
export function Setup({ guide, onFinish }) {
  const ids = ['theme', ...guide.goals];
  return (
    <section className="dh-card" aria-label="Your setup" data-tour="setup">
      <h2 className="dh-cardh">Your setup</h2>
      <ul className="gh-list">
        {ids.map((id) => {
          const s = stepById[id];
          const done = guide.done.includes(id);
          return (
            <li key={id}>
              <AppMark icon={s.icon} color={s.color} /><span>{s.name}</span>
              {id === 'wa' && guide.whatsapp.waiting ? <small>Waiting for Meta</small>
                : done ? <span className="gh-on" role="img" aria-label="On" />
                  : <button type="button" aria-label={`Finish: ${s.name}`} onClick={() => onFinish(id)}>Finish</button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Up to three goals the store does not use yet. */
export function NextGoals({ guide, onPick }) {
  const left = goalsLeft(guide).slice(0, 3);
  if (!left.length) return null;
  return (
    <section className="dh-card gh-next" aria-label="Add more">
      {left.map((g) => (
        <button key={g.id} type="button" onClick={() => onPick(g.id)}><AppMark icon={g.icon} color={g.color} /><span>{g.name}</span><Glyph name="arrow" /></button>
      ))}
    </section>
  );
}
