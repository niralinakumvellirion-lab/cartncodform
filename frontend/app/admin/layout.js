import { Suspense } from 'react';
import SuspendedGate from './components/SuspendedGate';
import PlanGate from './components/PlanGate';
import AdminNav from './components/AdminNav';
import Tour from './guide/Tour';
import InlineStyle from '../components/InlineStyle';
import { displayFont, landingFont } from '../components/landing/font';
import { lookCss } from './look/styles';

// The shopify-api-key meta, the App Bridge script and the Inter font now go in <head> from the root layout
// (app/components/AdminHead.js, phase 78 — Built for Shopify 3.1.1). The key is per store (phase 84a).
// Phase 110: one 6-group menu + the group's pages for every admin page (components/AdminNav.jsx). .ad-b makes room
// for that list (components/navStyles.js).
// Phase 180: the walkthrough (guide/Tour.jsx) stays open here while it moves from page to page.
// Phase 172: a button's text stays on one line, whatever is next to it. Only buttons and button-like links that hold
// plain text (with or without an icon): cards and rows hold elements and wrap as before. :where() adds no weight, so
// any style on a button still wins. Store previews (inert) show the seller's own words the way the store does.
// Phase 191: every page has the Automation page's look: its styles and fonts are set here, its parts are in look/.
const LOOK = lookCss(landingFont.style && landingFont.style.fontFamily);
const ONE_LINE = ':where(:not(:has(:not(svg, svg *))):not([inert] *))';
const BUTTON_CSS = `button${ONE_LINE}, a:where([class*=btn], [style*=border-radius])${ONE_LINE} { white-space: nowrap; }`;

export default function AdminLayout({ children }) {
  return (
    <>
      <InlineStyle css={BUTTON_CSS} />
      <InlineStyle css={LOOK} />
      <SuspendedGate>
        <PlanGate>
          <Suspense fallback={null}><AdminNav /></Suspense>
          <div className={`ad-b ${landingFont.className} ${displayFont.variable}`}>{children}</div>
          <Tour />
        </PlanGate>
      </SuspendedGate>
    </>
  );
}
