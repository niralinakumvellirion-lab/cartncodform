'use client';

import { Children, useEffect, useRef } from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { createLiquid } from './liquid';

// Stacked cards. Every section is a card, inset from the screen edges with rounded corners, on the dark page.
// As you scroll, a card pins under the navbar and the next card slides up over it; the covered card shrinks
// and dims. You always see the edges of the last two cards stacked behind the one you are reading.
//
// Every card is at least one screen tall (the small viewport height, so phones do not jump when the address
// bar hides; at most MAX_CARD on a tall screen), with its content centred, so a card always covers the whole
// card under it. A card whose content is taller scrolls to its end, then pins with its bottom edge where
// every other card's bottom edge sits.
//
// The deck's top: a fixed layer between the navbar and the pin line, over every card (paintDeck). It draws
// the front card's rounded top edge and the edges of the two cards behind it, so the top of the stack looks
// the same whatever a card's height: a tall card's content scrolls, natively, under the front card's top edge.
// Nothing in a card moves by script while you scroll it, so nothing judders on a phone.
//
// Each card sits in a slot. JS puts an empty spacer under the card, as tall as the card should stay pinned
// (while the next card covers it, and while the one after covers that), and takes the same back with a
// negative margin, so page height and section positions do not change. It has to be a spacer: a sticky card
// only moves inside its slot's content box, so bottom padding would give it no room to stay pinned. Then the
// card lets go and slides away under the deck's top, fading out within FADE px. The card before the last lets
// go as soon as the last one covers it, and no card stays pinned past the end of the stack.
//
// The dark around the cards is liquid (liquid.js), and every card has a glass edge (its outer few px, see
// .srb-card in globals.css) that bends the liquid along it and turns into the card's colour going inward,
// the stacked edges at the top included. The light follows the pointer or finger, which also ripples the
// liquid. The liquid is drawn behind the cards (the deck's strip copies it); the glass edges on a canvas
// over the cards and the deck, so a card sliding over another has its whole edge. It runs at 30 frames a
// second when nothing moves and every frame while the page scrolls or a ripple spreads; with reduced motion
// it holds still and does not follow the pointer. Without WebGL the dark stays plain and the edges show it.
//
// Covered cards are marked `data-covered` and made inert. Every frame fires `stack:change`, so the navbar can
// check whether the page's own button is hidden under a card. Lenis (MIT) smooths wheel scrolling; touch
// scrolling stays native.
//
// Without JavaScript the cards are a plain list of rounded cards. With reduced motion there is no smooth
// scrolling and no shrinking, and the cards simply stack.

const SHRINK = 0.045; // per card stacked on top
const DIM = 0.28; // per card stacked on top: cards behind read as darker edges, not text
const APPROACH = 48; // px over which the front card's soft edge firms up as the next card comes up to the deck
const LIFT = 0.07; // the same for a dark card, which lightens instead: dimming dark on the dark page shows nothing
const FADE = 40;
const LIQUID_FRAME = 1000 / 30; // ms between frames of the liquid while nothing moves
const MAX_CARD = 820; // on a tall screen a card stays this tall, with the dark page below it

const sizes = () => {
  const wide = window.innerWidth >= 1024;
  // glass: the clear rim round every card (see .srb-card in globals.css, which must match)
  return { peek: wide ? 14 : 10, gap: wide ? 16 : 10, radius: wide ? 36 : 24, soft: wide ? 24 : 18, glass: wide ? 12 : 7 };
};

// A card's own background, for the deck's edges: the first colour found going into the card.
const colourOf = (card) => {
  let el = card.firstElementChild;
  while (el && !el.hasAttribute('data-shade')) {
    const c = window.getComputedStyle(el).backgroundColor;
    if (c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)') return c;
    el = el.firstElementChild;
  }
  return '#ffffff';
};

// Whether a card's colour is dark: under a card it lightens rather than dims.
const isDark = (colour) => {
  const m = String(colour).match(/\d+(\.\d+)?/g);
  if (!m || m.length < 3) return false;
  const [r, g, b] = m.map(Number);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 80;
};

