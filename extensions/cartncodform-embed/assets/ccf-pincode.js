/* ccf-pincode.js — "Pincode checker", CartnCodForm (phase 130).
   One field on the product page. At the sixth digit it asks the app and shows the city in the field, then an
   ESTIMATED delivery date and whether Cash on Delivery is available, or that the store doesn't deliver there.
   Off in the app -> nothing shows. In the theme editor the real box always shows, with a sample pincode.
   The last pincode is kept in this browser only (localStorage), so the next product shows its date at once.
   Settings: GET /apps/cartncodform/pincode-checker/config; answers: POST .../check.
   The admin preview (frontend PincodeChecker.jsx) mirrors this look. */
(function () {
  'use strict';

  var PROXY = '/apps/cartncodform/pincode-checker';
  var KEY = 'ccf_pincode';
  var SAMPLE = '395010';
  var TRY_AGAIN = 'We couldn’t check this pincode right now. Please try again.';
  var SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var ICON = {
    pin: SVG + '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    truck: SVG + '<path d="M3 6h11v10H3zM14 9.5h4l3 3.5v3h-7z"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>',
    cash: SVG + '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 12h.01M17.5 12h.01"/></svg>',
    stop: SVG + '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16h.01"/></svg>'
  };
  var count = 0;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function remembered() {
    try { return String(localStorage.getItem(KEY) || '').replace(/\D/g, '').slice(0, 6); } catch (e) { return ''; }
  }
  function remember(pin) {
    try { localStorage.setItem(KEY, pin); } catch (e) {}
  }

  function injectStyles() {
    if (document.getElementById('ccf-pin-styles')) return;
    var s = document.createElement('style');
    s.id = 'ccf-pin-styles';
    s.textContent = [
      '.ccf-pin,.ccf-pin *{box-sizing:border-box}',
      '.ccf-pin [hidden]{display:none!important}',
      '.ccf-pin-box{margin:16px 0;font-family:inherit;font-size:14px;line-height:1.4;letter-spacing:normal;color:#1A1A1A}',
      '.ccf-pin-label{display:block;margin:0 0 8px;font-size:14px;font-weight:600;letter-spacing:normal;text-transform:none;color:inherit}',
      '.ccf-pin-field{display:flex;align-items:center;gap:10px;height:46px;padding:0 14px;border:1px solid #D4D4D4;border-radius:8px;background:#fff}',
      // Themes style bare `svg` (width: 100%, a fill, a margin): keep the icons 20px and outlined.
      '.ccf-pin-box svg{flex:none;display:block;width:20px!important;height:20px!important;max-width:none;margin:0;fill:none!important}',
      '.ccf-pin-field:focus-within{border-color:#1A1A1A}',
      '.ccf-pin-field svg{color:#555}',
      // !important: themes style every input; this one sits inside our own field
      '.ccf-pin-box .ccf-pin-input{flex:1;min-width:0;width:auto;height:100%;min-height:0;margin:0;padding:0;border:0!important;outline:0;background:none!important;box-shadow:none!important;font:inherit;font-size:16px!important;letter-spacing:.02em;color:#1A1A1A;-webkit-appearance:none;appearance:none}',
      '.ccf-pin-box .ccf-pin-input::placeholder{color:#767676;letter-spacing:0;opacity:1}',
      '.ccf-pin-city{max-width:58%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#555}',
      '.ccf-pin-out{display:flex;flex-wrap:wrap;gap:8px 28px;margin-top:12px}',
      '.ccf-pin-row{display:flex;align-items:center;gap:10px}',
      '.ccf-pin-row b{font-weight:650}',
      '.ccf-pin-yes svg{color:#15803D}',
      '.ccf-pin-no svg{color:#6B6B6B}',
      '.ccf-pin-bad{color:#B42318}'
    ].join('');
    document.head.appendChild(s);
  }

  function row(cls, icon, text, strong) {
    var r = el('div', 'ccf-pin-row ' + cls);
    r.innerHTML = ICON[icon]; // our own markup only; the text below goes in as text
    var t = el('span', '', text);
    if (strong) t.appendChild(el('b', '', strong));
    r.appendChild(t);
    return r;
  }

  function mount(root, design) {
    injectStyles();
    count += 1;
    var id = 'ccf-pin-input-' + count;
    var box = el('div', 'ccf-pin-box');
    var label = el('label', 'ccf-pin-label', root.getAttribute('data-label') || 'Check delivery date');
    label.htmlFor = id;
    var field = el('div', 'ccf-pin-field');
    field.innerHTML = ICON.pin;
    var input = el('input', 'ccf-pin-input');
    input.id = id;
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'postal-code';
    input.maxLength = 7; // "395 010"
    input.placeholder = 'Enter pincode';
    var city = el('span', 'ccf-pin-city');
    field.appendChild(input);
    field.appendChild(city);
    var out = el('div', 'ccf-pin-out');
    out.setAttribute('aria-live', 'polite');
    out.hidden = true;
    box.appendChild(label);
    box.appendChild(field);
    box.appendChild(out);
    root.textContent = '';
    root.appendChild(box);

    var asked = '';
    function show(rows, place) {
      city.textContent = place || '';
      out.textContent = '';
      rows.forEach(function (r) { out.appendChild(r); });
      out.hidden = !rows.length;
    }
    function answer(d) {
      if (!d.found) { input.setAttribute('aria-invalid', 'true'); show([row('ccf-pin-bad', 'stop', d.error || TRY_AGAIN)]); return; }
      var place = [d.city, d.state].filter(function (v, i, l) { return v && l.indexOf(v) === i; }).join(', ');
      if (!d.deliver) { show([row('ccf-pin-bad', 'stop', d.message)], place); return; }
      var rows = [row('ccf-pin-yes', 'truck', 'Estimated delivery by ', d.dateText)];
      if (d.cod === true) rows.push(row('ccf-pin-yes', 'cash', 'Cash on Delivery available'));
      else if (d.cod === false) rows.push(row('ccf-pin-no', 'cash', 'Cash on Delivery not available'));
      show(rows, place);
    }
    function value() { return input.value.replace(/\D/g, ''); }
    function check() {
      var pin = value();
      if (pin === asked) return;
      input.removeAttribute('aria-invalid');
      asked = pin;
      if (pin.length !== 6) { show([]); return; }
      show([], 'Checking…');
      fetch(PROXY + '/check', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(design ? { pincode: pin, sample: true } : { pincode: pin })
      })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (pin !== value()) return; // the shopper has typed on
          if (!d || !d.ok) throw new Error('check');
          if (d.found && !design) remember(pin);
          answer(d);
        })
        .catch(function () {
          if (pin !== value()) return;
          asked = ''; // typing it again asks again
          show([row('ccf-pin-bad', 'stop', TRY_AGAIN)]);
        });
    }
    input.addEventListener('input', function () {
      var clean = input.value.replace(/[^\d ]/g, '');
      if (clean !== input.value) input.value = clean;
      check();
    });
    input.value = design ? SAMPLE : remembered();
    check();
  }

  function init(root) {
    if (root.getAttribute('data-ccf-ready')) return;
    root.setAttribute('data-ccf-ready', '1');
    var design = root.getAttribute('data-design-mode') === 'true';
    if (design) { mount(root, true); return; }
    fetch(PROXY + '/config', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.ok && d.enabled) mount(root, false); })
      .catch(function () {});
  }
  function initAll() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-ccf-pin]'), init);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll);
  else initAll();
  // The theme editor redraws a section after each change.
  document.addEventListener('shopify:section:load', initAll);
})();
