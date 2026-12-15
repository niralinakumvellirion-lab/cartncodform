/**
 * Root layout for /platform/* pages.
 * - Loads Manrope and JetBrains Mono via Google Fonts (no next/font — the
 *   project does not use it elsewhere).
 * - No App Bridge, no Shopify scripts.
 */

// Set as raw HTML, not as text children: React escapes text on the server ('Manrope' → &#x27;Manrope&#x27;),
// browsers keep <style> content as written, and the mismatch made React throw away the server HTML of
// every platform page (hydration errors #418/#423/#425). Constant string only.
const FONT_CSS = `
  .platform-root { font-family: 'Manrope', sans-serif; }
  .platform-mono  { font-family: 'JetBrains Mono', monospace; }
`;

export default function PlatformLayout({ children }) {
  return (
    <>
      {/* Google Fonts — Manrope (UI) + JetBrains Mono (code/mono spans) */}
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      {/* eslint-disable-next-line react/no-unknown-property */}
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link
        href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap"
        rel="stylesheet"
      />
      <style dangerouslySetInnerHTML={{ __html: FONT_CSS }} />
      <div className="platform-root min-h-screen bg-[#F6F7F9] text-[#171A22]">
        {children}
      </div>
    </>
  );
}
