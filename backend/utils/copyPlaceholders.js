'use strict';

/**
 * Phase 169: AI copy sometimes ends with a made-up button, "Return to your cart → [Return to Cart]", or a
 * blank to fill in, "Hi [Name],". The real button is added by the email design and nothing fills in blanks,
 * so the shopper would read the brackets. cleanPlaceholders() takes them out and tidies what is left.
 */
const PLACEHOLDER = /\[[^\][\n]{1,60}\](?:\([^)\s]*\))?|\{\{?[^{}\n]{1,60}\}?\}/g;
const DANGLING = /[ \t]*(?:→|➡️?|👉|»|-+>|=>|:)[ \t]*$/u;

function cleanPlaceholders(text) {
  const s = String(text || '');
  if (!s.match(PLACEHOLDER)) return s;
  const lines = [];
  for (const line of s.split('\n')) {
    const cleaned = line.replace(PLACEHOLDER, '');
    if (cleaned === line) { lines.push(line); continue; }
    const tidy = cleaned.replace(DANGLING, '').replace(/[ \t]+([,.!?;:])/g, '$1').replace(/[ \t]{2,}/g, ' ').trim();
    if (/[\p{L}\p{N}]/u.test(tidy)) { lines.push(tidy); continue; }
    // The line was only the placeholder: an arrow or colon left on the line above pointed at it.
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].trim()) { lines[i] = lines[i].replace(DANGLING, ''); break; }
    }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

module.exports = { cleanPlaceholders };
