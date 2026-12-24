'use client';

import { useCallback, useEffect, useState } from 'react';
import { getOnboarding, saveOnboardingStep } from '../lib/onboardingApi';
import { readEmbedActive } from '../lib/embedStatus';
import { activateEmbedUrl } from '../../../lib/themeEditor';

/**
 * The one setup step a store must do: switch the app on in its theme (the app embed). Shared by the
 * Dashboard's first visit and the setup card.
 * What the theme says wins; the saved step only counts when Shopify can't tell us.
 * done: null while not known (loading, or the state could not be loaded), then true / false.
 */
export default function useEmbedSetup(shop) {
  const [saved, setSaved] = useState(null);
  const [live, setLive] = useState(null);
  const [opened, setOpened] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!shop) return undefined;
    let cancelled = false;
    getOnboarding(shop)
      .then((s) => { if (!cancelled && s && s.steps) setSaved(!!s.steps.embed); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [shop]);

  // Phase 78: check the theme ourselves (App Bridge app.extensions()) on load and whenever the merchant comes
  // back to this tab from the theme editor. Unknown → keep what we had.
  useEffect(() => {
    if (!shop) return undefined;
    let cancelled = false;
    const check = () => {
      readEmbedActive().then((on) => { if (!cancelled && on !== null) setLive(on); });
    };
    check();
    window.addEventListener('focus', check);
    return () => { cancelled = true; window.removeEventListener('focus', check); };
  }, [shop]);

  // On in the theme but not recorded yet: record the step.
  useEffect(() => {
    if (!shop || live !== true || saved !== false) return;
    setSaved(true);
    saveOnboardingStep(shop, 'embed', true).catch(() => {});
  }, [shop, live, saved]);

  const done = live === null ? saved : live;

  const openEditor = useCallback(() => {
    window.open(activateEmbedUrl(shop), '_blank');
    setOpened(true);
  }, [shop]);

  const markDone = useCallback(async () => {
    setSaving(true);
    setError('');
    try {
      await saveOnboardingStep(shop, 'embed', true);
      setSaved(true);
      setLive(true); // trust the merchant until the next check of the theme
    } catch {
      setError('Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }, [shop]);

  return { done, opened, saving, error, openEditor, markDone };
}