// A CSS colour (rgb(), rgba() or #rrggbb) as [r, g, b], 0 to 255.
const rgbOf = (colour) => {
  const c = String(colour);
  if (c[0] === '#') return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const m = c.match(/\d+(\.\d+)?/g);
  return m && m.length >= 3 ? m.slice(0, 3).map(Number) : [255, 255, 255];
};

// The shade over a card stacked `depth` cards deep.
const shadeFor = (dark, depth) => ({ colour: dark ? '#ffffff' : '#0B0B12', opacity: (dark ? LIFT : DIM) * depth });

export default function Stack({ children }) {
  const slots = useRef([]);
  const main = useRef(null);
  const screen = useRef(null);
  const deck = useRef(null);
  const liquidBack = useRef(null);
  const liquidStrip = useRef(null);
  const liquidFront = useRef(null);
  const items = Children.toArray(children);

  useEffect(() => {
    const slotEls = slots.current.filter(Boolean);
    const cards = slotEls.map((s) => s.firstElementChild);
    const spacers = slotEls.map((s) => s.querySelector('[data-hold]'));
    const shades = cards.map((c) => c.querySelector('[data-shade]'));
    const header = document.querySelector('header');
    const still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const last = cards.length - 1;
    let navH = 0;
    let T = 0; // where every card pins: under the navbar, with room above it for two card edges
    let peek = 0;
    let gap = 0;
    let radius = 0;
    let soft = 0; // content sliding under the front card's top edge fades out over this many px
    let glass = 0;
    let side = 0;
    let width = 0;
    let colours = [];
    let darks = [];
    const deckEl = deck.current;
    const bands = deckEl ? [...deckEl.querySelectorAll('[data-band]')] : [];
    const strip = deckEl ? deckEl.querySelector('[data-strip]') : null;
    let heights = [];
    let tops = [];
    let holds = [];
    let covered = [];
    let frame = 0;

    // the liquid: null without WebGL
    const liquid = createLiquid(liquidBack.current, liquidStrip.current, liquidFront.current);
    const liquidCanvases = [liquidBack.current, liquidStrip.current, liquidFront.current];
    let liquidAt = 0; // when it was last drawn
    let liquidLoop = 0;
    let touchedAt = 0; // when a finger last moved the light
    const clock = (now) => (still ? 40 : 40 + now / 1000); // the liquid's time, s
    const drawLiquid = (now) => {
      if (!liquid) return;
      liquidAt = now;
      liquid.render(clock(now), window.scrollY);
    };
    const tickLiquid = (now) => {
      liquidLoop = requestAnimationFrame(tickLiquid);
      // a finger's light drifts back to rest a while after it lifts
      if (touchedAt && now - touchedAt > 2500) {
        touchedAt = 0;
        liquid.point(null);
      }
      // every frame while a ripple spreads or the light moves, else 30 a second
      if (liquid.busy(clock(now)) || now - liquidAt >= LIQUID_FRAME) drawLiquid(now);
    };
    // the pointer or a finger lights the glass and ripples the liquid
    const touchLiquid = (x, y, finger, force) => {
      const now = performance.now();
      liquid.point(x, y);
      liquid.drop(x, y, clock(now), window.scrollY, force);
      if (finger) touchedAt = now;
    };
    const onPointerMove = (e) => {
      if (e.pointerType === 'mouse') touchLiquid(e.clientX, e.clientY, false);
    };
    const onPointerDown = (e) => touchLiquid(e.clientX, e.clientY, e.pointerType !== 'mouse', true);
    const onTouchMove = (e) => {
      const t = e.touches && e.touches[0];
      if (t) touchLiquid(t.clientX, t.clientY, true);
    };
    const onPointerOut = (e) => {
      if (!e.relatedTarget && e.pointerType === 'mouse') liquid.point(null);
    };
    const liquidEvents = [
      ['pointermove', onPointerMove],
      ['pointerdown', onPointerDown],
      ['touchmove', onTouchMove],
      ['pointerout', onPointerOut],
    ];
    const sizeLiquid = () => {
      if (!liquid || !liquidBack.current) return;
      liquid.resize(liquidBack.current.clientWidth, liquidBack.current.clientHeight, navH, T + radius);
      drawLiquid(performance.now());
    };
    const dropLiquid = () => {
      liquidCanvases.forEach((c) => {
        if (c) c.style.display = 'none';
      });
      cancelAnimationFrame(liquidLoop);
    };
    if (liquid) {
      liquidCanvases.forEach((c) => {
        c.style.display = 'block';
      });
      liquidBack.current.addEventListener('webglcontextlost', dropLiquid);
      liquidFront.current.addEventListener('webglcontextlost', dropLiquid);
    }

    let lenis = null;
    if (!still) {
      try {
        lenis = new Lenis({ autoRaf: true, lerp: 0.1 });
      } catch (e) {
        lenis = null;
      }
    }

    // Where card i would be without its own transform: its slot's top, held at its pin point while pinned.
    const cardY = (i, slotTop) => (i === last ? slotTop : slotTop + Math.min(Math.max(tops[i] - slotTop, 0), holds[i]));

    const paint = () => {
      frame = 0;
      const slotTop = slotEls.map((s) => s.getBoundingClientRect().top);
      const p = cards.map((_, i) => {
        if (i === last) return 0;
        const start = tops[i] + heights[i] + gap; // the next card starts covering here
        return Math.min(1, Math.max(0, (start - cardY(i + 1, slotTop[i + 1])) / Math.max(1, start - T)));
      });
      cards.forEach((c, i) => {
        // released: scrolled up past where it pinned
        const gone = i === last ? 0 : Math.min(1, Math.max(0, tops[i] - cardY(i, slotTop[i])) / FADE);
        c.style.opacity = gone > 0 ? String(1 - gone) : '';
        const depth = p[i] + (i + 1 < last ? p[i + 1] : 0);
        if (!still) {
          c.style.transform = depth > 0 ? `scale(${1 - SHRINK * depth})` : '';
          c.style.transformOrigin = `50% ${T - tops[i]}px`;
          const shade = shadeFor(darks[i], depth);
          shades[i].style.backgroundColor = shade.colour;
          shades[i].style.opacity = String(shade.opacity);
        }
        const isCovered = p[i] >= 0.98;
        if (isCovered !== covered[i]) {
          covered[i] = isCovered;
          if (isCovered) {
            c.setAttribute('data-covered', '');
            c.setAttribute('inert', '');
          } else {
            c.removeAttribute('data-covered');
            c.removeAttribute('inert');
          }
        }
      });
      paintDeck(slotTop, p);
      window.dispatchEvent(new Event('stack:change'));
    };

    // The deck's top: a fixed layer between the navbar and the pin line, over every card. It draws the top
    // edges of the front card and the two behind it, so the stack looks the same however tall a card is:
    // a tall card's content scrolls (natively) under the front card's rounded top edge.
    // Front: the last card whose top has reached the pin line. q: how far the next card has covered it.
    function paintDeck(slotTop, p) {
      if (!deckEl) return;
      let f = 0;
      cards.forEach((_, i) => {
        if (cardY(i, slotTop[i]) <= T + 0.5) f = i;
      });
      const q = f < last ? p[f] : 0;
      const nextTop = f < last ? cardY(f + 1, slotTop[f + 1]) : Infinity;
      const edge = T + radius + soft; // where the front card's soft edge ends
      // Once the next card's top is inside the deck, it is drawn too, and the front card stays solid down to
      // it: two soft edges over each other would show the darker one through, and the arriving card's own
      // shadow would show through the front card's soft edge. While the next card comes up to the deck, the
      // front card's soft edge firms up, so nothing jumps when the next card's top is drawn.
      const arriving = nextTop < edge;
      const firm = arriving ? 1 : Math.min(1, Math.max(0, (edge + APPROACH - nextTop) / APPROACH));
      const layers = [
        { k: f - 2, y: T - peek * (2 + q), end: T + radius, depth: 2 + q, alpha: 1 - q },
        { k: f - 1, y: T - peek * (1 + q), end: T + radius, depth: 1 + q, alpha: 1 },
        // the front card: solid under the next card's rounded corners once that is drawn
        { k: f, y: T - peek * q, end: arriving ? nextTop + radius : edge, depth: q, alpha: 1, fade: arriving ? 0 : 1 - firm },
        // the next card: solid past its rounded corners, then fading into the card itself
        { k: f + 1, y: nextTop, end: nextTop + radius + soft, depth: 0, alpha: arriving ? 1 : 0, fade: 1 },
      ];
      if (liquid) {
        // the cards' outlines as drawn: the deck's edges on top, the real cards below, and the next card
        const outline = (k, top, depth) => {
          const y0 = cardY(k, slotTop[k]);
          const s = still ? 1 : 1 - SHRINK * (p[k] + (k + 1 < last ? p[k + 1] : 0));
          const oy = y0 + (T - tops[k]);
          const inset = still ? 0 : (width * SHRINK * depth) / 2;
          return [side + inset, top, side + width - inset, oy + (y0 + heights[k] - oy) * s];
        };
        const boxes = layers.map(({ k, y, depth }) => (k >= 0 && k <= last ? outline(k, y, depth) : null));
        const drawn = layers.map((l, n) => n).filter((n) => boxes[n] && (layers[n].alpha > 0 || n === 3));
        // each card's colour as it shows at its edge, shade included: the glass turns into it going inward
        const tints = drawn.map((n) => {
          const { k, depth } = layers[n];
          const shade = shadeFor(darks[k], still ? 0 : depth);
          const a = Math.min(0.8, shade.opacity);
          const [c, sh] = [rgbOf(colours[k]), rgbOf(shade.colour)];
          return c.map((v, i) => v + (sh[i] - v) * a);
        });
        // the card going out at the back fades, glass edge and all
        liquid.shapes(drawn.map((n) => boxes[n]), radius, glass, tints, drawn[0] === 0 ? layers[0].alpha : 1);
        drawLiquid(performance.now());
      }
      layers.forEach(({ k, y, end, depth, alpha, fade = 0 }, n) => {
        const band = bands[n];
        if (k < 0 || k > last || alpha <= 0) {
          band.style.display = 'none';
          return;
        }
        const inset = still ? 0 : (width * SHRINK * depth) / 2;
        band.style.display = 'block';
        band.style.top = `${y - navH}px`;
        band.style.height = `${Math.max(0, end - y)}px`;
        const mask = fade > 0 ? `linear-gradient(#000 calc(100% - ${soft}px), rgba(0,0,0,${(1 - fade).toFixed(3)}))` : '';
        band.style.maskImage = mask;
        band.style.webkitMaskImage = mask;
        band.style.left = `${side + inset}px`;
        band.style.right = `${side + inset}px`;
        band.style.opacity = alpha < 1 ? String(alpha) : '';
        // the card's colour fills inside its glass rim; the rim stays clear, over the liquid
        const fill = band.firstElementChild;
        fill.style.backgroundColor = colours[k];
        const shade = shadeFor(darks[k], still ? 0 : depth); // as the card itself: no shade with reduced motion
        fill.firstElementChild.style.backgroundColor = shade.colour;
        fill.firstElementChild.style.opacity = String(Math.min(0.8, shade.opacity));
      });
    }

    const measure = () => {
      ({ peek, gap, radius, soft, glass } = sizes());
      navH = header ? header.getBoundingClientRect().height : 0;
      T = navH + gap + 2 * peek;
      if (main.current) main.current.style.paddingTop = `${T - navH}px`;
      const slotBox = slotEls[0] ? slotEls[0].getBoundingClientRect() : { left: 0, width: 0 };
      side = slotBox.left;
      width = slotBox.width;
      colours = cards.map(colourOf);
      darks = colours.map(isDark);
      if (deckEl) {
        deckEl.style.display = 'block';
        deckEl.style.top = `${navH}px`;
        // room for the next card's top: drawn from up to the front card's soft edge, down past its corners
        deckEl.style.height = `${T + 2 * (radius + soft) - navH}px`;
        // down past the pin line by a corner's height: behind the edges' rounded corners and clear rims, the
        // cards under them (which can be taller) must not show
        strip.style.height = `${T + radius - navH}px`;
        if (liquidStrip.current) liquidStrip.current.style.height = `${T + radius - navH}px`;
        bands.forEach((b) => {
          b.style.borderTopLeftRadius = `${radius}px`;
          b.style.borderTopRightRadius = `${radius}px`;
          const fill = b.firstElementChild;
          fill.style.left = `${glass}px`;
          fill.style.right = `${glass}px`;
          fill.style.top = `${glass}px`;
          fill.style.borderTopLeftRadius = `${radius - glass}px`;
          fill.style.borderTopRightRadius = `${radius - glass}px`;
        });
      }
      const vh = (screen.current && screen.current.getBoundingClientRect().height) || window.innerHeight;
      const minH = Math.max(0, Math.min(vh - gap - T, MAX_CARD));
      const bottom = T + minH; // where every card's bottom edge sits once it pins
      cards.forEach((c) => {
        c.style.minHeight = `${minH}px`;
      });
      heights = cards.map((c) => c.offsetHeight);
      tops = heights.map((h) => Math.min(T, bottom - h));
      // scroll it takes the next card to slide over card i up to the pin line
      const cover = heights.map((h, i) => tops[i] + h + gap - T);
      // where each card starts in the stack, and where the stack ends
      const starts = heights.map((_, i) => heights.slice(0, i).reduce((sum, h) => sum + h + gap, 0));
      const end = starts[last] + heights[last];
      holds = cards.map((_, i) => {
        if (i === last) return 0;
        const hold = i + 1 < last ? cover[i] + cover[i + 1] : cover[i];
        return Math.max(0, Math.min(hold, end - starts[i] - heights[i]));
      });
      for (let i = 0; i < last; i += 1) {
        cards[i].style.position = 'sticky';
        cards[i].style.top = `${tops[i]}px`;
        spacers[i].style.height = `${holds[i]}px`;
        slotEls[i].style.marginBottom = `-${holds[i]}px`;
      }
      sizeLiquid();
      paint();
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };

    // A link to a section goes to where its card pins, not to where a pinned card happens to sit.
    // Where the card of the section named by `hash` pins, or null if no card holds that section.
    const pinOf = (hash) => {
      if (!hash || hash.length < 2) return null;
      const target = document.getElementById(decodeURIComponent(hash.slice(1)));
      const i = slotEls.findIndex((s) => s.contains(target));
      return i < 0 ? null : Math.max(0, slotEls[i].getBoundingClientRect().top + window.scrollY - T);
    };
    const onClick = (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a[href*="#"]') : null;
      if (!a) return;
      const url = new URL(a.getAttribute('href'), window.location.href);
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname) return;
      const y = pinOf(url.hash);
      if (y === null) return;
      e.preventDefault();
      if (lenis) lenis.scrollTo(y);
      else window.scrollTo({ top: y, behavior: still ? 'auto' : 'smooth' });
      window.history.pushState(null, '', url.hash);
    };
    // Arriving with a section in the address (/#pricing from another page): the browser's own jump runs
    // before the cards are measured and lands on the wrong card, so jump again once they are, and once
    // the page has loaded. Stops as soon as the visitor scrolls.
    let arrived = false;
    const jumpToHash = () => {
      if (arrived) return;
      const y = pinOf(window.location.hash);
      if (y === null) return;
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
      window.scrollTo(0, y);
    };
    const settle = () => {
      arrived = true;
    };

    measure();
    jumpToHash();
    const nextFrame = requestAnimationFrame(jumpToHash);
    window.addEventListener('load', jumpToHash);
    ['wheel', 'touchstart', 'keydown'].forEach((t) => window.addEventListener(t, settle, { passive: true, once: true }));
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    document.addEventListener('click', onClick);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) cards.forEach((c) => ro.observe(c));
    // the liquid's canvas follows the viewport (a phone's address bar hiding and showing)
    const liquidRo = liquid && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sizeLiquid) : null;
    if (liquidRo) liquidRo.observe(liquidBack.current);
    if (liquid && !still) {
      liquidLoop = requestAnimationFrame(tickLiquid);
      liquidEvents.forEach(([type, fn]) => window.addEventListener(type, fn, { passive: true }));
    }
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      document.removeEventListener('click', onClick);
      window.removeEventListener('load', jumpToHash);
      ['wheel', 'touchstart', 'keydown'].forEach((t) => window.removeEventListener(t, settle));
      cancelAnimationFrame(nextFrame);
      if (ro) ro.disconnect();
      if (frame) cancelAnimationFrame(frame);
      if (lenis) lenis.destroy();
      if (liquidRo) liquidRo.disconnect();
      cancelAnimationFrame(liquidLoop);
      liquidEvents.forEach(([type, fn]) => window.removeEventListener(type, fn));
      if (liquid) {
        liquidBack.current?.removeEventListener('webglcontextlost', dropLiquid);
        liquidFront.current?.removeEventListener('webglcontextlost', dropLiquid);
        liquid.destroy();
      }
    };
  }, []);

  return (
    <main ref={main} data-stack="" className="flex flex-col gap-2.5 bg-[#0B0B12] px-2 pb-2.5 pt-2.5 lg:gap-4 lg:px-5 lg:pb-4 lg:pt-4">
      {/* the liquid in the dark around the cards (liquid.js); shown once WebGL draws it */}
      <canvas ref={liquidBack} data-liquid="" aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 hidden h-full w-full" />
      {/* measures the small viewport height (100svh) */}
      <div ref={screen} aria-hidden="true" className="pointer-events-none invisible fixed left-0 top-0 h-svh w-px" />
      {/* the deck's top, drawn over the cards (see paintDeck); shown once measured */}
      <div ref={deck} data-deck="" aria-hidden="true" className="pointer-events-none fixed inset-x-0 z-30 hidden overflow-hidden">
        <div data-strip="" className="absolute inset-x-0 top-0 bg-[#0B0B12]" />
        {/* the same liquid, copied over the strip: the strip has to hide the cards scrolling under it */}
        <canvas ref={liquidStrip} data-liquid="" className="absolute inset-x-0 top-0 hidden w-full" />
        {[0, 1, 2, 3].map((n) => (
          <div key={n} data-band="" className="absolute hidden overflow-hidden">
            {/* the card's colour, inside its glass edge */}
            <div data-fill="" className="absolute bottom-0 overflow-hidden">
              <div className="absolute inset-0 bg-[#0B0B12] opacity-0" />
            </div>
          </div>
        ))}
      </div>
      {/* each card's glass edge, over the cards and the deck */}
      <canvas
        ref={liquidFront}
        data-liquid=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[35] hidden h-full w-full"
      />
      {items.map((child, i) => (
        <div
          key={child.key ?? i}
          ref={(el) => {
            slots.current[i] = el;
          }}
          data-slot=""
          className="relative"
          style={{ zIndex: i + 1 }}
        >
          <div
            data-card=""
            className="srb-card relative overflow-hidden rounded-[24px] shadow-[0_-6px_20px_-12px_rgba(0,0,0,0.3)] lg:rounded-[36px]"
          >
            {child}
            <div data-shade="" aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[#0B0B12] opacity-0" />
          </div>
          {i < items.length - 1 && <div data-hold="" aria-hidden="true" />}
        </div>
      ))}
    </main>
  );
}
