'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { saveOnboardingStep } from '../lib/onboardingApi';
import { readBlocks } from '../lib/embedStatus';
import { activateEmbedUrl, addProductBlockUrl } from '../../../lib/themeEditor';

export const EMBED = 'push-notifications';
const CHECK_MS = 2500;

/**
 * Which of our blocks are in the seller's theme, for the setup guide. Shopify is asked on load, when the seller
 * comes back from the theme editor, and every few seconds while we wait for them to press Save there.
 * isOn(handle): in the theme, or the seller said they pressed Save.
 * waiting: the handle whose editor is open. claim(handle): "I pressed Save".
 */
export default function useThemeBlocks(shop, savedOn = []) {
  const [live, setLive] = useState(null); // { handle: bool } | null = Shopify can't tell
  const [claimed, setClaimed] = useState(() => new Set(savedOn));
  const [waiting, setWaiting] = useState('');
  const recorded = useRef(savedOn.includes(EMBED));

  const check = useCallback(async () => {
    const b = await readBlocks();
    if (b) setLive(b);
  }, []);

  useEffect(() => {
    if (!shop) return undefined;
    const back = () => { if (document.visibilityState !== 'hidden') check(); };
    check();
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => { window.removeEventListener('focus', back); document.removeEventListener('visibilitychange', back); };
  }, [shop, check]);

  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(() => { if (document.visibilityState !== 'hidden') check(); }, CHECK_MS);
    return () => clearInterval(t);
  }, [waiting, check]);

  const isOn = useCallback((handle) => claimed.has(handle) || !!(live && live[handle]), [claimed, live]);

  // The app embed is a setup step of its own on the server: record it once.
  const embedOn = isOn(EMBED);
  useEffect(() => {
    if (!shop || !embedOn || recorded.current) return;
    recorded.current = true;
    saveOnboardingStep(shop, 'embed', true).catch(() => { recorded.current = false; });
  }, [shop, embedOn]);

  useEffect(() => { if (waiting && isOn(waiting)) setWaiting(''); }, [waiting, isOn]);

  /** Straight from a click, or the browser blocks the new tab. */
  const open = useCallback((handle) => {
    window.open(handle === EMBED ? activateEmbedUrl(shop) : addProductBlockUrl(shop, handle), '_blank');
    setWaiting(handle);
  }, [shop]);
  const claim = useCallback((handle) => { setClaimed((s) => new Set(s).add(handle)); setWaiting(''); }, []);

  return { isOn, waiting, open, claim, stopWaiting: useCallback(() => setWaiting(''), []) };
}
