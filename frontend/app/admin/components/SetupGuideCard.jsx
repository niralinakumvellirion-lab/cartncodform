'use client';

import useEmbedSetup from './useEmbedSetup';

/**
 * Home's card for a store whose theme switch (app embed) is off, in the look of dashboard/homeParts.jsx. Hidden
 * while loading, on an error, and once the step is done. A new store has the same step in its setup guide
 * (guide/Guide.jsx), with the same words.
 */
export default function SetupGuideCard({ shop }) {
  const { done, opened, saving, error, openEditor, markDone } = useEmbedSetup(shop);
  if (!shop || done !== false) return null;

  return (
    <section className="dh-card dh-off" aria-labelledby="ccf-setup-guide">
      <h2 id="ccf-setup-guide">Switch the app on in your theme</h2>
      <div>
        <button type="button" className={`dh-btn${opened ? '' : ' is-quiet'}`} onClick={markDone} disabled={saving}>{saving ? 'Saving…' : 'I pressed Save'}</button>
        <button type="button" className="dh-btn is-pri" onClick={openEditor}>Open my theme</button>
      </div>
      {error ? <p role="alert">{error}</p> : null}
    </section>
  );
}
