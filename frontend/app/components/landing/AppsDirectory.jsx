'use client';

import { useRef } from 'react';
import AppIcon from './AppIcon';
import Icon from './icons';
import { GROUPS, ALL_APPS } from './content';

// Every app, short enough to fit one stacked card: each tile is the app's name and the separate app it
// replaces. What each one does opens in a sheet: from the "See what each app does" button, or from any app
// itself, which opens the sheet at that app.
//
// 21 apps fill the grid seven across on desktop and three across on tablet, so no row ends short. The button
// sits beside the heading, where it adds no height. Under 800 px both do not fit on two lines, so there it is
// under the list.

const slug = (name) => `app-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

function Replaces({ app, tile }) {
  const [article, ...rest] = app.replaces.split(' ');
  return (
    <>
      Replaces {article}{' '}
      {/* the narrow desktop tile gives the app its own line, so "app" is never left alone on one */}
      <span className={`text-stone-600 line-through decoration-stone-300 ${tile ? 'lg:block lg:text-balance' : ''}`}>{rest.join(' ')}</span>
    </>
  );
}

// A name that never breaks inside a word with a hyphen ("win-back").
const wholeWords = (name) =>
  name.split(/(\S+-\S+)/).map((part, i) => (i % 2 ? <span key={part} className="whitespace-nowrap">{part}</span> : part));

export default function AppsDirectory({ title }) {
  const sheet = useRef(null);
  const list = useRef(null);

  const open = (name) => {
    const d = sheet.current;
    if (!d) return;
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
    const row = name ? d.querySelector(`#${slug(name)}`) : null;
    if (list.current) list.current.scrollTop = row ? Math.max(0, row.offsetTop - 16) : 0;
  };
  const close = () => {
    const d = sheet.current;
    if (d && typeof d.close === 'function') d.close();
    else if (d) d.removeAttribute('open');
  };

  return (
    <>
      <div className="min-[800px]:flex min-[800px]:items-end min-[800px]:justify-between min-[800px]:gap-6 lg:gap-12">
        {title}
        <div className="hidden shrink-0 min-[800px]:block lg:max-w-[420px] lg:shrink">
          <ul className="hidden flex-wrap justify-end gap-x-5 gap-y-2 text-[13px] text-stone-600 lg:flex">
            {GROUPS.map((g) => (
              <li key={g.key} className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full" style={{ background: g.color }} />
                {g.name}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => open(null)}
            className="ml-auto flex items-center gap-2 whitespace-nowrap text-[15px] font-semibold text-[#0B0B12] underline-offset-4 hover:underline lg:mt-4"
          >
            See what each app does
            <Icon name="arrow" className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Desktop and tablet: one tile per app */}
      <ul data-apps-grid="" className="mt-10 hidden overflow-hidden rounded-2xl border border-stone-200 bg-stone-200 sm:grid sm:grid-cols-3 sm:gap-px lg:grid-cols-7">
        {ALL_APPS.map((a) => (
          <li key={a.name} className="bg-white">
            <button
              type="button"
              onClick={() => open(a.name)}
              className="flex h-full w-full flex-col p-5 text-left transition-colors hover:bg-stone-50 lg:px-3.5 lg:py-4 xl:px-5"
            >
              <span className="flex items-center gap-3 lg:flex-col lg:items-start lg:gap-2.5">
                <AppIcon app={a} size={34} />
                <span className="text-balance text-[15px] font-semibold leading-snug text-[#0B0B12]">{wholeWords(a.name)}</span>
              </span>
              <span className="mt-auto block pt-4 text-[12px] text-stone-400 lg:pt-3 lg:leading-[1.35]">
                <Replaces app={a} tile />
              </span>
            </button>
          </li>
        ))}
      </ul>

      {/* Phone: one line per app, by group */}
      <div className="mt-8 space-y-6 sm:hidden">
        {GROUPS.map((g) => (
          <div key={g.key}>
            <p className="flex items-center gap-2 text-[13px] font-medium text-stone-500">
              <span className="h-2 w-2 rounded-full" style={{ background: g.color }} />
              {g.name}
            </p>
            <ul className="mt-1.5 divide-y divide-stone-100 border-y border-stone-100">
              {g.apps.map((a) => (
                <li key={a.name}>
                  <button type="button" onClick={() => open(a.name)} className="flex w-full items-center gap-3 py-2 text-left">
                    <AppIcon app={{ ...a, color: g.color }} size={28} />
                    <span className="text-[15px] font-medium text-[#0B0B12]">{a.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => open(null)}
        className="mt-6 inline-flex h-11 items-center gap-2 rounded-full border border-stone-300 px-5 text-[14px] font-medium text-[#0B0B12] transition-colors hover:bg-stone-50 min-[800px]:hidden"
      >
        See what each app does
        <Icon name="arrow" className="h-4 w-4" />
      </button>

      {/* data-lenis-prevent: the sheet scrolls itself, the page behind it does not */}
      <dialog
        ref={sheet}
        data-lenis-prevent=""
        aria-labelledby="apps-sheet-title"
        onClick={(e) => {
          if (e.target === sheet.current) close();
        }}
        className="m-0 h-full max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-[#0B0B12]/60 backdrop:backdrop-blur-sm sm:m-auto sm:h-auto sm:max-h-[85vh] sm:max-w-[760px]"
      >
        <div className="flex h-full flex-col bg-white sm:max-h-[85vh] sm:rounded-3xl">
          <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 sm:px-7">
            <h2 id="apps-sheet-title" className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[#0B0B12]">
              What each app does
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="flex h-9 w-9 items-center justify-center rounded-full text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900"
            >
              <Icon name="close" className="h-5 w-5" />
            </button>
          </div>
          <div ref={list} className="relative flex-1 overflow-y-auto overscroll-contain px-5 pb-6 sm:px-7">
            {GROUPS.map((g) => (
              <section key={g.key} aria-label={g.name} className="pt-6">
                <p className="flex items-center gap-2 text-[13px] font-medium text-stone-500">
                  <span className="h-2 w-2 rounded-full" style={{ background: g.color }} />
                  {g.name}
                </p>
                <ul className="mt-2 divide-y divide-stone-100">
                  {g.apps.map((a) => (
                    <li key={a.name} id={slug(a.name)} className="flex gap-4 py-4">
                      <AppIcon app={{ ...a, color: g.color }} size={36} />
                      <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:justify-between sm:gap-6">
                        <div>
                          <p className="text-[15px] font-semibold text-[#0B0B12]">{a.name}</p>
                          <p className="mt-0.5 text-[14px] leading-relaxed text-stone-600">{a.line}</p>
                        </div>
                        <p className="hidden shrink-0 text-[12px] text-stone-400 sm:block">
                          <Replaces app={a} />
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </dialog>
    </>
  );
}
