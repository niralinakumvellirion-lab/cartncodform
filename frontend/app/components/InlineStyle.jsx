/**
 * <style> for CSS written in code. Use it instead of a <style> tag with the CSS as its children.
 *
 * React escapes text children in server HTML (> → &gt;, ' → &#x27;, " → &quot;, & → &amp;), but browsers
 * keep <style> content as written: the server CSS was broken (`.a&gt;b`) and hydration failed ("Text
 * content does not match", React then re-renders the whole document on the client). Raw HTML avoids both.
 * "</" is written "<\/" (same meaning inside CSS strings) so no CSS text can close the tag early.
 */
export function rawCss(css) {
  return String(css ?? '').replace(/<\//g, '<\\/');
}

export default function InlineStyle({ css }) {
  return <style dangerouslySetInnerHTML={{ __html: rawCss(css) }} />;
}
