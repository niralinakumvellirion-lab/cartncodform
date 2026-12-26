(function() {
  'use strict';

  var BACKEND_URL = 'https://api.shopireachboost.com';

  // App Proxy URL - serves SW from same origin as store
  var PROXY_SW_URL = window.location.origin + '/apps/cartncodform/sw.js';

  var SHOP_DOMAIN = window.Shopify && window.Shopify.shop
    ? window.Shopify.shop
    : window.location.hostname;

  var TOKEN_KEY = 'ccf_fcm_token_' + SHOP_DOMAIN;
  var SUBSCRIBED_KEY = 'ccf_subscribed_' + SHOP_DOMAIN;

  // Phase 1 attribution — resolves which push notification (if any) this
  // session's storefront activity should be attributed to. Separate from
  // handlePushClickAttribution() below (which records the click itself and
  // stamps the Shopify cart for order-level attribution): this one persists
  // the job id across page loads for up to 7 days so ordinary trackEvent()
  // calls (revisit, add_to_cart, checkout, etc. — see /api/events) can carry
  // it too, feeding the AttributedEvent funnel model.
  function getAttributionJob() {
    try {
      // Check URL params first (fresh click)
      var params = new URLSearchParams(window.location.search);
      var jobFromUrl = params.get('ccf_job');
      if (jobFromUrl) {
        // Store in sessionStorage for subsequent pages
        localStorage.setItem('ccf_attribution_job', jobFromUrl);
        localStorage.setItem('ccf_attribution_ts', Date.now().toString());
        return jobFromUrl;
      }
      // Check sessionStorage (subsequent pages in same session)
      var storedJob = localStorage.getItem('ccf_attribution_job');
      var storedTs = localStorage.getItem('ccf_attribution_ts');
      if (storedJob && storedTs) {
        // 7-day attribution window
        var age = Date.now() - parseInt(storedTs, 10);
        if (age < 7 * 24 * 60 * 60 * 1000) return storedJob;
        // Expired - clear it
        localStorage.removeItem('ccf_attribution_job');
        localStorage.removeItem('ccf_attribution_ts');
      }
    } catch (e) {}
    return null;
  }


  // ============================================
  // SOFT PUSH PROMPT — intent triggers (Phase D)
  // ============================================
  // No timer. A small soft card is shown when ONE of four intent triggers
  // fires (first match wins, once per session). The native
  // Notification.requestPermission() is only called if the visitor taps Allow.

  var VIEWED_KEY = 'ccf_viewed_products';
  var PROMPT_SHOWN_KEY = 'ccf_prompt_shown'; // sessionStorage
  var PAGE_LOAD_TOKEN_KEY = 'ccf_push_token'; // set to '1' once subscribed
  var DWELL_MS = 1500; // all intent triggers fire within 1-2s

  function ccfProductTitle() {
    var el = document.getElementById('ccf-embed-root');
    var fromAttr = el ? (el.getAttribute('data-product-title') || '') : '';
    if (fromAttr) return fromAttr;
    var m = getProductMeta();
    return (m && m.title) || '';
  }

  // Phase 105b: the popup shows once per shopper, not once per visit. The
  // localStorage flag (per store) survives new tabs and later visits.
  var PROMPT_SEEN_LS_KEY = 'ccf_popup_seen_' + SHOP_DOMAIN;
  function promptAlreadyShown() {
    try { if (localStorage.getItem(PROMPT_SEEN_LS_KEY)) return true; } catch (e) {}
    try { return sessionStorage.getItem(PROMPT_SHOWN_KEY) === 'true'; } catch (e) { return false; }
  }
  function markPromptShown() {
    try { sessionStorage.setItem(PROMPT_SHOWN_KEY, 'true'); } catch (e) {}
    try { localStorage.setItem(PROMPT_SEEN_LS_KEY, String(Date.now())); } catch (e) {}
  }

  function canPrompt() {
    if (!('Notification' in window)) return false;
    if (Notification.permission !== 'default') return false; // already granted or denied
    if (!ccfForceShow && promptAlreadyShown()) return false;
    if (localStorage.getItem(SUBSCRIBED_KEY) === '1') return false;
    try { if (!ccfForceShow && sessionStorage.getItem('ccf_denied_session')) return false; } catch (e) {}
    return true;
  }

  // discount-feature: lets showSoftPrompt run for an ALREADY-subscribed
  // customer (Notification.permission === 'granted') purely to capture
  // email/phone for a bigger discount — canPrompt() above hard-blocks that
  // case since there's no push permission left to ask for. Reuses
  // promptAlreadyShown() (NOT a raw sessionStorage read) so this stays in
  // sync with the same once-per-session guard every other trigger uses.
  // Phase 35 — a claimed discount is remembered across tabs and visits (localStorage) until the code
  // expires, so a shopper who already got a code is never asked for their email again (the product-page
  // box showed the form in a new tab: sessionStorage is per tab, and was only set just before the redirect).
  var CCF_CLAIM_KEY = 'ccf_claimed_discount';
  function ccfSaveClaim(d) {
    if (!d || !d.code) return;
    var days = Number(d.expiryDays) > 0 ? Number(d.expiryDays) : 7;
    try {
      localStorage.setItem(CCF_CLAIM_KEY, JSON.stringify({
        code: String(d.code),
        pct: Number(d.percentage) || 0,
        exp: Date.now() + days * 24 * 60 * 60 * 1000
      }));
    } catch (e) {}
  }
  function ccfGetClaim() {
    try {
      var c = JSON.parse(localStorage.getItem(CCF_CLAIM_KEY) || 'null');
      if (c && c.code && Number(c.exp) > Date.now()) return c;
      if (c) localStorage.removeItem(CCF_CLAIM_KEY);
    } catch (e) {}
    return null;
  }
  function ccfHasGivenEmail() {
    try { return !!localStorage.getItem('ccf_known_email'); } catch (e) { return false; }
  }

  function canPromptForDiscount() {
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'denied') return false;
    if (ccfGetClaim()) return false;
    try {
      if (sessionStorage.getItem('ccf_disc_redirected') === '1') return false;
    } catch (e) {}
    if (promptAlreadyShown()) return false;
    return true;
  }

  var PROMPT_COPY = {
    // Phase 107b: short lines — phones show the popup in a small space.
    dwell: function () { return 'Get price-drop alerts'; },
    return_visit: function () { return 'Back again? Get price-drop alerts'; },
    add_to_cart: function () { return "Don't lose your cart"; },
    exit_intent: function () { return 'Wait! Grab your discount'; },
    page_load: function () { return 'Get deals & restock alerts'; }
  };

  var promptAutoDismissTimer = null;

  // popup-customizer: appearance config, fetched once from the App Proxy.
  // Stays {} (defaults below) until fetchPopupConfig() resolves.
  // popup-responsive: mobilePopupConfig holds the <=600px overrides.
  var popupConfig = {};
  var mobilePopupConfig = {};
  // Phase 101 — the seller's Popup on/off switch. Nothing popup-related
  // shows until the config has loaded; a failed load keeps the popup on.
  var ccfPopupLoaded = false;
  function ccfPopupOn() {
    if (discountConfig && discountConfig.popupEnabled === false) return false;
    return ccfPopupLoaded && !(popupConfig && popupConfig.enabled === false);
  }

  // discount-feature: which subscribe actions earn a Shopify discount code,
  // their percentages, and the offer headline. Fetched once (fetchDiscountConfig).
  var discountConfig = {};

  function ccfRuleOn(key) {
    if (ccfOfferMode && /Discount$/.test(key)) return key === 'emailDiscount';
    var r = discountConfig && discountConfig[key];
    return !!(r && r.enabled);
  }
  // Phase 108r: while an "Unlock offer" popup is up it only collects details:
  // email box always on, no "% off" anywhere, no code is made.
  var ccfOfferMode = false;
  // Phase 108r: the tier box's "Unlock prices" opens the popup again.
  var ccfForceShow = false;
  // Phase 108r: details saved → mark this cart so the tier discount applies.
  function ccfHasDetails() {
    try { return localStorage.getItem('ccf_details') === '1'; } catch (e) { return false; }
  }
  function ccfSyncDetailsAttr() {
    if (!ccfHasDetails()) return;
    try {
      fetch('/cart.js').then(function (r) { return r.json(); }).then(function (cart) {
        if (cart && cart.attributes && cart.attributes._ccf_details === '1') return;
        return fetch('/cart/update.js', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ attributes: { _ccf_details: '1' } }) });
      }).catch(function () {});
    } catch (e) {}
  }
  function ccfMarkDetails() {
    try { localStorage.setItem('ccf_details', '1'); } catch (e) {}
    ccfSyncDetailsAttr();
    try { document.dispatchEvent(new CustomEvent('ccf:details-saved')); } catch (e2) {}
  }
  function ccfDiscountEnabled() {
    return ccfRuleOn('pushDiscount') || ccfRuleOn('emailDiscount') ||
      ccfRuleOn('phoneDiscount') || ccfRuleOn('bothDiscount');
  }
  function ccfShowEmailField() {
    return ccfRuleOn('emailDiscount') || ccfRuleOn('bothDiscount');
  }
  function ccfShowPhoneField() {
    return false;
  }
  function ccfShowWhatsappField() {
    return !!(discountConfig && discountConfig.whatsappCapture && discountConfig.whatsappCapture.enabled);
  }
  // Dial code map: ISO 3166-1 alpha-2 -> display label + digits prefix.
  var CCF_DIAL_CODES = [
    ['IN', '+91'], ['US', '+1'], ['GB', '+44'], ['AE', '+971'],
    ['CA', '+1'], ['AU', '+61'], ['SG', '+65'], ['SA', '+966'],
    ['PK', '+92'], ['BD', '+880'], ['LK', '+94'], ['NP', '+977']
  ];
  function ccfDefaultCountry() {
    var c = (window.Shopify && window.Shopify.country) ? String(window.Shopify.country).toUpperCase() : 'IN';
    for (var di = 0; di < CCF_DIAL_CODES.length; di++) {
      if (CCF_DIAL_CODES[di][0] === c) return c;
    }
    return 'IN';
  }
  // Builds country-select + phone-input + consent checkbox into `container`.
  // opts: { inputBg, fg, inputBorder, height, fontSize, borderRadius, telPadding }
  // Returns immediately (no DOM change) when ccfShowWhatsappField() is false.
  function ccfBuildWhatsappFields(container, opts) {
    if (!ccfShowWhatsappField()) return;
    var o = opts || {};
    var inputBg = o.inputBg || '#f9fafb';
    var inputFg = o.fg || '#111827';
    var inputBorder = o.inputBorder || '#e5e7eb';
    var fHeight = o.height || 0;
    var fFontSize = o.fontSize || '';
    var fRadius = o.borderRadius || '';
    var telPad = o.telPadding || '';
    // Vertical padding component — used to keep select height == tel height.
    // '11px' matches ccfInputStyle()'s padding:11px 14px default.
    var selVertPad = telPad ? telPad.split(' ')[0] : '11px';
    var selPad = selVertPad + ' 20px ' + selVertPad + ' 8px';
    var baseStyle = ccfInputStyle();

    // Small chevron embedded as a background-image SVG.
    // inputFg is a CSS color from store config — never a user-entered string.
    // encodeURIComponent safely URL-encodes any valid CSS color (hex or rgba).
    var chevSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="6" viewBox="0 0 10 6">' +
      '<path d="M1 1l4 4 4-4" stroke="' + inputFg + '" stroke-opacity="0.55" stroke-width="1.5" ' +
      'stroke-linecap="round" stroke-linejoin="round" fill="none"/>' +
      '</svg>';
    var chevBg = 'url("data:image/svg+xml,' + encodeURIComponent(chevSvg) + '")';

    var phoneRow = document.createElement('div');
    phoneRow.style.cssText = 'display:flex;gap:8px;margin-top:10px;';

    var sel = document.createElement('select');
    sel.id = 'ccf-wa-country';
    sel.style.cssText = 'flex-shrink:0;' + baseStyle +
      'width:86px;padding:' + selPad + ';' +
      (fFontSize ? 'font-size:' + fFontSize + ';' : '') +
      (fRadius ? 'border-radius:' + fRadius + ';' : '') +
      (fHeight ? 'height:' + fHeight + 'px;' : '') +
      '-webkit-appearance:none;appearance:none;' +
      'background-color:' + inputBg + ';' +
      'background-image:' + chevBg + ';' +
      'background-repeat:no-repeat;background-position:right 6px center;' +
      'color:' + inputFg + ';border-color:' + inputBorder + ';';
    var defCountry = ccfDefaultCountry();
    for (var di = 0; di < CCF_DIAL_CODES.length; di++) {
      var opt = document.createElement('option');
      opt.value = CCF_DIAL_CODES[di][0];
      opt.textContent = CCF_DIAL_CODES[di][0] + ' ' + CCF_DIAL_CODES[di][1];
      if (CCF_DIAL_CODES[di][0] === defCountry) opt.selected = true;
      sel.appendChild(opt);
    }
    phoneRow.appendChild(sel);

    var tel = document.createElement('input');
    tel.type = 'tel';
    tel.id = 'ccf-wa-phone';
    tel.setAttribute('inputmode', 'tel');
    tel.setAttribute('autocomplete', 'tel-national');
    tel.placeholder = 'WhatsApp number';
    tel.style.cssText = 'flex:1;min-width:0;' + baseStyle +
      (telPad ? 'padding:' + telPad + ';' : '') +
      (fFontSize ? 'font-size:' + fFontSize + ';' : '') +
      (fRadius ? 'border-radius:' + fRadius + ';' : '') +
      (fHeight ? 'height:' + fHeight + 'px;' : '') +
      'background:' + inputBg + ';color:' + inputFg + ';border-color:' + inputBorder + ';';
    phoneRow.appendChild(tel);
    container.appendChild(phoneRow);

    var consentRow = document.createElement('div');
    consentRow.style.cssText = 'display:flex;align-items:flex-start;gap:8px;margin-top:8px;';

    var cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = 'ccf-wa-consent';
    cb.style.cssText = 'flex-shrink:0;margin-top:2px;width:14px;height:14px;cursor:pointer;accent-color:#16a34a;';
    consentRow.appendChild(cb);

    var lbl = document.createElement('label');
    lbl.setAttribute('for', 'ccf-wa-consent');
    lbl.style.cssText = 'font-size:11px;line-height:1.4;color:' + inputFg + ';opacity:0.7;cursor:pointer;';
    lbl.textContent = 'Message me on WhatsApp about offers and order updates. Reply STOP anytime.';
    consentRow.appendChild(lbl);
    container.appendChild(consentRow);

    var hint = document.createElement('div');
    hint.id = 'ccf-wa-hint';
    hint.style.cssText = 'font-size:11px;color:#dc2626;margin-top:4px;display:none;';
    container.appendChild(hint);
  }
  // Capture mode: at least one of email-discount or WhatsApp-capture is active.
  function ccfCaptureMode() {
    return ccfShowEmailField() || ccfShowWhatsappField();
  }
  // Reads + validates email and WhatsApp capture inputs from the DOM.
  // Hides/shows the ccf-wa-hint element as a side-effect for WA errors.
  // Returns { email, waPhone, waCountry }.
  function ccfReadCaptureInputs() {
    var emailEl = document.getElementById('ccf-email-input');
    var emailRaw = emailEl && emailEl.value ? emailEl.value.trim() : '';
    var atIdx = emailRaw.indexOf('@');
    var email = (atIdx > 0 && emailRaw.lastIndexOf('.') > atIdx + 1) ? emailRaw : '';
    var waPhone = null, waCountry = 'IN';
    if (ccfShowWhatsappField()) {
      var waCountryEl = document.getElementById('ccf-wa-country');
      var waPhoneEl = document.getElementById('ccf-wa-phone');
      var waConsentEl = document.getElementById('ccf-wa-consent');
      var waHintEl = document.getElementById('ccf-wa-hint');
      if (waHintEl) waHintEl.style.display = 'none';
      waCountry = waCountryEl ? waCountryEl.value : 'IN';
      var waRaw = waPhoneEl ? waPhoneEl.value.trim() : '';
      var waDigits = waRaw.replace(/\D/g, '');
      var waConsent = waConsentEl ? waConsentEl.checked : false;
      if (waDigits) {
        if (waDigits.length < 6 || waDigits.length > 15) {
          if (waHintEl) { waHintEl.textContent = 'Enter a valid phone number (6-15 digits).'; waHintEl.style.display = ''; }
        } else if (!waConsent) {
          if (waHintEl) { waHintEl.textContent = 'Please tick the box to receive WhatsApp messages.'; waHintEl.style.display = ''; }
        } else {
          waPhone = waDigits;
        }
      }
    }
    return { email: email, waPhone: waPhone, waCountry: waCountry };
  }
  // ============================================
  // Phase 104 — MAIN POPUP: Google sign-in, contact number, WhatsApp box
  // ============================================
  // Added after any popup layout is built, around its email field:
  //   [ Continue with Google ]  — only when the app has Google set up
  //   or
  //   [ email ]
  //   [ Contact number ]
  //   [ ] This is my WhatsApp number
  // Google runs in a small window on our server (/auth/google), which saves
  // the shopper's name + email for the seller and posts them back here.
  var ccfGoogleOn = false;
  var ccfGoogleName = '';
  function ccfGoogleIcon() {
    return '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" style="flex:none">' +
      '<path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>' +
      '<path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>' +
      '<path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>' +
      '<path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>' +
      '</svg>';
  }
  function ccfEnhanceCaptureFields(root) {
    if (!root || !root.querySelector) return;
    var email = root.querySelector('#ccf-email-input');
    if (!email || !email.parentNode || root.querySelector('#ccf-contact-input')) return;
    var fieldCss = email.getAttribute('style') || '';
    var dark = fieldCss.indexOf('rgba(255,255,255') !== -1 || fieldCss.indexOf('rgba(255, 255, 255') !== -1;
    var textCol = dark ? 'rgba(255,255,255,0.85)' : '#374151';
    var parent = email.parentNode;

    if (ccfGoogleOn && root.getAttribute('data-ccf-social') === 'row') {
      // Phase 108: sketch styles — round-cornered icon buttons under the CTA.
      // Phase 108e: one "Continue with G" pill under the CTA (seller's sketch).
      var row = document.createElement('div');
      row.id = 'ccf-social-row';
      row.style.cssText = 'display:flex;margin-top:12px;';
      var gb = document.createElement('button');
      gb.type = 'button';
      gb.id = 'ccf-google-btn';
      gb.setAttribute('aria-label', 'Continue with Google');
      gb.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:44px;padding:0 16px;' +
        'box-sizing:border-box;border-radius:999px;border:1px solid ' + (dark ? 'rgba(255,255,255,0.25)' : '#dadce0') + ';' +
        'background:#ffffff;color:#1f1f1f;font-size:14px;font-weight:600;font-family:inherit;cursor:pointer;' +
        'box-shadow:0 1px 3px rgba(0,0,0,0.08);';
      gb.innerHTML = '<span>Continue with</span>' + ccfGoogleIcon();
      row.appendChild(gb);
      var sect = root.querySelector('#ccf-content-section') || root;
      sect.appendChild(row);
      gb.addEventListener('click', function () { ccfGoogleSignIn(gb, email); });
    } else if (ccfGoogleOn) {
      var g = document.createElement('button');
      g.type = 'button';
      g.id = 'ccf-google-btn';
      g.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:10px;width:100%;' +
        'padding:10px 14px;margin:0 0 8px;background:#fff;color:#1f1f1f;border:1px solid #dadce0;' +
        'border-radius:12px;font-size:14px;font-weight:600;font-family:inherit;cursor:pointer;box-sizing:border-box;';
      g.innerHTML = ccfGoogleIcon() + '<span>Continue with Google</span>';
      var or = document.createElement('div');
      or.id = 'ccf-google-or';
      or.style.cssText = 'text-align:center;font-size:12px;color:' + (dark ? 'rgba(255,255,255,0.6)' : '#9ca3af') + ';margin:0 0 8px;';
      or.textContent = 'or';
      parent.insertBefore(g, email);
      parent.insertBefore(or, email);
      g.addEventListener('click', function () { ccfGoogleSignIn(g, email); });
    }

    var c = document.createElement('input');
    c.type = 'tel';
    c.id = 'ccf-contact-input';
    c.className = email.className || '';
    c.setAttribute('autocomplete', 'tel');
    c.setAttribute('inputmode', 'tel');
    c.placeholder = 'Contact number';
    c.setAttribute('style', fieldCss);
    var lab = document.createElement('label');
    lab.id = 'ccf-contact-wa-row';
    lab.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:13px;color:' + textCol +
      ';margin:0 0 8px;cursor:pointer;text-align:left;';
    lab.innerHTML = '<input type="checkbox" id="ccf-contact-wa" style="width:16px;height:16px;margin:0;flex:none"/>' +
      '<span>This number is on WhatsApp</span>';
    var hint = document.createElement('div');
    hint.id = 'ccf-contact-hint';
    hint.style.cssText = 'display:none;font-size:12px;color:#dc2626;margin:-2px 0 8px;text-align:left;';
    var after = email.nextSibling;
    parent.insertBefore(c, after);
    parent.insertBefore(lab, after);
    parent.insertBefore(hint, after);
  }
  // Phase 108: the sketch's single CTA ("Get my offer"), no "No thanks"
  // link (× closes), and field icons. offerBtn is the CTA when there is an
  // email/WhatsApp offer; otherwise Allow takes the label.
  function ccfSketchFinish(root, allowEl, offerEl, denyEl) {
    var acc = root.getAttribute('data-ccf-sk-acc') || '#111827';
    var fx = root.getAttribute('data-ccf-sk-fx') || '';
    var id = root.getAttribute('data-ccf-style') || '';
    var cta = offerEl || allowEl;
    var F = root.__ccfF || {};
    if (offerEl && allowEl) allowEl.style.display = 'none';
    if (denyEl) denyEl.style.display = 'none';
    var brand = root.querySelectorAll('.ccf-branding');
    for (var i = 0; i < brand.length; i++) brand[i].style.display = 'none';
    if (cta) {
      cta.textContent = F.ofButtonText || ccfCopy('captureButton', 'Get my offer', {});
      cta.setAttribute('aria-label', cta.textContent);
      var ed = id === 'offer_editorial';
      // Phase 108p: seller's button shape and (Editorial) button shadow colour.
      var btnR = { square: '2px', pill: '999px' }[F.ofButtonShape] || (ed ? '6px' : '8px');
      cta.style.cssText = 'display:block;width:100%;height:46px;margin:4px 0 0;padding:0 14px;border:none;' +
        'border-radius:' + btnR + ';background:' + acc + ';color:' + ccfHex(F.ofButtonTextColor, ccfIsDarkLuma(acc) ? '#ffffff' : '#111827') + ';font-size:15px;' + // Phase 108z: seller's text colour
        'font-weight:800;font-family:inherit;cursor:pointer;box-sizing:border-box;' +
        'box-shadow:' + (ed ? '3px 3px 0 ' + ccfHex(F.editBtnShadow, '#facc15') : '0 6px 16px rgba(0,0,0,0.18)') + ';';
      if (fx) cta.className = (cta.className ? cta.className + ' ' : '') + 'ccf-sk-' + fx;
      if (fx === 'ring') cta.style.setProperty('--ccf-sk-ring', acc + '80');
    }
    var icons = { 'ccf-email-input': 'M3 7l9 6 9-6M5 5h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2z',
      'ccf-contact-input': 'M9 2h6a2 2 0 012 2v16a2 2 0 01-2 2H9a2 2 0 01-2-2V4a2 2 0 012-2zM11 18h2' };
    Object.keys(icons).forEach(function (fid) {
      var f = root.querySelector('#' + fid);
      if (!f || !f.parentNode) return;
      var noIc = F.ofFieldIcons === false;
      f.placeholder = fid === 'ccf-email-input' ? f.placeholder.replace(/^(Your email|Email)/, F.ofEmailLabel || 'Email')
        : (F.ofPhoneLabel || 'Contact no');
      f.style.height = '44px';
      f.style.paddingLeft = noIc ? '14px' : '40px';
      f.style.borderRadius = id === 'offer_editorial' ? '6px' : '8px';
      f.style.marginBottom = '10px';
      var box = document.createElement('div');
      box.style.cssText = 'position:relative;';
      f.parentNode.insertBefore(box, f);
      box.appendChild(f);
      var ic = document.createElement('span');
      ic.setAttribute('aria-hidden', 'true');
      ic.style.cssText = 'position:absolute;left:14px;top:14px;display:flex;opacity:0.55;pointer-events:none;';
      ic.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
        'stroke-linecap="round" stroke-linejoin="round"><path d="' + icons[fid] + '"/></svg>';
      if (!noIc) box.appendChild(ic);
    });
    var wa = root.querySelector('#ccf-contact-wa-row span');
    if (wa) wa.textContent = F.ofWaLabel || 'This is my WhatsApp no';
    // Phase 108o: Google sits inside the email field (right). Tapping the
    // email field opens Google sign-in once; if the shopper closes it they
    // can still type. The G stays there to try again.
    var gb = root.querySelector('#ccf-google-btn');
    var em = root.querySelector('#ccf-email-input');
    if (gb && em && em.parentNode) {
      var sRow = root.querySelector('#ccf-social-row');
      gb.setAttribute('data-ccf-g-inline', '1');
      gb.setAttribute('aria-label', 'Sign in with Google');
      gb.style.cssText = 'position:absolute;right:6px;top:6px;width:32px;height:32px;box-sizing:border-box;display:flex;align-items:center;' +
        'justify-content:center;padding:0;margin:0;border:none;border-radius:6px;background:transparent;box-shadow:none;cursor:pointer;';
      // Phase 108q: only the G logo in the field (no "Continue with" words).
      gb.innerHTML = ccfGoogleIcon();
      gb.title = 'Sign in with Google';
      em.parentNode.appendChild(gb);
      if (sRow && sRow.parentNode) sRow.parentNode.removeChild(sRow);
      em.style.paddingRight = '44px';
      var gTried = false;
      em.addEventListener('click', function () {
        if (gTried || em.readOnly) return;
        gTried = true;
        gb.click();
      });
    }
  }
  // Phase 107b: phones get a short popup — no repeated "x% off" box when the
  // email field already says it, no footer line, tighter fields and buttons.
  function ccfCompactMobile(root) {
    if (!root || !root.querySelector) return;
    var email = root.querySelector('#ccf-email-input');
    var badge = root.querySelector('.ccf-discount-badge');
    if (badge && email && /%/.test(email.placeholder || '')) badge.parentNode.removeChild(badge);
    var brand = root.querySelectorAll('.ccf-branding');
    for (var i = 0; i < brand.length; i++) brand[i].style.display = 'none';
    var head = root.querySelector('#ccf-prompt-text');
    if (head) { head.style.marginBottom = '10px'; if (parseFloat(head.style.fontSize) > 20) head.style.fontSize = '20px'; }
    var fields = root.querySelectorAll('input[type="email"], input[type="tel"], input[type="text"]');
    for (var j = 0; j < fields.length; j++) {
      fields[j].style.paddingTop = '10px'; fields[j].style.paddingBottom = '10px';
      fields[j].style.marginBottom = '8px'; fields[j].style.fontSize = '16px';
    }
    var g = root.querySelector('#ccf-google-btn');
    if (g && g.getAttribute('data-ccf-g-inline') !== '1') { g.style.paddingTop = '9px'; g.style.paddingBottom = '9px'; g.style.marginBottom = '6px'; }
    var or = root.querySelector('#ccf-google-or');
    if (or) or.style.marginBottom = '6px';
    ['ccf-allow-btn', 'ccf-offer-btn'].forEach(function (id) {
      var b = root.querySelector('#' + id);
      if (b) { b.style.paddingTop = '11px'; b.style.paddingBottom = '11px'; b.style.marginBottom = '6px'; b.style.fontSize = '15px'; }
    });
  }
  // opts (Phase 105, unlock sheet): { hintId, orId, focusId } — defaults are the main popup's.
  function ccfGoogleSignIn(btn, emailEl, opts) {
    opts = opts || {};
    var hintId = opts.hintId || 'ccf-contact-hint';
    var orId = opts.orId || 'ccf-google-or';
    var focusId = opts.focusId || 'ccf-contact-input';
    var nonce = '';
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (var i = 0; i < 24; i++) nonce += chars.charAt(Math.floor(Math.random() * chars.length));
    var url = BACKEND_URL + '/auth/google/start?shop=' + encodeURIComponent(SHOP_DOMAIN) +
      '&origin=' + encodeURIComponent(window.location.origin) + '&nonce=' + nonce;
    try { if (ccfTrackingAllowed()) url += '&sid=' + encodeURIComponent(getSessionId()); } catch (e) {} // Phase 195: whose visit it is
    var w = 480, h = 640;
    var left = Math.max(0, (window.screenX || 0) + ((window.outerWidth || w) - w) / 2);
    var top = Math.max(0, (window.screenY || 0) + ((window.outerHeight || h) - h) / 2);
    var hint = document.getElementById(hintId);
    var win = null;
    try { win = window.open(url, 'ccf_google', 'width=' + w + ',height=' + h + ',left=' + left + ',top=' + top); } catch (e) {}
    if (!win) {
      if (hint) { hint.textContent = 'Please allow pop-ups to sign in with Google, or type your email.'; hint.style.display = ''; }
      return;
    }
    try { trackEvent('google_signin_started', {}); } catch (e) {}
    function onMsg(e) {
      if (e.origin !== BACKEND_URL) return;
      var d = e.data;
      if (!d || d.type !== 'ccf-google' || d.nonce !== nonce) return;
      window.removeEventListener('message', onMsg);
      if (d.ok && d.email) {
        emailEl.value = d.email;
        emailEl.readOnly = true;
        ccfGoogleName = d.name || '';
        // Phase 105b: signed in = we know them; no more popups.
        markPromptShown();
        try { localStorage.setItem('ccf_known_email', JSON.stringify({ email: d.email, ts: Date.now() })); } catch (e4) {}
        btn.disabled = true;
        btn.style.cursor = 'default';
        btn.style.borderColor = '#86efac';
        btn.style.background = '#f0fdf4';
        btn.style.color = '#166534';
        btn.innerHTML = ccfGoogleIcon() + '<span>&#10003; ' + ccfEscapeHtml(d.name || d.email) + '</span>';
        var or = document.getElementById(orId);
        if (or) or.style.display = 'none';
        // Phase 108o: Google inside the email field — show a green tick.
        if (btn.getAttribute('data-ccf-g-inline') === '1') {
          btn.style.background = 'transparent';
          btn.style.border = 'none';
          btn.setAttribute('aria-label', 'Signed in with Google as ' + (d.name || d.email));
          btn.title = 'Signed in as ' + (d.name || d.email);
          btn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#16a34a" stroke-width="3" ' +
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';
        }
        // Phase 108d: in the "Unlock offer" popups the icon button becomes a
        // one-line chip: G · Signed in as <name> · ✓ (ellipsis if long).
        var sRow = btn.parentNode && btn.parentNode.id === 'ccf-social-row' ? btn.parentNode : null;
        if (sRow) {
          sRow.innerHTML = '';
          sRow.style.justifyContent = 'center';
          btn.removeAttribute('title');
          btn.setAttribute('aria-label', 'Signed in with Google as ' + (d.name || d.email));
          btn.style.cssText = 'display:flex;align-items:center;gap:8px;width:100%;max-width:100%;height:42px;' +
            'padding:0 16px;box-sizing:border-box;border-radius:999px;border:1px solid #bbf7d0;background:#f0fdf4;' +
            'color:#166534;font-size:13px;font-family:inherit;cursor:default;min-width:0;';
          btn.innerHTML = ccfGoogleIcon() +
            '<span style="flex:1;min-width:0;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
            'Signed in as <b style="font-weight:700">' + ccfEscapeHtml(d.name || d.email) + '</b></span>' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#16a34a" stroke-width="3" ' +
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="M5 12l5 5L20 7"/></svg>';
          sRow.appendChild(btn);
        }
        if (hint) hint.style.display = 'none';
        try { trackEvent('google_signin_done', {}); } catch (e2) {}
        var c = document.getElementById(focusId);
        if (c && !c.value) { try { c.focus(); } catch (e3) {} }
      } else if (d.reason !== 'cancelled' && hint) {
        hint.textContent = 'Google sign-in did not work. Please type your email.';
        hint.style.display = '';
      }
    }
    window.addEventListener('message', onMsg);
  }
  // The popup's contact number: { ok, phone, wa }. ok:false shows the hint.
  // No contact field on this popup -> ok with nothing to add.
  function ccfContactCheck() {
    var c = document.getElementById('ccf-contact-input');
    if (!c) return { ok: true, phone: null, wa: null };
    var hint = document.getElementById('ccf-contact-hint');
    var phone = ccfCleanPhone(c.value);
    if (!phone) {
      c.style.borderColor = '#dc2626';
      try { c.focus(); } catch (e) {}
      if (hint) { hint.textContent = 'Enter a valid contact number.'; hint.style.display = ''; }
      return { ok: false, phone: null, wa: null };
    }
    c.style.borderColor = '';
    if (hint) hint.style.display = 'none';
    var box = document.getElementById('ccf-contact-wa');
    return { ok: true, phone: phone, wa: box && box.checked ? phone : null };
  }
  function ccfAddContactToBody(body, ct) {
    if (ct && ct.phone) { body.phone = ct.phone; body.source = 'popup'; }
    if (ccfGoogleName) body.name = ccfGoogleName;
    return body;
  }

  // True when capture mode is on but push is unavailable or already denied.
  // Respects the same session guards as canPrompt().
  function canCaptureOnly() {
    if (!ccfCaptureMode()) return false;
    var noPush = !('Notification' in window);
    var denied = !noPush && Notification.permission === 'denied';
    if (!noPush && !denied) return false;
    if (!ccfForceShow && promptAlreadyShown()) return false;
    try { if (!ccfForceShow && sessionStorage.getItem('ccf_denied_session')) return false; } catch (e) {}
    return true;
  }
  function ccfPct(key) {
    if (ccfOfferMode && /Discount$/.test(key)) return 0;
    var r = discountConfig && discountConfig[key];
    return (r && r.enabled && r.percentage) ? r.percentage : 0;
  }
  function ccfFieldPct(singleKey) {
    return Math.max(ccfPct(singleKey), ccfPct('bothDiscount')) || 0;
  }
  // Merchant-written offer text for one rule ('' when unset). Raw text —
  // callers must escape it (ccfEscapeHtml) before putting it in innerHTML.
  function ccfOfferText(key) {
    var r = discountConfig && discountConfig[key];
    var t = r && typeof r.offerText === 'string' ? r.offerText.trim() : '';
    return t.slice(0, 120);
  }
  function ccfEscapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Inline SVG icons (Lucide-style paths, ISC licence). stroke=currentColor
  // so they inherit the surrounding text colour; __S__ = size, __M__ = margin.
  var CCF_SVG_OPEN = '<svg xmlns="http://www.w3.org/2000/svg" width="__S__" height="__S__" ' +
    'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ' +
    'style="vertical-align:middle;flex-shrink:0;__M__">';
  var CCF_ICONS = {
    tag: CCF_SVG_OPEN +
      '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/>' +
      '<circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>',
    gift: CCF_SVG_OPEN +
      '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/>' +
      '<path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/>' +
      '<path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/></svg>',
    lock: CCF_SVG_OPEN +
      '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    bag: CCF_SVG_OPEN +
      '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/>' +
      '<path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
    check: CCF_SVG_OPEN + '<path d="M20 6 9 17l-5-5"/></svg>',
    loader: CCF_SVG_OPEN.replace('<svg ', '<svg class="ccf-spin" ') +
      '<path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>'
  };
  function ccfIcon(name, size, marginRight) {
    return CCF_ICONS[name]
      .replace(/__S__/g, String(size))
      .replace('__M__', marginRight ? 'margin-right:6px;' : '');
  }
  // Button label = icon + escaped text (never raw HTML from merchant strings).
  function ccfSetLabel(el, iconKey, text) {
    el.innerHTML = ccfIcon(iconKey, 16, true) + ccfEscapeHtml(text);
  }

  // Parse a CSS hex colour (#rgb or #rrggbb) → [r,g,b] array, or null.
  function ccfParseHex(hex) {
    var h = (hex || '').replace('#', '');
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    if (h.length !== 6) return null;
    var r = parseInt(h.slice(0, 2), 16);
    var g = parseInt(h.slice(2, 4), 16);
    var b = parseInt(h.slice(4, 6), 16);
    if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
    return [r, g, b];
  }

  // Return merchant copy for `key` (from popupCopy), or `fallback` if blank.
  // Tokens: {pct} and {days} only; any other {x} is left literal.
  function ccfCopy(key, fallback, vars) {
    var pc = discountConfig && discountConfig.popupCopy;
    var raw = (pc && typeof pc[key] === 'string') ? pc[key].trim() : '';
    var text = raw || fallback;
    if (vars) {
      if (vars.pct !== undefined) text = text.split('{pct}').join(String(vars.pct));
      if (vars.days !== undefined) text = text.split('{days}').join(String(vars.days));
    }
    return text;
  }

  // WCAG relative luminance then contrast ratio vs white → '#FFFFFF' or '#171A22'.
  // Parity-tested with backend/utils/bannerColors.js resolveBannerColors.
  // Phase 107: lighten (amt > 0) or darken (amt < 0) a #RRGGBB colour.
  // Phase 108r: same light/dark rule as the admin preview (isDarkColor).
  function ccfIsDarkLuma(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return true;
    var n = parseInt(hex.slice(1), 16);
    return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 < 0.45;
  }
  // Phase 108r: the "Unlock offer" thank-you (details saved, no code).
  function ccfOfferThanks(root) {
    if (!root) return;
    var acc = root.getAttribute('data-ccf-sk-acc') || '#16a34a';
    var kids = root.children;
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k.getAttribute('aria-label') === 'Close' || /close/i.test(k.id || '')) continue;
      if (k.classList && (k.classList.contains('ccf-sk-march') || k.classList.contains('ccf-sk-edge'))) continue;
      k.style.display = 'none';
    }
    var t = document.createElement('div');
    t.id = 'ccf-offer-thanks';
    t.setAttribute('role', 'status');
    t.style.cssText = 'text-align:center;padding:18px 4px 8px;';
    var tick = document.createElement('div');
    tick.style.cssText = 'width:56px;height:56px;border-radius:50%;margin:0 auto 14px;display:flex;align-items:center;' +
      'justify-content:center;background:' + acc + ';';
    tick.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="' + (ccfIsDarkLuma(acc) ? '#ffffff' : '#111827') +
      '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';
    var h = document.createElement('div');
    h.style.cssText = 'font-size:20px;font-weight:800;margin-bottom:6px;';
    h.textContent = 'You\u2019re all set!';
    var p = document.createElement('div');
    p.style.cssText = 'font-size:14px;opacity:0.75;';
    p.textContent = 'Thanks \u2014 we\u2019ve saved your details.';
    t.appendChild(tick); t.appendChild(h); t.appendChild(p);
    root.appendChild(t);
  }
  // Phase 169: these popups only collect details, and every design a seller can pick is one of them, so
  // without this no shopper was ever asked for browser alerts. Asked once, after the details are saved:
  // whatever the shopper answers, the offer is already theirs.
  function ccfAskPushAfterDetails() {
    try {
      if (!window.CCFPush || !window.CCFPush.canPush()) return;
      if (localStorage.getItem(SUBSCRIBED_KEY) === '1') return;
      window.CCFPush.subscribe().catch(function () {});
    } catch (e) {}
  }
  // Phase 108p: seller colour if valid #RRGGBB, else the default.
  function ccfHex(v, d) { return /^#[0-9a-f]{6}$/i.test(v || '') ? v : d; }
  // Phase 108s: the seller's saved discount moves round the "Unlock offer"
  // popup's border. mode: 'text' (words glide round a slim frame), 'ticker'
  // (bands above and below), 'runner' (a light runs round the edge, with a
  // badge showing one offer at a time) or 'off'. A separate fixed layer
  // behind the card (#ccf-sk-frame) so none of the card's code changes; it
  // follows the card's size and goes when the card goes.
  var CCF_SK_BORDER_MODES = ['text', 'ticker', 'runner'];
  function ccfBorderWords(F) {
    var own = typeof F.ofBorderText === 'string' ? F.ofBorderText.trim().slice(0, 80) : '';
    if (own) return [own];
    var w = discountConfig && Array.isArray(discountConfig.borderOffer) ? discountConfig.borderOffer : [];
    return w.filter(function (x) { return typeof x === 'string' && x.trim(); }).slice(0, 10);
  }
  function ccfSkBorder(wrap) {
    try {
      var F = wrap.__ccfF || {};
      var mode = F.ofBorder === 'off' ? 'off' : (CCF_SK_BORDER_MODES.indexOf(F.ofBorder) !== -1 ? F.ofBorder : 'text');
      var words = ccfBorderWords(F);
      if (mode === 'off' || !words.length) return null;
      ccfSkBorderRemove();
      ccfInjectBorderStyles();
      var col = ccfHex(F.ofBorderColor, wrap.getAttribute('data-ccf-sk-acc') || '#111827');
      var ink = ccfHex(F.ofBorderTextColor, ccfIsDarkLuma(col) ? '#ffffff' : '#111827'); // Phase 108w
      var sheet = /\bccf-sk-sheet\b/.test(wrap.className);
      if (sheet && mode === 'text') mode = 'ticker';
      var BW = mode === 'runner' ? 4 : (mode === 'ticker' ? 24 : 20);
      var rad = parseFloat(wrap.style.borderRadius) || 0;
      var unit = words.join('  \u2022  ') + '  \u2022  ';
      var NS = 'http://www.w3.org/2000/svg';
      var frame = document.createElement('div');
      frame.id = 'ccf-sk-frame';
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;opacity:0;' +
        'transition:opacity 300ms ease;overflow:hidden;font-family:inherit;contain:strict;';
      wrap.parentNode.insertBefore(frame, wrap);
      var badge = null;
      if (mode === 'runner') {
        badge = document.createElement('div');
        badge.id = 'ccf-sk-badge';
        badge.setAttribute('aria-hidden', 'true');
        badge.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;height:26px;padding:0 14px;' +
          'border-radius:999px;background:' + col + ';color:' + ink + ';font:800 11px/26px ' + 'system-ui,-apple-system,Segoe UI,sans-serif;' +
          'letter-spacing:0.06em;white-space:nowrap;box-shadow:0 6px 14px rgba(0,0,0,0.22);transform:translateX(-50%);opacity:0;' +
          'transition:opacity 300ms ease;max-width:calc(100vw - 40px);overflow:hidden;text-overflow:ellipsis;';
        badge.textContent = words[0];
        document.body.appendChild(badge);
      }
      // Keep the card on screen with the frame round it.
      var extra = 2 * BW + (badge ? 14 : 0);
      if (!sheet) wrap.style.maxHeight = 'calc(100vh - ' + (24 + extra) + 'px)';
      else wrap.style.maxHeight = 'calc(88vh - ' + BW + 'px)';
      var lastKey = '';
      // Phase 108t: always moves (slow and linear, it is the offer itself).
      var curTp = null, curP = 0, tStart = Date.now(), tLast = 0;
      (function glide() {
        var now = Date.now();
        if (!frame.isConnected && now - tStart > 3000) return;
        // Phase 175: each step lays the text out again, so 30 a second, not every frame (60 to 120 on phones).
        if (curTp && curP && now - tLast >= 30) {
          tLast = now;
          curTp.setAttribute('startOffset', (((now - tStart) % 30000) / 30000 * curP).toFixed(1));
        }
        (window.requestAnimationFrame || function (cb) { return setTimeout(cb, 40); })(glide);
      })();
      function build(w, h) {
        frame.innerHTML = '';
        curTp = null;
        var fW = sheet ? w : w + 2 * BW, fH = sheet ? h + BW : h + 2 * BW;
        if (mode === 'text') {
          frame.style.background = col;
          frame.style.borderRadius = (rad + BW) + 'px';
          var rx = Math.max(2, rad + BW / 2), x0 = BW / 2, y0 = BW / 2, x1 = fW - BW / 2, y1 = fH - BW / 2;
          var seg = 'H' + (x1 - rx) + ' A' + rx + ',' + rx + ' 0 0 1 ' + x1 + ',' + (y0 + rx) + ' V' + (y1 - rx) +
            ' A' + rx + ',' + rx + ' 0 0 1 ' + (x1 - rx) + ',' + y1 + ' H' + (x0 + rx) + ' A' + rx + ',' + rx + ' 0 0 1 ' + x0 + ',' + (y1 - rx) +
            ' V' + (y0 + rx) + ' A' + rx + ',' + rx + ' 0 0 1 ' + (x0 + rx) + ',' + y0;
          var P = 2 * (x1 - x0) + 2 * (y1 - y0) - 8 * rx + 2 * Math.PI * rx;
          var svg = document.createElementNS(NS, 'svg');
          svg.setAttribute('width', fW); svg.setAttribute('height', fH);
          svg.setAttribute('viewBox', '0 0 ' + fW + ' ' + fH);
          svg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible;';
          var pid = 'ccf-sk-rp';
          var path = document.createElementNS(NS, 'path');
          path.setAttribute('id', pid);
          // The loop drawn twice, so the words travel on without a gap.
          path.setAttribute('d', 'M' + (x0 + rx) + ',' + y0 + ' ' + seg + ' ' + seg);
          path.setAttribute('fill', 'none');
          var defs = document.createElementNS(NS, 'defs');
          defs.appendChild(path); svg.appendChild(defs);
          var text = document.createElementNS(NS, 'text');
          text.setAttribute('fill', ink);
          text.setAttribute('dominant-baseline', 'central');
          text.style.cssText = 'font:700 9.5px system-ui,-apple-system,Segoe UI,sans-serif;letter-spacing:0.16em;white-space:pre;';
          var tp = document.createElementNS(NS, 'textPath');
          tp.setAttribute('href', '#' + pid);
          tp.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '#' + pid);
          tp.setAttribute('startOffset', '0');
          tp.setAttribute('textLength', P.toFixed(1));
          tp.setAttribute('lengthAdjust', 'spacing');
          var n = Math.max(1, Math.round(P / (unit.length * 7.1)));
          var s = ''; for (var i = 0; i < n; i++) s += unit;
          tp.textContent = s;
          // Phase 108t: moved by the page's frame timer (an <animate> added
          // after load never starts in Chrome), so it keeps going after a resize.
          curTp = tp; curP = P;
          text.appendChild(tp); svg.appendChild(text); frame.appendChild(svg);
        } else if (mode === 'ticker') {
          frame.style.background = col;
          frame.style.borderRadius = sheet ? (rad + 'px ' + rad + 'px 0 0') : (Math.min(rad, 14) + 'px');
          var reps = Math.max(1, Math.ceil(fW / Math.max(60, unit.length * 7)));
          var u = ''; for (var j = 0; j < reps; j++) u += unit;
          [0, 1].forEach(function (k) {
            if (k === 1 && sheet) return;
            var band = document.createElement('div');
            band.style.cssText = 'position:absolute;left:0;right:0;' + (k ? 'bottom:0' : 'top:0') + ';height:' + BW + 'px;overflow:hidden;' +
              'color:' + ink + ';font:800 10.5px/' + BW + 'px system-ui,-apple-system,Segoe UI,sans-serif;letter-spacing:0.08em;white-space:pre;';
            var run = document.createElement('div');
            run.className = 'ccf-sk-tick' + (k ? ' ccf-sk-tickr' : '');
            run.style.cssText = 'display:inline-block;white-space:pre;';
            run.style.animationDelay = (-((Date.now() - tStart) % 18000) / 1000) + 's';
            run.textContent = u + u;
            band.appendChild(run);
            frame.appendChild(band);
          });
        } else {
          frame.style.background = 'rgba(148,163,184,0.35)';
          frame.style.borderRadius = sheet ? ((rad + BW) + 'px ' + (rad + BW) + 'px 0 0') : ((rad + BW) + 'px');
          var big = Math.ceil(Math.sqrt(fW * fW + fH * fH));
          var sp = document.createElement('div');
          sp.className = 'ccf-sk-spin';
          sp.style.animationDelay = (-((Date.now() - tStart) % 4500) / 1000) + 's';
          sp.style.cssText = 'position:absolute;left:50%;top:50%;width:' + big + 'px;height:' + big + 'px;margin:-' + (big / 2) + 'px 0 0 -' + (big / 2) + 'px;' +
            'background:conic-gradient(from 0deg,transparent 0 62%,' + col + ' 80%,#ffffff 86%,' + col + ' 92%,transparent 100%);';
          frame.appendChild(sp);
        }
        return { fW: fW, fH: fH };
      }
      var idx = 0, ticks = 0, t0 = Date.now();
      var timer = setInterval(function () {
        if (!wrap.isConnected) { ccfSkBorderRemove(); return; }
        // Wait for the card's entrance to finish, so the frame lands on the still card.
        if (Date.now() - t0 < 700) return;
        var r = wrap.getBoundingClientRect();
        if (!r.width) return;
        // Rebuild only on a real size change (2px steps), so the motion never restarts.
        var key = Math.round(r.width / 2) + 'x' + Math.round(r.height / 2);
        if (key !== lastKey) { lastKey = key; build(r.width, r.height); }
        frame.style.left = (sheet ? r.left : r.left - BW) + 'px';
        frame.style.top = (r.top - BW) + 'px';
        frame.style.width = (sheet ? r.width : r.width + 2 * BW) + 'px';
        frame.style.height = (sheet ? r.height + BW : r.height + 2 * BW) + 'px';
        frame.style.opacity = '1';
        if (badge) {
          badge.style.left = (r.left + r.width / 2) + 'px';
          badge.style.top = (r.top - BW - 13) + 'px';
          badge.style.opacity = '1';
          // One offer at a time: next one every ~2.4s.
          if (words.length > 1 && ++ticks % 12 === 0) {
            idx = (idx + 1) % words.length;
            badge.style.opacity = '0';
            setTimeout(function () { if (badge) { badge.textContent = words[idx]; badge.style.opacity = '1'; } }, 220);
          }
        }
      }, 200);
      ccfSkBorderRemove.timer = timer;
      return frame;
    } catch (e) { return null; }
  }
  // Phase 108z3: the sunburst look from the seller's choices. Kept in step
  // with admin lib/popupStyles.js raysLook (a test compares them). Automatic
  // strength is softer on phones (phase 108z2).
  function ccfRaysLook(F, phone) {
    F = F || {};
    var STR = { soft: [0.12, 0.22], medium: [0.22, 0.18], strong: [0.36, 0.14] };
    var SEC = { off: 0, slow: 120, medium: 60, fast: 20 };
    // Phase 108z7: picked colours are drawn strongly so dark shades really
    // show (seller's reference: dark grey and near-black rays). Same two
    // colours: the second becomes a shade of the first so rays never vanish.
    var hexOf = function (v, def) { return /^#[0-9a-f]{6}$/i.test(v || '') ? v.toLowerCase() : def; };
    var toRgb = function (hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16); }); };
    var h1 = hexOf(F.ofRaysColor, '#ffffff');
    var h2 = hexOf(F.ofRaysColor2, '#000000');
    var c1 = toRgb(h1);
    var c2 = toRgb(h2);
    var custom = h1 !== '#ffffff' || h2 !== '#000000';
    var a1, a2;
    if (custom) {
      var PICKED = { soft: 0.35, medium: 0.6, strong: 0.85 };
      a1 = a2 = PICKED[F.ofRaysStrength] || (phone ? 0.5 : 0.6);
      if (h1 === h2) {
        var luma = 0.299 * c1[0] + 0.587 * c1[1] + 0.114 * c1[2];
        c2 = c1.map(function (c) { return Math.round(luma < 128 ? c + (255 - c) * 0.22 : c * 0.7); });
      }
    } else {
      var pick = STR[F.ofRaysStrength] || (phone ? STR.soft : [0.26, 0.18]);
      a1 = pick[0]; a2 = pick[1];
    }
    var n = ['12', '18', '24'].indexOf(String(F.ofRaysCount)) !== -1 ? Number(F.ofRaysCount) : 18;
    var deg = Math.round((360 / n / 2) * 100) / 100;
    var sec = Object.prototype.hasOwnProperty.call(SEC, F.ofRaysSpeed) ? SEC[F.ofRaysSpeed] : 60;
    return {
      background: 'repeating-conic-gradient(rgba(' + c1.join(',') + ',' + a1 + ') 0deg ' + deg + 'deg,rgba(' + c2.join(',') + ',' + a2 + ') ' + deg + 'deg ' + (deg * 2) + 'deg)',
      seconds: sec
    };
  }
  // Phase 108x: sunburst rays turning slowly behind the popup, only when the
  // seller picks "Sunburst rays". Clicks pass through to the backdrop.
  function ccfSkRays(wrap) {
    try {
      var F = wrap.__ccfF || {};
      if (F.ofBgEffect !== 'rays') return null;
      var old = document.getElementById('ccf-sk-rays');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      if (!document.getElementById('ccf-sk-rays-styles')) {
        var st = document.createElement('style');
        st.id = 'ccf-sk-rays-styles';
        st.textContent = '@keyframes ccfSkRays{to{transform:translate(-50%,-50%) rotate(360deg)}}' +
          '.ccf-sk-rays-disc{position:absolute;width:300vmax;height:300vmax;transform:translate(-50%,-50%);' +
          // Phase 108z3: colour, strength, count and speed are set on the
          // disc from the seller's choices (ccfRaysLook); mask is the same
          // string as Settings.jsx CCF_RAYS_MASK.
          'animation:ccfSkRays 60s linear infinite;' +
          '-webkit-mask:radial-gradient(circle,#000 0,#000 40%,rgba(0,0,0,0.6) 75%);mask:radial-gradient(circle,#000 0,#000 40%,rgba(0,0,0,0.6) 75%)}';
        (document.head || document.documentElement).appendChild(st);
      }
      var ov = document.getElementById('ccf-overlay');
      var wz = parseInt(window.getComputedStyle(wrap).zIndex, 10);
      var z = ov ? (parseInt(window.getComputedStyle(ov).zIndex, 10) || 2147483646) : ((wz || 2147483647) - 1);
      var layer = document.createElement('div');
      layer.id = 'ccf-sk-rays';
      layer.setAttribute('aria-hidden', 'true');
      layer.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:' + z + ';' +
        (ov ? '' : 'background:rgba(0,0,0,0.6);');
      var disc = document.createElement('div');
      disc.className = 'ccf-sk-rays-disc';
      var look = ccfRaysLook(F, window.innerWidth <= 600);
      disc.style.background = look.background;
      if (look.seconds) disc.style.animationDuration = look.seconds + 's';
      else disc.style.animation = 'none';
      layer.appendChild(disc);
      var place = function () {
        var r = wrap.getBoundingClientRect();
        var cx = r.width ? r.left + r.width / 2 : window.innerWidth / 2;
        var cy = r.height ? r.top + r.height / 2 : window.innerHeight / 2;
        disc.style.left = Math.round(cx) + 'px';
        disc.style.top = Math.round(cy) + 'px';
      };
      place();
      wrap.parentNode.insertBefore(layer, ov && ov.parentNode === wrap.parentNode ? ov.nextSibling : wrap);
      setTimeout(place, 600);
      // Gone with the popup, however it closes.
      var watch = setInterval(function () {
        if (wrap.isConnected && layer.isConnected) return;
        clearInterval(watch);
        if (layer.parentNode) layer.parentNode.removeChild(layer);
      }, 300);
      return layer;
    } catch (e) { return null; }
  }
  function ccfSkBorderRemove() {
    ['ccf-sk-frame', 'ccf-sk-badge'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el.parentNode) el.parentNode.removeChild(el);
    });
    if (ccfSkBorderRemove.timer) { clearInterval(ccfSkBorderRemove.timer); ccfSkBorderRemove.timer = null; }
  }
  function ccfInjectBorderStyles() {
    if (document.getElementById('ccf-sk-border-styles')) return;
    var st = document.createElement('style');
    st.id = 'ccf-sk-border-styles';
    st.textContent = '.ccf-sk-tick{animation:ccfSkTick 18s linear infinite}.ccf-sk-tickr{animation-direction:reverse}' +
      '@keyframes ccfSkTick{to{transform:translateX(-50%)}}' +
      '.ccf-sk-spin{animation:ccfSkSpin 4.5s linear infinite}@keyframes ccfSkSpin{to{transform:rotate(360deg)}}';
    document.head.appendChild(st);
  }
  // Phase 108p: Gift Box icon choices (60×58). Colours are validated hex.
  function ccfGiftIconSvg(kind, acc) {
    var gold = '#fbbf24';
    var body = {
      star: '<path d="M30 3l8 17 18 2-13 12 4 18-17-9-17 9 4-18L4 22l18-2z" fill="' + acc + '" stroke="' + gold + '" stroke-width="3" stroke-linejoin="round"/>',
      heart: '<path d="M30 54S4 38 4 20C4 10 12 4 20 4c5 0 8 3 10 6 2-3 5-6 10-6 8 0 16 6 16 16 0 18-26 34-26 34z" fill="' + acc + '" stroke="' + gold + '" stroke-width="3"/>',
      tag: '<path d="M8 6h22l24 24-24 24L6 30V8a2 2 0 012-2z" fill="' + acc + '" stroke="' + gold + '" stroke-width="3" stroke-linejoin="round"/><circle cx="18" cy="18" r="5" fill="#ffffff"/>',
      percent: '<circle cx="30" cy="29" r="26" fill="' + acc + '" stroke="' + gold + '" stroke-width="3"/><circle cx="21" cy="20" r="5" fill="#ffffff"/>' +
        '<circle cx="39" cy="38" r="5" fill="#ffffff"/><path d="M40 17L20 41" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>',
      crown: '<path d="M6 46L4 14l14 12L30 6l12 20 14-12-2 32z" fill="' + gold + '" stroke="' + ccfShade(gold, -0.3) + '" stroke-width="2" stroke-linejoin="round"/>' +
        '<rect x="6" y="46" width="48" height="8" rx="3" fill="' + acc + '"/><circle cx="30" cy="30" r="5" fill="' + acc + '"/>'
    }[kind] || ('<rect x="0" y="14" width="60" height="15" rx="4" fill="' + ccfShade(acc, 0.25) + '"/>' +
      '<rect x="5" y="28" width="50" height="30" rx="6" fill="' + acc + '"/><rect x="25" y="14" width="10" height="44" fill="' + gold + '"/>' +
      '<path d="M30 14c-6-12-20-14-18-4 1 5 10 5 18 4zM30 14c6-12 20-14 18-4-1 5-10 5-18 4z" fill="none" stroke="' + gold + '" stroke-width="4"/>');
    return '<svg width="60" height="58" viewBox="0 0 60 58" aria-hidden="true">' + body + '</svg>';
  }
  function ccfShade(hex, amt) {
    if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return hex;
    var n = parseInt(hex.slice(1), 16);
    var f = function (c) { return Math.max(0, Math.min(255, Math.round(c + (amt < 0 ? c : 255 - c) * amt))); };
    return '#' + [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)].map(function (x) {
      return ('0' + x.toString(16)).slice(-2);
    }).join('');
  }
  function fgOn(hex) {
    var rgb = ccfParseHex(hex);
    if (!rgb) return '#FFFFFF';
    function lin(v) {
      v = v / 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    var L = 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
    // contrast vs white (L=1): (1.05) / (L+0.05)
    return (1.05 / (L + 0.05)) >= 4.5 ? '#FFFFFF' : '#171A22';
  }

  // Build the status card DOM element that replaces the allow/offer button
  // during "Setting up…" and "Subscribed!" busy states.
  // state: 'setting_up' | 'subscribed'
  // accentHex: the button's accent colour (for setting_up palette derivation)
  // font: font-family string
  function ccfBuildStatusCard(state, accentHex, font, customTitle, customSubtitle) {
    var isSetup = state === 'setting_up';
    var rgb = ccfParseHex(accentHex);
    var trackColor, tintColor, titleColor, subtitleColor, badgeColor, orR, orG, orB;

    if (!isSetup) {
      trackColor = '#b7e4c7'; tintColor = '#ecfdf3';
      titleColor = '#14532d'; subtitleColor = '#3b6b4e';
      badgeColor = '#15803d'; orR = 21; orG = 128; orB = 61;
    } else if (rgb) {
      var mix = function (ch, w) { return Math.round(ch * w + 255 * (1 - w)); };
      var drk = function (ch, by) { return Math.round(ch * (1 - by)); };
      trackColor = 'rgb(' + mix(rgb[0], 0.22) + ',' + mix(rgb[1], 0.22) + ',' + mix(rgb[2], 0.22) + ')';
      tintColor = 'rgb(' + mix(rgb[0], 0.10) + ',' + mix(rgb[1], 0.10) + ',' + mix(rgb[2], 0.10) + ')';
      titleColor = 'rgb(' + drk(rgb[0], 0.55) + ',' + drk(rgb[1], 0.55) + ',' + drk(rgb[2], 0.55) + ')';
      subtitleColor = 'rgb(' + drk(rgb[0], 0.35) + ',' + drk(rgb[1], 0.35) + ',' + drk(rgb[2], 0.35) + ')';
      badgeColor = accentHex; orR = rgb[0]; orG = rgb[1]; orB = rgb[2];
    } else {
      trackColor = '#e3cfe0'; tintColor = '#f7eff6';
      titleColor = '#4a1f45'; subtitleColor = '#6b4a67';
      badgeColor = '#7a3b74'; orR = 122; orG = 59; orB = 116;
    }
    var ff = font || 'inherit';

    var card = document.createElement('div');
    card.id = 'ccf-status-card';
    card.setAttribute('role', 'status');
    card.setAttribute('aria-live', 'polite');
    card.style.cssText = 'position:relative;overflow:hidden;box-sizing:border-box;width:100%;' +
      'border-radius:12px;padding:2px;background:' + trackColor + ';margin-bottom:10px;' +
      (isSetup ? 'cursor:progress;' : '');

    var orbit = document.createElement('span');
    orbit.className = 'ccf-status-orbit';
    orbit.style.cssText = 'position:absolute;left:50%;top:50%;width:420px;height:420px;' +
      'margin:-210px 0 0 -210px;pointer-events:none;display:block;' +
      'background:conic-gradient(from 0deg,' +
      'rgba(' + orR + ',' + orG + ',' + orB + ',0) 0deg,' +
      'rgba(' + orR + ',' + orG + ',' + orB + ',0) 230deg,' +
      'rgba(' + orR + ',' + orG + ',' + orB + ',1) 360deg);';
    card.appendChild(orbit);

    var inner = document.createElement('div');
    inner.style.cssText = 'position:relative;min-height:60px;border-radius:10px;background:' + tintColor + ';' +
      'padding:10px 14px;display:flex;align-items:center;gap:12px;box-sizing:border-box;';
    card.appendChild(inner);

    var badge = document.createElement('div');
    badge.style.cssText = 'width:34px;height:34px;border-radius:50%;flex:none;flex-shrink:0;' +
      'background:' + badgeColor + ';display:flex;align-items:center;justify-content:center;';
    inner.appendChild(badge);

    var iconOpen = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"' +
      ' fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

    var iconWrap = document.createElement('span');
    if (isSetup) {
      iconWrap.className = 'ccf-spin';
      iconWrap.style.cssText = 'display:flex;align-items:center;justify-content:center;';
      // Inner SVG: track circle (rgba white 0.35) + arc (white), spin applied to wrapper
      iconWrap.innerHTML = iconOpen +
        ' stroke-width="2" style="display:block;transform-origin:9px 9px;">' +
        '<circle cx="12" cy="12" r="9" stroke="rgba(255,255,255,0.35)" stroke-width="2" fill="none"/>' +
        '<path d="M21 12a9 9 0 1 1-6.219-8.56" stroke="#ffffff" stroke-width="2" fill="none"/>' +
        '</svg>';
    } else {
      iconWrap.style.cssText = 'display:flex;align-items:center;justify-content:center;';
      iconWrap.innerHTML = iconOpen +
        ' stroke="#ffffff" stroke-width="2.8" style="display:block;">' +
        '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none"/>' +
        '</svg>';
    }
    badge.appendChild(iconWrap);

    var textCol = document.createElement('div');
    textCol.style.cssText = 'min-width:0;display:flex;flex-direction:column;gap:2px;';
    inner.appendChild(textCol);

    var titleEl = document.createElement('div');
    titleEl.style.cssText = 'font-size:15px;line-height:20px;font-weight:600;' +
      'color:' + titleColor + ';font-family:' + ff + ';';
    titleEl.textContent = customTitle || (isSetup ? 'Setting up…' : ccfCopy('subscribedTitle', 'Subscribed!', {}));
    textCol.appendChild(titleEl);

    var subtitleEl = document.createElement('div');
    subtitleEl.style.cssText = 'font-size:13px;line-height:18px;font-weight:400;' +
      'color:' + subtitleColor + ';font-family:' + ff + ';';
    subtitleEl.textContent = customSubtitle || (isSetup ? 'Just a moment' : ccfCopy('subscribedSub', 'Getting your discount…', {}));
    textCol.appendChild(subtitleEl);

    return card;
  }

  // popup-style: format a real remaining duration (ms, already known to be
  // > 0) as text. Never called with a fabricated per-visitor duration —
  // see ccfResolveStyle()'s countdownSource handling below.
  function ccfFormatCountdown(ms) {
    if (!(ms > 0)) return null;
    var totalSeconds = Math.floor(ms / 1000);
    var days = Math.floor(totalSeconds / 86400);
    var hours = Math.floor((totalSeconds % 86400) / 3600);
    var minutes = Math.floor((totalSeconds % 3600) / 60);
    var seconds = totalSeconds % 60;
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    if (days > 0) return days + 'd ' + pad(hours) + 'h ' + pad(minutes) + 'm';
    return pad(hours) + ':' + pad(minutes) + ':' + pad(seconds);
  }

  // Ticks `el`'s text every second toward a real endsAtMs timestamp, and
  // removes `containerEl` from the DOM once the deadline passes (a
  // countdown that reaches zero is no longer a real deadline to show).
  // Returns nothing — the interval clears itself.
  function ccfStartCountdown(el, containerEl, endsAtMs) {
    function tick() {
      var remaining = endsAtMs - Date.now();
      var text = ccfFormatCountdown(remaining);
      if (!text) {
        clearInterval(timer);
        if (containerEl && containerEl.parentNode) containerEl.parentNode.removeChild(containerEl);
        return;
      }
      el.textContent = text;
    }
    tick();
    var timer = setInterval(tick, 1000);
  }

  // mobile-only styles (audits/mobile-popup-styles-proposal.txt) — mirrors
  // frontend/app/admin/lib/popupStyles.js's MOBILE_ONLY_STYLE_IDS exactly.
  var CCF_MOBILE_ONLY_STYLE_IDS = ['bottom_sheet', 'top_bar', 'story_card', 'coupon_sheet', 'offer_sheet'];
  // Phase 108: the "Unlock offer" family — one layout (seller's sketch), eight looks.
  var CCF_SKETCH_STYLE_IDS = ['offer_clean', 'offer_gift', 'offer_sheet', 'offer_coupon',
    'offer_header', 'offer_editorial', 'offer_mint', 'offer_side'];
  var CCF_KNOWN_STYLE_IDS = ['flash_sale', 'gift_reveal', 'spotlight', 'noir', 'color_block',
    'gift_box', 'reward_card'].concat(CCF_SKETCH_STYLE_IDS)
    .concat(CCF_MOBILE_ONLY_STYLE_IDS);

  // popup-style: resolve which style + extra fields are actually in force.
  // Independent of cfg's own layout-presence mobile fallback above — the
  // desktop style is the default for BOTH devices; mobile only diverges
  // when popupConfig.mobileStyleOverride is explicitly on AND
  // mobilePopupConfig actually has its own styleId saved (matches the
  // admin's own resolution in Settings.jsx).
  // Phase 108z4: one sunburst for both devices. A Mobile tab with its own
  // style but no sunburst of its own uses the computer's sunburst (same rule
  // as admin lib/popupStyles.js withDesktopRays).
  var CCF_RAYS_KEYS = ['ofBgEffect', 'ofRaysColor', 'ofRaysColor2', 'ofRaysStrength', 'ofRaysCount', 'ofRaysSpeed'];
  function ccfWithDesktopRays(m, d) {
    m = m || {};
    if (Object.prototype.hasOwnProperty.call(m, 'ofBgEffect')) return m;
    d = d || {};
    var out = {};
    Object.keys(m).forEach(function (k) { out[k] = m[k]; });
    CCF_RAYS_KEYS.forEach(function (k) { if (Object.prototype.hasOwnProperty.call(d, k)) out[k] = d[k]; });
    return out;
  }
  function ccfResolveStyle(isMobileDevice) {
    var styleId = (popupConfig && popupConfig.styleId) || 'classic';
    var styleFields = (popupConfig && popupConfig.styleFields) || {};
    if (isMobileDevice && popupConfig && popupConfig.mobileStyleOverride &&
        mobilePopupConfig && mobilePopupConfig.styleId) {
      styleId = mobilePopupConfig.styleId;
      styleFields = ccfWithDesktopRays(mobilePopupConfig.styleFields, popupConfig.styleFields);
    }
    // An id this build of the theme extension doesn't recognize (e.g. a
    // style registered in a later admin release than the currently-cached
    // theme asset) falls back to Classic rather than rendering nothing.
    if (CCF_KNOWN_STYLE_IDS.indexOf(styleId) === -1) {
      styleId = 'classic';
    } else if (CCF_MOBILE_ONLY_STYLE_IDS.indexOf(styleId) !== -1 && !isMobileDevice) {
      // mobile-only-fallback: never render one of these for a desktop
      // visitor, no matter how the id got here (stale cache, a direct API
      // write, popup.styleId somehow holding a mobile-only id) — the
      // storefront half of the "never on desktop, anywhere" requirement.
      // Phase 108: the sketch bottom sheet becomes its desktop twin.
      styleId = styleId === 'offer_sheet' ? 'offer_clean' : 'classic';
    }
    return { id: styleId, fields: styleFields };
  }

  // popup-redesign-2: shared style builders so the main popup, the
  // discount-capture popup, and the split layout all match the same
  // premium visual language.
  function ccfInputStyle(dark, fg) {
    var bg  = dark ? 'rgba(255,255,255,0.10)' : '#f9fafb';
    var bdr = dark ? 'rgba(255,255,255,0.22)' : '#e5e7eb';
    var col = fg || (dark ? '#ffffff' : '#111827');
    return 'width:100%;padding:11px 14px;font-size:13px;' +
      'border:1.5px solid ' + bdr + ';border-radius:12px;box-sizing:border-box;' +
      'margin-bottom:8px;color:' + col + ';background:' + bg + ';font-family:inherit;';
  }
  // popup-style: ctaStyle applies to EVERY Allow button (Split, Card, Flash
  // Sale, Gift Reveal, Bottom Sheet, Top Bar, Story Card). `compact`
  // selects Top Bar's smaller sizing (its own inline bar) — everything else
  // uses the full-size button. An unrecognized/missing ctaStyle falls back
  // to 'rounded'.
  // btnFgOverride: optional override for filled-button text (entry-popup-colours).
  // For outlined/soft the text is always accentColor (sits on popup bg, not accent bg).
  function ccfAllowButtonStyle(accentColor, ctaStyle, compact, btnFgOverride) {
    var radius = ({ rounded: '14px', square: '0px', pill: '999px',
      outlined: '14px', soft: '14px' })[ctaStyle] || '14px';
    var pad = compact ? '8px 16px' : '14px';
    var fontSize = compact ? '13px' : '15px';
    var sizing = (compact ? '' : 'width:100%;') +
      'padding:' + pad + ';font-size:' + fontSize + ';font-weight:700;' +
      'border-radius:' + radius + ';cursor:pointer;letter-spacing:0.3px;' +
      (compact ? '' : 'margin-bottom:10px;');

    if (ctaStyle === 'outlined') {
      var oColor = compact ? '#fff' : accentColor;
      return sizing + 'color:' + oColor + ';background:transparent;' +
        'border:1.5px solid ' + oColor + ';';
    }
    if (ctaStyle === 'soft') {
      var sColor = compact ? '#fff' : accentColor;
      var sBg = compact ? 'rgba(255,255,255,0.18)' : accentColor + '1f';
      return sizing + 'color:' + sColor + ';background:' + sBg + ';border:none;';
    }
    // rounded / square / pill / unrecognized (-> rounded)
    if (compact) {
      return sizing + 'color:' + accentColor + ';background:#fff;border:none;';
    }
    var filledFg = btnFgOverride || fgOn(accentColor);
    return sizing + 'color:' + filledFg + ';' +
      'background:linear-gradient(135deg,' + accentColor + ',' + accentColor + 'dd);' +
      'border:none;box-shadow:0 4px 15px ' + accentColor + '44;';
  }
  function ccfDenyButtonStyle() {
    return 'display:block;width:100%;text-align:center;font-size:12px;' +
      'color:#9ca3af;cursor:pointer;padding:6px 0;background:none;border:none;' +
      'font-family:inherit;letter-spacing:0.3px;';
  }
  // The percentage-aware line used in the main popup's discount-offer box.
  // Returns RAW text (merchant offerText when set, else the automatic line);
  // escape before inserting into innerHTML.
  function ccfDiscountOfferText() {
    var emailPct = (discountConfig.emailDiscount && discountConfig.emailDiscount.percentage) || 0;
    var pushPct = (discountConfig.pushDiscount && discountConfig.pushDiscount.percentage) || 0;
    if (ccfShowEmailField()) {
      return ccfOfferText('emailDiscount') || 'Add your email to get ' + emailPct + '% off';
    }
    return ccfOfferText('pushDiscount') || 'You get ' + pushPct + '% off as a subscriber';
  }
  // Injects the popup's animation/hover/focus CSS once per page.
  // #ccf-push-prompt (main popup, any layout) gets the bottom-anchored
  // slide-up by default; layouts positioned screen-center (split) opt into
  // a scale+fade via the 'layout-center' class instead, and the full-width
  // full-width Top Bar opts OUT of animation entirely via 'layout-bar' —
  // both classes are added where the wrap is built in showSoftPrompt().
  // Phase 108: motion for the "Unlock offer" styles. Entrances play once;
  // the small effects loop. prefers-reduced-motion turns all of it off
  // (rule in ccfInjectPopupStyles).
  function ccfInjectSketchStyles() {
    if (document.getElementById('ccf-sketch-styles')) return;
    var st = document.createElement('style');
    st.id = 'ccf-sketch-styles';
    var C = 'translate(-50%,-50%)';
    st.textContent = [
      '#ccf-push-prompt.ccf-sk:hover{transform:' + C + ';}#ccf-push-prompt.ccf-sk-sheet:hover{transform:none;}',
      '#ccf-push-prompt.ccf-sk-pop{animation:ccfSkPop 520ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfSkPop{0%{opacity:0;transform:' + C + ' scale(.7)}60%{opacity:1;transform:' + C + ' scale(1.04)}100%{transform:' + C + ' scale(1)}}',
      '#ccf-push-prompt.ccf-sk-drop{animation:ccfSkDrop 640ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfSkDrop{0%{opacity:0;transform:' + C + ' translateY(-160px)}60%{opacity:1;transform:' + C + ' translateY(10px)}80%{transform:' + C + ' translateY(-4px)}100%{transform:' + C + '}}',
      '#ccf-push-prompt.ccf-sk-up{animation:ccfSkUp 480ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfSkUp{0%{transform:translateY(105%)}75%{transform:translateY(-6px)}100%{transform:none}}',
      '#ccf-push-prompt.ccf-sk-flip{animation:ccfSkFlip 620ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfSkFlip{0%{opacity:0;transform:' + C + ' perspective(700px) rotateX(85deg)}70%{opacity:1;transform:' + C + ' perspective(700px) rotateX(-8deg)}100%{transform:' + C + ' perspective(700px) rotateX(0)}}',
      '#ccf-push-prompt.ccf-sk-unfold{transform-origin:50% 0;animation:ccfSkUnfold 520ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfSkUnfold{0%{opacity:0;transform:' + C + ' scaleY(.2)}100%{opacity:1;transform:' + C + ' scaleY(1)}}',
      '#ccf-push-prompt.ccf-sk-offset{animation:ccfSkOffset 640ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfSkOffset{0%{opacity:0;transform:' + C + ' translateY(40px);box-shadow:0 0 0 #0a0a0a}55%{opacity:1;transform:' + C + ' translate(4px,4px);box-shadow:0 0 0 #0a0a0a}100%{transform:' + C + ';box-shadow:8px 8px 0 #0a0a0a}}',
      '#ccf-push-prompt.ccf-sk-lift{animation:ccfSkLift 520ms ease both}@keyframes ccfSkLift{0%{opacity:0;transform:' + C + ' translateY(24px) scale(.96)}100%{opacity:1;transform:' + C + '}}',
      '#ccf-push-prompt.ccf-sk-slidex{animation:ccfSkSlide 560ms cubic-bezier(.2,.8,.2,1) both}@keyframes ccfSkSlide{0%{opacity:0;transform:' + C + ' translateX(-120vw)}75%{opacity:1;transform:' + C + ' translateX(8px)}100%{transform:' + C + '}}',
      '.ccf-sk-shine{position:relative;overflow:hidden}.ccf-sk-shine::after{content:"";position:absolute;top:0;left:-60%;width:45%;height:100%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);transform:skewX(-18deg);animation:ccfSkSh 2.8s ease-in-out 1s infinite;pointer-events:none}@keyframes ccfSkSh{0%,35%{left:-60%}75%,100%{left:130%}}',
      '.ccf-sk-bounce{animation:ccfSkBounce 2.4s ease-in-out 1s infinite}@keyframes ccfSkBounce{0%,60%,100%{transform:translateY(0)}20%{transform:translateY(-5px)}40%{transform:translateY(0)}50%{transform:translateY(-2px)}}',
      '.ccf-sk-wiggle{animation:ccfSkWiggle 3s ease-in-out 1s infinite}@keyframes ccfSkWiggle{0%,70%,100%{transform:rotate(0)}75%{transform:rotate(-2deg)}80%{transform:rotate(2deg)}85%{transform:rotate(-1.5deg)}90%{transform:rotate(1deg)}}',
      '.ccf-sk-ring{animation:ccfSkRing 2s ease-out 1s infinite}@keyframes ccfSkRing{0%{box-shadow:0 0 0 0 var(--ccf-sk-ring,rgba(22,163,74,.5))}100%{box-shadow:0 0 0 14px rgba(0,0,0,0)}}',
      '.ccf-sk-fall{position:absolute;top:-14px;width:6px;height:11px;border-radius:2px;animation:ccfSkFall 2.6s linear infinite}@keyframes ccfSkFall{0%{transform:translateY(0) rotate(0)}100%{transform:translateY(110px) rotate(300deg)}}',
      '.ccf-sk-float{animation:ccfSkFloat 2.6s ease-in-out infinite}@keyframes ccfSkFloat{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(-6px) rotate(3deg)}}',
      '.ccf-sk-pulse{animation:ccfSkPulse 1.6s ease-in-out infinite}@keyframes ccfSkPulse{0%,100%{opacity:.5;width:44px}50%{opacity:1;width:60px}}',
      '.ccf-sk-march{animation:ccfSkMarch 6s linear infinite}@keyframes ccfSkMarch{to{background-position:14px 0,-14px 100%,0 -14px,100% 14px}}',
      '.ccf-sk-flow{background-size:200% 200%!important;animation:ccfSkFlow 6s ease-in-out infinite}@keyframes ccfSkFlow{0%,100%{background-position:0% 50%}50%{background-position:100% 50%}}',
      '.ccf-sk-edge{background-size:100% 200%!important;animation:ccfSkEdge 3s linear infinite}@keyframes ccfSkEdge{to{background-position:0 -200%}}',
      '.ccf-sk-bar{animation:ccfSkBar 700ms ease 300ms both}@keyframes ccfSkBar{from{width:0}to{width:44px}}'
    ].join('\n');
    document.head.appendChild(st);
  }
  function ccfInjectPopupStyles() {
    var styleId = 'ccf-popup-styles';
    if (document.getElementById(styleId)) return;
    var s = document.createElement('style');
    s.id = styleId;
    s.textContent = `
      #ccf-push-prompt {
        animation: ccfSlideUp 0.4s cubic-bezier(0.34,1.56,0.64,1);
        transition: transform 0.2s ease, box-shadow 0.2s ease;
      }
      #ccf-push-prompt:hover {
        transform: translateX(-50%) translateY(-2px);
        box-shadow: 0 24px 60px rgba(0,0,0,0.22), 0 8px 20px rgba(0,0,0,0.1) !important;
      }
      @keyframes ccfSlideUp {
        from { opacity:0; transform:translateX(-50%) translateY(30px) scale(0.95); }
        to   { opacity:1; transform:translateX(-50%) translateY(0) scale(1); }
      }
      @keyframes ccfPulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.05); }
      }
      @keyframes ccfShimmer {
        0% { background-position: -200% center; }
        100% { background-position: 200% center; }
      }
      #ccf-allow-btn {
        transition: all 0.25s cubic-bezier(0.34,1.56,0.64,1);
        position: relative;
        overflow: hidden;
      }
      #ccf-allow-btn::after {
        content: '';
        position: absolute;
        top: 0; left: -100%;
        width: 100%; height: 100%;
        background: linear-gradient(90deg,
          transparent, rgba(255,255,255,0.2), transparent);
        transition: left 0.5s ease;
      }
      #ccf-allow-btn:hover::after {
        left: 100%;
      }
      #ccf-allow-btn:hover {
        transform: translateY(-3px) scale(1.02);
        box-shadow: 0 8px 25px rgba(0,0,0,0.25) !important;
        filter: brightness(1.08);
      }
      #ccf-allow-btn:active {
        transform: translateY(-1px) scale(0.99);
        filter: brightness(0.95);
      }
      #ccf-deny-btn {
        transition: all 0.2s ease;
        position: relative;
      }
      #ccf-deny-btn:hover {
        color: #374151 !important;
        letter-spacing: 0.5px;
      }
      .ccf-input {
        transition: all 0.2s ease !important;
      }
      .ccf-input:focus {
        border-color: var(--ccf-accent, #4f46e5) !important;
        box-shadow: 0 0 0 4px rgba(79,70,229,0.08) !important;
        outline: none !important;
        background: #fff !important;
        transform: translateY(-1px);
      }
      .ccf-input:hover {
        border-color: #9ca3af !important;
      }
      #ccf-close-btn {
        transition: all 0.2s ease;
      }
      #ccf-close-btn:hover {
        background: rgba(0,0,0,0.6) !important;
        transform: rotate(90deg) scale(1.1);
      }
      @keyframes ccfBounce {
        0%, 100% { transform: translateY(0); }
        50% { transform: translateY(-4px); }
      }
      @keyframes ccfSpin {
        to { transform: rotate(360deg); }
      }
      .ccf-spin {
        animation: ccfSpin 0.9s linear infinite;
      }
      @keyframes ccfOrbitSpin {
        to { transform: rotate(360deg); }
      }
      .ccf-status-orbit {
        animation: ccfOrbitSpin 2.2s linear infinite;
      }
      @media (prefers-reduced-motion: reduce) {
        .ccf-status-orbit { animation: none; }
      }
      .ccf-discount-badge {
        animation: ccfBounce 2s ease infinite;
      }

      /* Image section effects */
      .ccf-img-wrap {
        position: relative;
        overflow: hidden;
      }
      .ccf-img-wrap::after {
        content: '';
        position: absolute;
        bottom: 0; left: 0; right: 0;
        height: 60%;
        background: linear-gradient(to top,
          rgba(0,0,0,0.4) 0%, transparent 100%);
        pointer-events: none;
      }
      .ccf-img-wrap::before {
        content: '';
        position: absolute;
        top: 0; left: 0; right: 0; bottom: 0;
        background: linear-gradient(135deg,
          rgba(255,255,255,0.08) 0%, transparent 50%);
        pointer-events: none;
        z-index: 1;
      }
      .ccf-popup-img {
        transition: transform 0.6s cubic-bezier(0.25,0.46,0.45,0.94);
      }
      #ccf-push-prompt:hover .ccf-popup-img {
        transform: scale(1.05);
      }
      .ccf-corner-dots::before {
        content: '';
        position: absolute;
        top: 8px; right: 8px;
        width: 60px; height: 60px;
        background-image: radial-gradient(circle,
          rgba(255,255,255,0.4) 1px, transparent 1px);
        background-size: 8px 8px;
        border-radius: 50%;
        pointer-events: none;
        z-index: 2;
      }

      /* Product page discount nudge — a normal in-flow block (inserted
         after the Buy button, not position:fixed like the popup), so it
         gets its own vertical-only entrance rather than reusing ccfSlideUp
         (which assumes translateX(-50%) fixed-centering and would visibly
         jump sideways then snap back here). */
      #ccf-product-nudge {
        animation: ccfNudgeSlideUp 0.4s cubic-bezier(0.34,1.56,0.64,1);
      }
      @keyframes ccfNudgeSlideUp {
        from { opacity:0; transform:translateY(12px); }
        to   { opacity:1; transform:translateY(0); }
      }
      #ccf-nudge-btn {
        transition: all 0.25s cubic-bezier(0.34,1.56,0.64,1);
      }
      #ccf-nudge-btn:hover {
        transform: translateY(-2px);
        box-shadow: 0 8px 20px rgba(0,0,0,0.2) !important;
        filter: brightness(1.08);
      }
      #ccf-nudge-btn:active {
        transform: translateY(0);
      }

      /* Safety overrides — NOT part of the requested design, kept from the
         prior redesign pass. Centered popups (translate(-50%,-50%)) and the
         full-width Top Bar (no transform at all) don't rest at
         translateX(-50%), which every rule above assumes; without these
         they visibly glitch on open and on hover. */
      #ccf-push-prompt.layout-center {
        animation: ccfFadeIn 0.4s cubic-bezier(0.34,1.56,0.64,1);
      }
      @keyframes ccfFadeIn {
        from { opacity:0; transform:translate(-50%,-50%) scale(0.95); }
        to   { opacity:1; transform:translate(-50%,-50%) scale(1); }
      }
      #ccf-push-prompt.layout-center:hover {
        transform: translate(-50%,-50%);
      }
      #ccf-push-prompt.layout-bar {
        animation: none;
      }
      #ccf-push-prompt.layout-bar:hover {
        transform: none;
      }
      /* mobile-styles: Bottom Sheet genuinely slides up from the bottom
         edge (0 horizontal transform, unlike every layout above) — its
         own keyframe + no-hover-lift override, same reasoning as
         layout-center/layout-bar just above. */
      /* round-3 styles (spotlight / noir / color_block): centered entrance
         with a short rise, staggered content, and reduced-motion opt-out. */
      #ccf-push-prompt.layout-pro {
        animation: ccfProIn 260ms cubic-bezier(0.2,0.8,0.2,1) both;
      }
      @keyframes ccfProIn {
        from { opacity:0; transform:translate(-50%,-50%) translateY(10px) scale(0.98); }
        to   { opacity:1; transform:translate(-50%,-50%) translateY(0) scale(1); }
      }
      #ccf-push-prompt.layout-pro:hover {
        transform: translate(-50%,-50%);
      }
      @keyframes ccfRise {
        from { opacity:0; transform:translateY(8px); }
        to   { opacity:1; transform:translateY(0); }
      }
      .ccf-input.ccf-input-dark:focus {
        background: rgba(255,255,255,0.14) !important;
        border-color: rgba(255,255,255,0.5) !important;
        box-shadow: 0 0 0 3px rgba(255,255,255,0.16) !important;
      }
      @media (prefers-reduced-motion: reduce) {
        #ccf-push-prompt, #ccf-push-prompt *, #ccf-overlay {
          animation: none !important;
          transition: none !important;
        }
      }
      #ccf-push-prompt.layout-sheet {
        animation: ccfSheetSlideUp 0.35s cubic-bezier(0.34,1.56,0.64,1);
      }
      @keyframes ccfSheetSlideUp {
        from { opacity:0; transform:translateY(100%); }
        to   { opacity:1; transform:translateY(0); }
      }
      #ccf-push-prompt.layout-sheet:hover {
        transform: none;
      }
    `;
    document.head.appendChild(s);
  }

  // Build the offer headline + email input shown inside the popup.
  // Used by the SPLIT layout only (card builds its own inline field to
  // match its own content-section design — see showSoftPrompt()).
  // Returns a <div id="ccf-discount-fields"> or null when no discount is on.
  // Phone field removed — email-only capture (see ccfShowPhoneField()).
  function ccfBuildDiscountFields(opts) {
    if (!ccfDiscountEnabled()) return null;
    var dark = opts && opts.darkBg;

    var box = document.createElement('div');
    box.id = 'ccf-discount-fields';
    box.style.cssText = 'margin-top:10px;';

    var headColor = dark ? 'rgba(255,255,255,0.70)' : '#6b7280';
    var head = document.createElement('div');
    head.style.cssText = 'font-size:13px;color:' + headColor + ';margin-bottom:10px;text-align:center;';
    head.textContent = (discountConfig && discountConfig.offerHeadline) ||
      'Get a discount on your first order!';
    box.appendChild(head);

    if (ccfShowEmailField()) {
      var ei = document.createElement('input');
      ei.type = 'email';
      ei.id = 'ccf-email-input';
      ei.className = 'ccf-input';
      var ep = ccfFieldPct('emailDiscount');
      ei.placeholder = ccfCopy('emailPlaceholder', 'Your email', {}) +
        (ep ? ' (get ' + ep + '% off)' : '');
      ei.style.cssText = ccfInputStyle(dark);
      box.appendChild(ei);
    }
    var waBg = dark ? 'rgba(255,255,255,0.10)' : '#f9fafb';
    var waFg = dark ? '#ffffff' : '#111827';
    ccfBuildWhatsappFields(box, { inputBg: waBg, inputFg: waFg, darkBg: dark });
    return box;
  }

  // discount-feature: after a code is minted, decide how to surface it.
  //   push / email / phone            -> store-wide code, popup only
  //   both (email+phone) on a PDP     -> product-specific: also inject a
  //                                      "Buy with X% OFF" button under Buy Now
  function handleDiscount(d, action, productHandle, style) {
    if (!d || !d.code) return;

    var isProductSpecific = (action === 'both') && productHandle;
    if (isProductSpecific) {
      injectProductDiscountButton(d, productHandle);
    }

    // Always show the code inside the popup.
    renderDiscountCode(d, action, productHandle, style);
    // Phase 108d: celebrate — the same confetti as the unlock box.
    try {
      var cw = document.getElementById('ccf-push-prompt');
      if (cw) {
        var cAcc = cw.getAttribute('data-ccf-sk-acc') || (popupConfig && popupConfig.accentColor) || '#4f46e5';
        ccfUnlockConfetti(cw, cAcc);
      }
    } catch (e) {}
  }

  // Birthday capture — shared form renderer and entry-point wrappers.
  // ccfRenderBirthdayForm: renders month/day selects + consent + Save/Skip
  //   into `container`, POSTs to /birthday with `source`, calls onDone(saved).
  // ccfShowBirthdayStep: popup entry point (checks enabled + localStorage).
  // ccfInitBirthdayBanner: announcement-bar entry point (instant display via SWR).
  var CCF_BDAY_KEY = 'ccf_bday_' + SHOP_DOMAIN;
  var CCF_BDAY_DISMISS_KEY = 'ccf_bday_dismiss_' + SHOP_DOMAIN;
  var CCF_BN_CACHE_KEY = 'ccf_bn_cfg_v1';

  // Module-level refs so ccfBannerApplyConfig can update the bar in-place.
  var ccfBannerWrap    = null;
  var ccfBannerBar     = null;
  var ccfBannerTextEl  = null;
  var ccfBannerCtaBtn  = null;
  var ccfBannerShineEl = null;

  // ─── Birthday dialog CSS (injected once per page) ────────────────────────
  function ccfInjectBirthdayStyles() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('ccf-bd-styles')) return;
    var chev = "data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20width%3D'12'%20height%3D'8'%20viewBox%3D'0%200%2012%208'%3E%3Cpath%20d%3D'M1%201l5%205%205-5'%20stroke%3D'%234A5062'%20stroke-width%3D'1.5'%20fill%3D'none'%20stroke-linecap%3D'round'%2F%3E%3C%2Fsvg%3E";
    var css = [
      '.ccf-bd-scrim{position:fixed;inset:0;background:rgba(23,26,34,.55);',
      'z-index:1000000;display:flex;align-items:center;justify-content:center;',
      'padding:16px;box-sizing:border-box;}',
      '.ccf-bd-dialog{background:#fff;border-radius:18px;',
      'box-shadow:0 24px 60px rgba(0,0,0,.35);',
      'width:620px;max-width:92vw;display:flex;overflow:hidden;position:relative;}',
      '.ccf-bd-left{width:240px;min-width:240px;display:flex;flex-direction:column;',
      'align-items:center;justify-content:center;padding:32px 24px;gap:16px;',
      'background:var(--ccf-bd-accent,#4F46E5);}',
      '.ccf-bd-left-pct{font-size:44px!important;font-weight:800!important;',
      'color:#fff!important;line-height:1!important;',
      'font-family:inherit!important;margin:0!important;padding:0!important;}',
      '.ccf-bd-left-sub{font-size:13px!important;font-weight:600!important;',
      'color:rgba(255,255,255,.95)!important;text-align:center;',
      'line-height:1.4!important;font-family:inherit!important;',
      'margin:0!important;padding:0!important;}',
      '.ccf-bd-right{flex:1;padding:32px 32px 24px;position:relative;',
      'font-family:inherit;min-width:0;box-sizing:border-box;}',
      '.ccf-bd-close{position:absolute;top:12px;right:12px;',
      'width:44px!important;height:44px!important;background:none!important;',
      'border:none!important;cursor:pointer!important;',
      'display:flex;align-items:center;justify-content:center;',
      'border-radius:50%!important;color:#4A5062;padding:0!important;',
      'box-sizing:border-box!important;margin:0!important;',
      'min-height:44px!important;line-height:1!important;}',
      '.ccf-bd-close:hover{background:#f3f4f6!important;}',
      '.ccf-bd-close:focus{outline:2px solid var(--ccf-bd-accent,#4F46E5);outline-offset:2px;}',
      '.ccf-bd-title{font-size:22px;font-weight:800;color:#111827;',
      'line-height:1.25;margin:0 0 10px;padding-right:48px;',
      'font-family:inherit;letter-spacing:0;}',
      '.ccf-bd-sub{font-size:14px;color:#4A5062;margin:0 0 20px;',
      'line-height:1.5;font-family:inherit;}',
      '.ccf-bd-fields{display:flex;gap:12px;margin-bottom:8px;}',
      '.ccf-bd-field{display:flex;flex-direction:column;gap:4px;}',
      '.ccf-bd-field-month{flex:1;}',
      '.ccf-bd-field-day{width:110px;min-width:110px;}',
      '.ccf-bd-label{font-size:12px!important;font-weight:700!important;',
      'color:#3B4152!important;display:block!important;',
      'font-family:inherit!important;letter-spacing:0!important;',
      'text-transform:none!important;line-height:1.4!important;',
      'margin:0!important;padding:0!important;}',
      '.ccf-bd-sel{height:46px!important;width:100%!important;',
      'padding:0 32px 0 12px!important;font-size:15px!important;',
      'border:1px solid #B8BDCB!important;border-radius:8px!important;',
      'background-color:#fff!important;color:#111827!important;',
      'box-sizing:border-box!important;font-family:inherit!important;',
      'line-height:1!important;margin:0!important;letter-spacing:0!important;',
      '-webkit-appearance:none!important;-moz-appearance:none!important;',
      'appearance:none!important;',
      'background-image:url("'+chev+'")!important;',
      'background-repeat:no-repeat!important;',
      'background-position:right 12px center!important;cursor:pointer;}',
      '.ccf-bd-sel:focus{outline:2px solid var(--ccf-bd-accent,#4F46E5)!important;',
      'outline-offset:0!important;border-color:transparent!important;}',
      '.ccf-bd-error{font-size:12px;color:#B42318;margin:0 0 8px;',
      'line-height:1.4;display:none;font-family:inherit;}',
      '.ccf-bd-error.ccf-bd-visible{display:block;}',
      '.ccf-bd-btn-primary{width:100%!important;height:48px!important;',
      'border:none!important;',
      'background:var(--ccf-bd-accent,#4F46E5)!important;',
      'color:var(--ccf-bd-btn-fg,#fff)!important;',
      'font-size:15px!important;font-weight:700!important;',
      'border-radius:10px!important;cursor:pointer!important;',
      'display:flex!important;align-items:center;justify-content:center;',
      'gap:8px;font-family:inherit!important;box-sizing:border-box!important;',
      'margin-bottom:8px!important;letter-spacing:0!important;',
      'text-transform:none!important;line-height:1!important;',
      'padding:0!important;min-height:48px!important;}',
      '.ccf-bd-btn-primary:disabled{opacity:.75!important;cursor:not-allowed!important;}',
      '.ccf-bd-btn-primary:focus{outline:2px solid var(--ccf-bd-accent,#4F46E5);outline-offset:2px;}',
      '.ccf-bd-btn-skip{width:100%!important;background:none!important;',
      'border:none!important;cursor:pointer!important;text-align:center!important;',
      'font-size:13px!important;font-weight:600!important;color:#4A5062!important;',
      'text-decoration:underline!important;min-height:36px!important;',
      'padding:6px 0!important;font-family:inherit!important;',
      'display:block!important;box-sizing:border-box!important;',
      'letter-spacing:0!important;text-transform:none!important;',
      'line-height:1.4!important;margin:0!important;}',
      '.ccf-bd-btn-skip:focus{outline:2px solid var(--ccf-bd-accent,#4F46E5);outline-offset:2px;}',
      '.ccf-bd-consent{font-size:11px;color:#5A6070;text-align:center;',
      'margin-top:12px;line-height:1.5;font-family:inherit;',
      'letter-spacing:0;text-transform:none;}',
      '.ccf-bd-spinner{display:inline-block!important;',
      'width:16px!important;height:16px!important;',
      'border:2px solid rgba(255,255,255,.35)!important;',
      'border-top-color:#fff!important;border-radius:50%!important;',
      'flex-shrink:0!important;',
      'animation:ccf-bd-spin .65s linear infinite!important;}',
      '@keyframes ccf-bd-spin{to{transform:rotate(360deg);}}',
      '.ccf-bd-success{display:flex;flex-direction:column;align-items:center;',
      'justify-content:center;text-align:center;gap:12px;',
      'padding:24px 0;font-family:inherit;}',
      '.ccf-bd-success-icon{width:52px;height:52px;border-radius:50%;',
      'background:#E0F5F1;color:#0F766E;',
      'display:flex;align-items:center;justify-content:center;flex-shrink:0;}',
      '.ccf-bd-success-title{font-size:20px;font-weight:800;color:#111827;',
      'margin:0;font-family:inherit;line-height:1.2;}',
      '.ccf-bd-success-sub{font-size:14px;color:#4A5062;margin:0;',
      'line-height:1.5;font-family:inherit;}',
      '@media(max-width:639px){',
      '.ccf-bd-scrim{align-items:flex-end;padding:0;}',
      '.ccf-bd-dialog{width:100%!important;max-width:100%!important;',
      'border-radius:20px 20px 0 0!important;flex-direction:column;',
      'padding:14px 20px 20px!important;box-sizing:border-box!important;}',
      '.ccf-bd-left{display:none!important;}',
      '.ccf-bd-phone-header{display:flex;align-items:center;gap:12px;margin-bottom:16px;}',
      '.ccf-bd-phone-icon{width:48px;height:48px;border-radius:12px;',
      'flex-shrink:0;background:var(--ccf-bd-accent,#4F46E5);',
      'display:flex;align-items:center;justify-content:center;}',
      '.ccf-bd-phone-headline{display:flex;flex-direction:column;gap:2px;}',
      '.ccf-bd-phone-title{font-size:17px;font-weight:800;color:#111827;',
      'margin:0;font-family:inherit;line-height:1.2;}',
      '.ccf-bd-phone-pct{font-size:13px;color:#4A5062;margin:0;font-family:inherit;line-height:1.3;}',
      '.ccf-bd-drag{width:40px;height:4px;background:#D1D5DB;border-radius:2px;margin:0 auto 12px;}',
      '.ccf-bd-right{padding:0!important;}',
      '.ccf-bd-title{display:none!important;}',
      '.ccf-bd-sub{display:none!important;}',
      '.ccf-bd-close{top:0!important;right:0!important;}',
      '.ccf-bd-field-day{width:92px!important;min-width:92px!important;}',
      '.ccf-bd-sel{height:48px!important;}',
      '.ccf-bd-btn-primary{height:48px!important;min-height:48px!important;}',
      '.ccf-bd-btn-skip{min-height:44px!important;}',
      '}',
      '@media(max-width:639px) and (prefers-reduced-motion:no-preference){',
      '.ccf-bd-dialog{animation:ccf-bd-slideup .22s ease-out;}',
      '}',
      '@keyframes ccf-bd-slideup{from{transform:translateY(100%);}to{transform:translateY(0);}}'
    ].join('');
    var s = document.createElement('style');
    s.id = 'ccf-bd-styles';
    s.textContent = css;
    document.head.appendChild(s);
  }

  function ccfRenderBirthdayForm(container, opts, onDone) {
    try {
      var accentColor = (opts && opts.accentColor) || '#4f46e5';
      var source      = (opts && opts.source) || 'popup';
      var consentText = (opts && opts.consentText) ||
        'We\u2019ll use your birthday only to send you a birthday offer.';
      var isDark = ccfIsDarkColor(accentColor);
      var btnFg  = isDark ? '#fff' : '#1a1a2e';

      ccfInjectBirthdayStyles();
      if (container.style && container.style.setProperty) {
        container.style.setProperty('--ccf-bd-accent', accentColor);
        container.style.setProperty('--ccf-bd-btn-fg', btnFg);
      }
      container.innerHTML = '';

      var fieldsRow = document.createElement('div');
      fieldsRow.className = 'ccf-bd-fields';

      var monthField = document.createElement('div');
      monthField.className = 'ccf-bd-field ccf-bd-field-month';
      var monthLabel = document.createElement('label');
      monthLabel.className = 'ccf-bd-label';
      monthLabel.htmlFor = 'ccf-bd-month';
      monthLabel.textContent = 'Month';
      var monthSel = document.createElement('select');
      monthSel.id = 'ccf-bd-month';
      monthSel.className = 'ccf-bd-sel';
      monthSel.setAttribute('aria-label', 'Birthday month');
      var MONTHS = ['Month','January','February','March','April','May','June',
        'July','August','September','October','November','December'];
      for (var mi = 0; mi < MONTHS.length; mi++) {
        var mopt = document.createElement('option');
        mopt.value = String(mi); mopt.textContent = MONTHS[mi];
        monthSel.appendChild(mopt);
      }
      monthField.appendChild(monthLabel);
      monthField.appendChild(monthSel);

      var dayField = document.createElement('div');
      dayField.className = 'ccf-bd-field ccf-bd-field-day';
      var dayLabel = document.createElement('label');
      dayLabel.className = 'ccf-bd-label';
      dayLabel.htmlFor = 'ccf-bd-day';
      dayLabel.textContent = 'Day';
      var daySel = document.createElement('select');
      daySel.id = 'ccf-bd-day';
      daySel.className = 'ccf-bd-sel';
      daySel.setAttribute('aria-label', 'Birthday day');

      var MAX_DAYS = [0,31,29,31,30,31,30,31,31,30,31,30,31];
      function updateDayOptions(m) {
        var prev = daySel.value;
        daySel.innerHTML = '';
        var d0 = document.createElement('option');
        d0.value = '0'; d0.textContent = 'Day'; daySel.appendChild(d0);
        var max = (m >= 1 && m <= 12) ? MAX_DAYS[m] : 31;
        for (var di = 1; di <= max; di++) {
          var dopt = document.createElement('option');
          dopt.value = String(di); dopt.textContent = String(di);
          daySel.appendChild(dopt);
        }
        if (Number(prev) >= 1 && Number(prev) <= max) daySel.value = prev;
      }
      updateDayOptions(0);
      monthSel.addEventListener('change', function() {
        updateDayOptions(parseInt(monthSel.value, 10));
      });

      dayField.appendChild(dayLabel);
      dayField.appendChild(daySel);
      fieldsRow.appendChild(monthField);
      fieldsRow.appendChild(dayField);
      container.appendChild(fieldsRow);

      var errEl = document.createElement('div');
      errEl.className = 'ccf-bd-error';
      errEl.setAttribute('role', 'alert');
      errEl.setAttribute('aria-live', 'polite');
      container.appendChild(errEl);

      var saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'ccf-bd-btn-primary';
      saveBtn.textContent = ccfCopy('bdButton', 'Send me my gift', {});
      container.appendChild(saveBtn);

      var skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.className = 'ccf-bd-btn-skip';
      skipBtn.textContent = ccfCopy('bdSkip', 'No thanks', {});
      container.appendChild(skipBtn);

      var consentEl = document.createElement('div');
      consentEl.className = 'ccf-bd-consent';
      consentEl.textContent = consentText;
      container.appendChild(consentEl);

      skipBtn.addEventListener('click', function() { onDone(false); });

      saveBtn.addEventListener('click', function() {
        var month = parseInt(monthSel.value, 10);
        var day   = parseInt(daySel.value,   10);
        if (!month || !day) {
          errEl.textContent = 'Please select a month and day.';
          errEl.classList.add('ccf-bd-visible');
          return;
        }
        errEl.classList.remove('ccf-bd-visible');

        var spinner = document.createElement('span');
        spinner.className = 'ccf-bd-spinner';
        spinner.setAttribute('aria-hidden', 'true');
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving…';
        saveBtn.appendChild(spinner);

        var sid = '';
        try { sid = getSessionId(); } catch (e) {}
        fetch(
          window.location.origin +
          '/apps/cartncodform/birthday?shop=' + encodeURIComponent(SHOP_DOMAIN),
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ month: month, day: day, sessionId: sid, source: source })
          }
        )
          .then(function() {
            var leadDays = (discountConfig && discountConfig.birthdayDiscount &&
              discountConfig.birthdayDiscount.leadDays > 0)
              ? discountConfig.birthdayDiscount.leadDays : null;
            var bdOkSubFallback = leadDays
              ? ('We\u2019ll send your gift code ' + leadDays +
                 ' days before your birthday.')
              : 'We\u2019ll send your gift code a few days before your birthday.';
            var subLine = ccfCopy('bdOkSub', bdOkSubFallback, leadDays ? { days: leadDays } : {});
            container.innerHTML = '';
            var succ = document.createElement('div');
            succ.className = 'ccf-bd-success';
            var iconWrap = document.createElement('div');
            iconWrap.className = 'ccf-bd-success-icon';
            iconWrap.innerHTML =
              '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"' +
              ' viewBox="0 0 24 24" fill="none" stroke="currentColor"' +
              ' stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"' +
              ' aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
            var succTitle = document.createElement('p');
            succTitle.className = 'ccf-bd-success-title';
            succTitle.textContent = ccfCopy('bdOkTitle', 'You\u2019re all set', {});
            var succSub = document.createElement('p');
            succSub.className = 'ccf-bd-success-sub';
            succSub.textContent = subLine;
            succ.appendChild(iconWrap);
            succ.appendChild(succTitle);
            succ.appendChild(succSub);
            container.appendChild(succ);
            setTimeout(function() { onDone(true); }, 2000);
          })
          .catch(function() { onDone(false); });
      });
    } catch (e) {
      try { onDone(false); } catch (_) {}
    }
  }

  function ccfShowBirthdayStep(wrap, accentColor, onDone) {
    try {
      var bdEnabled = !!(discountConfig &&
        discountConfig.birthdayCapture &&
        discountConfig.birthdayCapture.popup &&
        discountConfig.birthdayCapture.popup.enabled);
      if (!bdEnabled) { onDone(); return; }
      try { if (localStorage.getItem(CCF_BDAY_KEY)) { onDone(); return; } } catch (e) {}

      ccfInjectBirthdayStyles();

      var btnFg = fgOn(accentColor);
      var pct = (discountConfig.birthdayDiscount &&
        discountConfig.birthdayDiscount.percentage) || 15;
      var offerText = (discountConfig.birthdayDiscount &&
        discountConfig.birthdayDiscount.offerText) || 'Get a birthday gift';
      var consentText = (discountConfig.birthdayDiscount &&
        discountConfig.birthdayDiscount.consentText) ||
        'We\u2019ll use your birthday only to send you a birthday offer.';
      var leadDays = (discountConfig.birthdayDiscount &&
        discountConfig.birthdayDiscount.leadDays > 0)
        ? discountConfig.birthdayDiscount.leadDays : null;
      var bdSubFallback = leadDays
        ? ('Tell us your birthday. We will send your personal code ' +
           leadDays + ' days before.')
        : 'Tell us your birthday. We will send your personal code a few days before.';
      var subText = ccfCopy('bdSub', bdSubFallback, leadDays ? { days: leadDays } : {});

      var prevFocused = document.activeElement;
      var closed = false;
      var scrim;

      function doClose(saved) {
        if (closed) return;
        closed = true;
        document.removeEventListener('keydown', handleKeydown);
        try { localStorage.setItem(CCF_BDAY_KEY, saved ? '1' : 'skip'); } catch (e) {}
        if (scrim && scrim.parentNode) scrim.parentNode.removeChild(scrim);
        if (prevFocused && typeof prevFocused.focus === 'function') {
          try { prevFocused.focus(); } catch (_) {}
        }
        onDone();
      }

      var giftSvg64 =
        '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"' +
        ' viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.5"' +
        ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<rect x="3" y="8" width="18" height="4" rx="1"/>' +
        '<path d="M12 8v13"/>' +
        '<path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/>' +
        '<path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8' +
        'a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/></svg>';
      var giftSvg24 =
        '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"' +
        ' viewBox="0 0 24 24" fill="none" stroke="' + btnFg + '"' +
        ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round"' +
        ' aria-hidden="true">' +
        '<rect x="3" y="8" width="18" height="4" rx="1"/>' +
        '<path d="M12 8v13"/>' +
        '<path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/>' +
        '<path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8' +
        'a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/></svg>';

      scrim = document.createElement('div');
      scrim.className = 'ccf-bd-scrim';
      scrim.addEventListener('click', function(e) {
        if (e.target === scrim) doClose(false);
      });

      var dialog = document.createElement('div');
      dialog.className = 'ccf-bd-dialog';
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-labelledby', 'ccf-bd-title');
      if (dialog.style && dialog.style.setProperty) {
        dialog.style.setProperty('--ccf-bd-accent', accentColor);
        dialog.style.setProperty('--ccf-bd-btn-fg', btnFg);
      }

      var leftPanel = document.createElement('div');
      leftPanel.className = 'ccf-bd-left';
      leftPanel.innerHTML = giftSvg64;
      var pctEl = document.createElement('p');
      pctEl.className = 'ccf-bd-left-pct';
      pctEl.style.color = btnFg;
      pctEl.textContent = pct + '%';
      leftPanel.appendChild(pctEl);
      var subEl = document.createElement('p');
      subEl.className = 'ccf-bd-left-sub';
      subEl.style.color = btnFg === '#FFFFFF' ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.70)';
      subEl.textContent = 'off everything on your birthday';
      leftPanel.appendChild(subEl);
      dialog.appendChild(leftPanel);

      var rightPanel = document.createElement('div');
      rightPanel.className = 'ccf-bd-right';

      var drag = document.createElement('div');
      drag.className = 'ccf-bd-drag';
      drag.setAttribute('aria-hidden', 'true');
      rightPanel.appendChild(drag);

      var phoneHdr = document.createElement('div');
      phoneHdr.className = 'ccf-bd-phone-header';
      var phoneIcon = document.createElement('div');
      phoneIcon.className = 'ccf-bd-phone-icon';
      phoneIcon.innerHTML = giftSvg24;
      var phoneHL = document.createElement('div');
      phoneHL.className = 'ccf-bd-phone-headline';
      var phoneTitleEl = document.createElement('p');
      phoneTitleEl.className = 'ccf-bd-phone-title';
      phoneTitleEl.textContent = offerText;
      var phonePctEl = document.createElement('p');
      phonePctEl.className = 'ccf-bd-phone-pct';
      phonePctEl.textContent = pct + '% off everything';
      phoneHL.appendChild(phoneTitleEl);
      phoneHL.appendChild(phonePctEl);
      phoneHdr.appendChild(phoneIcon);
      phoneHdr.appendChild(phoneHL);
      rightPanel.appendChild(phoneHdr);

      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'ccf-bd-close';
      closeBtn.setAttribute('aria-label', 'Close');
      closeBtn.innerHTML =
        '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"' +
        ' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"' +
        ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<line x1="18" y1="6" x2="6" y2="18"/>' +
        '<line x1="6" y1="6" x2="18" y2="18"/></svg>';
      closeBtn.addEventListener('click', function() { doClose(false); });
      rightPanel.appendChild(closeBtn);

      var titleEl = document.createElement('h2');
      titleEl.id = 'ccf-bd-title';
      titleEl.className = 'ccf-bd-title';
      titleEl.textContent = offerText;
      rightPanel.appendChild(titleEl);

      var subP = document.createElement('p');
      subP.className = 'ccf-bd-sub';
      subP.textContent = subText;
      rightPanel.appendChild(subP);

      var formArea = document.createElement('div');
      rightPanel.appendChild(formArea);

      dialog.appendChild(rightPanel);
      scrim.appendChild(dialog);
      document.body.appendChild(scrim);

      ccfRenderBirthdayForm(formArea, {
        accentColor: accentColor,
        consentText: consentText,
        source: 'popup',
      }, function(saved) { doClose(saved); });

      var monthSelEl = scrim.querySelector('#ccf-bd-month');
      if (monthSelEl) { try { monthSelEl.focus(); } catch (_) {} }

      function handleKeydown(e) {
        if (e.key === 'Escape') { doClose(false); return; }
        if (e.key !== 'Tab') return;
        var focusable = Array.prototype.slice.call(
          dialog.querySelectorAll(
            'button:not([disabled]),select:not([disabled]),' +
            '[tabindex]:not([tabindex="-1"])'
          )
        ).filter(function(el) {
          return !!(el.offsetWidth || el.offsetHeight ||
            el.getClientRects().length);
        });
        if (focusable.length < 2) return;
        var first = focusable[0];
        var last  = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault(); first.focus();
        }
      }
      document.addEventListener('keydown', handleKeydown);

    } catch (e) {
      try { onDone(); } catch (_) {}
    }
  }

    // Top announcement banner — shown when banner.enabled AND no birthday saved
  // AND not dismissed within dismissDays. Normal-flow bar (not fixed), inserted
  // as the first child of <body>. Admin-configured text via textContent only.
  // ─── Banner colour helpers (copy of backend/utils/bannerColors.js) ───────────
  function ccfRelativeLuminance(hex) {
    var raw = String(hex || '').trim().replace(/^#/, '');
    if (raw.length === 3) { raw = raw[0]+raw[0]+raw[1]+raw[1]+raw[2]+raw[2]; }
    if (!/^[0-9a-fA-F]{6}$/.test(raw)) return 0;
    var r = parseInt(raw.slice(0,2), 16) / 255;
    var g = parseInt(raw.slice(2,4), 16) / 255;
    var b = parseInt(raw.slice(4,6), 16) / 255;
    function lin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }
  function ccfContrastRatio(hexA, hexB) {
    var l1 = ccfRelativeLuminance(hexA), l2 = ccfRelativeLuminance(hexB);
    var hi = Math.max(l1, l2), lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  }
  function ccfResolveBannerColors(cfg) {
    var HEX_RE = /^#[0-9a-fA-F]{6}$/;
    var rawBg = String((cfg && cfg.bgColor) || '').trim();
    var bg = HEX_RE.test(rawBg) ? rawBg : '#3730A3';
    var mode = (cfg && cfg.textColor) || 'auto';
    var fg = mode === 'white' ? '#FFFFFF'
           : mode === 'dark'  ? '#171A22'
           : (ccfContrastRatio(bg, '#FFFFFF') >= 4.5 ? '#FFFFFF' : '#171A22');
    var ctaBg, ctaFg;
    if (fg === '#FFFFFF') { ctaBg = '#FFFFFF'; ctaFg = bg; }
    else                  { ctaBg = '#171A22'; ctaFg = '#FFFFFF'; }
    var hl;
    if (fg === '#FFFFFF') {
      hl = '#FFE08A';
    } else {
      var fgR = 0x17, fgG = 0x1A, fgB = 0x22;
      var bgR = parseInt(bg.slice(1, 3), 16);
      var bgG = parseInt(bg.slice(3, 5), 16);
      var bgB = parseInt(bg.slice(5, 7), 16);
      var hlR = Math.round(fgR * 0.65 + bgR * 0.35);
      var hlG = Math.round(fgG * 0.65 + bgG * 0.35);
      var hlB = Math.round(fgB * 0.65 + bgB * 0.35);
      hl = '#' + ('00' + hlR.toString(16)).slice(-2)
               + ('00' + hlG.toString(16)).slice(-2)
               + ('00' + hlB.toString(16)).slice(-2);
    }
    return { bg: bg, fg: fg, ctaBg: ctaBg, ctaFg: ctaFg, hl: hl, lowContrast: ccfContrastRatio(bg, fg) < 4.5 };
  }

  // ─── Banner CSS (injected once per page) ──────────────────────────────────
  function ccfInjectBannerStyles() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('ccf-bn-styles')) return;
    var css = [
      '#ccf-bday-bar-wrap{position:relative;}',
      '.ccf-bn-bar{position:relative;overflow:hidden;background:var(--ccf-bn-bg,#3730A3);color:var(--ccf-bn-fg,#fff);display:flex;align-items:center;justify-content:center;min-height:44px;padding:0 52px 0 12px;box-sizing:border-box;width:100%;font-family:inherit;}',
      '.ccf-bn-content{position:relative;z-index:1;display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;}',
      '.ccf-bn-icon{flex-shrink:0;display:flex;align-items:center;color:inherit;}',
      '.ccf-bn-text{font-size:14px!important;font-weight:600!important;letter-spacing:.005em!important;line-height:1.35!important;text-align:center;font-family:inherit!important;margin:0!important;padding:0!important;text-decoration:none!important;text-transform:none!important;}',
      '.ccf-bn-pct{font-weight:800!important;}',
      '.ccf-bn-cta{display:inline-flex!important;align-items:center;height:30px!important;padding:0 16px!important;font-size:13px!important;font-weight:800!important;border-radius:999px!important;border:none!important;cursor:pointer!important;white-space:nowrap;flex-shrink:0;background:var(--ccf-bn-cta-bg,#fff)!important;color:var(--ccf-bn-cta-fg,#3730A3)!important;font-family:inherit!important;appearance:none!important;-webkit-appearance:none!important;letter-spacing:0!important;text-transform:none!important;text-decoration:none!important;min-height:30px!important;margin:0!important;}',
      '.ccf-bn-cta:focus{outline:2px solid var(--ccf-bn-fg,#fff);outline-offset:2px;}',
      '.ccf-bn-dismiss{position:absolute!important;top:0;right:0;bottom:0;width:44px!important;display:flex!important;align-items:center;justify-content:center;background:none!important;border:none!important;cursor:pointer!important;color:inherit;appearance:none!important;-webkit-appearance:none!important;margin:0!important;padding:0!important;min-height:44px!important;}',
      '.ccf-bn-dismiss:focus{outline:2px solid var(--ccf-bn-fg,#fff);outline-offset:-2px;}',
      '.ccf-bn-shine{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:0;}',
      '.ccf-bn-shine::before{content:"";position:absolute;top:0;bottom:0;width:45%;background:linear-gradient(100deg,rgba(255,255,255,0) 0%,rgba(255,255,255,0.34) 50%,rgba(255,255,255,0) 100%);transform:translateX(-120%) skewX(-18deg);animation:ccf-bn-sweep 3.8s ease-in-out infinite;}',
      '.ccf-bn-bar.ccf-bn-shine-strong .ccf-bn-shine::before{background:linear-gradient(100deg,rgba(255,255,255,0) 0%,rgba(255,255,255,0.55) 50%,rgba(255,255,255,0) 100%);}',
      '@keyframes ccf-bn-sweep{0%{transform:translateX(-120%) skewX(-18deg);}55%{transform:translateX(320%) skewX(-18deg);}100%{transform:translateX(320%) skewX(-18deg);}}',
      '.ccf-bn-bar.ccf-bn-paused .ccf-bn-shine::before{animation-play-state:paused;}',
      '@media(prefers-reduced-motion:reduce){.ccf-bn-shine{display:none;}}',
      '@supports((-webkit-background-clip:text) or (background-clip:text)){.ccf-bn-txt-on{background-image:linear-gradient(100deg,var(--ccf-bn-fg) 0%,var(--ccf-bn-fg) 36%,var(--ccf-bn-hl,#FFE08A) 50%,var(--ccf-bn-fg) 64%,var(--ccf-bn-fg) 100%);background-size:300% 100%;background-position:100% 0;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:transparent;animation:ccf-bn-txtsweep 3.8s ease-in-out infinite;}@keyframes ccf-bn-txtsweep{0%{background-position:100% 0}55%{background-position:0% 0}100%{background-position:0% 0}}.ccf-bn-bar.ccf-bn-paused .ccf-bn-txt-on{animation-play-state:paused;}@media(prefers-reduced-motion:reduce){.ccf-bn-txt-on{animation:none;background-image:none;-webkit-text-fill-color:currentColor;color:inherit;}}}',
      '@media(max-width:639px){.ccf-bn-bar{min-height:48px!important;padding:6px 44px 6px 10px!important;}.ccf-bn-text{font-size:12.5px!important;line-height:1.35!important;}.ccf-bn-cta{height:32px!important;min-height:32px!important;font-size:13px!important;}.ccf-bn-dismiss{width:36px!important;min-height:48px!important;}}',
    ].join('');
    var s = document.createElement('style');
    s.id = 'ccf-bn-styles';
    s.textContent = css;
    document.head.appendChild(s);
  }

  // Build banner DOM and insert as first child of <body>. Returns true if created.
  function ccfBannerCreate(data) {
    try {
      var bc = data && data.birthdayCapture && data.birthdayCapture.banner;
      if (!bc || !bc.enabled) return false;
      // Phase 101b: the seller's Popup switch is off -> no birthday banner either.
      if (data.popupEnabled === false) return false;
      try { if (localStorage.getItem(CCF_BDAY_KEY)) return false; } catch (e) {}
      var dismissDays = Number(bc.dismissDays) || 7;
      try {
        var dismissTs = localStorage.getItem(CCF_BDAY_DISMISS_KEY);
        if (dismissTs && Date.now() - Number(dismissTs) < dismissDays * 86400000) return false;
      } catch (e) {}
      if (document.getElementById('ccf-bday-bar-wrap')) return false;

      ccfInjectBannerStyles();

      var colors = ccfResolveBannerColors(bc);
      var pct = (data.birthdayDiscount && data.birthdayDiscount.percentage) || 15;
      var barText = bc.text || ('Tell us your birthday and get ' + pct + '% off everything');
      var btnText = bc.buttonText || 'Get my gift';
      var highlight = bc.highlight !== false;
      var shineStrong = ccfContrastRatio(colors.bg, '#FFFFFF') < 2;

      var bar = document.createElement('div');
      bar.className = 'ccf-bn-bar' + (shineStrong ? ' ccf-bn-shine-strong' : '');
      bar.style.setProperty('--ccf-bn-bg', colors.bg);
      bar.style.setProperty('--ccf-bn-fg', colors.fg);
      bar.style.setProperty('--ccf-bn-cta-bg', colors.ctaBg);
      bar.style.setProperty('--ccf-bn-cta-fg', colors.ctaFg);
      bar.style.setProperty('--ccf-bn-hl', colors.hl);

      var shineEl = null;
      if (highlight) {
        shineEl = document.createElement('div');
        shineEl.className = 'ccf-bn-shine';
        shineEl.setAttribute('aria-hidden', 'true');
        bar.appendChild(shineEl);
      }

      var content = document.createElement('div');
      content.className = 'ccf-bn-content';

      var iconEl = document.createElement('span');
      iconEl.className = 'ccf-bn-icon';
      iconEl.setAttribute('aria-hidden', 'true');
      iconEl.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/></svg>';
      content.appendChild(iconEl);

      var textEl = document.createElement('span');
      textEl.className = highlight ? 'ccf-bn-text ccf-bn-txt-on' : 'ccf-bn-text';
      textEl.textContent = barText;
      content.appendChild(textEl);

      var triggerBtn = document.createElement('button');
      triggerBtn.type = 'button';
      triggerBtn.className = 'ccf-bn-cta';
      triggerBtn.textContent = btnText;
      triggerBtn.setAttribute('aria-expanded', 'false');
      content.appendChild(triggerBtn);

      bar.appendChild(content);

      var dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'ccf-bn-dismiss';
      dismissBtn.setAttribute('aria-label', 'Dismiss banner');
      dismissBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
      bar.appendChild(dismissBtn);

      var barWrap = document.createElement('div');
      barWrap.id = 'ccf-bday-bar-wrap';
      barWrap.style.position = 'relative';
      barWrap.appendChild(bar);
      document.body.insertBefore(barWrap, document.body.firstChild);

      ccfBannerWrap    = barWrap;
      ccfBannerBar     = bar;
      ccfBannerTextEl  = textEl;
      ccfBannerCtaBtn  = triggerBtn;
      ccfBannerShineEl = shineEl;

      var consentText = (data.birthdayDiscount && data.birthdayDiscount.consentText)
        || 'We\u2019ll use your birthday only to send you a birthday offer.';
      var accent = (popupConfig && popupConfig.accentColor) || '#4f46e5';
      var panel = null;
      var panelOpen = false;
      var escHandler = null;

      function isMobile() { return window.innerWidth < 640; }

      function closePanel() {
        if (!panel) return;
        if (isMobile()) {
          var ov = document.getElementById('ccf-bday-overlay');
          if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
        }
        if (panel.parentNode) panel.parentNode.removeChild(panel);
        panel = null;
        panelOpen = false;
        triggerBtn.setAttribute('aria-expanded', 'false');
        if (escHandler) { document.removeEventListener('keydown', escHandler); escHandler = null; }
        triggerBtn.focus();
      }

      function openPanel() {
        if (panelOpen) { closePanel(); return; }
        panelOpen = true;
        triggerBtn.setAttribute('aria-expanded', 'true');

        var formContainer = document.createElement('div');
        formContainer.style.cssText = 'padding:16px;';

        panel = document.createElement('div');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'false');

        if (isMobile()) {
          var overlay = document.createElement('div');
          overlay.id = 'ccf-bday-overlay';
          overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.4);z-index:9998;';
          overlay.addEventListener('click', closePanel);
          document.body.appendChild(overlay);
          panel.style.cssText = 'position:fixed;bottom:0;left:0;right:0;background:#fff;border-radius:16px 16px 0 0;z-index:9999;box-shadow:0 -4px 24px rgba(0,0,0,0.15);max-height:80vh;overflow-y:auto;';
          panel.appendChild(formContainer);
          document.body.appendChild(panel);
        } else {
          panel.style.cssText = 'position:absolute;top:100%;right:0;background:#fff;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,0.12);z-index:9999;min-width:280px;max-width:340px;';
          panel.appendChild(formContainer);
          barWrap.appendChild(panel);
        }

        ccfRenderBirthdayForm(formContainer, {
          accentColor: accent,
          consentText: consentText,
          source: 'banner',
        }, function(saved) {
          if (saved) {
            try { localStorage.setItem(CCF_BDAY_KEY, '1'); } catch (e) {}
            closePanel();
            textEl.textContent = 'Birthday saved! Your gift is on its way.';
            setTimeout(function() {
              try { if (barWrap.parentNode) barWrap.parentNode.removeChild(barWrap); } catch (_) {}
            }, 3000);
          } else {
            closePanel();
          }
        });

        setTimeout(function() {
          var first = panel && panel.querySelector('select,input,button');
          if (first) first.focus();
        }, 50);

        escHandler = function(e) { if (e.key === 'Escape') closePanel(); };
        document.addEventListener('keydown', escHandler);
      }

      triggerBtn.addEventListener('click', openPanel);

      dismissBtn.addEventListener('click', function() {
        try { localStorage.setItem(CCF_BDAY_DISMISS_KEY, String(Date.now())); } catch (e) {}
        try { if (barWrap.parentNode) barWrap.parentNode.removeChild(barWrap); } catch (_) {}
      });

      document.addEventListener('visibilitychange', function() {
        if (!ccfBannerBar) return;
        if (document.hidden) { ccfBannerBar.classList.add('ccf-bn-paused'); }
        else { ccfBannerBar.classList.remove('ccf-bn-paused'); }
      });

      return true;
    } catch (e) { return false; }
  }

  // Update an existing bar in-place after fresh config arrives.
  function ccfBannerApplyConfig(data) {
    try {
      var bc = data && data.birthdayCapture && data.birthdayCapture.banner;
      var bw = document.getElementById('ccf-bday-bar-wrap');

      // Phase 101b: Popup switch off removes a banner drawn from the saved copy,
      // and any birthday popup it opened.
      if (!bc || !bc.enabled || data.popupEnabled === false) {
        if (bw && bw.parentNode) bw.parentNode.removeChild(bw);
        ccfBannerWrap = ccfBannerBar = ccfBannerTextEl = ccfBannerCtaBtn = ccfBannerShineEl = null;
        if (data && data.popupEnabled === false) {
          var bo = document.getElementById('ccf-bday-overlay');
          if (bo && bo.parentNode) bo.parentNode.removeChild(bo);
        }
        return;
      }

      if (!bw) { ccfBannerCreate(data); return; }
      if (!ccfBannerBar) return;

      var colors = ccfResolveBannerColors(bc);
      ccfBannerBar.style.setProperty('--ccf-bn-bg', colors.bg);
      ccfBannerBar.style.setProperty('--ccf-bn-fg', colors.fg);
      ccfBannerBar.style.setProperty('--ccf-bn-cta-bg', colors.ctaBg);
      ccfBannerBar.style.setProperty('--ccf-bn-cta-fg', colors.ctaFg);
      ccfBannerBar.style.setProperty('--ccf-bn-hl', colors.hl);

      var pct = (data.birthdayDiscount && data.birthdayDiscount.percentage) || 15;
      if (ccfBannerTextEl) ccfBannerTextEl.textContent = bc.text || ('Tell us your birthday and get ' + pct + '% off everything');
      if (ccfBannerCtaBtn) ccfBannerCtaBtn.textContent = bc.buttonText || 'Get my gift';

      var highlight = bc.highlight !== false;
      var shineStrong = ccfContrastRatio(colors.bg, '#FFFFFF') < 2;
      if (shineStrong) { ccfBannerBar.classList.add('ccf-bn-shine-strong'); }
      else { ccfBannerBar.classList.remove('ccf-bn-shine-strong'); }

      if (highlight && !ccfBannerShineEl) {
        var newShine = document.createElement('div');
        newShine.className = 'ccf-bn-shine';
        newShine.setAttribute('aria-hidden', 'true');
        ccfBannerBar.insertBefore(newShine, ccfBannerBar.firstChild);
        ccfBannerShineEl = newShine;
      } else if (!highlight && ccfBannerShineEl) {
        if (ccfBannerShineEl.parentNode) ccfBannerShineEl.parentNode.removeChild(ccfBannerShineEl);
        ccfBannerShineEl = null;
      }

      if (ccfBannerTextEl) {
        if (highlight) { ccfBannerTextEl.classList.add('ccf-bn-txt-on'); }
        else { ccfBannerTextEl.classList.remove('ccf-bn-txt-on'); }
      }
    } catch (e) { /* never block page */ }
  }

  // Instant-display banner: render from localStorage cache, then revalidate.
  // Called BEFORE Promise.all so the cached bar appears without waiting for fetches.
  function ccfInitBirthdayBanner() {
    try {
      var cached = null;
      try {
        var raw = localStorage.getItem(CCF_BN_CACHE_KEY);
        if (raw) cached = JSON.parse(raw);
      } catch (e) {}

      if (cached && cached.cfg) ccfBannerCreate(cached.cfg);

      var url = window.location.origin + '/apps/cartncodform/discount-config?shop=' +
        encodeURIComponent(SHOP_DOMAIN);
      fetchWithTimeout(url, 8000)
        .then(function(r) { return r && r.ok ? r.json() : null; })
        .then(function(data) {
          if (!data || typeof data !== 'object') return;
          discountConfig = data;
          try { localStorage.setItem(CCF_BN_CACHE_KEY, JSON.stringify({ cfg: data, at: Date.now() })); } catch (e) {}
          ccfBannerApplyConfig(data);
        })
        .catch(function() {});
    } catch (e) { /* never block page */ }
  }

  // Inject a discount CTA directly under the product page's Buy Now / Add to
  // Cart button. Links to Shopify's /discount/<code> apply URL, which sets the
  // cart discount and then bounces back to the product.
  function injectProductDiscountButton(d, productHandle) {
    if (document.getElementById('ccf-product-disc-btn')) return;

    var buyBtn = document.querySelector(
      '[name="add"], .shopify-payment-button__button, ' +
      'button[data-testid="Checkout-button"], ' +
      '.product-form__submit'
    );
    if (!buyBtn || !buyBtn.parentNode) return;

    var discBtn = document.createElement('a');
    discBtn.id = 'ccf-product-disc-btn';
    discBtn.href = '/discount/' + d.code +
      '?redirect=' + encodeURIComponent('/products/' + productHandle);
    discBtn.style.cssText = [
      'display:block',
      'width:100%',
      'padding:14px',
      'margin-top:10px',
      'background:linear-gradient(135deg,#16a34a,#15803d)',
      'color:#fff',
      'font-size:15px',
      'font-weight:700',
      'text-align:center',
      'border-radius:8px',
      'text-decoration:none',
      'box-shadow:0 4px 12px rgba(22,163,74,0.3)',
      'cursor:pointer'
    ].join(';');
    discBtn.innerHTML = ccfIcon('gift', 16, true) + 'Buy with ' +
      ccfEscapeHtml(d.percentage) + '% OFF — Use code ' + ccfEscapeHtml(d.code);

    buyBtn.parentNode.insertBefore(discBtn, buyBtn.nextSibling);
  }

  // Render the discount code block inside the open popup, with Copy + Shop now.
  // `style` ({id, fields}, from ccfResolveStyle()) is optional — Classic (or
  // no style passed, e.g. from a call site that predates popup-style) keeps
  // this function's original light-on-white look, byte-for-byte.
  // NOTE on countdowns here: this view auto-redirects 2s after it renders
  // (see the setTimeout below), so a live ticking countdown would barely
  // move before the page navigates away. The already-existing "Expires in
  // N days" line below already states the REAL deadline (the discount's
  // actual expiryDays, from the /generate-discount response) as a plain
  // fact for every style — Flash Sale/Gift Reveal only re-theme this view's
  // colors/emphasis to match their own initial popup, they don't add a
  // second, practically-useless ticking clock on top of it. The real,
  // genuinely live countdown (fixed_date source) is shown in the INITIAL
  // popup instead, where it can matter — see the flash_sale branch above.
  function renderDiscountCode(d, action, productHandle, style) {
    var popup = document.getElementById('ccf-push-prompt');
    if (!popup) return;
    ccfSaveClaim(d); // remembered now, not only at the redirect 2 s later
    var sId = (style && style.id) || 'classic';
    var sFields = (style && style.fields) || {};

    // Always include a ?redirect= target so Shopify lands the shopper on a
    // real page after applying the discount session — never a bare
    // /discount/<code> (which Shopify drops to the homepage when the code is
    // unknown or the redirect is missing).
    var redirectPath;
    if (productHandle) {
      redirectPath = '/products/' + productHandle;
    } else if (window.location.pathname && window.location.pathname !== '/') {
      redirectPath = window.location.pathname;
    } else {
      redirectPath = '/collections/all';
    }
    var redirectUrl = '/discount/' + d.code +
      '?redirect=' + encodeURIComponent(redirectPath);


    // popup-redesign-2: update the popup's own content section IN PLACE
    // (headline/inputs/buttons swap for the "unlocked" state) instead of
    // appending a second box below them — no more flash-then-redirect.
    // popup-style: Flash Sale keeps this dark (matches its own wrap
    // background, set on `wrap` in the flash_sale/gift_reveal branch
    // above); Gift Reveal's codeChipEmphasis makes the code block bigger
    // and bolder. Classic (sId === 'classic') is these same original
    // colors/sizes, untouched. Story Card also renders on a dark/photo
    // background (mobile-styles) — same light-on-dark need, mirrors
    // Settings.jsx's UnlockedView isDark check exactly.
    var isDark = sId === 'flash_sale' || sId === 'story_card' ||
      popup.getAttribute('data-ccf-dark') === '1';
    var titleColor = isDark ? '#ffffff' : '#111827';
    var subColor = isDark ? '#d4d4d8' : '#6b7280';
    var chipBig = sId === 'gift_reveal' && sFields.codeChipEmphasis !== false;
    var isGift = sId === 'gift_reveal';
    var chipBg = isDark
      ? 'linear-gradient(135deg,#27272a,#3f3f46)'
      : (isGift ? 'linear-gradient(135deg,#ffedd5,#fed7aa)' : 'linear-gradient(135deg,#f0f4ff,#e8edff)');
    var chipBorder = isDark ? '1.5px dashed #52525b' : (isGift ? '1.5px dashed #fb923c' : '1.5px dashed #818cf8');
    var chipCodeColor = isDark ? '#ffffff' : (isGift ? '#c2410c' : '#4338ca');
    var chipCodeSize = chipBig ? '26px' : '22px';
    var chipLabelColor = isDark ? '#a1a1aa' : (isGift ? '#ea580c' : '#6366f1');
    var footerColor = isDark ? '#86efac' : '#16a34a';

    var html =
      '<div style="text-align:center;padding:8px 0 4px">' +
      // display:flex + justify-content:center here (not just relying on
      // the outer text-align:center) — some storefront themes reset
      // svg { display:block }, which would otherwise sit left-aligned
      // since text-align only centers inline content, not a block child.
      '<div style="color:' + footerColor + ';line-height:1;margin-bottom:10px;' +
      'display:flex;justify-content:center;' +
      'animation:ccfBounce 1s ease 3">' + ccfIcon('gift', 40) + '</div>' +
      '<div style="font-size:18px;font-weight:800;color:' + titleColor + ';' +
      'margin-bottom:4px">' + ccfEscapeHtml(ccfCopy('unlockedTitle', d.percentage + '% OFF Unlocked!', {pct:d.percentage})) + '</div>' +
      '<div style="font-size:12px;color:' + subColor + ';margin-bottom:14px">' +
      ccfEscapeHtml(ccfCopy('unlockedSub', 'Expires in ' + d.expiryDays + ' days', {days:d.expiryDays})) + '</div>' +
      '<div style="background:' + chipBg + ';' +
      'border:' + chipBorder + ';border-radius:14px;' +
      'padding:' + (chipBig ? '18px' : '14px') + ';margin-bottom:14px">' +
      '<div style="font-size:11px;color:' + chipLabelColor + ';font-weight:600;' +
      'letter-spacing:2px;margin-bottom:6px">YOUR DISCOUNT CODE</div>' +
      '<div style="font-size:' + chipCodeSize + ';font-weight:800;letter-spacing:4px;' +
      'font-family:monospace;color:' + chipCodeColor + '">' + d.code + '</div>' +
      '</div>' +
      '<div style="display:flex;align-items:center;justify-content:center;' +
      'gap:6px;font-size:13px;color:' + footerColor + ';font-weight:500">' +
      '<span style="animation:ccfPulse 1.5s ease infinite;display:inline-block;line-height:1">' + ccfIcon('check', 14) + '</span>' +
      ' Applying your discount automatically...</div>' +
      '</div>';

    var contentEl = document.getElementById('ccf-content-section');
    if (contentEl) {
      contentEl.innerHTML = html;
    } else {
      // Fallback for a layout without #ccf-content-section — append as before.
      var box = document.createElement('div');
      box.style.cssText = 'margin-top:12px;';
      box.innerHTML = html;
      popup.appendChild(box);
    }

    // Wire copy-on-click for the code, wherever it landed.
    var codeEl = (contentEl || popup).querySelector('[style*="monospace"]');
    if (codeEl) {
      codeEl.style.cursor = 'pointer';
      codeEl.title = 'Click to copy';
      codeEl.addEventListener('click', function() {
        navigator.clipboard.writeText(d.code)
          .catch(function() {});
        codeEl.innerHTML = ccfIcon('check', 14, true) + 'Copied!';
        setTimeout(function() {
          codeEl.textContent = d.code;
        }, 1500);
      });
    }

    // Auto-redirect after 2 seconds to apply discount
    setTimeout(function() {
      // Stash the code for cross-page badges —
      // FIRST, immediately before navigating, so no earlier code path can
      // leave a stale ccf_active_discount that blocks a later attempt.
      try {
        sessionStorage.setItem('ccf_disc_redirected', '1');
        sessionStorage.setItem('ccf_active_discount', d.code);
        sessionStorage.setItem('ccf_active_pct', String(d.percentage));
      } catch (e) {}
      window.location.href = redirectUrl;
    }, 2000);
  }

  // discount-feature: once a CCF discount is active (code minted this session),
  // badge every product price on collection / home / search pages.
  function checkActiveDiscount() {
    var activeCode, activePct;
    try {
      activeCode = sessionStorage.getItem('ccf_active_discount');
      activePct = sessionStorage.getItem('ccf_active_pct');
    } catch (e) { return; }
    if (!activeCode || !activePct) {
      var claimed = ccfGetClaim();
      if (claimed && claimed.pct > 0) { activeCode = claimed.code; activePct = String(claimed.pct); }
    }
    if (!activeCode || !activePct) return;

    var priceEls = document.querySelectorAll(
      '.price, .product-item__price, .price__regular, ' +
      '[class*="price"], .money'
    );

    for (var i = 0; i < priceEls.length; i++) {
      var el = priceEls[i];
      if (el.dataset.ccfBadged || !el.parentNode) continue;
      el.dataset.ccfBadged = '1';

      var badge = document.createElement('span');
      badge.style.cssText = [
        'display:inline-block',
        'background:#16a34a',
        'color:#fff',
        'font-size:11px',
        'font-weight:700',
        'padding:2px 6px',
        'border-radius:4px',
        'margin-left:6px',
        'vertical-align:middle'
      ].join(';');
      badge.textContent = activePct + '% OFF';
      el.parentNode.insertBefore(badge, el.nextSibling);
    }
  }

  // Perceived-brightness test so the round-3 styles pick readable secondary
  // colours (input, subtext, CTA) whatever background the merchant chose.
  function ccfIsDarkColor(hex) {
    var m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return false;
    var h = m[1];
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.45;
  }

  // Per-field merge: mobile value wins where it is set, desktop fills the rest.
  // '', null and undefined mean "not set"; false and 0 are real values.
  function ccfTextFallback(base, other) {
    var out = ccfMergeConfig(base || {}, {});
    ['headline', 'subtext'].forEach(function (k) {
      var own = typeof out[k] === 'string' ? out[k].trim() : '';
      var alt = other && typeof other[k] === 'string' ? other[k].trim() : '';
      if (!own && alt) out[k] = other[k];
    });
    return out;
  }
  function ccfMergeConfig(base, over) {
    var out = {};
    var k;
    for (k in (base || {})) {
      if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
    }
    for (k in (over || {})) {
      if (!Object.prototype.hasOwnProperty.call(over, k)) continue;
      var v = over[k];
      if (v === '' || v === null || v === undefined) continue;
      out[k] = v;
    }
    return out;
  }

  function showSoftPrompt(trigger, productId) {
    var _sm = null;
    try { _sm = ccfResolveStyle(window.innerWidth <= 600); } catch (e) {}
    ccfOfferMode = !!(_sm && CCF_SKETCH_STYLE_IDS.indexOf(_sm.id) !== -1);
    try { return showSoftPromptInner(trigger, productId); } finally {
      if (!document.getElementById('ccf-push-prompt')) ccfOfferMode = false;
    }
  }
  function showSoftPromptInner(trigger, productId) {
    // discount-capture path: an already-subscribed customer, shown purely
    // to collect email/phone for a bigger discount — bypasses canPrompt()'s
    // permission-state gate (there's no push permission left to ask for).
    // Feature-detect Notification first — canPrompt() does the same before
    // touching .permission, since it throws on browsers without support.
    // Phase 101: seller switched the popup off -> no popup, no popup discount.
    if (!ccfPopupOn()) return;
    if (!ccfForceShow && ccfOnTrackingPage()) return; // Phase 155: a shopper's own tap (ccfForceShow) still opens it
    // Phase 105b: once per shopper — and never after they already gave their
    // details (unlocked a price, signed in with Google, or left an email).
    if (!ccfForceShow && (promptAlreadyShown() || ccfGetClaim() || ccfHasGivenEmail())) return;
    var isDiscountCapture = ccfDiscountEnabled() &&
      ('Notification' in window) && Notification.permission === 'granted';
    var isCaptureOnly = canCaptureOnly();
    if (!isDiscountCapture && !canPrompt() && !isCaptureOnly) return;
    // Don't re-show for the discount-capture or capture-only path once the
    // customer has already seen the popup this session.
    if (!ccfForceShow && (isDiscountCapture || isCaptureOnly) && promptAlreadyShown()) return;
    if (document.getElementById('ccf-push-prompt')) return;
    markPromptShown();
    ccfInjectPopupStyles();

    // Log push_prompt_shown via the existing event pipe (-> StorefrontEvent).
    try { trackEvent('push_prompt_shown', { trigger: trigger, productId: productId || null }); } catch (e) {}

    // popup-mobile: sub-600px phones get a stacked layout, set inline.
    var isMobile = window.innerWidth <= 600;
    // mobile-popup-polish: narrow-phone breakpoint (iPhone SE and smaller)
    // for the 4 mobile-only styles' outer padding token (20px, 16px below
    // this width) — see the token table in
    // audits/mobile-popup-polish-audit.txt.
    var isNarrowPhone = window.innerWidth < 360;
    var ccfMobileOuterPad = isNarrowPhone ? '16px' : '20px';

    // ================================================================
    // popup-redesign: two layouts (split / card) driven by
    // cfg.layout. Everything falls back to sensible defaults so an
    // empty config still renders a usable prompt.
    // popup-responsive: on phones cfg is a per-field merge of the desktop
    // config and mobilePopupConfig (see ccfMergeConfig): a mobile value
    // wins wherever it is set, and desktop fills any field that is blank
    // ('', null, undefined; false and 0 count as set). Fields with a
    // non-empty schema default in mobilePopup (layout, colors, fonts, button
    // text, ctaStyle, borderRadius, etc.) are never blank, so they always
    // win over desktop; only truly blank fields (headline, subtext,
    // brandName, imageUrl) inherit. styleId/styleFields are not read from
    // cfg — ccfResolveStyle() reads them.
    // ================================================================
    var cfg = isMobile ? (mobilePopupConfig || {}) : (popupConfig || {});
    if (isMobile) cfg = ccfMergeConfig(popupConfig || {}, mobilePopupConfig || {});
    // Phase 109a: heading / subtitle typed only on the Mobile tab show on a
    // computer too (the computer's own text wins when it has one).
    else cfg = ccfTextFallback(cfg, mobilePopupConfig);
    cfg = ccfWithStoreLook(cfg); // Phase 107
    // popup-mobile debug: which config are we using and does it carry an image?
    console.log('[CCF] device:', isMobile ? 'mobile' : 'desktop',
      '| layout:', cfg.layout,
      '| hasImage:', !!(cfg.imageUrl));
    var layout = cfg.layout || 'split';
    // Split is never valid on mobile, so mobile is always 'card'. 'banner'
    // (a removed layout that may still be stored) renders as 'card' on
    // every device, never blank.
    if (isMobile || layout === 'banner') layout = 'card';
    var ccfStyle = ccfResolveStyle(isMobile);
    var _r = ccfResolvePopupColors(cfg);
    var bg = _r.bg;
    var fg = _r.text;
    var font = cfg.fontFamily || 'inherit';
    var accent = _r.accent;
    var imagePosition = cfg.imagePosition || 'center center';
    var allowLabel = cfg.allowText || 'Allow';
    var denyLabel = cfg.denyText || 'No thanks';
    var promptText = (PROMPT_COPY[trigger] || PROMPT_COPY.dwell)(
      trigger === 'dwell' ? ccfProductTitle() : null
    );
    var headline = cfg.headline || promptText;

    function buildAllowBtn(styleStr) {
      var b = document.createElement('button');
      b.id = 'ccf-allow-btn';
      b.type = 'button';
      b.textContent = allowLabel;
      b.setAttribute('style', styleStr);
      return b;
    }
    function buildDenyBtn(styleStr) {
      var b = document.createElement('button');
      b.id = 'ccf-deny-btn';
      b.type = 'button';
      b.textContent = denyLabel;
      b.setAttribute('style', styleStr);
      return b;
    }
    // Secondary "Get my offer" button — shown only in capture mode.
    // accentColor / fgColor set the outline; null → indigo / near-black defaults.
    function buildOfferBtn(accentColor, fgColor) {
      var b = document.createElement('button');
      b.id = 'ccf-offer-btn';
      b.type = 'button';
      var offerLabel = ccfCopy('captureButton', 'Get my offer', {});
      b.textContent = offerLabel;
      b.setAttribute('aria-label', offerLabel);
      b.style.cssText = 'display:block;width:100%;padding:13px;margin-bottom:8px;' +
        'border:2px solid ' + (accentColor || '#4f46e5') + ';border-radius:12px;' +
        'background:transparent;color:' + (fgColor || '#111827') + ';' +
        'font-size:15px;font-weight:700;cursor:pointer;font-family:inherit;' +
        'text-align:center;box-sizing:border-box;-webkit-appearance:none;appearance:none;';
      offerBtn = b;
      return b;
    }
    function buildBranding(styleStr) {
      var d = document.createElement('div');
      d.setAttribute('style', styleStr);
      d.className = 'ccf-branding';
      d.textContent = 'Powered by ShopiReachBoost AI';
      return d;
    }

    // ---- Round 3 (spotlight / noir / color_block) shared pieces ----
    // entry-popup-colours: unified colour resolver. Returns the full popup
    // palette from cfg's new buttonTextColor / textMode fields plus the
    // existing accentColor / bgColor / textColor.
    // DEFAULT-OUTPUT CONTRACT: with textMode='custom' + empty textColor and
    // buttonTextColor='auto' (both defaults), output is byte-identical to the
    // previous per-layout colour variables for split layout and gift_reveal.
    function ccfResolvePopupColors(c, defBg, defFg, defAccent) {
      var rawBg = c.bgColor || defBg || '#ffffff';
      var dark = ccfIsDarkColor(rawBg);
      var accent = c.accentColor || defAccent || '#4f46e5';
      var textM = c.textMode || 'custom';
      var text;
      if (textM === 'white') text = '#ffffff';
      else if (textM === 'dark') text = '#171A22';
      else if (textM === 'auto') text = fgOn(rawBg) === '#FFFFFF' ? '#F4F4F5' : '#171A22';
      else /* custom */ text = c.textColor || defFg || (dark ? '#ffffff' : '#111827');
      var btnM = c.buttonTextColor || 'auto';
      var btnFg;
      if (btnM === 'white') btnFg = '#ffffff';
      else if (btnM === 'dark') btnFg = '#171A22';
      else btnFg = fgOn(accent);
      return {
        accent: accent, bg: rawBg, text: text, btnFg: btnFg, dark: dark,
        muted: dark ? 'rgba(255,255,255,0.65)' : '#6b7280',
        inputBg: dark ? 'rgba(255,255,255,0.10)' : '#f9fafb',
        inputBorder: dark ? 'rgba(255,255,255,0.22)' : '#e5e7eb',
      };
    }
    function ccfProPalette(defBg, defFg, defAccent) {
      var r = ccfResolvePopupColors(cfg, defBg, defFg, defAccent);
      return {
        bg: r.bg, fg: r.text, dark: r.dark, accent: r.accent,
        inputBg: r.dark ? 'rgba(255,255,255,0.08)' : '#ffffff',
        inputBorder: r.dark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.14)',
        font: cfg.fontFamily || '-apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif'
      };
    }
    function ccfProOverlay(alpha, blurPx) {
      var o = document.createElement('div');
      o.id = 'ccf-overlay';
      o.setAttribute('style',
        'position:fixed;top:0;left:0;width:100%;height:100%;z-index:2147483646;' +
        'background:rgba(0,0,0,' + alpha + ');' +
        (blurPx ? '-webkit-backdrop-filter:blur(' + blurPx + 'px);backdrop-filter:blur(' + blurPx + 'px);' : ''));
      return o;
    }
    function buildProClose(pal, posCss, onPhoto) {
      var b = document.createElement('button');
      b.id = 'ccf-close-btn';
      b.type = 'button';
      b.textContent = '×';
      b.setAttribute('aria-label', 'Dismiss');
      var sz = isMobile ? 44 : 36;
      b.style.cssText = 'position:absolute;' + posCss + 'width:' + sz + 'px;height:' + sz + 'px;border:none;' +
        'border-radius:50%;font-size:18px;line-height:' + sz + 'px;text-align:center;cursor:pointer;z-index:10;' +
        (onPhoto ? 'background:rgba(0,0,0,0.5);color:#ffffff;'
          : 'background:' + (pal.dark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)') + ';color:' + pal.fg + ';');
      closeBtn = b;
      return b;
    }
    // Headline + subtext + email + Allow + Deny (+ branding) in one
    // #ccf-content-section, children staggered in. `o` carries per-style
    // sizing/alignment; merchant strings only ever go through textContent.
    function buildProContent(pal, o) {
      var c = document.createElement('div');
      c.id = 'ccf-content-section';
      c.style.cssText = 'text-align:' + o.align + ';' + (o.contentStyle || '');
      if (o.eyebrow) {
        var eb = document.createElement('div');
        eb.style.cssText = 'margin-bottom:12px;';
        var ebi = document.createElement('span');
        ebi.style.cssText = 'display:inline-block;font-size:11px;font-weight:700;letter-spacing:0.14em;' +
          'text-transform:uppercase;' + (o.eyebrowStyle || '');
        ebi.textContent = String(o.eyebrow).slice(0, 24);
        eb.appendChild(ebi);
        c.appendChild(eb);
      }
      (o.before || []).forEach(function (el) { c.appendChild(el); });
      // Phase 107: a style can show the headline itself (inside its coupon).
      if (!o.noHeadline) {
      var hd = document.createElement('div');
      hd.id = 'ccf-prompt-text';
      hd.style.cssText = 'font-size:' + o.headSize + 'px;font-weight:' + (o.headWeight || 700) + ';line-height:1.12;' +
        'letter-spacing:-0.02em;margin-bottom:' + (o.headGap || 12) + 'px;';
      hd.textContent = headline;
      c.appendChild(hd);
      }
      if (cfg.subtext && !o.noHeadline) {
        var sb = document.createElement('div');
        sb.style.cssText = 'font-size:' + o.subSize + 'px;line-height:1.5;opacity:0.75;margin-bottom:20px;';
        sb.textContent = cfg.subtext;
        c.appendChild(sb);
      }
      if (ccfShowEmailField()) {
        var ew = document.createElement('div');
        ew.style.cssText = 'position:relative;margin-bottom:12px;';
        var ei = document.createElement('input');
        ei.type = 'email';
        ei.id = 'ccf-email-input';
        ei.className = 'ccf-input' + (pal.dark ? ' ccf-input-dark' : '');
        var pctE = ccfFieldPct('emailDiscount');
        ei.placeholder = 'Your email' + (pctE ? ' (get ' + pctE + '% off)' : '');
        ei.style.cssText = ccfInputStyle() + 'height:48px;padding:0 ' + (o.lockIcon ? '44px' : '16px') +
          ' 0 16px;font-size:15px;margin-bottom:0;border-radius:' + o.inputRadius + ';background:' + pal.inputBg +
          ';color:' + pal.fg + ';border-color:' + pal.inputBorder + ';box-sizing:border-box;';
        ew.appendChild(ei);
        if (o.lockIcon) {
          var lk = document.createElement('span');
          lk.style.cssText = 'position:absolute;right:16px;top:50%;transform:translateY(-50%);opacity:0.5;' +
            'display:flex;color:' + pal.fg + ';';
          lk.innerHTML = ccfIcon('lock', 16); // hardcoded icon markup, no merchant string
          ew.appendChild(lk);
        }
        c.appendChild(ew);
      }
      ccfBuildWhatsappFields(c, { fg: pal.fg, inputBg: pal.inputBg, inputBorder: pal.inputBorder,
        height: 48, fontSize: '15px', borderRadius: o.inputRadius, telPadding: '0 16px' });
      allow = buildAllowBtn(ccfAllowButtonStyle(pal.accent, cfg.ctaStyle, false, _r.btnFg) + 'font-size:16px;padding:15px;' +
        (o.ctaLight ? 'background:#ffffff;color:#0f1115;box-shadow:none;border:none;' : ''));
      c.appendChild(allow);
      if (ccfCaptureMode()) { c.appendChild(buildOfferBtn(pal.accent, pal.fg)); }
      deny = buildDenyBtn(ccfDenyButtonStyle() + 'color:' + pal.fg + ';opacity:0.65;font-size:13px;' +
        'text-decoration:underline;padding:12px 0;' + (o.denyDotted ? 'text-decoration-style:dotted;' : ''));
      c.appendChild(deny);
      if (cfg.showBranding) {
        c.appendChild(buildBranding('margin-top:8px;font-size:10px;text-align:center;letter-spacing:0.5px;' +
          'opacity:0.45;color:' + pal.fg + ';'));
      }
      for (var ci = 0; ci < c.children.length; ci++) {
        c.children[ci].style.animation = 'ccfRise 340ms cubic-bezier(0.2,0.8,0.2,1) both';
        c.children[ci].style.animationDelay = (80 + ci * 45) + 'ms';
      }
      return c;
    }
    function ccfProPhoto(pal, heightCss, fadeCss) {
      if (!cfg.imageUrl) return null; // Phase 107c: no image → details only
      var ph = document.createElement('div');
      ph.style.cssText = 'position:relative;overflow:hidden;' + heightCss + 'background:' +
        (cfg.imageUrl ? '#000' : ('linear-gradient(135deg,' + pal.accent + ',' + pal.bg + ')')) + ';';
      if (cfg.imageUrl) {
        var pim = document.createElement('img');
        pim.src = cfg.imageUrl;
        pim.alt = '';
        pim.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;' +
          'object-position:' + (cfg.imagePosition || '50% 50%') + ';';
        pim.onerror = function () { pim.style.display = 'none'; };
        ph.appendChild(pim);
      }
      if (fadeCss) {
        var fd = document.createElement('div');
        fd.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;background:' + fadeCss + ';';
        ph.appendChild(fd);
      }
      return ph;
    }

    var wrap = document.createElement('div');
    wrap.id = 'ccf-push-prompt';
    var allow, deny, closeBtn, offerBtn = null;
    var overlay = null;

    if (ccfStyle.id === 'flash_sale' || ccfStyle.id === 'gift_reveal') {
      // ---------- POPUP STYLE: Flash Sale / Gift Reveal — both wrap the
      // `card` layout (see frontend/app/admin/lib/popupStyles.js), so
      // `layout` itself is not consulted here; only cfg's OTHER fields
      // (colors, image, copy) still apply, same as every other style. ----
      var isFlashSale = ccfStyle.id === 'flash_sale';
      var styleFields = ccfStyle.fields;
      var cardRadius2 = (cfg.borderRadius != null ? cfg.borderRadius : 16) + 'px';
      var sBg = isFlashSale ? '#18181b' : _r.bg;
      var sFg = isFlashSale ? '#ffffff' : _r.text;

      // mobile-popup-polish: MOBILE is centered (both axes) with a
      // max-height/overflow-y safety net and a narrow-viewport width guard.
      // DESKTOP is the exact original array (bottom-anchored), kept as its
      // own separate branch so its output string stays byte-identical.
      wrap.style.cssText = isMobile ? [
        'position:fixed',
        'top:50%',
        'left:50%',
        'transform:translate(-50%,-50%)',
        'width:min(300px, calc(100vw - 32px))',
        'max-height:calc(100vh - 32px)',
        'overflow-x:hidden',
        'overflow-y:auto',
        'background:' + sBg,
        'color:' + sFg,
        'border-radius:' + cardRadius2,
        'box-shadow:0 20px 60px rgba(0,0,0,0.25),0 4px 12px rgba(0,0,0,0.1)',
        'z-index:2147483647',
        'font-family:' + (cfg.fontFamily || '-apple-system,BlinkMacSystemFont,sans-serif'),
        'max-width:90vw'
      ].join(';') : [
        'position:fixed',
        'bottom:24px',
        'left:50%',
        'transform:translateX(-50%)',
        'width:' + (isMobile ? '300px' : 'min(340px,90vw)'),
        'background:' + sBg,
        'color:' + sFg,
        'border-radius:' + cardRadius2,
        'overflow:hidden',
        'box-shadow:0 20px 60px rgba(0,0,0,0.25),0 4px 12px rgba(0,0,0,0.1)',
        'z-index:2147483647',
        'font-family:' + (cfg.fontFamily || '-apple-system,BlinkMacSystemFont,sans-serif'),
        'max-width:90vw'
      ].join(';');
      // Mobile rests at translate(-50%,-50%); desktop keeps the default
      // translateX(-50%) animation, so the class is mobile-only.
      if (isMobile) wrap.classList.add('layout-center');

      var sImageUrl = cfg.imageUrl || '';
      if (sImageUrl) {
        var sImgEl = document.createElement('img');
        sImgEl.src = sImageUrl;
        sImgEl.alt = '';
        sImgEl.style.cssText = 'width:100%;height:' + (isMobile ? '120px' : '140px') +
          ';object-fit:cover;display:block;object-position:' + (cfg.imagePosition || '50% 50%') + ';';
        sImgEl.onerror = function () { sImgEl.style.display = 'none'; };
        wrap.appendChild(sImgEl);
      } else if (!isFlashSale && styleFields.giftIconEnabled !== false) {
        var giftWrap = document.createElement('div');
        giftWrap.style.cssText = 'height:84px;display:flex;align-items:center;' +
          'justify-content:center;color:#ea580c;';
        giftWrap.innerHTML = ccfIcon('gift', 44);
        wrap.appendChild(giftWrap);
      }

      var sContent = document.createElement('div');
      sContent.id = 'ccf-content-section';
      sContent.style.cssText = 'padding:20px 18px 18px;text-align:center;';

      if (isFlashSale && styleFields.badgeText) {
        var sBadge = document.createElement('span');
        sBadge.style.cssText = 'display:inline-block;font-size:10px;font-weight:700;' +
          'letter-spacing:0.05em;text-transform:uppercase;color:' + accent + ';' +
          'border:1px solid ' + accent + ';border-radius:999px;padding:3px 10px;margin-bottom:8px;';
        sBadge.textContent = String(styleFields.badgeText).slice(0, 24);
        sContent.appendChild(sBadge);
      }

      var sHead = document.createElement('div');
      sHead.id = 'ccf-prompt-text';
      sHead.style.cssText = 'font-size:17px;font-weight:800;line-height:1.3;margin-bottom:6px;';
      sHead.textContent = headline;
      sContent.appendChild(sHead);

      if (cfg.subtext) {
        var sSub = document.createElement('div');
        sSub.style.cssText = 'font-size:13px;margin-bottom:12px;line-height:1.4;' +
          'color:' + (isFlashSale ? '#d4d4d8' : '#6b7280') + ';';
        sSub.textContent = cfg.subtext;
        sContent.appendChild(sSub);
      }

      if (ccfShowEmailField()) {
        var sEmailInput = document.createElement('input');
        sEmailInput.type = 'email';
        sEmailInput.id = 'ccf-email-input';
        sEmailInput.className = 'ccf-input';
        var sEp = ccfFieldPct('emailDiscount');
        sEmailInput.placeholder = 'Your email' + (sEp ? ' (get ' + sEp + '% off)' : '');
        sEmailInput.style.cssText = ccfInputStyle() +
          (isFlashSale ? 'background:#ffffff;color:#111827;border-color:#d4d4d8;' : '');
        sContent.appendChild(sEmailInput);
      }
      ccfBuildWhatsappFields(sContent, isFlashSale
        ? { inputBg: '#ffffff', inputBorder: '#d4d4d8' }
        : { inputBg: '#f9fafb' });

      // Real-deadline countdown only — never a fake per-visitor timer.
      // 'fixed_date' with a valid future date: shown now, ticking live.
      // 'discount_expiry': no real deadline exists yet before a code is
      // actually minted, so nothing is shown here; renderDiscountCode()
      // shows a real one once the code (and its real expiry) exists.
      if (isFlashSale && styleFields.countdownSource === 'fixed_date' && styleFields.countdownEndsAt) {
        var sEndsAtMs = new Date(styleFields.countdownEndsAt).getTime();
        if (sEndsAtMs > Date.now()) {
          var sCountdownWrap = document.createElement('div');
          sCountdownWrap.style.cssText = 'font-size:18px;font-weight:800;letter-spacing:0.08em;' +
            'margin-bottom:10px;font-variant-numeric:tabular-nums;';
          sContent.appendChild(sCountdownWrap);
          ccfStartCountdown(sCountdownWrap, sCountdownWrap, sEndsAtMs);
        }
      }

      allow = buildAllowBtn(ccfAllowButtonStyle(accent, cfg.ctaStyle, false, _r.btnFg));
      sContent.appendChild(allow);
      if (ccfCaptureMode()) { sContent.appendChild(buildOfferBtn(accent, sFg)); }

      if (!isFlashSale && styleFields.secondaryButtonStyle === 'pill') {
        // Only reachable when !isFlashSale (Gift Reveal), so the border is
        // always the light #e5e7eb — the old ternary's '#3f3f46' branch was
        // dead code (isFlashSale can never be true here).
        deny = buildDenyBtn(
          'width:100%;padding:11px;font-size:13px;font-weight:600;border-radius:999px;' +
          'border:1px solid #e5e7eb;background:transparent;' +
          'color:' + sFg + ';cursor:pointer;margin-top:8px;');
      } else {
        deny = buildDenyBtn(ccfDenyButtonStyle() +
          (isFlashSale ? 'color:#a1a1aa;' : ''));
      }
      sContent.appendChild(deny);

      if (cfg.showBranding) {
        sContent.appendChild(buildBranding(
          'margin-top:12px;font-size:10px;text-align:center;letter-spacing:0.5px;' +
          'color:' + (isFlashSale ? '#52525b' : '#d1d5db') + ';'));
      }

      wrap.appendChild(sContent);

      closeBtn = document.createElement('button');
      closeBtn.id = 'ccf-close-btn';
      closeBtn.type = 'button';
      closeBtn.textContent = '×';
      closeBtn.style.cssText = 'position:absolute;top:12px;right:12px;' +
        'background:rgba(' + (isFlashSale ? '255,255,255,0.12' : '0,0,0,0.35') + ');color:#fff;' +
        'border:none;border-radius:50%;width:26px;height:26px;font-size:14px;line-height:26px;' +
        'text-align:center;cursor:pointer;z-index:10;';
      wrap.appendChild(closeBtn);

    } else if (ccfStyle.id === 'spotlight') {
      // ---------- POPUP STYLE: Spotlight — a soft round shape floating over
      // the page, no boxed panel. Desktop circle/oval; mobile a rounded
      // "pebble" (a circle can't hold the input and CTA at 320px). ----------
      var spF = ccfStyle.fields || {};
      var spPal = ccfProPalette('#fbf4e8', '#1c1917', '#c2410c');
      var spOval = !isMobile && spF.shape === 'oval';
      wrap.style.cssText = [
        'position:fixed', 'top:50%', 'left:50%', 'transform:translate(-50%,-50%)',
        isMobile ? 'width:min(360px, calc(100vw - 32px))'
          : (spOval ? 'width:min(520px, calc(100vw - 48px));aspect-ratio:520/430'
            : 'width:min(460px, calc(100vw - 48px));aspect-ratio:1/1'),
        isMobile ? 'max-height:calc(100vh - 32px);overflow-x:hidden;overflow-y:auto' : 'overflow:visible',
        'border-radius:' + (isMobile ? '56px' : '50%'),
        'box-sizing:border-box',
        'padding:' + (isMobile ? '40px 24px 28px' : '0'),
        'display:flex', 'flex-direction:column', 'justify-content:center',
        'background:' + spPal.bg, 'color:' + spPal.fg, 'text-align:center',
        'box-shadow:0 24px 70px rgba(0,0,0,0.28)',
        'z-index:2147483647', 'font-family:' + spPal.font
      ].join(';');
      wrap.classList.add('layout-pro');
      wrap.setAttribute('data-ccf-dark', spPal.dark ? '1' : '0');
      overlay = ccfProOverlay(0.45, 3);

      if (spF.showSquiggle !== false) {
        var sqg = document.createElement('span');
        sqg.setAttribute('aria-hidden', 'true');
        sqg.style.cssText = 'position:absolute;pointer-events:none;opacity:0.35;color:' + spPal.accent + ';' +
          (isMobile ? 'top:26px;left:26px;width:64px;' : 'bottom:22%;left:14%;width:14%;');
        sqg.innerHTML = '<svg viewBox="0 0 120 20" width="100%" fill="none" stroke="currentColor" ' +
          'stroke-width="2.5" stroke-linecap="round"><path d="M0 10 Q 15 0 30 10 T 60 10 T 90 10 T 120 10"/></svg>';
        wrap.appendChild(sqg);
      }
      if (cfg.imageUrl) {
        var seal = document.createElement('div');
        seal.style.cssText = 'width:64px;height:64px;border-radius:50%;overflow:hidden;flex-shrink:0;' +
          (isMobile ? 'margin:0 auto 14px;'
            : 'position:absolute;top:-32px;left:50%;transform:translateX(-50%);border:4px solid ' + spPal.bg + ';');
        var sealImg = document.createElement('img');
        sealImg.src = cfg.imageUrl;
        sealImg.alt = '';
        sealImg.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;object-position:' +
          (cfg.imagePosition || '50% 50%') + ';';
        sealImg.onerror = function () { seal.style.display = 'none'; };
        seal.appendChild(sealImg);
        wrap.appendChild(seal);
      }
      wrap.appendChild(buildProContent(spPal, {
        align: 'center', headSize: isMobile ? 26 : 30, subSize: isMobile ? 14 : 15,
        eyebrow: spF.badgeText, eyebrowStyle: 'opacity:0.7;', inputRadius: '999px',
        contentStyle: isMobile ? '' : 'width:68%;margin:0 auto;'
      }));
      wrap.appendChild(buildProClose(spPal, isMobile ? 'top:12px;right:12px;' : 'top:13%;right:13%;'));

    } else if (ccfStyle.id === 'noir') {
      // ---------- POPUP STYLE: Noir Split — photo one side, dark calm panel
      // the other, small uppercase eyebrow tag. Mobile: centered card, hero
      // photo fading into the panel. ----------
      var nF = ccfStyle.fields || {};
      var nPal = ccfProPalette('#0f1115', '#f4f4f5', '#9a6b1f');
      var nRight = !isMobile && nF.imageSide === 'right';
      wrap.style.cssText = [
        'position:fixed', 'top:50%', 'left:50%', 'transform:translate(-50%,-50%)',
        isMobile ? 'width:min(400px, calc(100vw - 32px));max-height:calc(100vh - 32px);overflow-x:hidden;overflow-y:auto'
          : 'width:min(780px, calc(100vw - 48px));display:grid;min-height:440px;overflow:hidden;grid-template-columns:' +
            (nRight ? '54fr 46fr' : '46fr 54fr'),
        'border-radius:' + (isMobile ? '20px' : '18px'),
        'background:' + nPal.bg, 'color:' + nPal.fg,
        'box-shadow:0 24px 70px rgba(0,0,0,0.35)',
        'z-index:2147483647', 'font-family:' + nPal.font
      ].join(';');
      wrap.classList.add('layout-pro');
      wrap.setAttribute('data-ccf-dark', nPal.dark ? '1' : '0');
      overlay = ccfProOverlay(0.5, 0);
      var nPhoto = ccfProPhoto(nPal, isMobile ? 'height:168px;' : 'order:' + (nRight ? 2 : 1) + ';',
        isMobile ? 'linear-gradient(180deg,transparent 35%,' + nPal.bg + ' 100%)'
          : 'linear-gradient(' + (nRight ? '270deg' : '90deg') + ',transparent 75%,' + nPal.bg + ' 100%)');
      if (nPhoto) wrap.appendChild(nPhoto);
      else if (!isMobile) { wrap.style.gridTemplateColumns = '1fr'; wrap.style.width = 'min(480px, calc(100vw - 48px))'; wrap.style.minHeight = '0'; }
      wrap.appendChild(buildProContent(nPal, {
        align: 'left', headSize: isMobile ? 26 : 34, subSize: isMobile ? 14 : 15,
        eyebrow: nF.badgeText,
        eyebrowStyle: 'border:1px solid ' + (nPal.dark ? '#e7c07d' : '#9a6b1f') + ';color:' +
          (nPal.dark ? '#e7c07d' : '#9a6b1f') + ';padding:4px 10px;border-radius:999px;',
        inputRadius: '12px', ctaLight: nPal.dark,
        contentStyle: isMobile ? (nPhoto ? 'position:relative;padding:0 24px 24px;margin-top:-36px;' : 'position:relative;padding:36px 24px 24px;')
          : 'position:relative;padding:48px 44px;display:flex;flex-direction:column;justify-content:center;order:' +
            (nRight ? 1 : 2) + ';'
      }));
      wrap.appendChild(buildProClose(nPal, 'top:12px;right:12px;', isMobile || nRight));

    } else if (ccfStyle.id === 'color_block') {
      // ---------- POPUP STYLE: Colour Block — warm colour field, big serif
      // offer figure (real discount only), playful decline link. ----------
      var cbF = ccfStyle.fields || {};
      var cbPal = ccfProPalette('#f6e3c4', '#1c1917', '#0f766e');
      wrap.style.cssText = [
        'position:fixed', 'top:50%', 'left:50%', 'transform:translate(-50%,-50%)',
        isMobile ? 'width:min(400px, calc(100vw - 32px));max-height:calc(100vh - 32px);overflow-x:hidden;overflow-y:auto'
          : 'width:min(740px, calc(100vw - 48px));display:grid;grid-template-columns:1fr 1fr;min-height:420px;overflow:hidden',
        'border-radius:24px',
        'background:' + cbPal.bg, 'color:' + cbPal.fg,
        'box-shadow:0 24px 70px rgba(0,0,0,0.3)',
        'z-index:2147483647', 'font-family:' + cbPal.font
      ].join(';');
      wrap.classList.add('layout-pro');
      wrap.setAttribute('data-ccf-dark', cbPal.dark ? '1' : '0');
      overlay = ccfProOverlay(0.5, 0);
      var cbShort = window.innerHeight < 620;
      var cbPhoto = ccfProPhoto(cbPal, isMobile ? 'height:' + (cbShort ? '84' : '110') + 'px;' : 'order:1;', '');
      if (cbPhoto) wrap.appendChild(cbPhoto);
      else if (!isMobile) { wrap.style.gridTemplateColumns = '1fr'; wrap.style.width = 'min(460px, calc(100vw - 48px))'; wrap.style.minHeight = '0'; }

      var cbBefore = [];
      var cbPct = Math.max(ccfPct('pushDiscount'), ccfPct('emailDiscount'), ccfPct('bothDiscount'));
      var cbFigure = '';
      if (ccfDiscountEnabled()) {
        cbFigure = cbF.offerFigure ? String(cbF.offerFigure).slice(0, 12) : (cbPct ? cbPct + '% OFF' : '');
      }
      if (cbFigure) {
        var cbFig = document.createElement('div');
        cbFig.style.cssText = 'font-family:Georgia,\'Iowan Old Style\',\'Times New Roman\',serif;font-size:' +
          (isMobile ? (window.innerWidth < 360 || cbShort ? '44px' : '52px') : '56px') + ';font-weight:900;line-height:1;letter-spacing:-0.04em;margin-bottom:12px;';
        cbFig.textContent = cbFigure;
        cbBefore.push(cbFig);
        var cbDiv = document.createElement('div');
        cbDiv.style.cssText = 'width:44px;height:1px;background:' + cbPal.fg + ';opacity:0.3;margin-bottom:14px;';
        cbBefore.push(cbDiv);
      }
      if (cbF.countdownSource === 'fixed_date' && cbF.countdownEndsAt) {
        var cbEnds = new Date(cbF.countdownEndsAt).getTime();
        if (cbEnds > Date.now()) {
          var cbCd = document.createElement('div');
          cbCd.style.cssText = 'display:inline-block;font-size:16px;font-weight:800;letter-spacing:0.08em;' +
            'font-variant-numeric:tabular-nums;padding:6px 12px;border-radius:10px;margin-bottom:14px;' +
            'background:' + cbPal.fg + ';color:' + cbPal.bg + ';';
          cbBefore.push(cbCd);
          ccfStartCountdown(cbCd, cbCd, cbEnds);
        }
      }
      wrap.appendChild(buildProContent(cbPal, {
        align: 'left', headSize: isMobile ? 22 : 24, subSize: 14,
        eyebrow: cbF.badgeText, eyebrowStyle: 'opacity:0.75;', before: cbBefore,
        inputRadius: '12px', lockIcon: true, denyDotted: true,
        contentStyle: isMobile
          ? 'position:relative;margin-top:-20px;border-radius:24px 24px 0 0;padding:24px 24px 26px;background:' + cbPal.bg + ';'
          : 'position:relative;padding:44px 40px;display:flex;flex-direction:column;justify-content:center;order:2;'
      }));
      wrap.appendChild(buildProClose(cbPal, 'top:12px;right:12px;', isMobile));

    } else if (CCF_SKETCH_STYLE_IDS.indexOf(ccfStyle.id) !== -1) {
      // ---------- Phase 108: "Unlock offer" family. Same details in every
      // look (seller's sketch): title, email, contact, WhatsApp box, Get my
      // offer, then Google (and later Apple) icons. Kept in step with
      // Settings.jsx SketchPreview. ----------
      ccfInjectSketchStyles();
      var skId = ccfStyle.id.slice(6);
      var SK = {
        clean: ['#ffffff', '#111827', '#111827', 'pop', 'shine'],
        gift: ['#ffffff', '#111827', '#e11d48', 'drop', 'shine'],
        sheet: ['#ffffff', '#111827', '#2563eb', 'up', 'shine'],
        coupon: ['#fff7ed', '#1c1917', '#ea580c', 'flip', 'shine'],
        header: ['#ffffff', '#0f172a', '#0284c7', 'unfold', 'shine'],
        editorial: ['#fffdf5', '#0a0a0a', '#0a0a0a', 'offset', ''],
        mint: ['#f0fdf4', '#052e16', '#16a34a', 'lift', 'ring'],
        side: ['#ffffff', '#1e1b4b', '#4f46e5', 'slidex', 'shine']
      }[skId];
      var skPal = ccfProPalette(SK[0], SK[1], SK[2]);
      var skAcc = /^#[0-9a-f]{6}$/i.test(skPal.accent || '') ? skPal.accent : SK[2];
      // Phase 108p: the seller's details for this look.
      var skF = ccfStyle.fields || {};
      wrap.__ccfF = skF;
      if (!cfg.headline) headline = 'Unlock offer';
      skPal.inputBg = skPal.dark ? 'rgba(255,255,255,0.08)' : (skId === 'gift' ? '#f3f4f6' : '#ffffff');
      skPal.inputBorder = skId === 'editorial' ? '#0a0a0a' : (skPal.dark ? 'rgba(255,255,255,0.2)' : '#e5e7eb');
      var skSheet = skId === 'sheet';
      var skPadX = isMobile ? 18 : 22;
      wrap.className = 'ccf-sk ccf-sk-' + SK[3] + (skSheet ? ' ccf-sk-sheet' : '');
      wrap.setAttribute('data-ccf-style', ccfStyle.id);
      wrap.setAttribute('data-ccf-social', 'row');
      wrap.setAttribute('data-ccf-dark', skPal.dark ? '1' : '0');
      var skBg = skId === 'mint' && skF.mintFade !== false ? 'linear-gradient(180deg,' + skPal.bg + ',#ffffff 60%)' : skPal.bg;
      var skShadow = skId === 'editorial' ? '8px 8px 0 ' + ccfHex(skF.editShadow, '#0a0a0a')
        : skId === 'clean' && skF.cleanShadow === 'none' ? 'none'
          : skId === 'clean' && skF.cleanShadow === 'strong' ? '0 30px 80px rgba(0,0,0,0.55)' : '0 24px 60px rgba(0,0,0,0.35)';
      // Phase 108o: seller's corner radius, else the look's own.
      var skRadIn = (ccfStyle.fields || {}).cornerRadius;
      var skRad = (typeof skRadIn === 'number' && isFinite(skRadIn)) ? Math.max(0, Math.min(32, skRadIn))
        : (skSheet ? 14 : skId === 'editorial' ? 8 : 10);
      wrap.style.cssText = [
        'position:fixed', 'z-index:2147483647', 'box-sizing:border-box', 'color:' + skPal.fg,
        'font-family:' + skPal.font, 'text-align:left', 'background:' + skBg,
        skSheet ? 'left:0;right:0;bottom:0;max-height:88vh;overflow-y:auto;border-radius:' + skRad + 'px ' + skRad + 'px 0 0;' +
          'padding:12px ' + (skPadX + 2) + 'px calc(20px + env(safe-area-inset-bottom, 0px));box-shadow:0 -12px 40px rgba(0,0,0,0.28)'
          : 'top:50%;left:50%;transform:translate(-50%,-50%);width:' + (isMobile ? 'min(340px, calc(100vw - 32px))' : '380px') +
            ';max-height:calc(100vh - 24px);overflow-y:auto;overflow-x:hidden;border-radius:' + skRad + 'px' +
            ';padding:22px ' + skPadX + 'px ' + (skId === 'side' ? '' : '') + '20px' + (skId === 'side' ? ' ' + (skPadX + 6) + 'px' : '') +
            ';box-shadow:' + skShadow,
        skId === 'editorial' ? 'border:2px solid #0a0a0a' : (skId === 'mint' ? 'border:1px solid ' + ccfHex(skF.mintBorder, '#bbf7d0') : '')
      ].join(';');
      overlay = ccfProOverlay(skSheet ? 0.4 : 0.5, 2);
      var skPre = [];
      var skMk = function (tag, css, html) {
        var e = document.createElement(tag);
        e.style.cssText = css;
        if (html) e.innerHTML = html; // static markup only; colours are validated #RRGGBB
        return e;
      };
      if (skId === 'gift') {
        var gBandH = 84;
        var band = skMk('div', 'position:relative;height:' + gBandH + 'px;margin:-22px -' + skPadX + 'px 30px;overflow:hidden;' +
          'background:radial-gradient(circle at 20% 30%, rgba(255,255,255,0.12) 0 1.5px, transparent 2.5px) 0 0/16px 16px,linear-gradient(160deg,' +
          ccfHex(skF.giftBand, '#2e2873') + ',' + ccfShade(ccfHex(skF.giftBand, '#2e2873'), -0.55) + ');');
        band.setAttribute('aria-hidden', 'true');
        [[24, '#fbbf24', 0], [70, skAcc, 0.5], [120, '#38bdf8', 1], [180, '#34d399', 1.5], [230, '#fbbf24', 0.8], [150, '#a78bfa', 1.9], [290, skAcc, 1.2]]
          .forEach(function (c) {
            if (skF.giftConfetti === false) return;
            var f = skMk('span', 'left:' + c[0] + 'px;background:' + c[1] + ';animation-delay:' + c[2] + 's;');
            f.className = 'ccf-sk-fall';
            band.appendChild(f);
          });
        var gift = skMk('div', 'position:absolute;left:50%;bottom:-26px;margin-left:-30px;width:60px;height:58px;' +
          'filter:drop-shadow(0 8px 10px rgba(0,0,0,0.25));', ccfGiftIconSvg(skF.giftIcon, skAcc));
        gift.className = 'ccf-sk-float';
        var bandWrap = skMk('div', 'position:relative;');
        bandWrap.appendChild(band);
        band.style.overflow = 'hidden';
        var giftHolder = skMk('div', 'position:absolute;left:50%;top:' + (gBandH - 22 - 28) + 'px;margin-left:-30px;width:60px;height:58px;');
        giftHolder.appendChild(gift);
        gift.style.position = 'static'; gift.style.marginLeft = '0';
        bandWrap.appendChild(giftHolder);
        skPre.push(bandWrap);
      } else if (skSheet && skF.sheetHandle !== false) {
        var hdl = skMk('div', 'width:44px;height:5px;border-radius:5px;background:#cbd5e1;margin:0 auto 14px;');
        hdl.className = 'ccf-sk-pulse';
        hdl.setAttribute('aria-hidden', 'true');
        skPre.push(hdl);
      } else if (skId === 'header') {
        var hc = ccfHex(skF.headerColor, skAcc);
        var hb = skMk('div', 'margin:-22px -' + skPadX + 'px 16px;padding:24px ' + skPadX + 'px 20px;color:' + fgOn(hc) + ';' +
          'background:linear-gradient(120deg,' + ccfShade(hc, -0.25) + ',' + hc + ',' + ccfShade(hc, 0.3) + ',' + ccfShade(hc, -0.25) + ');');
        if (skF.headerFlow !== false) hb.className = 'ccf-sk-flow';
        var hbE = skMk('div', 'font-size:11px;font-weight:700;letter-spacing:0.14em;opacity:0.85;margin-bottom:4px;');
        hbE.textContent = typeof skF.headerTag === 'string' ? skF.headerTag : 'EXCLUSIVE';
        if (!hbE.textContent) hbE.style.display = 'none';
        var hbT = skMk('div', 'font-size:24px;font-weight:800;letter-spacing:-0.02em;line-height:1.15;padding-right:34px;');
        hbT.id = 'ccf-prompt-text';
        hbT.textContent = headline;
        hb.appendChild(hbE); hb.appendChild(hbT);
        skPre.push(hb);
      }
      var skBody = buildProContent(skPal, {
        align: 'left', headSize: 22, headWeight: 800, headGap: 14, subSize: 13,
        before: skPre, inputRadius: skId === 'editorial' ? '6px' : '8px', noHeadline: skId === 'header'
      });
      if (skId === 'coupon') {
        var mc = ccfHex(skF.couponDash, '#fdba74');
        var march = skMk('div', 'position:absolute;inset:6px;border-radius:6px;pointer-events:none;background:' +
          'linear-gradient(90deg,' + mc + ' 50%,transparent 0) repeat-x top/14px 2px,' +
          'linear-gradient(90deg,' + mc + ' 50%,transparent 0) repeat-x bottom/14px 2px,' +
          'linear-gradient(0deg,' + mc + ' 50%,transparent 0) repeat-y left/2px 14px,' +
          'linear-gradient(0deg,' + mc + ' 50%,transparent 0) repeat-y right/2px 14px;');
        march.className = 'ccf-sk-march';
        // Phase 108g: seller-chosen speed (off / slow / medium / fast).
        var bSpeed = (ccfStyle.fields || {}).borderSpeed;
        if (bSpeed === 'off') march.style.animation = 'none';
        else march.style.animationDuration = ({ slow: 12, medium: 6, fast: 2 }[bSpeed] || 6) + 's';
        // Phase 108c: real see-through cut-outs on both sides.
        var notch = 'radial-gradient(circle 11px at 0 64px, transparent 10.5px, #000 11px) left / 51% 100% no-repeat, ' +
          'radial-gradient(circle 11px at 100% 64px, transparent 10.5px, #000 11px) right / 51% 100% no-repeat';
        if (skF.couponCutouts !== false) { wrap.style.webkitMask = notch; wrap.style.mask = notch; }
        march.setAttribute('aria-hidden', 'true');
        wrap.appendChild(march);
      }
      if (skId === 'side') {
        var e1 = ccfHex(skF.sideEdge, skAcc), e2 = ccfHex(skF.sideEdge2, '#06b6d4');
        var edge = skMk('div', 'position:absolute;left:0;top:0;bottom:0;width:6px;background:linear-gradient(180deg,' +
          e1 + ',' + e2 + ',' + e1 + ');');
        if (skF.sideMove !== false) edge.className = 'ccf-sk-edge';
        edge.setAttribute('aria-hidden', 'true');
        wrap.appendChild(edge);
      }
      wrap.appendChild(skBody);
      // Title underline with a short accent bar (not on the header look).
      var skHead = skId === 'header' ? null : skBody.querySelector('#ccf-prompt-text');
      if (skHead && skF.ofTitleBar === false) { skHead.style.paddingRight = '34px'; skHead = null; }
      if (skHead) {
        skHead.style.position = 'relative';
        skHead.style.paddingBottom = '10px';
        skHead.style.paddingRight = '34px';
        skHead.style.borderBottom = '1px solid ' + (skPal.dark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.08)');
        var bar = skMk('span', 'position:absolute;left:0;bottom:-2px;width:44px;height:3px;border-radius:3px;background:' + skAcc + ';');
        bar.className = 'ccf-sk-bar';
        bar.setAttribute('aria-hidden', 'true');
        skHead.appendChild(bar);
      }
      var skClose = buildProClose(skPal, skSheet ? 'top:10px;right:12px;' : 'top:14px;right:14px;',
        skId === 'gift' || skId === 'header');
      skClose.style.borderRadius = '6px';
      skClose.style.width = skClose.style.height = (isMobile ? '36px' : '30px');
      skClose.style.lineHeight = skClose.style.width;
      if (skId === 'gift' || skId === 'header') skClose.style.background = 'rgba(255,255,255,0.2)';
      wrap.appendChild(skClose);
      // Phase 108h: seller's Button effect, else the style's own.
      var skPick = (ccfStyle.fields || {}).buttonEffect;
      wrap.setAttribute('data-ccf-sk-fx', !skPick || skPick === 'style' ? SK[4] : skPick === 'none' ? '' : skPick);
      wrap.setAttribute('data-ccf-sk-acc', skAcc);

    } else if (ccfStyle.id === 'gift_box' || ccfStyle.id === 'reward_card' || ccfStyle.id === 'coupon_sheet') {
      // ---------- Phase 107: Gift Box / Reward Card / Coupon Sheet. Kept in
      // step with Settings.jsx (GiftBoxArt / CouponTicket / StyleCardPreview). ----------
      var ofF = ccfStyle.fields || {};
      var ofDefs = {
        gift_box: ['#ffffff', '#1f2937', '#f43f5e', 'off your first order'],
        reward_card: ['#e11d48', '#ffffff', '#f59e0b', 'Unlock your welcome gift'],
        coupon_sheet: ['#ffffff', '#111827', '#e11d48', 'Claim your discount']
      }[ccfStyle.id];
      var ofPal = ccfProPalette(ofDefs[0], ofDefs[1], ofDefs[2]);
      if (!cfg.headline) headline = ofDefs[3];
      var ofPct = ccfDiscountEnabled() ? Math.max(ccfPct('pushDiscount'), ccfPct('emailDiscount'), ccfPct('bothDiscount')) : 0;
      var ofSafe = function (h, d) { return /^#[0-9a-f]{6}$/i.test(h || '') ? h : d; };
      var ofAccent = ofSafe(ofPal.accent, ofDefs[2]);
      var ofIsGift = ccfStyle.id === 'gift_box';
      var ofIsReward = ccfStyle.id === 'reward_card';
      ofPal.inputBg = ofIsGift ? '#f1f3f5' : '#ffffff';
      ofPal.inputBorder = ofIsReward ? 'rgba(255,255,255,0)' : '#e5e7eb';
      overlay = ccfProOverlay(ccfStyle.id === 'coupon_sheet' ? 0.4 : 0.55, 0);
      wrap.classList.add('layout-pro');
      wrap.setAttribute('data-ccf-dark', ofPal.dark ? '1' : '0');
      wrap.setAttribute('data-ccf-style', ccfStyle.id);

      var ofTicket = function (tone) {
        var t = document.createElement('div');
        t.style.cssText = 'position:relative;display:flex;align-items:stretch;background:#fffaf2;color:#1f2937;' +
          'border-radius:14px;overflow:hidden;text-align:left;box-shadow:0 6px 16px rgba(0,0,0,0.12);min-height:' +
          (isMobile ? 70 : 78) + 'px;margin-bottom:16px;';
        if (ofPct) {
          var tl = document.createElement('div');
          tl.style.cssText = 'flex:0 0 34%;display:flex;flex-direction:column;align-items:center;justify-content:center;' +
            'color:' + tone + ';border-right:2px dashed ' + tone + '55;padding:8px 4px;';
          var tp = document.createElement('div');
          tp.style.cssText = 'font-size:' + (isMobile ? 28 : 32) + 'px;font-weight:900;line-height:1;letter-spacing:-0.03em;';
          tp.textContent = ofPct + '%';
          var to = document.createElement('div');
          to.style.cssText = 'font-size:11px;font-weight:800;letter-spacing:0.12em;';
          to.textContent = 'OFF';
          tl.appendChild(tp); tl.appendChild(to); t.appendChild(tl);
        }
        var tr = document.createElement('div');
        tr.style.cssText = 'flex:1;display:flex;flex-direction:column;justify-content:center;padding:10px 14px;';
        var th = document.createElement('div');
        th.id = 'ccf-prompt-text';
        th.style.cssText = 'font-size:' + (isMobile ? 14 : 15) + 'px;font-weight:800;line-height:1.25;';
        th.textContent = headline;
        tr.appendChild(th);
        if (cfg.subtext) {
          var ts = document.createElement('div');
          ts.style.cssText = 'font-size:12px;color:#6b7280;margin-top:3px;';
          ts.textContent = cfg.subtext;
          tr.appendChild(ts);
        }
        t.appendChild(tr);
        ['left:-9px', 'right:-9px'].forEach(function (side) {
          var nt = document.createElement('span');
          nt.style.cssText = 'position:absolute;top:50%;' + side + ';width:18px;height:18px;border-radius:50%;' +
            'background:rgba(0,0,0,0.18);transform:translateY(-50%);';
          t.appendChild(nt);
        });
        return t;
      };
      var ofRibbon = function (txt, css) {
        var rb = document.createElement('div');
        rb.style.cssText = css;
        rb.textContent = String(txt || '').slice(0, 30);
        return rb;
      };
      var ofOpts = function (before, extra) {
        var o = { align: 'center', headSize: 16, subSize: 13, before: before, inputRadius: '999px', denyDotted: false };
        for (var ek in extra) { if (Object.prototype.hasOwnProperty.call(extra, ek)) o[ek] = extra[ek]; }
        return o;
      };

      if (ofIsGift) {
        wrap.style.cssText = [
          'position:fixed', 'top:50%', 'left:50%', 'transform:translate(-50%,-50%)',
          'width:min(380px, calc(100vw - 32px))', 'max-height:calc(100vh - 24px)', 'overflow-y:auto', 'overflow-x:hidden',
          'border-radius:22px', 'color:' + ofPal.fg, 'z-index:2147483647', 'font-family:' + ofPal.font,
          'text-align:center', 'box-shadow:0 24px 60px rgba(15,12,50,0.35)'
        ].join(';');
        var gbH = isMobile ? 104 : 118;
        var gBand = document.createElement('div');
        gBand.style.cssText = 'position:relative;height:' + gbH + 'px;border-radius:22px 22px 0 0;overflow:hidden;' +
          'background:radial-gradient(circle at 20% 30%, rgba(255,255,255,0.08) 0 2px, transparent 3px) 0 0/22px 22px,' +
          'linear-gradient(160deg,#26215c,#151236);';
        // static markup; the only variable is a validated #RRGGBB colour
        gBand.innerHTML = '<svg viewBox="0 0 320 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true" ' +
          'style="position:absolute;inset:0;width:100%;height:100%"><g fill="none" stroke-width="4" stroke-linecap="round">' +
          '<path d="M18 30l10-6 4 9" stroke="#fbbf24"/><path d="M250 26l12 4-4 10" stroke="' + ofAccent + '"/>' +
          '<path d="M60 80l8 10" stroke="#38bdf8"/><path d="M290 70l-10 8" stroke="#fbbf24"/>' +
          '<path d="M34 64h10" stroke="' + ofAccent + '"/><path d="M226 92l12-2" stroke="#a78bfa"/>' +
          '<path d="M110 22l6 8" stroke="#34d399"/><path d="M200 40l8-8" stroke="#fbbf24"/></g>' +
          '<circle cx="84" cy="40" r="5" fill="none" stroke="#fbbf24" stroke-width="3"/>' +
          '<circle cx="268" cy="104" r="4" fill="' + ofAccent + '"/><circle cx="140" cy="96" r="3" fill="#fff" opacity="0.7"/></svg>';
        wrap.appendChild(gBand);
        var gArt = document.createElement('div');
        var gSz = isMobile ? 92 : 104;
        gArt.style.cssText = 'position:absolute;top:' + (isMobile ? 30 : 36) + 'px;left:50%;transform:translateX(-50%);z-index:2;' +
          'animation:ccfRise 420ms cubic-bezier(0.2,0.8,0.2,1) both;';
        var gDark = ccfShade(ofAccent, -0.25);
        gArt.innerHTML = '<svg width="' + gSz + '" height="' + gSz + '" viewBox="0 0 120 120" aria-hidden="true" ' +
          'style="display:block;filter:drop-shadow(0 10px 14px rgba(0,0,0,0.28))">' +
          '<path d="M60 34c-8-16-30-20-30-6 0 9 16 10 30 6z" fill="#fbbf24"/>' +
          '<path d="M60 34c8-16 30-20 30-6 0 9-16 10-30 6z" fill="#f59e0b"/>' +
          '<rect x="22" y="50" width="76" height="58" rx="6" fill="' + ofAccent + '"/>' +
          '<rect x="22" y="50" width="76" height="14" fill="' + gDark + '" opacity="0.35"/>' +
          '<rect x="16" y="34" width="88" height="22" rx="5" fill="' + ofAccent + '"/>' +
          '<rect x="16" y="50" width="88" height="6" fill="' + gDark + '" opacity="0.3"/>' +
          '<rect x="53" y="34" width="14" height="74" fill="#fbbf24"/></svg>';
        wrap.appendChild(gArt);
        var gBefore = [];
        if (ofPct) {
          var gEy = ofF.giftEyebrow === undefined ? 'Save up to' : ofF.giftEyebrow;
          if (gEy) {
            var gEyEl = document.createElement('div');
            gEyEl.style.cssText = 'font-size:15px;font-weight:700;margin-bottom:2px;';
            gEyEl.textContent = String(gEy).slice(0, 24);
            gBefore.push(gEyEl);
          }
          var gFig = document.createElement('div');
          gFig.style.cssText = 'font-size:' + (isMobile ? 50 : 58) + 'px;font-weight:900;line-height:1.05;' +
            'letter-spacing:-0.03em;color:' + ofAccent + ';';
          gFig.textContent = ofPct + '%';
          gBefore.push(gFig);
        }
        var gBody = buildProContent(ofPal, ofOpts(gBefore, {
          headSize: ofPct ? 16 : 20, headWeight: ofPct ? 600 : 800, headGap: 14,
          contentStyle: 'position:relative;background:' + ofPal.bg + ';border-radius:0 0 22px 22px;' +
            'padding:' + (isMobile ? '40px 22px 18px' : '46px 28px 20px') + ';'
        }));
        wrap.appendChild(gBody);
        wrap.appendChild(buildProClose(ofPal, 'top:10px;right:10px;', true));
      } else if (ofIsReward) {
        var rBg = ofSafe(ofPal.bg, '#e11d48');
        wrap.style.cssText = [
          'position:fixed', 'top:50%', 'left:50%', 'transform:translate(-50%,-50%)',
          'width:min(380px, calc(100vw - 32px))', 'max-height:calc(100vh - 24px)', 'overflow-y:auto', 'overflow-x:hidden',
          'border-radius:22px', 'color:' + ofPal.fg, 'z-index:2147483647', 'font-family:' + ofPal.font,
          'text-align:center', 'box-sizing:border-box', 'padding:' + (isMobile ? '20px 20px 16px' : '24px 24px 18px'),
          'background:radial-gradient(120% 60% at 50% 0%, rgba(255,255,255,0.22), transparent 60%),' +
            'linear-gradient(170deg,' + rBg + ',' + ccfShade(rBg, -0.28) + ')',
          'box-shadow:0 24px 60px rgba(0,0,0,0.3)'
        ].join(';');
        var rRib = ofRibbon('\u2726 ' + String(ofF.rewardRibbon === undefined ? 'Your reward is ready' : ofF.rewardRibbon).slice(0, 26) + ' \u2726',
          'display:inline-block;font-size:12px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;' +
          'padding:6px 14px;border-radius:999px;background:rgba(255,255,255,0.16);border:1px solid rgba(255,255,255,0.35);margin-bottom:14px;');
        var rBody = buildProContent(ofPal, ofOpts([rRib, ofTicket(rBg)], { noHeadline: true }));
        wrap.appendChild(rBody);
        wrap.appendChild(buildProClose(ofPal, 'top:10px;right:10px;', true));
      } else {
        // coupon_sheet — phones only (ccfResolveStyle keeps it off desktop)
        wrap.style.cssText = [
          'position:fixed', 'left:0', 'right:0', 'bottom:0', 'max-height:88vh', 'overflow-y:auto',
          'border-radius:22px 22px 0 0', 'background:' + ofPal.bg, 'color:' + ofPal.fg,
          'z-index:2147483647', 'font-family:' + ofPal.font, 'text-align:center', 'box-sizing:border-box',
          'padding:10px 20px calc(18px + env(safe-area-inset-bottom, 0px))',
          'box-shadow:0 -12px 40px rgba(0,0,0,0.22)'
        ].join(';');
        wrap.classList.remove('layout-pro');
        wrap.classList.add('layout-sheet');
        var csHandle = document.createElement('div');
        csHandle.setAttribute('aria-hidden', 'true');
        csHandle.style.cssText = 'width:40px;height:4px;border-radius:4px;background:#d1d5db;margin:0 auto 12px;';
        var csRib = ofRibbon(ofF.sheetRibbon === undefined ? 'Exclusive offer for you' : ofF.sheetRibbon,
          'display:inline-block;font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;' +
          'color:' + ofAccent + ';background:' + ofAccent + '14;padding:5px 12px;border-radius:999px;margin-bottom:12px;');
        var csBody = buildProContent(ofPal, ofOpts([csHandle, csRib, ofTicket(ofAccent)], { noHeadline: true }));
        wrap.appendChild(csBody);
        wrap.appendChild(buildProClose(ofPal, 'top:8px;right:12px;', false));
      }
      // The CTA's text colour follows its own background (gold, store colour...).
      if (allow && !cfg.buttonTextColor) allow.style.color = fgOn(ofAccent);
      if (allow) { allow.style.borderRadius = '999px'; }

    } else if (ccfStyle.id === 'bottom_sheet') {
      // ---------- POPUP STYLE: Bottom Sheet — anchored to the viewport's
      // bottom edge, rounded top corners only, safe-area-inset-bottom
      // padding, small drag handle as the swipe-down-to-dismiss
      // affordance. Mobile-only (see ccfResolveStyle() above). ----------
      var bsFields = ccfStyle.fields || {};
      var bsRadius = (cfg.borderRadius != null ? cfg.borderRadius : 16) + 'px';
      var bsBg = _r.bg;
      var bsFg = _r.text;

      // mobile-popup-polish: full-width edge-to-edge is this style's own
      // anchor (bottom sheets don't float with side margins on a real
      // device) so no max-width guard is added here — item 3's max-width
      // requirement applies to the floating/card-shaped styles, not the
      // edge-anchored ones. max-height+overflow-y IS added: if the sheet's
      // own content (long headline/subtext/countdown) ever exceeds the
      // viewport, it scrolls internally instead of pushing Allow off the
      // bottom edge.
      wrap.style.cssText = [
        'position:fixed', 'left:0', 'right:0', 'bottom:0', 'width:100%',
        'max-height:calc(100vh - 32px)',
        'padding-bottom:env(safe-area-inset-bottom, 0px)',
        'background:' + bsBg, 'color:' + bsFg,
        'border-top-left-radius:' + bsRadius, 'border-top-right-radius:' + bsRadius,
        'overflow-x:hidden', 'overflow-y:auto', 'box-shadow:0 -8px 30px rgba(0,0,0,0.2)',
        'z-index:2147483647',
        'font-family:' + (cfg.fontFamily || '-apple-system,BlinkMacSystemFont,sans-serif')
      ].join(';');
      wrap.classList.add('layout-sheet');

      var bsHandleEnabled = bsFields.dragHandleEnabled !== false;
      if (bsHandleEnabled) {
        var bsHandleWrap = document.createElement('div');
        bsHandleWrap.style.cssText = 'display:flex;justify-content:center;padding-top:8px;';
        var bsHandle = document.createElement('div');
        bsHandle.style.cssText = 'width:40px;height:5px;border-radius:999px;background:#9ca3af;';
        bsHandleWrap.appendChild(bsHandle);
        wrap.appendChild(bsHandleWrap);
      }

      var bsImageUrl = cfg.imageUrl || '';
      if (bsImageUrl) {
        var bsImgEl = document.createElement('img');
        bsImgEl.src = bsImageUrl;
        bsImgEl.alt = '';
        bsImgEl.style.cssText = 'width:100%;height:' + (isMobile ? '90px' : '110px') +
          ';object-fit:cover;display:block;margin-top:8px;object-position:' +
          (cfg.imagePosition || '50% 50%') + ';';
        bsImgEl.onerror = function () { bsImgEl.style.display = 'none'; };
        wrap.appendChild(bsImgEl);
      } else if (bsFields.iconArtEnabled !== false) {
        var bsIconWrap = document.createElement('div');
        bsIconWrap.style.cssText = 'height:70px;display:flex;align-items:center;' +
          'justify-content:center;color:' + accent + ';';
        bsIconWrap.innerHTML = ccfIcon('gift', 40); // hardcoded icon markup — no merchant string involved
        wrap.appendChild(bsIconWrap);
      }

      // mobile-popup-polish: token set (padding/headline/subtext/gap) —
      // see the token table in audits/mobile-popup-polish-audit.txt.
      var bsContent = document.createElement('div');
      bsContent.id = 'ccf-content-section';
      bsContent.style.cssText = 'padding:' + ccfMobileOuterPad + ';text-align:center;';

      var bsHead = document.createElement('div');
      bsHead.id = 'ccf-prompt-text';
      bsHead.style.cssText = 'font-size:18px;font-weight:700;line-height:1.3;margin-bottom:12px;';
      bsHead.textContent = headline;
      bsContent.appendChild(bsHead);

      if (cfg.subtext) {
        var bsSub = document.createElement('div');
        bsSub.style.cssText = 'font-size:13px;margin-bottom:12px;line-height:1.4;color:#6b7280;';
        bsSub.textContent = cfg.subtext;
        bsContent.appendChild(bsSub);
      }

      if (ccfShowEmailField()) {
        var bsEmailInput = document.createElement('input');
        bsEmailInput.type = 'email';
        bsEmailInput.id = 'ccf-email-input';
        bsEmailInput.className = 'ccf-input';
        var bsEp = ccfFieldPct('emailDiscount');
        bsEmailInput.placeholder = 'Your email' + (bsEp ? ' (get ' + bsEp + '% off)' : '');
        bsEmailInput.style.cssText = ccfInputStyle();
        bsContent.appendChild(bsEmailInput);
      }
      ccfBuildWhatsappFields(bsContent, { inputBg: '#f9fafb' });

      allow = buildAllowBtn(ccfAllowButtonStyle(accent, cfg.ctaStyle, false, _r.btnFg));
      bsContent.appendChild(allow);
      if (ccfCaptureMode()) { bsContent.appendChild(buildOfferBtn(accent, _r.text)); }

      // mobile-popup-polish: padded up from ccfDenyButtonStyle()'s shared
      // 6px-tall default to a ~44px tap target — only for this style (not
      // a change to ccfDenyButtonStyle() itself, which Classic/Flash Sale/
      // Gift Reveal also share and which must stay byte-identical on
      // desktop).
      deny = buildDenyBtn(ccfDenyButtonStyle() + 'padding:15px 0;');
      bsContent.appendChild(deny);

      if (cfg.showBranding) {
        bsContent.appendChild(buildBranding(
          'margin-top:12px;font-size:10px;text-align:center;letter-spacing:0.5px;color:#d1d5db;'));
      }

      wrap.appendChild(bsContent);

      // mobile-popup-polish: 26x26 -> 44x44 tap target (token: close X
      // minimum 44x44), keeping the same visual glyph size/position feel
      // via a larger centered hit area.
      closeBtn = document.createElement('button');
      closeBtn.id = 'ccf-close-btn';
      closeBtn.type = 'button';
      closeBtn.textContent = '×';
      closeBtn.style.cssText = 'position:absolute;top:' + (bsHandleEnabled ? '10px' : '4px') +
        ';right:4px;background:rgba(0,0,0,0.35);color:#fff;border:none;border-radius:50%;' +
        'width:44px;height:44px;font-size:16px;line-height:44px;text-align:center;cursor:pointer;z-index:10;';
      wrap.appendChild(closeBtn);

    } else if (ccfStyle.id === 'top_bar') {
      // ---------- POPUP STYLE: Top Bar — a slim bar pinned to the top of
      // the screen, headline + inline CTA on one line. Mobile-only (see
      // ccfResolveStyle() above). No discount/code-reveal state — same
      // "no room for it" (see wantsDiscount
      // below).
      // mobile-popup-polish: DELIBERATE token exception — headline stays
      // 13px/700 (single-line, ellipsis-if-long by design) and Allow stays
      // "compact" (8px/13px) rather than the 18px/700 headline and full
      // 15px/700 button tokens applied to the other 2 mobile-only styles.
      // A slim single-line bar is this style's entire reason for existing
      // (its alternative IS Bottom Sheet/Story Card); forcing the full
      // token set here would inflate it into one of those. The close X
      // still gets a bigger tap target below, short of the full 44x44
      // token for the same reason — 44px would double the bar's height. ----------
      var tbFields = ccfStyle.fields || {};
      var tbBg = cfg.accentColor || '#4f46e5';
      var tbFg = cfg.textColor || '#ffffff';

      // mobile-popup-polish: full-width, top-anchored by design (same
      // "no side-margin guard" reasoning as Bottom Sheet).
      // max-height/overflow-y added for consistency with every other
      // style, though a single-line bar can't realistically overflow.
      wrap.style.cssText = [
        'position:fixed', 'left:0', 'right:0', 'top:0', 'width:100%',
        'max-height:calc(100vh - 32px)',
        'padding-top:env(safe-area-inset-top, 0px)',
        'z-index:2147483647',
        'background:' + tbBg, 'color:' + tbFg,
        'padding:10px 14px', 'display:flex', 'align-items:center', 'gap:10px',
        'overflow-y:auto',
        'box-shadow:0 2px 12px rgba(0,0,0,0.18)',
        'font-family:' + (cfg.fontFamily || '-apple-system,BlinkMacSystemFont,sans-serif')
      ].join(';');
      wrap.classList.add('layout-bar'); // no translateX(-50%) resting transform, same reasoning as the other full-width bar layouts

      var tbText = document.createElement('span');
      tbText.id = 'ccf-prompt-text';
      tbText.setAttribute('style',
        'flex:1;min-width:0;font-size:13px;font-weight:700;white-space:nowrap;' +
        'overflow:hidden;text-overflow:ellipsis;');
      tbText.textContent = headline;
      wrap.appendChild(tbText);

      allow = buildAllowBtn(
        ccfAllowButtonStyle(tbBg, cfg.ctaStyle, true) + 'width:auto;flex-shrink:0;margin-bottom:0;');
      allow.textContent = (cfg.allowText || 'Allow') + (tbFields.arrowCta ? ' →' : '');
      wrap.appendChild(allow);

      closeBtn = document.createElement('button');
      closeBtn.id = 'ccf-close-btn';
      closeBtn.type = 'button';
      closeBtn.textContent = '×';
      closeBtn.style.cssText =
        'background:none;border:none;color:' + tbFg + ';opacity:0.75;font-size:18px;' +
        'line-height:1;cursor:pointer;flex-shrink:0;padding:2px;' +
        'min-width:36px;min-height:36px;display:flex;align-items:center;justify-content:center;';
      wrap.appendChild(closeBtn);
      deny = closeBtn; // the × is the only dismiss control for this layout

    } else if (ccfStyle.id === 'story_card') {
      // ---------- POPUP STYLE: Story Card — a tall, full-bleed photo card
      // with the headline overlaid directly on the image behind a bottom
      // gradient scrim, no separate white/colored content panel. Uses the
      // SAME centered (translate(-50%,-50%)) resting position and
      // 'layout-center' animation class as Flash Sale/Gift Reveal above.
      // Mobile-only (see ccfResolveStyle() above). ----------
      var scFields = ccfStyle.fields || {};
      var scRadius = (cfg.borderRadius != null ? cfg.borderRadius : 16) + 'px';
      var scImageUrl = cfg.imageUrl || '';
      var scFg = '#ffffff';

      // mobile-popup-polish: was bottom:24px (bottom-anchored) — the
      // admin preview already shows this style CENTERED (both axes, per
      // the task's own spec); this was exactly the admin/storefront
      // disagreement the task asked to find and fix. Now genuinely
      // centered here too, plus the same max-height/overflow-y safety
      // net and narrow-viewport width guard as every other style.
      wrap.style.cssText = [
        'position:fixed', 'top:50%', 'left:50%', 'transform:translate(-50%,-50%)',
        'width:' + (isMobile ? 'min(260px, calc(100vw - 32px))' : 'min(280px,90vw)'),
        'aspect-ratio:9/16',
        'max-height:calc(100vh - 32px)',
        'background:' + (scImageUrl ? '#111827' : ('linear-gradient(160deg,' + accent + ',' + accent + 'cc)')),
        'color:' + scFg, 'border-radius:' + scRadius,
        'overflow-x:hidden', 'overflow-y:auto',
        'display:flex', 'flex-direction:column', 'justify-content:flex-end',
        'box-shadow:0 20px 60px rgba(0,0,0,0.3)', 'z-index:2147483647',
        'font-family:' + (cfg.fontFamily || '-apple-system,BlinkMacSystemFont,sans-serif'),
        'max-width:90vw'
      ].join(';');
      // mobile-popup-polish: was bottom-anchored (translateX(-50%)) before
      // this task's centering fix; now needs the same translate(-50%,-50%)
      // animation class as Flash Sale/Gift Reveal above, or the shared
      // default entrance animation snaps to the wrong resting transform.
      wrap.classList.add('layout-center');

      if (scImageUrl) {
        var scImgEl = document.createElement('img');
        scImgEl.src = scImageUrl;
        scImgEl.alt = '';
        scImgEl.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;' +
          'object-fit:cover;object-position:' + (cfg.imagePosition || '50% 50%') + ';';
        scImgEl.onerror = function () { scImgEl.style.display = 'none'; };
        wrap.appendChild(scImgEl);
      }

      if (scFields.scrimEnabled !== false) {
        var scScrim = document.createElement('div');
        scScrim.setAttribute('style', 'position:absolute;inset:0;' +
          'background:linear-gradient(180deg,transparent 40%,rgba(0,0,0,0.78) 100%);');
        wrap.appendChild(scScrim);
      }

      // mobile-popup-polish: token padding/headline/gap applied.
      var scContent = document.createElement('div');
      scContent.id = 'ccf-content-section';
      scContent.style.cssText = 'position:relative;padding:' + ccfMobileOuterPad + ';text-align:center;';

      var scHead = document.createElement('div');
      scHead.id = 'ccf-prompt-text';
      scHead.style.cssText = 'font-size:18px;font-weight:700;line-height:1.3;margin-bottom:12px;';
      scHead.textContent = headline;
      scContent.appendChild(scHead);

      if (cfg.subtext) {
        var scSub = document.createElement('div');
        scSub.style.cssText = 'font-size:13px;margin-bottom:12px;line-height:1.4;color:rgba(255,255,255,0.85);';
        scSub.textContent = cfg.subtext;
        scContent.appendChild(scSub);
      }

      if (ccfShowEmailField()) {
        var scEmailInput = document.createElement('input');
        scEmailInput.type = 'email';
        scEmailInput.id = 'ccf-email-input';
        scEmailInput.className = 'ccf-input';
        var scEp = ccfFieldPct('emailDiscount');
        scEmailInput.placeholder = 'Your email' + (scEp ? ' (get ' + scEp + '% off)' : '');
        scEmailInput.style.cssText = ccfInputStyle() +
          'background:rgba(255,255,255,0.15);color:' + scFg + ';border-color:rgba(255,255,255,0.3);';
        scContent.appendChild(scEmailInput);
      }
      ccfBuildWhatsappFields(scContent, { fg: scFg, inputBg: 'rgba(255,255,255,0.15)', inputBorder: 'rgba(255,255,255,0.3)' });

      allow = buildAllowBtn(ccfAllowButtonStyle(accent, cfg.ctaStyle));
      scContent.appendChild(allow);
      if (ccfCaptureMode()) { scContent.appendChild(buildOfferBtn(accent, scFg)); }

      // mobile-popup-polish: padded to a ~44px tap target, same as Bottom
      // Sheet above — per-style override, not a change to the
      // shared ccfDenyButtonStyle().
      deny = buildDenyBtn(ccfDenyButtonStyle() + 'color:rgba(255,255,255,0.7);padding:15px 0;');
      scContent.appendChild(deny);

      if (cfg.showBranding) {
        scContent.appendChild(buildBranding(
          'margin-top:12px;font-size:10px;text-align:center;letter-spacing:0.5px;color:rgba(255,255,255,0.4);'));
      }

      wrap.appendChild(scContent);

      // mobile-popup-polish: 26x26 -> 44x44 tap target, same as Bottom
      // Sheet's close X above.
      closeBtn = document.createElement('button');
      closeBtn.id = 'ccf-close-btn';
      closeBtn.type = 'button';
      closeBtn.textContent = '×';
      closeBtn.style.cssText = 'position:absolute;top:4px;right:4px;' +
        'background:rgba(0,0,0,0.4);color:#fff;border:none;border-radius:50%;' +
        'width:44px;height:44px;font-size:16px;line-height:44px;text-align:center;cursor:pointer;z-index:10;';
      wrap.appendChild(closeBtn);

    } else if (layout === 'card') {
      // ---------- LAYOUT 2: premium card. DESKTOP is the exact original
      // array, untouched (constraint: Classic desktop must stay
      // byte-identical) — built as its own separate branch rather than
      // sprinkling ternaries into one shared array, specifically so nothing
      // here can silently change desktop's output string. mobile-popup-
      // polish: MOBILE becomes genuinely centered (both axes) per the
      // anchor-table requirement, plus the max-height/overflow-y safety
      // net and the narrow-viewport width guard from item 3. ----------
      var cardRadius = (cfg.borderRadius != null ? cfg.borderRadius : 22) + 'px';
      var cardBgRaw = _r.bg;
      var cardBgIsDefault = /^#fff(fff)?$/i.test(cardBgRaw);
      var cardBg = cardBgIsDefault
        ? 'linear-gradient(145deg,#ffffff,#f8f9ff)'
        : cardBgRaw;
      var cardDark = _r.dark;
      // custom textMode: muted colours follow cardDark (bg-darkness) so a stored
      // explicit textColor doesn't silently change brand/sub/deny contrast.
      // auto/white/dark: muted colours follow the resolved text colour.
      var textIsLight = (cfg.textMode && cfg.textMode !== 'custom') ? !ccfIsDarkColor(_r.text) : cardDark;
      wrap.style.cssText = isMobile ? [
        'position:fixed',
        'top:50%',
        'left:50%',
        'transform:translate(-50%,-50%)',
        'width:min(300px, calc(100vw - 32px))',
        'max-height:calc(100vh - 32px)',
        'background:' + cardBg,
        'border-radius:' + cardRadius,
        'overflow-x:hidden',
        'overflow-y:auto',
        'box-shadow:0 20px 60px rgba(0,0,0,0.18),0 4px 12px rgba(0,0,0,0.08),inset 0 1px 0 rgba(255,255,255,0.8)',
        'z-index:2147483647',
        'font-family:' + (cfg.fontFamily || '-apple-system,BlinkMacSystemFont,sans-serif'),
        'border:1px solid rgba(255,255,255,0.8)',
        'max-width:90vw'
      ].join(';') : [
        'position:fixed',
        'bottom:24px',
        'left:50%',
        'transform:translateX(-50%)',
        'width:min(340px,90vw)',
        'background:' + cardBg,
        'border-radius:' + cardRadius,
        'overflow:hidden',
        'box-shadow:0 20px 60px rgba(0,0,0,0.18),0 4px 12px rgba(0,0,0,0.08),inset 0 1px 0 rgba(255,255,255,0.8)',
        'z-index:2147483647',
        'font-family:' + (cfg.fontFamily || '-apple-system,BlinkMacSystemFont,sans-serif'),
        'border:1px solid rgba(255,255,255,0.8)',
        'max-width:90vw'
      ].join(';');
      // mobile-popup-polish: mobile now rests at translate(-50%,-50%)
      // instead of desktop's translateX(-50%) — needs 'layout-center' so
      // the entrance animation/hover-lift use the right transform basis.
      // Conditional on isMobile (not a class the desktop branch ever
      // gets) so desktop's classList, like its cssText, stays exactly as
      // it was before this task.
      if (isMobile) wrap.classList.add('layout-center');

      if (cfg.imageUrl) {
        // Image wrapper with effects (dark bottom gradient, diagonal sheen,
        // corner dot pattern) — see ccfInjectPopupStyles for the CSS.
        var imgWrap = document.createElement('div');
        imgWrap.className = 'ccf-img-wrap ccf-corner-dots';
        imgWrap.style.cssText = [
          'width:100%',
          'height:' + (isMobile ? '104px' : '170px'),
          'position:relative',
          'overflow:hidden',
          'flex-shrink:0'
        ].join(';');

        // Main image with zoom-on-hover (CSS: #ccf-push-prompt:hover .ccf-popup-img).
        var cardImgEl = document.createElement('img');
        cardImgEl.src = cfg.imageUrl;
        cardImgEl.alt = '';
        cardImgEl.className = 'ccf-popup-img';
        cardImgEl.style.cssText = [
          'width:100%',
          'height:100%',
          'object-fit:cover',
          'display:block',
          'object-position:' + (cfg.imagePosition || '50% 50%')
        ].join(';');
        cardImgEl.onerror = function () {
          imgWrap.style.background = 'linear-gradient(135deg,' + accent + ',' + accent + '88)';
          cardImgEl.style.display = 'none';
        };
        imgWrap.appendChild(cardImgEl);

        // Decorative accent circles (bottom-right).
        var imgShape1 = document.createElement('div');
        imgShape1.style.cssText = [
          'position:absolute',
          'bottom:-20px',
          'right:-20px',
          'width:80px',
          'height:80px',
          'border-radius:50%',
          'background:rgba(255,255,255,0.12)',
          'z-index:2',
          'pointer-events:none'
        ].join(';');
        imgWrap.appendChild(imgShape1);

        var imgShape2 = document.createElement('div');
        imgShape2.style.cssText = [
          'position:absolute',
          'bottom:20px',
          'right:20px',
          'width:40px',
          'height:40px',
          'border-radius:50%',
          'background:rgba(255,255,255,0.1)',
          'z-index:2',
          'pointer-events:none'
        ].join(';');
        imgWrap.appendChild(imgShape2);

        wrap.appendChild(imgWrap);
      }
      // Phase 107c: no image → no placeholder band, only the details.

      // Subtle top accent line — right after the image, or at the very top
      // when there's no image. `accent` is already in scope (cfg.accentColor).
      var accentLine = document.createElement('div');
      accentLine.style.cssText = [
        'height:3px',
        'background:linear-gradient(90deg,' + accent + ',' + accent + '88,transparent)',
        'width:100%'
      ].join(';');
      wrap.appendChild(accentLine);

      var cardContent = document.createElement('div');
      cardContent.id = 'ccf-content-section';
      cardContent.style.cssText = 'padding:20px 18px 18px;';

      var cardAlign = cfg.textAlign || 'left';

      if (cfg.brandName) {
        var cardBrand = document.createElement('div');
        cardBrand.style.cssText = [
          'font-size:10px',
          'font-weight:700',
          'letter-spacing:3px',
          'text-transform:uppercase',
          'color:' + (textIsLight ? 'rgba(255,255,255,0.50)' : '#9ca3af'),
          'margin-bottom:8px'
        ].join(';');
        cardBrand.textContent = cfg.brandName;
        cardContent.appendChild(cardBrand);
      }

      var cardHead = document.createElement('div');
      cardHead.id = 'ccf-prompt-text';
      cardHead.style.cssText = [
        'font-size:16px',
        'font-weight:700',
        'line-height:1.3',
        'color:' + fg,
        'margin-bottom:6px',
        'text-align:' + cardAlign
      ].join(';');
      cardHead.textContent = headline;
      cardContent.appendChild(cardHead);

      if (cfg.subtext) {
        var cardSub = document.createElement('div');
        cardSub.style.cssText = [
          'font-size:13px',
          'color:' + (textIsLight ? 'rgba(255,255,255,0.70)' : '#6b7280'),
          'margin-bottom:16px',
          'line-height:1.5',
          'text-align:' + cardAlign
        ].join(';');
        cardSub.textContent = cfg.subtext;
        cardContent.appendChild(cardSub);
      }

      // Highlighted discount offer, when any discount action is configured
      // — a gently bouncing badge (see .ccf-discount-badge / ccfBounce).
      if (ccfDiscountEnabled()) {
        var offerBox = document.createElement('div');
        offerBox.className = 'ccf-discount-badge';
        offerBox.style.cssText = [
          'background:linear-gradient(135deg,#f0fdf4,#dcfce7)',
          'border:1px solid #86efac',
          'border-radius:12px',
          'padding:10px 14px',
          'margin-bottom:14px',
          'display:flex',
          'align-items:center',
          'gap:8px',
          'justify-content:center'
        ].join(';');
        offerBox.innerHTML =
          '<span style="display:inline-flex;color:#16a34a">' + ccfIcon('tag', 16) + '</span>' +
          '<span style="font-size:13px;color:#16a34a;font-weight:600">' +
          ccfEscapeHtml(ccfDiscountOfferText()) + '</span>';
        cardContent.appendChild(offerBox);
      }

      // Card builds its own inline email input (matching its own
      // content-section design) instead of the shared
      // ccfBuildDiscountFields()+append path split still uses below.
      // Phone field removed — email-only capture (see ccfShowPhoneField()).
      if (ccfShowEmailField()) {
        var cardEmailInput = document.createElement('input');
        cardEmailInput.type = 'email';
        cardEmailInput.id = 'ccf-email-input';
        cardEmailInput.className = 'ccf-input';
        var cardEp = ccfFieldPct('emailDiscount');
        cardEmailInput.placeholder = ccfCopy('emailPlaceholder', 'Your email', {}) + (cardEp ? ' (get ' + cardEp + '% off)' : '');
        cardEmailInput.style.cssText = ccfInputStyle(cardDark, (cfg.textMode && cfg.textMode !== 'custom') ? _r.text : undefined);
        cardContent.appendChild(cardEmailInput);
      }
      ccfBuildWhatsappFields(cardContent, {
        inputBg: _r.inputBg,
        inputFg: (cfg.textMode && cfg.textMode !== 'custom') ? _r.text : (cardDark ? '#ffffff' : '#111827'),
        darkBg: cardDark,
      });

      allow = buildAllowBtn(ccfAllowButtonStyle(accent, cfg.ctaStyle, false, _r.btnFg));
      cardContent.appendChild(allow);
      if (ccfCaptureMode()) { cardContent.appendChild(buildOfferBtn(accent, (cfg.textMode && cfg.textMode !== 'custom') ? _r.text : (cardDark ? '#F4F4F5' : '#171A22'))); }

      deny = buildDenyBtn(ccfDenyButtonStyle());
      if (textIsLight) deny.style.color = 'rgba(255,255,255,0.55)';
      cardContent.appendChild(deny);

      if (cfg.showBranding) {
        cardContent.appendChild(buildBranding(
          'margin-top:12px;font-size:10px;color:' +
          (textIsLight ? 'rgba(255,255,255,0.30)' : '#d1d5db') +
          ';text-align:center;letter-spacing:0.5px;'));
      }

      wrap.appendChild(cardContent);

      closeBtn = document.createElement('button');
      closeBtn.id = 'ccf-close-btn';
      closeBtn.type = 'button';
      closeBtn.textContent = '×';
      closeBtn.style.cssText = 'position:absolute;top:12px;right:12px;' +
        'background:rgba(0,0,0,0.35);color:#fff;border:none;border-radius:50%;' +
        'width:26px;height:26px;font-size:14px;line-height:26px;text-align:center;' +
        'cursor:pointer;z-index:10;';
      wrap.appendChild(closeBtn);

    } else {
      // ---------- LAYOUT 1: split (image + content), the default ----------
      var imageUrl = cfg.imageUrl || '';

      // Desktop reuses this single <img>; mobile builds its own below.
      var splitImgEl = null;
      if (imageUrl) {
        splitImgEl = document.createElement('img');
        splitImgEl.src = imageUrl;
        splitImgEl.alt = '';
        splitImgEl.setAttribute('style',
          'width:100%;height:100%;object-fit:cover;object-position:' + imagePosition + ';display:block;');
      }

      closeBtn = document.createElement('button');
      closeBtn.id = 'ccf-close-btn';
      closeBtn.type = 'button';
      closeBtn.textContent = '×';

      if (isMobile) {
        // ----- MOBILE: image on top, content below -----
        wrap.setAttribute('style',
          'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);' +
          'width:88vw;max-width:360px;border-radius:16px;overflow:hidden;' +
          'background:' + bg + ';box-shadow:0 20px 60px rgba(0,0,0,0.35);z-index:999999;');
        // Screen-centered (translate(-50%,-50%)) — use the fade+scale
        // animation instead of the bottom-anchored default slide-up.
        wrap.classList.add('layout-center');

        // Image section — always a fixed 200px tall box; if an image is set,
        // an absolutely-positioned <img> fills it, with a gradient fallback
        // both when there's no image and when the image fails to load.
        var mImg = document.createElement('div');
        mImg.style.cssText = [
          'width:100%',
          'height:200px',
          'flex-shrink:0',
          'position:relative',
          'overflow:hidden',
          imageUrl
            ? 'background:none'
            : 'background:linear-gradient(135deg,#667eea,#764ba2)'
        ].join(';');

        if (imageUrl) {
          var imgEl = document.createElement('img');
          imgEl.src = imageUrl;
          imgEl.alt = '';
          imgEl.style.cssText = [
            'width:100%',
            'height:100%',
            'object-fit:cover',
            'display:block',
            'position:absolute',
            'top:0',
            'left:0',
            'object-position:' + (cfg.imagePosition || '50% 50%')
          ].join(';');
          imgEl.onerror = function () {
            mImg.style.background = 'linear-gradient(135deg,#667eea,#764ba2)';
            imgEl.style.display = 'none';
          };
          mImg.appendChild(imgEl);
        }

        var mContent = document.createElement('div');
        mContent.id = 'ccf-content-section';
        mContent.setAttribute('style',
          'padding:20px 18px;background:' + bg + ';color:' + fg + ';font-family:' + font + ';');

        if (cfg.brandName) {
          var mBrand = document.createElement('div');
          mBrand.setAttribute('style',
            'font-size:10px;font-weight:700;letter-spacing:2px;text-transform:uppercase;' +
            'color:#9ca3af;margin-bottom:8px;');
          mBrand.textContent = cfg.brandName;
          mContent.appendChild(mBrand);
        }

        var mHead = document.createElement('div');
        mHead.id = 'ccf-prompt-text';
        mHead.setAttribute('style',
          'font-size:20px;font-weight:700;line-height:1.25;margin-bottom:8px;color:' + fg + ';');
        mHead.textContent = headline;
        mContent.appendChild(mHead);

        if (cfg.subtext) {
          var mSub = document.createElement('div');
          mSub.setAttribute('style',
            'font-size:13px;color:#6b7280;margin-bottom:16px;line-height:1.4;');
          mSub.textContent = cfg.subtext;
          mContent.appendChild(mSub);
        }

        allow = buildAllowBtn(ccfAllowButtonStyle(accent, cfg.ctaStyle, false, _r.btnFg));
        mContent.appendChild(allow);
        if (ccfCaptureMode()) { mContent.appendChild(buildOfferBtn(accent, fg)); }

        deny = buildDenyBtn(ccfDenyButtonStyle());
        mContent.appendChild(deny);

        if (cfg.showBranding) {
          mContent.appendChild(buildBranding(
            'margin-top:12px;font-size:10px;color:#d1d5db;text-align:center;'));
        }

        closeBtn.setAttribute('style',
          'position:absolute;top:10px;right:10px;background:rgba(0,0,0,0.4);color:#fff;' +
          'border:none;border-radius:50%;width:28px;height:28px;cursor:pointer;' +
          'font-size:16px;line-height:28px;text-align:center;z-index:10;');

        // Phase 107c: no image set → just the details, no empty colour block.
        if (imageUrl) wrap.appendChild(mImg);
        else { mContent.style.paddingTop = '24px'; mHead.style.paddingRight = '30px'; }
        wrap.appendChild(mContent);
        wrap.appendChild(closeBtn);

      } else {
        // ----- DESKTOP: side-by-side (unchanged) -----
        wrap.setAttribute('style',
          'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:999999;' +
          'max-width:680px;width:90%;display:flex;border-radius:12px;overflow:hidden;' +
          'box-shadow:0 20px 60px rgba(0,0,0,0.3);');
        // Screen-centered — same reasoning as the mobile-split branch above.
        wrap.classList.add('layout-center');

        var leftPanel = document.createElement('div');
        leftPanel.className = 'ccf-img-wrap ccf-corner-dots';
        leftPanel.setAttribute('style',
          'width:45%;min-height:380px;background:linear-gradient(135deg,#667eea,#764ba2);');
        if (splitImgEl) {
          splitImgEl.className = 'ccf-popup-img';
          leftPanel.appendChild(splitImgEl);
        }

        var rightPanel = document.createElement('div');
        rightPanel.id = 'ccf-content-section';
        rightPanel.setAttribute('style',
          'width:55%;padding:32px 28px;display:flex;flex-direction:column;justify-content:center;' +
          'background:' + bg + ';color:' + fg + ';font-family:' + font + ';');

        if (cfg.brandName) {
          var splitBrand = document.createElement('div');
          splitBrand.setAttribute('style',
            'letter-spacing:3px;font-size:11px;font-weight:600;text-transform:uppercase;' +
            'color:#9ca3af;margin-bottom:12px;');
          splitBrand.textContent = cfg.brandName;
          rightPanel.appendChild(splitBrand);
        }

        var splitHead = document.createElement('div');
        splitHead.id = 'ccf-prompt-text';
        splitHead.setAttribute('style',
          'font-size:26px;font-weight:700;line-height:1.2;margin-bottom:12px;');
        splitHead.textContent = headline;
        rightPanel.appendChild(splitHead);

        if (cfg.subtext) {
          var splitSub = document.createElement('div');
          splitSub.setAttribute('style', 'font-size:14px;color:#6b7280;margin-bottom:24px;');
          splitSub.textContent = cfg.subtext;
          rightPanel.appendChild(splitSub);
        }

        allow = buildAllowBtn(ccfAllowButtonStyle(accent, cfg.ctaStyle, false, _r.btnFg));
        rightPanel.appendChild(allow);
        if (ccfCaptureMode()) { rightPanel.appendChild(buildOfferBtn(accent, fg)); }

        deny = buildDenyBtn(ccfDenyButtonStyle());
        rightPanel.appendChild(deny);

        if (cfg.showBranding) {
          rightPanel.appendChild(buildBranding('margin-top:16px;font-size:10px;color:#d1d5db;'));
        }

        closeBtn.setAttribute('style',
          'position:absolute;top:12px;right:12px;background:rgba(0,0,0,0.4);color:#fff;' +
          'border:none;border-radius:50%;width:28px;height:28px;cursor:pointer;' +
          'font-size:16px;line-height:28px;text-align:center;z-index:10;');

        if (splitImgEl) {
          wrap.appendChild(leftPanel);
        } else {
          // Phase 107c: no image → a single, narrower details card.
          wrap.style.maxWidth = '420px';
          rightPanel.style.width = '100%';
          rightPanel.style.boxSizing = 'border-box';
          splitHead.style.paddingRight = '30px';
        }
        wrap.appendChild(rightPanel);
        wrap.appendChild(closeBtn);
      }

      // Dark overlay behind the popup (split layout only, unless disabled).
      if (cfg.showOverlay !== false) {
        var oAlpha = (typeof cfg.overlayOpacity === 'number') ? cfg.overlayOpacity : 0.5;
        overlay = document.createElement('div');
        overlay.id = 'ccf-overlay';
        overlay.setAttribute('style',
          'position:fixed;top:0;left:0;width:100%;height:100%;' +
          'background:rgba(0,0,0,' + oAlpha + ');z-index:999998;');
      }
    }

    if (overlay) document.body.appendChild(overlay);
    document.body.appendChild(wrap);

    // discount-feature: the split layout uses the shared field-builder.
    // Inserted BEFORE the allow button so the DOM order is:
    //   offer-headline → email → WA → primary CTA → deny → branding.
    // popup-style: gating on ccfStyle.id === 'classic' stops this from
    // firing when a non-classic style is active (popup.layout is left
    // untouched while a non-classic style is selected — see
    // ccfResolveStyle()/Settings.jsx).
    if (ccfStyle.id === 'classic' && layout === 'split') {
      var discountFields = ccfBuildDiscountFields({ darkBg: ccfIsDarkColor(cfg.bgColor || '#ffffff') });
      if (discountFields) {
        if (allow && allow.parentNode) {
          allow.parentNode.insertBefore(discountFields, allow);
        } else if (deny && deny.parentNode) {
          deny.parentNode.insertBefore(discountFields, deny);
        }
      }
    }
    // Phase 104: Google sign-in + contact number + WhatsApp box around the email field.
    ccfEnhanceCaptureFields(wrap);
    if (isMobile) ccfCompactMobile(wrap);

    // In capture-only mode (push unavailable or already denied) the Allow
    // button cannot do anything useful — hide it so offerBtn becomes the CTA.
    // Promote offerBtn to primary style by mirroring allow's inline style.
    // IMPORTANT: read allowStyleStr BEFORE setting display:none on allow;
    // allow.getAttribute('style') reads the live attribute, so setting
    // allow.style.display first would include "display: none" in the string
    // and copy it onto offerBtn, hiding it too.
    if (isCaptureOnly && allow && offerBtn) {
      var allowStyleStr = allow.getAttribute('style') || '';
      allow.style.display = 'none';
      offerBtn.setAttribute('style', allowStyleStr);
    } else if (isCaptureOnly && allow) {
      allow.style.display = 'none';
    }
    if (CCF_SKETCH_STYLE_IDS.indexOf(ccfStyle.id) !== -1) {
      ccfSketchFinish(wrap, allow, offerBtn, deny);
      ccfSkBorder(wrap);
      ccfSkRays(wrap);
    }

    // Top Bar never shows a discount — no room for the unlocked-code reveal
    // state in a slim bar, and no #ccf-content-section swap target is built
    // for it above.
    var wantsDiscount = ccfStyle.id === 'top_bar'
      ? false
      : ccfDiscountEnabled();

    // Shared helper: disable/enable all interactive elements (except the
    // main CTA itself) while the status card is visible.
    function ccfSetPopupBusyInputs(disabled) {
      var dEl = document.getElementById('ccf-deny-btn');
      var oEl = document.getElementById('ccf-offer-btn');
      var fBox = document.getElementById('ccf-discount-fields');
      var eEl = document.getElementById('ccf-email-input');
      var wcEl = document.getElementById('ccf-wa-country');
      var wpEl = document.getElementById('ccf-wa-phone');
      var wkEl = document.getElementById('ccf-wa-consent');
      var ctEl = document.getElementById('ccf-contact-input');
      var cwEl = document.getElementById('ccf-contact-wa');
      if (ctEl) ctEl.disabled = disabled;
      if (cwEl) cwEl.disabled = disabled;
      if (dEl) { dEl.disabled = disabled; dEl.style.opacity = disabled ? '0.6' : ''; dEl.style.cursor = disabled ? 'not-allowed' : ''; }
      if (oEl) { oEl.disabled = disabled; oEl.style.opacity = disabled ? '0.4' : ''; oEl.style.cursor = disabled ? 'not-allowed' : ''; }
      if (fBox) fBox.style.opacity = disabled ? '0.55' : '';
      if (eEl) eEl.disabled = disabled;
      if (wcEl) wcEl.disabled = disabled;
      if (wpEl) wpEl.disabled = disabled;
      if (wkEl) wkEl.disabled = disabled;
    }

    function cleanup() {
      ccfOfferMode = false;
      ccfSkBorderRemove();
      var rays = document.getElementById('ccf-sk-rays'); // Phase 108x
      if (rays && rays.parentNode) rays.parentNode.removeChild(rays);
      if (promptAutoDismissTimer) { clearTimeout(promptAutoDismissTimer); promptAutoDismissTimer = null; }
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      var ov = document.getElementById('ccf-overlay');
      if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
    }

    // discount-feature: consume the /generate-discount response — tidy the
    // popup, stash the code for cross-page badges, then hand off to the
    // module-level handleDiscount (product button + in-popup code block).
    function finishDiscount(d, action) {
      // Guard: only render/inject the discount UI when Shopify actually
      // created a code. On { code: null } tell the customer they're subscribed
      // (they are) but the discount couldn't be loaded, then close after 3s.
      if (!d || !d.code) {
        var msgEl = document.createElement('div');
        msgEl.setAttribute('style',
          'margin-top:12px;padding:10px 14px;background:#fef9c3;' +
          'border:1px solid #fde047;border-radius:8px;font-size:13px;' +
          'color:#854d0e;text-align:center;');
        // textContent is safe — no innerHTML, no escaping needed.
        msgEl.textContent = "You're subscribed! Discount couldn't be loaded.";
        var discSection = wrap.querySelector('#ccf-content-section');
        if (discSection) {
          discSection.appendChild(msgEl);
        } else if (allow && allow.parentNode) {
          allow.parentNode.insertBefore(msgEl, allow.nextSibling);
        }
        if (allow) { allow.disabled = true; allow.style.opacity = '0.5'; }
        setTimeout(cleanup, 3000);
        return;
      }

      // NOTE: ccf_active_discount / ccf_active_pct are stashed by
      // renderDiscountCode() immediately before it redirects — NOT here —
      // so the redirected page load never finds a stale code and skips.
      // renderDiscountCode() replaces #ccf-content-section wholesale, so
      // there's no separate need to hide the Allow button or the discount
      // fields here — they live inside that same section and go with it.

      var productHandle = null;
      var pathParts = window.location.pathname.split('/');
      var prodIdx = pathParts.indexOf('products');
      if (prodIdx !== -1 && pathParts[prodIdx + 1]) {
        productHandle = pathParts[prodIdx + 1].split('?')[0].split('#')[0];
      }

      handleDiscount(d, action, productHandle, ccfStyle);
    }

    allow.addEventListener('click', function () {
      if (allow.disabled) return; // Guard: ignore while busy
      // Read and validate the capture inputs BEFORE any teardown.
      var _cap = ccfReadCaptureInputs();
      var email = _cap.email, waPhone = _cap.waPhone, waCountry = _cap.waCountry;
      // Phase 104: the email discount also needs the contact number.
      var _ct = email ? ccfContactCheck() : { ok: true };
      if (!_ct.ok) return;
      if (_ct.wa && !waPhone) { waPhone = _ct.wa; waCountry = 'IN'; }

      var originalButtonText = allow.textContent;
      var originalButtonBg = allow.style.background;
      var _allowCard = null;

      function showBusyCard(state) {
        if (_allowCard && _allowCard.parentNode) _allowCard.parentNode.removeChild(_allowCard);
        _allowCard = ccfBuildStatusCard(state, accent, font);
        allow.style.display = 'none';
        if (allow.parentNode) allow.parentNode.insertBefore(_allowCard, allow.nextSibling);
        ccfSetPopupBusyInputs(true);
      }

      function resetButton() {
        if (_allowCard && _allowCard.parentNode) _allowCard.parentNode.removeChild(_allowCard);
        _allowCard = null;
        allow.style.display = '';
        allow.disabled = false;
        allow.textContent = originalButtonText;
        allow.style.opacity = '1';
        allow.style.cursor = 'pointer';
        allow.style.background = originalButtonBg;
        ccfSetPopupBusyInputs(false);
      }

      // Stage 1: immediate feedback — keep the popup open while we work.
      allow.disabled = true;
      showBusyCard('setting_up');

      // Already-subscribed customer (discount-capture path) — there's no
      // native permission prompt to show, so skip requestPermission()
      // entirely and go straight to generating the discount.
      if (Notification.permission === 'granted') {
        var capAction = 'push';
        if (email) capAction = 'email';

        showBusyCard('subscribed');

        registerSW()
          .then(function (reg) { return getToken(reg); })
          .then(function (t) { return saveToken(t); })
          .catch(function (err) {
            console.error('[ccf] granted-path subscribe failed:', err.message);
            // do not block the discount on a subscribe failure
          })
          .then(function () {
            return fetch('/cart.js')
              .then(function (r) { return r.json(); })
              .catch(function () { return { token: '' }; })
              .then(function (cart) {
                var cartToken = cart.token ? cart.token.split('?')[0].trim() : null;
                var capBody = { action: capAction, email: email, sessionId: getSessionId(), cartToken: cartToken };
                if (waPhone) { capBody.whatsappPhone = waPhone; capBody.whatsappCountry = waCountry; capBody.whatsappConsent = true; }
                ccfAddContactToBody(capBody, _ct);
                return fetch('/apps/cartncodform/generate-discount?shop=' + encodeURIComponent(SHOP_DOMAIN), {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(capBody)
                });
              })
              .then(function (r) { return r.json(); })
              .then(function (d) {
                try { if (email) localStorage.setItem('ccf_known_email', JSON.stringify({ email: email, ts: Date.now() })); } catch (e) {}
                ccfShowBirthdayStep(wrap, accent, function() { finishDiscount(d, capAction); });
              });
          })
          .catch(function () {
            // Discount generation failed; birthday capture is independent —
            // run it if enabled, then close. If disabled, close directly.
            var bdOn = !!(discountConfig && discountConfig.birthdayCapture &&
              discountConfig.birthdayCapture.popup &&
              discountConfig.birthdayCapture.popup.enabled);
            if (bdOn) {
              ccfShowBirthdayStep(wrap, accent, cleanup);
            } else {
              resetButton();
            }
          });
        return;
      }

      // Normal flow for new subscribers.
      Notification.requestPermission().then(function (permission) {
        var granted = permission === 'granted';
        try { trackEvent('push_prompt_accepted', { trigger: trigger, granted: granted }); } catch (e) {}
        if (!granted) {
          try { sessionStorage.setItem('ccf_denied_session', '1'); } catch (e) {}
          // A6: visitor typed their email/WA before denying push — save it.
          if (email || waPhone) {
            var denAction = email ? 'email' : 'whatsapp';
            var denBody = { action: denAction, sessionId: getSessionId() };
            if (email) denBody.email = email;
            if (waPhone) { denBody.whatsappPhone = waPhone; denBody.whatsappCountry = waCountry; denBody.whatsappConsent = true; }
            ccfAddContactToBody(denBody, _ct);
            fetch('/cart.js').then(function (r) { return r.json(); }).catch(function () { return { token: '' }; })
              .then(function (cart) {
                denBody.cartToken = cart.token ? cart.token.split('?')[0].trim() : null;
                return fetch('/apps/cartncodform/generate-discount?shop=' + encodeURIComponent(SHOP_DOMAIN), {
                  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(denBody)
                });
              }).catch(function () {});
          }
          cleanup();
          return;
        }
        registerSW()
          .then(function (reg) { return getToken(reg); })
          .then(function (token) { return saveToken(token); })
          .then(function () {
            // Stage 2: subscribed.
            showBusyCard('subscribed');

            if (!wantsDiscount) {
              ccfShowBirthdayStep(wrap, accent, cleanup);
              return;
            }
            var action = 'push';
            if (email) action = 'email';
            return fetch('/cart.js')
              .then(function (r) { return r.json(); })
              .then(function (cart) {
                var cartToken = cart.token ? cart.token.split('?')[0].trim() : null;
                var subBody = { action: action, email: email, sessionId: getSessionId(), cartToken: cartToken };
                if (waPhone) { subBody.whatsappPhone = waPhone; subBody.whatsappCountry = waCountry; subBody.whatsappConsent = true; }
                ccfAddContactToBody(subBody, _ct);
                return fetch('/apps/cartncodform/generate-discount?shop=' + encodeURIComponent(SHOP_DOMAIN), {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(subBody)
                });
              })
              .then(function (r) { return r.json(); })
              .then(function (d) {
                // Stage 3: discount generated — show birthday step first
                // (if enabled), then renderDiscountCode via finishDiscount().
                try { if (email) localStorage.setItem('ccf_known_email', JSON.stringify({ email: email, ts: Date.now() })); } catch (e) {}
                ccfShowBirthdayStep(wrap, accent, function() { finishDiscount(d, action); });
              })
              .catch(function () {
                // Stage 4: discount generation failed — birthday capture is
                // independent; run it if enabled, then close. If disabled,
                // reset so the customer can retry.
                var bdOn = !!(discountConfig && discountConfig.birthdayCapture &&
                  discountConfig.birthdayCapture.popup &&
                  discountConfig.birthdayCapture.popup.enabled);
                if (bdOn) {
                  ccfShowBirthdayStep(wrap, accent, cleanup);
                } else {
                  resetButton();
                }
              });
          })
          .catch(function (err) {
            console.error('[CCF] subscribe after prompt failed:', err.message);
            console.error('[ccf] Allow flow failed:', err.message);
            var ccfDebug = false;
            try {
              ccfDebug = /[?&]ccf_debug=1/.test(window.location.search) ||
                localStorage.getItem('ccf_debug') === '1';
            } catch (e) {}
            if (ccfDebug) {
              alert('[CCF Error] ' + err.message);
            }
            resetButton();
          });
      });
    });

    deny.addEventListener('click', function () {
      cleanup();
      try { sessionStorage.setItem('ccf_denied_session', '1'); } catch (e) {}
    });

    if (closeBtn && closeBtn !== deny) {
      closeBtn.addEventListener('click', function () {
        cleanup();
        try { sessionStorage.setItem('ccf_denied_session', '1'); } catch (e) {}
      });
    }

    if (offerBtn) {
      offerBtn.addEventListener('click', function () {
        if (offerBtn.disabled) return; // Guard: ignore while busy
        var _ofCap = ccfReadCaptureInputs();
        var ofEmail = _ofCap.email, ofWaPhone = _ofCap.waPhone, ofWaCountry = _ofCap.waCountry;
        // Phase 104: the email discount also needs the contact number.
        var _oct = ofEmail ? ccfContactCheck() : { ok: true };
        if (!_oct.ok) return;
        if (_oct.wa && !ofWaPhone) { ofWaPhone = _oct.wa; ofWaCountry = 'IN'; }

        if (!ofEmail && !ofWaPhone) {
          // Show inline hint when neither input is valid
          var oHintEl = document.getElementById('ccf-offer-hint') || document.getElementById('ccf-wa-hint');
          if (!oHintEl) {
            oHintEl = document.createElement('div');
            oHintEl.id = 'ccf-offer-hint';
            oHintEl.style.cssText = 'font-size:11px;color:#dc2626;margin-top:4px;';
            if (offerBtn.parentNode) offerBtn.parentNode.insertBefore(oHintEl, offerBtn.nextSibling);
          }
          if (oHintEl) { oHintEl.textContent = 'Add your email or your WhatsApp number (tick the box).'; oHintEl.style.display = ''; }
          return;
        }

        // Phase 108r: "Unlock offer" popups save the details only — no code.
        if (ccfOfferMode) {
          var cOrig = offerBtn.textContent;
          offerBtn.disabled = true;
          offerBtn.textContent = 'Saving\u2026';
          var cSent = {};
          fetch('/cart.js')
            .then(function (r) { return r.json(); })
            .catch(function () { return { token: '' }; })
            .then(function (cart) {
              var cBody = { action: 'collect', sessionId: getSessionId(),
                cartToken: cart && cart.token ? cart.token.split('?')[0].trim() : null };
              if (ofEmail) cBody.email = ofEmail;
              if (ofWaPhone) { cBody.whatsappPhone = ofWaPhone; cBody.whatsappCountry = ofWaCountry; cBody.whatsappConsent = true; }
              ccfAddContactToBody(cBody, _oct);
              cSent = cBody;
              return fetch('/apps/cartncodform/generate-discount?shop=' + encodeURIComponent(SHOP_DOMAIN), {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cBody)
              }).then(function (r) { return r.json(); });
            })
            .then(function (d) {
              if (!d || !d.success) throw new Error('not saved');
              markPromptShown();
              if (ofEmail) { try { localStorage.setItem('ccf_known_email', JSON.stringify({ email: ofEmail, ts: Date.now() })); } catch (e5) {} }
              ccfMarkDetails();
              try { trackEvent('popup_details_saved', {}); } catch (e6) {}
              ccfQuietUnlock('popup', { email: ofEmail, phone: cSent.phone, whatsappPhone: cSent.whatsappPhone });
              ccfOfferThanks(wrap);
              try { ccfUnlockConfetti(wrap, wrap.getAttribute('data-ccf-sk-acc') || accent); } catch (e7) {}
              setTimeout(cleanup, 3200);
              ccfAskPushAfterDetails();
            })
            .catch(function () {
              offerBtn.disabled = false;
              offerBtn.textContent = cOrig;
              var cHint = document.getElementById('ccf-offer-hint');
              if (!cHint) {
                cHint = document.createElement('div');
                cHint.id = 'ccf-offer-hint';
                cHint.style.cssText = 'font-size:12px;color:#dc2626;margin-top:6px;';
                if (offerBtn.parentNode) offerBtn.parentNode.insertBefore(cHint, offerBtn.nextSibling);
              }
              cHint.textContent = 'Could not save. Please try again.';
              cHint.style.display = '';
            });
          return;
        }

        var ofAction = ofEmail ? 'email' : 'whatsapp';
        var origOfferText = offerBtn.textContent;
        var _ofCard = null;
        offerBtn.disabled = true;
        if (allow) allow.disabled = true;

        if (isCaptureOnly) {
          // In capture-only mode offerBtn is the promoted primary CTA — show
          // the status card with "Saving…" copy (not "Setting up…" which is for push).
          _ofCard = ccfBuildStatusCard('setting_up', accent, font, 'Saving…', 'Just a moment');
          offerBtn.style.display = 'none';
          if (offerBtn.parentNode) offerBtn.parentNode.insertBefore(_ofCard, offerBtn.nextSibling);
          ccfSetPopupBusyInputs(true);
        } else {
          offerBtn.textContent = 'Saving...';
        }

        function resetOfferBtn() {
          if (_ofCard && _ofCard.parentNode) _ofCard.parentNode.removeChild(_ofCard);
          _ofCard = null;
          offerBtn.style.display = '';
          offerBtn.disabled = false;
          if (allow) allow.disabled = false;
          offerBtn.textContent = origOfferText;
          if (isCaptureOnly) ccfSetPopupBusyInputs(false);
        }

        fetch('/cart.js')
          .then(function (r) { return r.json(); })
          .catch(function () { return { token: '' }; })
          .then(function (cart) {
            var cartToken = cart.token ? cart.token.split('?')[0].trim() : null;
            var ofBody = { action: ofAction, sessionId: getSessionId(), cartToken: cartToken };
            if (ofEmail) ofBody.email = ofEmail;
            if (ofWaPhone) { ofBody.whatsappPhone = ofWaPhone; ofBody.whatsappCountry = ofWaCountry; ofBody.whatsappConsent = true; }
            ccfAddContactToBody(ofBody, _oct);
            return fetch('/apps/cartncodform/generate-discount?shop=' + encodeURIComponent(SHOP_DOMAIN), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(ofBody)
            })
              .then(function (r) { return r.json(); })
              .then(function (d) {
                if (ofAction === 'whatsapp' && d && d.success) {
                  if (isCaptureOnly && _ofCard) {
                    // Capture-only: replace the saving card with a success card in-place.
                    var successCard = ccfBuildStatusCard('subscribed', accent, font,
                      'You\u2019re all set!', 'We\u2019ll message you on WhatsApp');
                    if (_ofCard.parentNode) {
                      _ofCard.parentNode.insertBefore(successCard, _ofCard);
                      _ofCard.parentNode.removeChild(_ofCard);
                    }
                    _ofCard = successCard;
                  } else {
                    // Non-capture: show thank-you text directly on the button.
                    offerBtn.textContent = 'Thanks! We\'ll message you on WhatsApp.';
                    offerBtn.style.background = '#dcfce7';
                    offerBtn.style.color = '#166534';
                    offerBtn.style.border = '1px solid #86efac';
                  }
                  setTimeout(cleanup, 2500);
                } else if (ofAction === 'email') {
                  ccfShowBirthdayStep(wrap, accent, function() { finishDiscount(d, 'email'); });
                } else {
                  resetOfferBtn();
                }
              });
          })
          .catch(function () { resetOfferBtn(); });
      });
    }
  }

  // Races a fetch against a plain timer so a cold-starting backend can't
  // block the popup/discount config load (and, in turn, initIntentTriggers())
  // for as long as the browser's own fetch would otherwise wait.
  function fetchWithTimeout(url, ms) {
    var timeout = new Promise(function(resolve) {
      setTimeout(resolve, ms || 3000, null);
    });
    return Promise.race([fetch(url), timeout]);
  }

  // popup-customizer: pull the merchant's appearance config from the App Proxy
  // (same origin as the store — Shopify signs & appends `shop` automatically).
  // Any failure leaves popupConfig = {} so showSoftPrompt uses its defaults.
  // ============================================
  // Phase 107 — "Match my store": the popup's button colour and font follow
  // the store theme unless the seller picked their own colours. Mirrors
  // frontend/app/admin/lib/popupStyles.js resolveColorSource().
  // ============================================
  var ccfServerThemeColor = '';
  // Phase 108c: 'style' = the style's own colours — the default for the
  // "Unlock offer" family.
  var CCF_SKETCH_ACCENTS = { offer_clean: '#111827', offer_gift: '#e11d48', offer_sheet: '#2563eb',
    offer_coupon: '#ea580c', offer_header: '#0284c7', offer_editorial: '#0a0a0a', offer_mint: '#16a34a', offer_side: '#4f46e5' };
  function ccfColorSource(styleId) {
    var v = popupConfig && popupConfig.colorSource;
    if (v === 'store' || v === 'custom' || v === 'style') return v;
    if (String(styleId || '').indexOf('offer_') === 0) return 'style';
    return popupConfig && popupConfig.accentColor ? 'custom' : 'store';
  }
  function ccfRgbToHex(str) {
    var m = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?/.exec(str || '');
    if (!m) return null;
    if (m[4] !== undefined && parseFloat(m[4]) < 0.5) return null;
    return '#' + [m[1], m[2], m[3]].map(function (n) {
      return ('0' + Math.min(255, +n).toString(16)).slice(-2);
    }).join('').toUpperCase();
  }
  function ccfUsableBrand(hex) {
    if (!hex || !/^#[0-9A-F]{6}$/i.test(hex)) return false;
    var n = parseInt(hex.slice(1), 16);
    var l = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
    return l < 0.85;
  }
  // The theme's main button colour: CSS variables first (Dawn, Horizon and
  // friends), then the painted colour of a real buy / checkout button.
  function ccfDetectThemeColor() {
    try {
      var root = getComputedStyle(document.body);
      var vars = ['--color-button', '--color-primary-button-background', '--color-button-background', '--button-background'];
      for (var i = 0; i < vars.length; i++) {
        var v = root.getPropertyValue(vars[i]).trim();
        if (!v) continue;
        var hex = /^\d+\s*,\s*\d+\s*,\s*\d+$/.test(v) ? ccfRgbToHex('rgb(' + v + ')')
          : (/^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : ccfRgbToHex(v));
        if (ccfUsableBrand(hex)) return hex;
      }
      var sels = ['.shopify-payment-button__button--unbranded', 'button[name="add"]', '.product-form__submit',
        '[name="checkout"]', '.button--primary', '.btn--primary', 'button.button', 'a.button'];
      for (var j = 0; j < sels.length; j++) {
        var els = document.querySelectorAll(sels[j]);
        for (var k = 0; k < els.length && k < 4; k++) {
          if (els[k].closest && els[k].closest('[id^="ccf-"]')) continue;
          var c = ccfRgbToHex(getComputedStyle(els[k]).backgroundColor);
          if (ccfUsableBrand(c)) return c;
        }
      }
    } catch (e) {}
    return null;
  }
  function ccfStoreThemeColor() {
    var live = ccfDetectThemeColor();
    if (live) { try { localStorage.setItem('ccf_theme_color', live); } catch (e) {} return live; }
    try { var c = localStorage.getItem('ccf_theme_color'); if (ccfUsableBrand(c)) return c; } catch (e) {}
    return ccfServerThemeColor || null;
  }
  // Apply the store look to a popup config copy (never mutates the original).
  function ccfWithStoreLook(c) {
    var sid = ccfResolveStyle(window.innerWidth <= 600).id;
    var src = ccfColorSource(sid);
    if (src === 'custom') return c;
    var out = {};
    for (var k in c) { if (Object.prototype.hasOwnProperty.call(c, k)) out[k] = c[k]; }
    if (src === 'style') {
      delete out.accentColor; delete out.bgColor; delete out.textColor; delete out.fontFamily;
      if (CCF_SKETCH_ACCENTS[sid]) out.accentColor = CCF_SKETCH_ACCENTS[sid];
      return out;
    }
    var tc = ccfStoreThemeColor();
    if (tc) out.accentColor = tc;
    out.fontFamily = 'inherit';
    return out;
  }
  // Tell the app the colour once per visit so the admin preview matches.
  function ccfReportThemeColor() {
    var hex = ccfDetectThemeColor();
    if (!hex || hex === ccfServerThemeColor) return;
    try { if (sessionStorage.getItem('ccf_theme_color_ok') === hex) return; } catch (e) {}
    fetch(window.location.origin + '/apps/cartncodform/theme-color?shop=' + encodeURIComponent(SHOP_DOMAIN), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ color: hex })
    }).then(function (r) {
      if (r && r.ok) { try { sessionStorage.setItem('ccf_theme_color_ok', hex); } catch (e) {} }
      return r && r.text && r.text(); // an unread answer stays open, and the page never counts as loaded
    }).catch(function () {});
  }

  function fetchPopupConfig() {
    var url = window.location.origin + '/apps/cartncodform/popup-config';
    return fetchWithTimeout(url, 3000)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (data && data.popup && typeof data.popup === 'object') {
          popupConfig = data.popup;
        }
        if (data && data.mobilePopup && typeof data.mobilePopup === 'object') {
          mobilePopupConfig = data.mobilePopup;
        }
        ccfGoogleOn = !!(data && data.googleSignIn);
        if (data && /^#[0-9A-Fa-f]{6}$/.test(data.themeColor || '')) ccfServerThemeColor = data.themeColor.toUpperCase();
        ccfPopupLoaded = true;
        try { ccfReportThemeColor(); } catch (e) {}
      })
      .catch(function () { ccfPopupLoaded = true; /* keep defaults */ });
  }

  // discount-feature: pull the shop's discount rules (enabled flags + %) and
  // offer headline from the App Proxy. Failure leaves discountConfig = {} so
  // no email/phone fields render.
  function fetchDiscountConfig() {
    var url = window.location.origin + '/apps/cartncodform/discount-config?shop=' +
      encodeURIComponent(SHOP_DOMAIN);
    return fetchWithTimeout(url, 5000)
      .then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (data) {
        if (data && typeof data === 'object') discountConfig = data;
      })
      .catch(function () { /* keep defaults */ });
  }

  // Phase 35 — the product-page box for a shopper who already has a code: their code and a link that
  // applies it (Shopify's /discount/<code>), no form.
  // ============================================
  // Phase 100 — UNLOCK YOUR PRICE (product pages)
  // ============================================
  // A price line under the buy button: ~~₹1,499~~ ₹1,274 · Unlock this price.
  // Tapping it (or a soft trigger: 20s on the page or half-way scroll, once
  // per session) opens a sheet that asks where to send the code: email, or
  // push notifications. The code is single use and tied to the shopper.
  // The price shown is the theme's variant price minus the real capture %,
  // so it is what the code takes off at checkout.

  var CCF_UNLOCK_AUTO_KEY = 'ccf_unlock_auto';   // sessionStorage: soft trigger used
  var CCF_UNLOCK_SKIP_KEY = 'ccf_unlock_skip';   // sessionStorage: shopper closed the sheet

  function ccfUnlockSettings() {
    var u = discountConfig && discountConfig.unlock;
    return {
      enabled: !(u && u.enabled === false),
      headline: (u && typeof u.headline === 'string') ? u.headline.trim().slice(0, 80) : ''
    };
  }

  // Already allowed push on this browser: no second push reward.
  function ccfPushAlreadyOn() {
    return ('Notification' in window) && Notification.permission === 'granted';
  }
  function ccfCanUnlockWithPush() {
    if (!(ccfPct('pushDiscount') > 0)) return false;
    if (ccfPushAlreadyOn()) return false;
    return !!(window.CCFPush && window.CCFPush.canPush && window.CCFPush.canPush());
  }
  function ccfCanUnlockWithEmail() {
    return ccfShowEmailField() && ccfFieldPct('emailDiscount') > 0;
  }
  // The % the line promises: the best one this shopper can actually get.
  function ccfUnlockPct() {
    var best = 0;
    if (ccfCanUnlockWithEmail()) best = Math.max(best, ccfFieldPct('emailDiscount'));
    if (ccfCanUnlockWithPush()) best = Math.max(best, ccfPct('pushDiscount'));
    return best;
  }

  // Variant prices come from the embed (Liquid, shop currency minor units).
  function ccfUnlockVariants() {
    try {
      var el = document.getElementById('ccf-unlock-variants');
      var data = el ? JSON.parse(el.textContent || '{}') : null;
      return (data && Array.isArray(data.variants)) ? data : null;
    } catch (e) { return null; }
  }
  function ccfCurrentVariantId(data) {
    try {
      var input = document.querySelector('form[action*="/cart/add"] [name="id"]');
      if (input && input.value) return String(input.value);
      var fromUrl = new URLSearchParams(window.location.search).get('variant');
      if (fromUrl) return String(fromUrl);
    } catch (e) {}
    return data && data.selected != null ? String(data.selected) : null;
  }
  // Price in the shopper's currency, minor units; null when unknown.
  function ccfUnlockBasePrice() {
    var data = ccfUnlockVariants();
    if (!data) return null;
    var id = ccfCurrentVariantId(data);
    var v = null;
    for (var i = 0; i < data.variants.length; i++) {
      if (String(data.variants[i].id) === id) { v = data.variants[i]; break; }
    }
    if (!v) v = data.variants[0];
    var minor = v ? Number(v.price) : NaN;
    if (!(minor > 0)) return null;
    var rate = Number(window.Shopify && window.Shopify.currency && window.Shopify.currency.rate) || 1;
    return Math.round(minor * rate);
  }
  function ccfFormatMoney(minor) {
    var currency = (window.Shopify && window.Shopify.currency && window.Shopify.currency.active) || 'INR';
    var fraction = Math.round(minor) % 100 === 0 ? 0 : 2;
    try {
      return new Intl.NumberFormat('en-IN', {
        style: 'currency', currency: currency,
        minimumFractionDigits: fraction, maximumFractionDigits: fraction
      }).format(minor / 100);
    } catch (e) {
      return currency + ' ' + (minor / 100).toFixed(2);
    }
  }
  // { was, now } formatted, or null when the price can't be read.
  function ccfUnlockPrices(pct) {
    var base = ccfUnlockBasePrice();
    if (!base || !(pct > 0)) return null;
    var now = Math.round(base * (100 - pct) / 100);
    return { was: ccfFormatMoney(base), now: ccfFormatMoney(now), nowMinor: now };
  }

  function ccfBuyButton() {
    return document.querySelector(
      '.shopify-payment-button__button, ' +
      '[data-testid="Checkout-button"], ' +
      '.product-form__submit, button[name="add"]'
    );
  }
  function ccfInsertAfterBuy(el) {
    var buyBtn = ccfBuyButton();
    if (!buyBtn) return false;
    var insertTarget = buyBtn.closest('form') || buyBtn.parentNode;
    if (!insertTarget || !insertTarget.parentNode) return false;
    insertTarget.parentNode.insertBefore(el, insertTarget.nextSibling);
    return true;
  }

  // Phase 102 — the box sits right under the main product price (not the
  // sticky bar, cards or recommendations). Falls back to under the buy button.
  var CCF_MAIN_PRICE_SELECTORS = [
    'product-price', '[id^="price-template"]', '.product__info-container .price',
    '.product-single__price', '.product__price', '.product-info__price',
    '.product .price', '.price'
  ];
  function ccfMainPrice() {
    var main = document.querySelector('main') || document.body;
    for (var i = 0; i < CCF_MAIN_PRICE_SELECTORS.length; i++) {
      var list = main.querySelectorAll(CCF_MAIN_PRICE_SELECTORS[i]);
      for (var j = 0; j < list.length; j++) {
        var el = list[j];
        // Only the sticky add-to-cart bar: Horizon's own product column is "sticky-content".
        if (el.closest('.sticky-add-to-cart, sticky-add-to-cart, [class*="sticky-add-to-cart"], [class*="sticky-atc"], [class*="sticky-cart"], .card, .card-wrapper, product-recommendations, ' +
          '.product-recommendations, [id^="ccf-"], [class*="ccf"], [hidden], ' +
          'dialog, .drawer, .quick-add-modal')) continue;
        if (el.getClientRects && el.getClientRects().length === 0 && el.offsetParent === null &&
          document.documentElement.getClientRects().length) continue;
        return el;
      }
    }
    return null;
  }
  function ccfInsertUnderPrice(el) {
    var price = ccfMainPrice();
    if (price && price.parentNode) {
      price.parentNode.insertBefore(el, price.nextSibling);
      return true;
    }
    return ccfInsertAfterBuy(el);
  }

  // Phase 102 — no code for the shopper to copy: the discount is put on the
  // cart and on checkout for them. /discount/<code> sets Shopify's discount
  // cookie (kept for checkout even with an empty cart); /cart/update.js puts
  // it on the cart now, next to any codes already on it. Once per tab session.
  var CCF_AUTO_APPLIED_KEY = 'ccf_auto_applied';
  function ccfAutoApply(code) {
    if (!code) return Promise.resolve(false);
    try { if (sessionStorage.getItem(CCF_AUTO_APPLIED_KEY) === String(code)) return Promise.resolve(true); } catch (e) {}
    var cookie = fetch('/discount/' + encodeURIComponent(code) + '?redirect=%2Fcart.js', { credentials: 'same-origin' })
      .catch(function () {});
    var cart = fetch('/cart.js', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (c) {
        var codes = [];
        ((c && c.discount_codes) || []).forEach(function (x) {
          if (x && x.code && x.applicable !== false && x.code !== code) codes.push(x.code);
        });
        codes.push(code);
        return fetch('/cart/update.js', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ discount: codes.join(',') })
        });
      })
      .catch(function () {});
    return Promise.all([cookie, cart]).then(function () {
      try { sessionStorage.setItem(CCF_AUTO_APPLIED_KEY, String(code)); } catch (e) {}
      try { trackEvent('unlock_auto_applied', {}); } catch (e) {}
      return true;
    });
  }

  // Phase 105 — the box fills the column like the theme's own blocks (same
  // space on both sides, phone included) instead of shrinking to its text.
  var CCF_UNLOCK_BOX_FIT = ['width:100%', 'max-width:100%', 'box-sizing:border-box', 'align-self:stretch',
    'margin-left:0', 'margin-right:0'];
  function ccfNarrow() { return (window.innerWidth || 1024) < 480; }

  // Phase 105c — a light streak sweeps across "Unlock this price" every few
  // seconds, plus a soft glow pulse. Off for shoppers who prefer less motion.
  function ccfInjectShineStyles() {
    if (document.getElementById('ccf-shine-styles')) return;
    var st = document.createElement('style');
    st.id = 'ccf-shine-styles';
    st.textContent =
      '.ccf-unlock-cta{position:relative;overflow:hidden;display:inline-block;isolation:isolate;' +
        'animation:ccfCtaGlow 2.8s ease-in-out infinite}' +
      '.ccf-unlock-cta::before{content:"";position:absolute;top:-20%;bottom:-20%;left:-60%;width:45%;' +
        'background:linear-gradient(100deg,rgba(255,255,255,0) 0%,rgba(255,255,255,.15) 30%,rgba(255,255,255,.75) 50%,rgba(255,255,255,.15) 70%,rgba(255,255,255,0) 100%);' +
        'transform:skewX(-20deg);animation:ccfCtaShine 2.8s ease-in-out infinite;pointer-events:none;z-index:1}' +
      '.ccf-unlock-cta::after{content:"";position:absolute;inset:0;border-radius:inherit;' +
        'box-shadow:inset 0 1px 0 rgba(255,255,255,.35);pointer-events:none}' +
      '@keyframes ccfCtaShine{0%{left:-60%}45%{left:130%}100%{left:130%}}' +
      '@keyframes ccfCtaGlow{0%,100%{box-shadow:0 0 0 0 rgba(0,0,0,0),0 2px 6px rgba(0,0,0,.12)}' +
        '50%{box-shadow:0 0 0 4px rgba(255,255,255,.0),0 4px 16px var(--ccf-glow,rgba(79,70,229,.45))}}' +
      '#ccf-product-nudge:hover .ccf-unlock-cta{filter:brightness(1.08)}' +
      '@media (prefers-reduced-motion: reduce){.ccf-unlock-cta,.ccf-unlock-cta::before{animation:none}' +
        '.ccf-unlock-cta::before{display:none}}';
    (document.head || document.documentElement).appendChild(st);
  }

  function ccfShowClaimedNudge(claim) {
    var box = document.createElement('div');
    box.id = 'ccf-product-nudge';
    box.setAttribute('data-ccf-claimed', '1');
    box.style.cssText = [
      'margin-top:12px', 'border-radius:8px', 'border:1px solid #bbf7d0',
      'background:#f0fdf4', 'padding:12px 14px', 'display:flex', 'align-items:center',
      'gap:10px', 'flex-wrap:wrap'
    ].concat(CCF_UNLOCK_BOX_FIT).join(';');
    var prices = ccfUnlockPrices(claim.pct);
    var title = prices
      ? 'Your price: <span id="ccf-unlock-now">' + ccfEscapeHtml(prices.now) + '</span>'
      : (claim.pct > 0 ? ccfEscapeHtml(String(claim.pct)) + '% off' : 'Your discount') + ' is ready for you';
    box.innerHTML =
      '<div style="color:#16a34a;line-height:1">' + ccfIcon('gift', 22) + '</div>' +
      '<div style="flex:1;min-width:160px">' +
        '<div style="font-size:14px;font-weight:700;color:#14532d">' + title + '</div>' +
        '<div style="font-size:12px;color:#166534;margin-top:2px">' +
          '&#10003; Unlocked · applied automatically at checkout</div>' +
      '</div>';
    ccfAutoApply(claim.code);
    if (ccfInsertUnderPrice(box) && prices) {
      ccfWatchVariant(function () {
        var p = ccfUnlockPrices(claim.pct);
        var el = document.getElementById('ccf-unlock-now');
        if (p && el) el.textContent = p.now;
      });
    }
  }

  // Calls fn when the shopper picks another variant.
  function ccfWatchVariant(fn) {
    var last = ccfCurrentVariantId(ccfUnlockVariants());
    function check() {
      var id = ccfCurrentVariantId(ccfUnlockVariants());
      if (id !== last) { last = id; fn(); }
    }
    document.addEventListener('change', function () { setTimeout(check, 50); }, true);
    window.addEventListener('popstate', check);
  }

  // Phase 108y: the line is always there until the price is unlocked. The
  // popup's own "no % while open" rule must not hide it, and a theme that
  // redraws the price block gets the line back (see ccfKeepProductLine).
  function injectProductNudge() {
    var om = ccfOfferMode;
    ccfOfferMode = false;
    try { return ccfInjectProductLine(); } finally { ccfOfferMode = om; }
  }
  function ccfInjectProductLine() {
    if (getPageType() !== 'product') return;
    // Phase 101: popup switched off -> no product-page discount either.
    if (!ccfPopupOn()) return;
    if (document.getElementById('ccf-product-nudge')) return;
    if (!ccfDiscountEnabled()) return;
    if (!ccfUnlockSettings().enabled) return;

    // Already has a code (this tab or any earlier one): show it, never ask again.
    var claim = ccfGetClaim();
    if (claim) { ccfShowClaimedNudge(claim); return; }
    try { if (sessionStorage.getItem('ccf_disc_redirected') === '1') return; } catch (e) {}
    // Phase 108v: details given in the main popup → the price unlocks now.
    // Phase 108y: the line still shows until the code arrives (it swaps itself).
    if (ccfHasDetails() || ccfHasGivenEmail()) ccfQuietUnlock('details');

    // Real percentages only: nothing to honour = no line.
    var pct = ccfUnlockPct();
    if (!(pct > 0)) return;

    ccfInjectPopupStyles();
    var accent = ccfWithStoreLook(popupConfig || {}).accentColor || '#4f46e5';
    var prices = ccfUnlockPrices(pct);

    var line = document.createElement('div');
    line.id = 'ccf-product-nudge';
    line.setAttribute('role', 'button');
    line.setAttribute('tabindex', '0');
    line.style.cssText = [
      'margin-top:12px', 'border-radius:8px', 'border:1px solid ' + accent + '40',
      'background:#f8f9ff', 'padding:12px 14px',
      'display:flex', 'align-items:center', 'gap:10px', 'flex-wrap:wrap', 'cursor:pointer'
    ].concat(CCF_UNLOCK_BOX_FIT).join(';');

    function lineHTML() {
      var p = ccfUnlockPrices(pct);
      var priceHTML = p
        ? '<span style="text-decoration:line-through;color:#6b7280;font-weight:500;margin-right:6px">' +
            ccfEscapeHtml(p.was) + '</span>' +
          '<span style="color:#111827;font-weight:800">' + ccfEscapeHtml(p.now) + '</span>'
        : '<span style="color:#111827;font-weight:800">' + pct + '% off this order</span>';
      return (
        '<div style="color:' + accent + ';line-height:1">' + ccfIcon('lock', 20) + '</div>' +
        '<div style="flex:1;min-width:150px;font-size:15px">' + priceHTML +
          '<div style="font-size:12px;color:#6b7280;margin-top:2px">' +
            ccfEscapeHtml(ccfUnlockSettings().headline || 'Your special price is waiting') + '</div>' +
        '</div>' +
        // Phase 105: flat button, small radius; on a phone it takes the full row.
        '<span class="ccf-unlock-cta" style="font-size:13px;font-weight:700;color:' + fgOn(accent) + ';background:' + accent + ';' +
          'border-radius:6px;padding:9px 14px;white-space:nowrap;text-align:center;box-sizing:border-box;' +
          (/^#[0-9a-f]{6}$/i.test(accent) ? '--ccf-glow:' + accent + '73;' : '') +
          (ccfNarrow() ? 'flex:1 1 100%;' : '') + '">Unlock this price</span>'
      );
    }
    ccfInjectShineStyles();
    line.innerHTML = lineHTML();
    if (!ccfInsertUnderPrice(line)) return;
    try { trackEvent('unlock_line_shown', { pct: pct, hasPrice: !!prices }); } catch (e) {}

    if (prices) {
      ccfWatchVariant(function () {
        var el = document.getElementById('ccf-product-nudge');
        if (el && !el.getAttribute('data-ccf-claimed')) el.innerHTML = lineHTML();
      });
    }

    // Phase 108v: "Unlock this price" opens the store's main popup (the same
    // popup on every page); the separate unlock window is no longer used.
    function open(trigger) { ccfOpenMainPopup(trigger); }
    line.addEventListener('click', function () { open('line'); });
    line.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open('line'); }
    });
  }

  // Phase 108w/108y: on a product page the main popup opens 3 seconds after the
  // page loads, and again 3 seconds after each close, until the shopper
  // gives their details. Clicking the price line or a tier box opens it too.
  var CCF_PRODUCT_FIRST_MS = 3000;
  var CCF_PRODUCT_AGAIN_MS = 3000; // Phase 108y: every 3 s after a close
  function ccfProductDone() {
    return ccfHasDetails() || !!ccfGetClaim() || ccfHasGivenEmail();
  }
  function ccfProductLoopOn() {
    return getPageType() === 'product' && ccfPopupOn() && !ccfProductDone();
  }
  var ccfProductTimer = null;
  // Phase 108y: keep "Unlock this price" on the page — retry until the price
  // block exists, and put it back if the theme redraws that block.
  var ccfLineTimer = null;
  function ccfKeepProductLine() {
    if (ccfLineTimer || getPageType() !== 'product') return;
    ccfLineTimer = setInterval(function () {
      if (!ccfPopupOn()) return;
      if (document.getElementById('ccf-product-nudge')) return;
      injectProductNudge();
    }, 1000);
  }
  function ccfProductPopupLoop() {
    if (ccfProductTimer || !ccfProductLoopOn()) return;
    var start = Date.now();
    var shown = false;
    var lastOpen = 0;
    ccfProductTimer = setInterval(function () {
      if (ccfProductDone() || !ccfPopupOn()) { clearInterval(ccfProductTimer); ccfProductTimer = null; return; }
      var now = Date.now();
      if (document.getElementById('ccf-push-prompt')) { shown = true; lastOpen = now; return; }
      if (document.hidden) return;
      var due = shown ? (now - lastOpen >= CCF_PRODUCT_AGAIN_MS) : (now - start >= CCF_PRODUCT_FIRST_MS);
      if (!due) return;
      ccfOpenMainPopup('product_auto');
      if (document.getElementById('ccf-push-prompt')) { shown = true; lastOpen = now; }
      else { clearInterval(ccfProductTimer); ccfProductTimer = null; } // popup can't show here
    }, 500);
  }


  // Phase 109c: the seller picks when the popup shows (Popup page → "When to
  // show the popup"). Defaults match backend/utils/popupBehaviour.js.
  var CCF_MOMENT_DEFAULTS = { land: true, landDelay: 3, product: true, productDelay: 3, scroll: false, cart: true, exit: false, repeat: 'next', maxPerVisit: 3 };
  function ccfMomentsSettings() {
    var raw = (popupConfig && popupConfig.behaviour) || {};
    var out = {}, k;
    for (k in CCF_MOMENT_DEFAULTS) out[k] = CCF_MOMENT_DEFAULTS[k];
    ['land', 'product', 'scroll', 'cart', 'exit'].forEach(function (n) { if (typeof raw[n] === 'boolean') out[n] = raw[n]; });
    [['landDelay', [0, 3, 5, 10]], ['productDelay', [0, 3, 5, 10]], ['maxPerVisit', [1, 2, 3, 5]]].forEach(function (p) {
      var n = Number(raw[p[0]]);
      if (p[1].indexOf(n) !== -1) out[p[0]] = n;
    });
    if (['never', 'next', '30s'].indexOf(raw.repeat) !== -1) out.repeat = raw.repeat;
    return out;
  }
  var CCF_MOMENT_SHOWS_KEY = 'ccf_moment_shows';
  var CCF_MOMENT_CLOSED_KEY = 'ccf_moment_closed';
  var CCF_MOMENT_LANDED_KEY = 'ccf_moment_landed';
  function ccfSessNum(k) { try { return Number(sessionStorage.getItem(k)) || 0; } catch (e) { return 0; } }
  function ccfSessSet(k, v) { try { sessionStorage.setItem(k, String(v)); } catch (e) {} }
  // Phase 109h: the COD order form (ccf-cod-button.js) is open, or was opened on this page: the shopper is
  // ordering, so no automatic popup (it sits above the form and hid it). Taps on the price line or a tier box
  // still open it.
  var ccfCodFormOpened = false;
  document.addEventListener('ccf:cod-open', function () { ccfCodFormOpened = true; });
  function ccfCodFormActive() {
    return ccfCodFormOpened || !!document.querySelector('[data-ccf-cod-popup]');
  }
  // Phase 155: the app's order tracking page (backend/utils/trackingPage.js). The shopper came to look up a
  // parcel, so nothing opens by itself there; the popup's own moments start on the next page they visit.
  function ccfOnTrackingPage() {
    return !!document.getElementById('ccf-track');
  }
  // May an automatic moment open the popup right now? (per visit = per tab session)
  function ccfMomentAllowed(s) {
    if (!ccfPopupOn() || ccfProductDone()) return false;
    if (ccfOnTrackingPage()) return false;
    if (document.getElementById('ccf-push-prompt')) return false;
    if (document.querySelector('#ccf-unlock-sheet, #ccf-bday-overlay')) return false;
    if (ccfCartDrawerOpen()) return false; // never over a cart drawer: its Checkout button would be hidden
    if (ccfCodFormActive()) return false; // Phase 109h: never over the COD order form
    var shows = ccfSessNum(CCF_MOMENT_SHOWS_KEY);
    if (shows >= s.maxPerVisit) return false;
    if (shows > 0 && s.repeat === 'never') return false;
    if (shows > 0 && s.repeat === '30s' && Date.now() - ccfSessNum(CCF_MOMENT_CLOSED_KEY) < 30000) return false;
    return true;
  }
  var ccfMomentWatch = null;
  function ccfWatchMomentClose() {
    if (ccfMomentWatch) return;
    ccfMomentWatch = setInterval(function () {
      if (document.getElementById('ccf-push-prompt')) return;
      clearInterval(ccfMomentWatch); ccfMomentWatch = null;
      ccfSessSet(CCF_MOMENT_CLOSED_KEY, Date.now());
      // "After 30 seconds": back again on this page 30 s after the close.
      if (ccfMomentsSettings().repeat === '30s') ccfMomentAfter(30000, 'again');
    }, 500);
  }
  function ccfMoment(name) {
    var s = ccfMomentsSettings();
    if ((name !== 'again' && !s[name]) || !ccfMomentAllowed(s)) return false;
    ccfOpenMainPopup('moment_' + name);
    if (!document.getElementById('ccf-push-prompt')) return false;
    ccfSessSet(CCF_MOMENT_SHOWS_KEY, ccfSessNum(CCF_MOMENT_SHOWS_KEY) + 1);
    ccfWatchMomentClose();
    return true;
  }
  // A cart drawer is open (2026-12-15: the popup opened over the app's "Buy more, save more" drawer
  // after Add to cart, and its dark layer hid the drawer's Checkout button). The app's own drawer
  // (ccf-bxgy-cart.js) is in the page only while open; a theme's drawer (Dawn, Horizon, most themes)
  // counts when it is shown, big (not a cart icon) and on screen (a closed one is parked off the side).
  // Some drawers are display:contents wrappers (no size of their own) around a <dialog>, e.g.
  // the test store's Horizon: theme-drawer#cart-drawer > dialog.theme-drawer__dialog.
  var CCF_THEME_CART_DRAWERS = 'cart-drawer, cart-drawer-component dialog, #CartDrawer, #cart-drawer, .cart-drawer, [id*="CartDrawer"], [id*="cart-drawer"], ' +
    'cart-drawer dialog, [id*="CartDrawer"] dialog, [id*="cart-drawer"] dialog';
  function ccfCartDrawerOpen() {
    if (document.querySelector('[data-ccf-bxgy] .ccfbx')) return true;
    var els;
    try { els = document.querySelectorAll(CCF_THEME_CART_DRAWERS); } catch (e) { return false; }
    for (var i = 0; i < els.length; i++) {
      var cs = window.getComputedStyle(els[i]);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
      var r = els[i].getBoundingClientRect();
      if (r.width >= 200 && r.height >= 200 && r.left < window.innerWidth && r.right > 0 && r.top < window.innerHeight && r.bottom > 0) return true;
    }
    return false;
  }
  // "Taps Add to cart": wait until the add has had time to open a cart drawer, then try the moment
  // (it is refused while a drawer is open). Each call restarts the wait, so the last signal counts:
  // 3 s after the tap (themes that don't add by fetch), 1.2 s after an add request has finished.
  var CCF_CART_TAP_WAIT_MS = 3000;
  var CCF_CART_AFTER_ADD_MS = 1200;
  var ccfCartMomentTimer = null;
  function ccfCartMoment(ms) {
    if (ccfCartMomentTimer) clearTimeout(ccfCartMomentTimer);
    ccfCartMomentTimer = setTimeout(function () {
      ccfCartMomentTimer = null;
      ccfMoment('cart');
    }, ms);
  }
  // Waits ms of visible time (a hidden tab doesn't count), then tries the moment.
  function ccfMomentAfter(ms, name) {
    var elapsed = 0, last = Date.now();
    var t = setInterval(function () {
      var now = Date.now();
      if (!document.hidden) elapsed += now - last;
      last = now;
      if (elapsed < ms) return;
      clearInterval(t);
      ccfMoment(name);
    }, 250);
  }
  var ccfMomentsStarted = false;
  function ccfStartMoments() {
    if (ccfMomentsStarted || !ccfPopupOn() || ccfOnTrackingPage()) return; // Phase 155: not a landing
    ccfMomentsStarted = true;
    var s = ccfMomentsSettings();
    var isProduct = getPageType() === 'product';
    var firstPage = !ccfSessNum(CCF_MOMENT_LANDED_KEY);
    ccfSessSet(CCF_MOMENT_LANDED_KEY, 1);
    if (isProduct && s.product) ccfMomentAfter(s.productDelay * 1000, 'product');
    else if (firstPage && s.land) ccfMomentAfter(s.landDelay * 1000, 'land');
    if (s.scroll) {
      var onHalf = function () {
        var h = document.documentElement.scrollHeight - window.innerHeight;
        if (h > 200 && window.scrollY / h >= 0.5) { window.removeEventListener('scroll', onHalf); ccfMoment('scroll'); }
      };
      window.addEventListener('scroll', onHalf, { passive: true });
    }
    if (s.exit) {
      var exitDone = false;
      var leave = function () { if (exitDone) return; if (ccfMoment('exit')) exitDone = true; };
      // Computer: the mouse leaves through the top of the page.
      document.addEventListener('mouseout', function (e) {
        if (window.innerWidth > 768 && !e.relatedTarget && e.clientY <= 10) leave();
      });
      // Phone: after reading down the page, a fast scroll back up.
      var maxY = 0, marks = [];
      window.addEventListener('scroll', function () {
        if (window.innerWidth > 768) return;
        var y = window.scrollY, now = Date.now();
        if (y > maxY) maxY = y;
        marks.push([now, y]);
        while (marks.length && now - marks[0][0] > 500) marks.shift();
        if (maxY >= 600 && marks.length && marks[0][1] - y >= 300) leave();
      }, { passive: true });
    }
  }

  // Phase 108v: the main popup, asked for by the price line or a tier box.
  function ccfOpenMainPopup(trigger) {
    if (document.getElementById('ccf-push-prompt')) return;
    if (ccfHasDetails()) { ccfQuietUnlock(trigger); return; }
    ccfForceShow = true;
    try { showSoftPrompt(trigger === 'tier' ? 'tier_unlock' : 'unlock_' + trigger, null); } catch (e) {} finally { ccfForceShow = false; }
  }

  // Phase 108v: details given in the main popup = the product price unlocks
  // (the code is made and applied quietly; no second window).
  var ccfQuietBusy = false;
  function ccfQuietUnlock(trigger, extra) {
    if (ccfQuietBusy || ccfGetClaim()) return;
    // The popup's own "no % while open" rule must not hide the product offer here.
    var om = ccfOfferMode, can = false;
    ccfOfferMode = false;
    try { can = getPageType() === 'product' && ccfUnlockSettings().enabled && ccfCanUnlockWithEmail(); } finally { ccfOfferMode = om; }
    if (!can) return;
    var email = (extra && extra.email) || '';
    if (!email) { try { email = (JSON.parse(localStorage.getItem('ccf_known_email') || 'null') || {}).email || ''; } catch (e) { email = ''; } }
    if (!email) return;
    ccfQuietBusy = true;
    ccfMintUnlock('email', { email: email, phone: extra && extra.phone, whatsappPhone: extra && extra.whatsappPhone }, trigger || 'popup')
      .then(function (d) { ccfQuietBusy = false; if (d && d.code) ccfApplyUnlock(d); }, function () { ccfQuietBusy = false; });
  }

  // Once per session: 20s of visible time on the page, or half-way scroll.
  function ccfUnlockSoftTriggers(fire) {
    try {
      if (sessionStorage.getItem(CCF_UNLOCK_AUTO_KEY) || sessionStorage.getItem(CCF_UNLOCK_SKIP_KEY)) return;
    } catch (e) {}
    var done = false;
    var remaining = 20000, startedAt = 0, timer = null;
    function go(trigger) {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      if (ccfGetClaim() || document.getElementById('ccf-unlock-sheet')) return;
      if (document.querySelector('#ccf-overlay, #ccf-bday-overlay')) return;
      try { sessionStorage.setItem(CCF_UNLOCK_AUTO_KEY, '1'); } catch (e) {}
      fire(trigger);
    }
    function start() {
      if (timer || done) return;
      startedAt = Date.now();
      timer = setTimeout(function () { timer = null; go('dwell'); }, remaining);
    }
    function pause() {
      if (!timer) return;
      clearTimeout(timer); timer = null;
      remaining = Math.max(0, remaining - (Date.now() - startedAt));
    }
    function onScroll() {
      var h = document.documentElement.scrollHeight - window.innerHeight;
      if (h > 200 && window.scrollY / h >= 0.5) go('scroll');
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') pause(); else start();
    });
    window.addEventListener('scroll', onScroll, { passive: true });
    if (document.visibilityState !== 'hidden') start();
  }

  function ccfCloseUnlockSheet(skipped) {
    var s = document.getElementById('ccf-unlock-sheet');
    // Phase 103e: confetti still falling moves over the page instead of vanishing.
    var cf = document.getElementById('ccf-unlock-confetti');
    if (cf && s && cf.parentNode === s) { cf.style.zIndex = '2147483647'; document.body.appendChild(cf); }
    if (s && s.parentNode) s.parentNode.removeChild(s);
    if (skipped) { try { sessionStorage.setItem(CCF_UNLOCK_SKIP_KEY, '1'); } catch (e) {} }
  }

  // The reward-first sheet: "Your 15% is ready. Where should we send it?"
  function ccfOpenUnlockSheet(trigger, pct) {
    if (document.getElementById('ccf-unlock-sheet')) return;
    var withEmail = ccfCanUnlockWithEmail();
    var withPush = ccfCanUnlockWithPush();
    if (!withEmail && !withPush) return;
    // Phase 105b: the unlock window counts as this shopper's one popup.
    markPromptShown();
    ccfInjectPopupStyles();
    var accent = ccfWithStoreLook(popupConfig || {}).accentColor || '#4f46e5';
    var btnFg = fgOn(accent);
    var emailPct = ccfFieldPct('emailDiscount');
    var pushPct = ccfPct('pushDiscount');
    var prices = ccfUnlockPrices(pct);
    var mobile = window.innerWidth < 640;
    try { trackEvent('unlock_sheet_opened', { trigger: trigger, pct: pct }); } catch (e) {}

    var overlay = document.createElement('div');
    overlay.id = 'ccf-unlock-sheet';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Unlock your price');
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:2147483646', 'background:rgba(17,24,39,0.45)',
      'display:flex', 'justify-content:center', mobile ? 'align-items:flex-end' : 'align-items:center'
    ].join(';');

    var card = document.createElement('div');
    card.style.cssText = [
      'background:#fff', 'color:#111827', 'width:100%', 'max-width:400px', 'box-sizing:border-box',
      'padding:20px 20px 16px', 'font-family:inherit', 'position:relative',
      mobile ? 'border-radius:14px 14px 0 0' : 'border-radius:12px',
      'box-shadow:0 12px 40px rgba(0,0,0,0.2)',
      'animation:ccfNudgeSlideUp 0.35s cubic-bezier(0.34,1.56,0.64,1)'
    ].join(';');

    var inputCss = 'width:100%;padding:12px 14px;font-size:14px;border:1.5px solid #e5e7eb;' +
      'border-radius:8px;box-sizing:border-box;margin-bottom:8px;background:#fff;color:#111827;font-family:inherit';
    var primaryCss = 'width:100%;padding:13px;font-size:15px;font-weight:700;color:' + btnFg + ';' +
      'background:' + accent + ';border:none;border-radius:8px;cursor:pointer;margin-bottom:8px;font-family:inherit';
    var secondaryCss = 'width:100%;padding:12px;font-size:14px;font-weight:600;color:' + accent + ';' +
      'background:#fff;border:1.5px solid ' + accent + ';border-radius:8px;cursor:pointer;margin-bottom:8px;font-family:inherit';

    var html =
      '<button type="button" id="ccf-unlock-close" aria-label="Close" style="position:absolute;top:10px;right:12px;' +
        'background:none;border:none;font-size:22px;line-height:1;color:#9ca3af;cursor:pointer">&times;</button>' +
      '<div style="color:' + accent + ';line-height:1;margin-bottom:8px">' + ccfIcon('gift', 28) + '</div>' +
      '<div style="font-size:19px;font-weight:800;margin-bottom:' + (prices ? '4px' : '14px') + '">Your ' + pct + '% off is ready</div>' +
      (prices
        ? '<div style="font-size:14px;color:#374151;margin-bottom:14px">' +
            '<span style="text-decoration:line-through;color:#9ca3af">' + ccfEscapeHtml(prices.was) + '</span> ' +
            '<strong>' + ccfEscapeHtml(prices.now) + '</strong> on this product</div>'
        : '') +
      '<div id="ccf-unlock-body">';
    if (withEmail) {
      // Phase 108u (seller's sketch): Email with the G logo inside on the
      // right, Contact number, "This no is on WhatsApp", Unlock my discount.
      html +=
        '<div style="position:relative">' +
          '<input type="email" id="ccf-unlock-email" autocomplete="email" inputmode="email" placeholder="Email" style="' + inputCss +
            (ccfGoogleOn ? ';padding-right:46px' : '') + '"/>' +
          (ccfGoogleOn
            ? '<button type="button" id="ccf-unlock-google" data-ccf-g-inline="1" aria-label="Sign in with Google" title="Sign in with Google" ' +
                'style="position:absolute;right:6px;top:5px;width:34px;height:34px;box-sizing:border-box;display:flex;align-items:center;' +
                'justify-content:center;padding:0;margin:0;border:none;border-radius:50%;background:transparent;cursor:pointer">' +
                ccfGoogleIcon() + '</button>'
            : '') +
        '</div>' +
        '<input type="tel" id="ccf-unlock-phone" autocomplete="tel" inputmode="tel" placeholder="Contact number" style="' + inputCss + '"/>' +
        '<label style="display:flex;align-items:center;gap:8px;font-size:13px;color:#374151;margin:2px 0 12px;cursor:pointer;text-align:left">' +
          '<input type="checkbox" id="ccf-unlock-wa-same" style="width:16px;height:16px;margin:0;accent-color:' + accent + '"/>' +
          '<span>This no is on WhatsApp</span></label>' +
        '<div id="ccf-unlock-hint" style="display:none;font-size:12px;color:#dc2626;margin:-4px 0 8px">Enter a valid email address.</div>' +
        '<button type="button" id="ccf-unlock-email-btn" style="' + primaryCss + '">Unlock my discount</button>';
    } else if (withPush) {
      // No email unlock: deal alerts are the only way in.
      html +=
        '<button type="button" id="ccf-unlock-push-btn" style="' + primaryCss + '">' +
          'Get ' + pushPct + '% off with deal alerts</button>';
    }
    html += '</div>';
    card.innerHTML = html;
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    function onKey(e) { if (e.key === 'Escape') { document.removeEventListener('keydown', onKey); ccfCloseUnlockSheet(true); } }
    document.addEventListener('keydown', onKey);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) ccfCloseUnlockSheet(true); });
    document.getElementById('ccf-unlock-close').addEventListener('click', function () { ccfCloseUnlockSheet(true); });

    var emailBtn = document.getElementById('ccf-unlock-email-btn');
    var pushBtn = document.getElementById('ccf-unlock-push-btn');
    var gBtn = document.getElementById('ccf-unlock-google');
    if (gBtn) {
      gBtn.addEventListener('click', function () {
        ccfGoogleSignIn(gBtn, document.getElementById('ccf-unlock-email'),
          { hintId: 'ccf-unlock-hint', orId: 'ccf-unlock-google-or', focusId: 'ccf-unlock-phone' });
      });
      // Phase 108u: the first tap on the email field opens Google sign-in once.
      var uEm = document.getElementById('ccf-unlock-email');
      var uTried = false;
      if (uEm) uEm.addEventListener('click', function () {
        if (uTried || uEm.readOnly) return;
        uTried = true;
        gBtn.click();
      });
    }
    var waSame = document.getElementById('ccf-unlock-wa-same');
    var waInput = document.getElementById('ccf-unlock-wa');
    if (waSame && waInput) {
      waSame.addEventListener('change', function () {
        waInput.style.display = waSame.checked ? 'none' : '';
      });
    }
    // Phase 103c: while waiting the button keeps its label and just dims
    // (no spinner, no "Unlocking..." text).
    function busy(on) {
      [emailBtn, pushBtn].forEach(function (b) {
        if (!b) return;
        b.disabled = on;
        b.style.opacity = on ? '0.6' : '';
        b.style.cursor = on ? 'default' : 'pointer';
        if (on) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy');
      });
    }
    function failed(btn, label) {
      busy(false);
      if (btn) btn.textContent = label;
      var hint = document.getElementById('ccf-unlock-hint');
      if (hint && btn === emailBtn) { hint.textContent = 'Something went wrong. Please try again.'; hint.style.display = ''; }
    }

    if (emailBtn) {
      var emailLabel = emailBtn.textContent;
      emailBtn.addEventListener('click', function () {
        var input = document.getElementById('ccf-unlock-email');
        var raw = input ? input.value.trim() : '';
        var at = raw.indexOf('@');
        var ok = at > 0 && raw.lastIndexOf('.') > at + 1;
        var hint = document.getElementById('ccf-unlock-hint');
        if (!ok) {
          if (input) { input.style.borderColor = '#dc2626'; input.focus(); }
          if (hint) { hint.textContent = 'Enter a valid email address.'; hint.style.display = ''; }
          return;
        }
        if (input) input.style.borderColor = '#e5e7eb';
        var phoneInput = document.getElementById('ccf-unlock-phone');
        var phone = ccfCleanPhone(phoneInput ? phoneInput.value : '');
        if (!phone) {
          if (phoneInput) { phoneInput.style.borderColor = '#dc2626'; phoneInput.focus(); }
          if (hint) { hint.textContent = 'Enter a valid contact number.'; hint.style.display = ''; }
          return;
        }
        if (phoneInput) phoneInput.style.borderColor = '#e5e7eb';
        var wa = null;
        if (waSame && waSame.checked) wa = phone;
        else if (waInput && waInput.value.trim()) {
          wa = ccfCleanPhone(waInput.value);
          if (!wa) {
            waInput.style.borderColor = '#dc2626'; waInput.focus();
            if (hint) { hint.textContent = 'Enter a valid WhatsApp number.'; hint.style.display = ''; }
            return;
          }
        }
        if (waInput) waInput.style.borderColor = '#e5e7eb';
        if (hint) hint.style.display = 'none';
        busy(true);
        ccfMintUnlock('email', { email: raw, phone: phone, whatsappPhone: wa }, trigger).then(function (d) {
          if (d && d.code) {
            try { localStorage.setItem('ccf_known_email', JSON.stringify({ email: raw, ts: Date.now() })); } catch (e) {}
            ccfUnlockDone(card, d, accent);
          } else failed(emailBtn, emailLabel);
        }, function () { failed(emailBtn, emailLabel); });
      });
    }
    if (pushBtn) {
      var pushLabel = pushBtn.textContent;
      pushBtn.addEventListener('click', function () {
        busy(true);
        window.CCFPush.subscribe().then(function () {
          try { localStorage.setItem(SUBSCRIBED_KEY, '1'); } catch (e) {}
          return ccfMintUnlock('push', {}, trigger);
        }).then(function (d) {
          if (d && d.code) ccfUnlockDone(card, d, accent);
          else failed(pushBtn, pushLabel);
        }, function () {
          // Denied or unsupported: offer email if we can, otherwise close.
          busy(false);
          if (pushBtn.parentNode) pushBtn.parentNode.removeChild(pushBtn);
          if (!emailBtn) ccfCloseUnlockSheet(true);
        });
      });
    }
  }

  // Phase 103 — digits with an optional leading +, 10 to 15 digits; '' when not a phone.
  function ccfCleanPhone(raw) {
    var v = String(raw || '').trim().replace(/[\s().-]/g, '');
    return /^\+?\d{10,15}$/.test(v) ? v : '';
  }

  // POSTs to the App Proxy; resolves with { code, percentage, expiryDays } or { code: null }.
  function ccfMintUnlock(action, extra, trigger) {
    return fetch('/cart.js').then(function (r) { return r.json(); }, function () { return {}; })
      .then(function (cart) {
        var body = {
          action: action,
          email: extra.email || null,
          // Phase 103: contact + WhatsApp numbers from the sheet (backend checks them).
          phone: extra.phone || null,
          whatsappPhone: extra.whatsappPhone || null,
          whatsappConsent: !!extra.whatsappPhone,
          source: 'unlock',
          name: ccfGoogleName || null,
          sessionId: getSessionId(),
          cartToken: cart && cart.token ? String(cart.token).split('?')[0].trim() : null
        };
        return fetch('/apps/cartncodform/generate-discount?shop=' + encodeURIComponent(SHOP_DOMAIN), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
      })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        try { trackEvent(d && d.code ? 'unlock_claimed' : 'unlock_failed', { action: action, trigger: trigger }); } catch (e) {}
        return d;
      });
  }

  // Phase 103d/103e — confetti when the price is unlocked: a shower from the
  // top of the whole product page plus two bursts from the popup's left and
  // right edges. Ribbons in the popup accent plus gold, green and soft grey,
  // a size that reads on a phone, about 5s with a 1s fade. While the popup is
  // open it is drawn behind the card (message stays clear); when the popup
  // closes it moves over the page and keeps falling. Skipped for reduced motion.
  var CCF_CONFETTI_LIFE = 5000;
  var CCF_CONFETTI_FADE = 1000;
  function ccfUnlockConfetti(card, accent) {
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
      var W = window.innerWidth, H = window.innerHeight;
      var box = card && card.getBoundingClientRect ? card.getBoundingClientRect() : null;
      if (!box || !box.width) box = { left: W * 0.3, right: W * 0.7, top: H * 0.3, bottom: H * 0.7, width: W * 0.4 };
      var cv = document.createElement('canvas');
      cv.id = 'ccf-unlock-confetti';
      cv.setAttribute('aria-hidden', 'true');
      var host = card && card.parentNode && card.parentNode.id === 'ccf-unlock-sheet' ? card.parentNode : null;
      cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:' +
        (host ? '0' : '2147483647');
      if (host) {
        if (!card.style.position) card.style.position = 'relative';
        card.style.zIndex = '1';
        host.insertBefore(cv, card);
      } else {
        document.body.appendChild(cv);
      }
      var ctx = cv.getContext && cv.getContext('2d');
      if (!ctx || !window.requestAnimationFrame) {
        setTimeout(function () { if (cv.parentNode) cv.parentNode.removeChild(cv); }, CCF_CONFETTI_LIFE);
        return true;
      }
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = W * dpr; cv.height = H * dpr;
      ctx.scale(dpr, dpr);
      var colors = [accent || '#4f46e5', accent || '#4f46e5', '#F5C451', '#F5C451', '#22C55E', '#E5E7EB', '#111827'];
      var small = W < 640;
      var parts = [];
      function add(x, y, vx, vy, delay) {
        parts.push({
          x: x, y: y, vx: vx, vy: vy, delay: delay || 0,
          w: 7 + Math.random() * 5, h: 13 + Math.random() * 8,
          a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.18,
          flip: Math.random() * Math.PI, vf: 0.07 + Math.random() * 0.08,
          sway: 0.6 + Math.random() * 0.8,
          c: colors[Math.floor(Math.random() * colors.length)]
        });
      }
      // Shower from the top of the page, across its full width, in waves.
      var top = small ? 70 : 130;
      for (var j = 0; j < top; j++) {
        add(Math.random() * W, -20 - Math.random() * 60,
          (Math.random() - 0.5) * 1.4, 1.2 + Math.random() * 1.8, Math.random() * 2200);
      }
      // Bursts from the popup's left and right edges.
      var side = small ? 22 : 34;
      var midY = box.top + Math.min(box.bottom - box.top, 400) * 0.35;
      for (var i = 0; i < side; i++) {
        add(box.left + 8, midY + Math.random() * 30, -(2.5 + Math.random() * 5), -(6 + Math.random() * 6), Math.random() * 250);
        add(box.right - 8, midY + Math.random() * 30, 2.5 + Math.random() * 5, -(6 + Math.random() * 6), Math.random() * 250);
      }
      var start = null;
      function frame(ts) {
        if (start === null) start = ts;
        var t = ts - start;
        ctx.clearRect(0, 0, W, H);
        ctx.globalAlpha = t > CCF_CONFETTI_LIFE - CCF_CONFETTI_FADE
          ? Math.max(0, (CCF_CONFETTI_LIFE - t) / CCF_CONFETTI_FADE) : 1;
        for (var k = 0; k < parts.length; k++) {
          var p = parts[k];
          if (t < p.delay) continue;
          p.vy = Math.min(p.vy + 0.12, 3.2);
          p.vx *= 0.985;
          p.x += p.vx + Math.sin(p.flip) * p.sway;
          p.y += p.vy;
          p.a += p.va;
          p.flip += p.vf;
          if (p.y > H + 30) continue;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.a);
          ctx.scale(1, Math.cos(p.flip));
          ctx.fillStyle = p.c;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
        if (t < CCF_CONFETTI_LIFE && cv.isConnected !== false) window.requestAnimationFrame(frame);
        else if (cv.parentNode) cv.parentNode.removeChild(cv);
      }
      window.requestAnimationFrame(frame);
      return true;
    } catch (e) { return false; }
  }

  // Phase 108v: save the code, apply it at checkout, swap the line for "Your price".
  function ccfApplyUnlock(d) {
    ccfSaveClaim(d);
    try {
      sessionStorage.setItem('ccf_disc_redirected', '1');
      sessionStorage.setItem('ccf_active_discount', d.code);
      sessionStorage.setItem('ccf_active_pct', String(d.percentage));
    } catch (e) {}
    ccfAutoApply(d.code);
    var line = document.getElementById('ccf-product-nudge');
    if (line && line.parentNode) line.parentNode.removeChild(line);
    var claim = ccfGetClaim();
    if (claim) ccfShowClaimedNudge(claim);
  }
  function ccfUnlockDone(card, d, accent) {
    ccfSaveClaim(d);
    try {
      sessionStorage.setItem('ccf_disc_redirected', '1');
      sessionStorage.setItem('ccf_active_discount', d.code);
      sessionStorage.setItem('ccf_active_pct', String(d.percentage));
    } catch (e) {}
    var prices = ccfUnlockPrices(d.percentage);
    ccfAutoApply(d.code);
    card.innerHTML =
      '<div style="text-align:center">' +
      '<div style="color:#16a34a;line-height:1;margin-bottom:8px;display:flex;justify-content:center">' + ccfIcon('gift', 32) + '</div>' +
      '<div style="font-size:18px;font-weight:800;margin-bottom:4px">' +
        (prices ? 'Your price: ' + ccfEscapeHtml(prices.now) : (d.percentage ? d.percentage + '% off unlocked!' : 'Discount unlocked!')) +
      '</div>' +
      '<div style="font-size:14px;color:#166534;margin:8px 0 16px">&#10003; Applied automatically. ' +
        'No code needed, you will see it at checkout.</div>' +
      '<button type="button" id="ccf-unlock-continue" style="display:block;width:100%;padding:13px;background:#16a34a;color:#fff;' +
        'border:0;border-radius:8px;font-weight:700;font-size:15px;cursor:pointer">Continue shopping</button>' +
      '</div>';
    var cont = document.getElementById('ccf-unlock-continue');
    if (cont) cont.addEventListener('click', function () { ccfCloseUnlockSheet(false); });
    ccfUnlockConfetti(card, accent);
    // Swap the line for the "Your price" box.
    var line = document.getElementById('ccf-product-nudge');
    if (line && line.parentNode) line.parentNode.removeChild(line);
    var claim = ccfGetClaim();
    if (claim) ccfShowClaimedNudge(claim);
  }

  // ============================================
  // Phase 100 — FIRST-TOUCH AD SOURCE
  // ============================================
  // First landing source (utm_*, fbclid, gclid) kept for 30 days. Only the
  // kind of click id is kept, never its value. Sent with every event batch;
  // the backend stores it once per profile.
  var CCF_FIRST_TOUCH_KEY = 'ccf_first_touch';
  function ccfCaptureFirstTouch() {
    try {
      var existing = JSON.parse(localStorage.getItem(CCF_FIRST_TOUCH_KEY) || 'null');
      if (existing && Date.now() - Number(existing.ts) < 30 * 24 * 60 * 60 * 1000) return;
      var q = new URLSearchParams(window.location.search);
      var clickType = q.get('fbclid') ? 'fbclid' : (q.get('gclid') ? 'gclid' : null);
      var ft = {
        source: (q.get('utm_source') || '').slice(0, 60),
        medium: (q.get('utm_medium') || '').slice(0, 40),
        campaign: (q.get('utm_campaign') || '').slice(0, 100),
        clickType: clickType,
        landingType: getPageType() || 'other',
        ts: Date.now()
      };
      if (!ft.source && !ft.medium && !ft.campaign && !clickType) return;
      localStorage.setItem(CCF_FIRST_TOUCH_KEY, JSON.stringify(ft));
    } catch (e) {}
  }
  function ccfFirstTouch() {
    try {
      var ft = JSON.parse(localStorage.getItem(CCF_FIRST_TOUCH_KEY) || 'null');
      if (ft && Date.now() - Number(ft.ts) < 30 * 24 * 60 * 60 * 1000) return ft;
    } catch (e) {}
    return undefined;
  }

  // Wire the four intent triggers. First one to fire wins (session guard).
  var ccfExitIntentBound = false;
  // Phase 108r: the tier box asks for the popup ("Unlock prices").
  document.addEventListener('ccf:open-offer', function () { ccfOpenMainPopup('tier'); });
  function initIntentTriggers() {
    if (!ccfPopupOn()) return;
    var _canCapOnly = canCaptureOnly();
    if (!canPrompt() && !_canCapOnly) return;

    // Do not show the popup on product pages — home/collection/etc only.
    // Computed here (not the `var pageType = getPageType()` further down)
    // so this actually gates the PAGE_LOAD trigger below too, not just the
    // return-visit/dwell triggers that come after it.
    var pageType = getPageType();
    // Phase 108w: product pages have their own timing (ccfProductPopupLoop).
    if (pageType === 'product' && ccfProductLoopOn()) return;

    // PAGE_LOAD trigger — fires on ANY [remaining, non-product] page after
    // DWELL_MS (1.5s) if the customer has no existing push subscription.
    // When it's in play we don't wire the other (page-restricted) intent
    // triggers.
    var hasToken = false;
    try {
      hasToken = !!localStorage.getItem(PAGE_LOAD_TOKEN_KEY);
    } catch (e) {}

    if (!hasToken && (canPrompt() || _canCapOnly)) {
      setTimeout(function () {
        if (canPrompt() || canCaptureOnly()) {
          showSoftPrompt('page_load', null);
        }
      }, DWELL_MS);
      return; // Don't set up other triggers if we show on load
    }

    // pageType is already computed above (and is guaranteed not 'product'
    // here, since we returned early if it was) — meta/pid below is now
    // effectively always null; the return-visit and dwell triggers that
    // reference it are unreachable dead code as a direct consequence of
    // this change, kept as-is in case product pages are ever re-enabled.
    var meta = pageType === 'product' ? getProductMeta() : null;
    var pid = meta && meta.productId ? String(meta.productId) : null;

    // Trigger 2 — RETURN VISIT: this productId seen in a previous session.
    if (pageType === 'product' && pid) {
      var viewed = [];
      try { viewed = JSON.parse(localStorage.getItem(VIEWED_KEY) || '[]'); } catch (e) { viewed = []; }
      if (!Array.isArray(viewed)) viewed = [];
      if (viewed.indexOf(pid) !== -1) {
        showSoftPrompt('return_visit', pid);
      } else {
        viewed.push(pid);
        if (viewed.length > 200) viewed = viewed.slice(-200);
        try { localStorage.setItem(VIEWED_KEY, JSON.stringify(viewed)); } catch (e) {}
      }
    }

    // Trigger 1 — DWELL: continuous dwell on a product page (pauses when hidden).
    if (pageType === 'product') {
      var dwellRemaining = DWELL_MS;
      var dwellStartedAt = 0;
      var dwellTimer = null;
      function startDwell() {
        if (dwellTimer || dwellRemaining <= 0) return;
        dwellStartedAt = Date.now();
        dwellTimer = setTimeout(function () {
          dwellTimer = null;
          dwellRemaining = 0;
          showSoftPrompt('dwell', pid);
        }, dwellRemaining);
      }
      function pauseDwell() {
        if (!dwellTimer) return;
        clearTimeout(dwellTimer);
        dwellTimer = null;
        dwellRemaining -= (Date.now() - dwellStartedAt);
        if (dwellRemaining < 0) dwellRemaining = 0;
      }
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') pauseDwell();
        else startDwell();
      });
      if (document.visibilityState === 'visible') startDwell();
    }

    // Trigger 4 — EXIT INTENT: desktop only, mouse toward the browser chrome.
    if (window.innerWidth > 768 && !ccfExitIntentBound) {
      ccfExitIntentBound = true;
      var onExitMove = function (e) {
        if (e.clientY < 20) {
          document.removeEventListener('mousemove', onExitMove);
          showSoftPrompt('exit_intent', null);
        }
      };
      document.addEventListener('mousemove', onExitMove);
    }
    // Trigger 3 — ADD TO CART: fired from the cart-add hooks (see trackCart /
    // the /cart/add.js fetch interceptor), which call showSoftPrompt('add_to_cart').
  }

  // ============================================
  // SERVICE WORKER via APP PROXY
  // ============================================

  // Two parts of the page can sign up at the same moment; together they would undo each other's worker or
  // subscription, so the second one waits for the first one's answer.
  var ccfBusyWorker = null;
  var ccfBusyToken = null;
  function registerSW() {
    if (!ccfBusyWorker) {
      var done = function () { ccfBusyWorker = null; };
      ccfBusyWorker = ccfRegisterWorker();
      ccfBusyWorker.then(done, done);
    }
    return ccfBusyWorker;
  }
  function getToken(swReg) {
    if (!ccfBusyToken) {
      var done = function () { ccfBusyToken = null; };
      ccfBusyToken = ccfSubscribe(swReg);
      ccfBusyToken.then(done, done);
    }
    return ccfBusyToken;
  }

  function ccfRegisterWorker() {
    return new Promise(function(resolve, reject) {
      if (!('serviceWorker' in navigator)) {
        return reject(new Error('SW not supported'));
      }

      var swUrl = window.location.origin + '/apps/cartncodform/sw.js';

      // Unregister any stale SWs (blob URLs, wrong scope) before registering
      navigator.serviceWorker.getRegistrations().then(function(regs) {
        var unregisterPromises = regs.map(function(reg) {
          var swScope = window.location.origin + '/apps/cartncodform/';
          var sw = reg.active || reg.waiting || reg.installing;
          var isCorrect = reg.scope === swScope &&
            !!sw &&
            sw.scriptURL.indexOf('/apps/cartncodform/sw.js') !== -1;
          if (!isCorrect) {
            return reg.unregister();
          }
          return Promise.resolve(false);
        });

        return Promise.all(unregisterPromises);
      }).then(function() {
        // Check if correct SW already active
        return navigator.serviceWorker.getRegistrations();
      }).then(function(regs) {
        for (var i = 0; i < regs.length; i++) {
          var reg = regs[i];
          var existingSw = reg.active || reg.waiting || reg.installing;
          if (
            existingSw &&
            existingSw.scriptURL.indexOf('/apps/cartncodform/sw.js') !== -1 &&
            reg.scope === window.location.origin + '/apps/cartncodform/'
          ) {
            resolve(reg);
            return;
          }
        }

        // Register fresh
        navigator.serviceWorker.register(swUrl, {
          scope: '/apps/cartncodform/',
          updateViaCache: 'none'
        }).then(function(reg) {
          if (reg.active) {
            resolve(reg);
            return;
          }

          var sw = reg.installing || reg.waiting;
          if (!sw) {
            resolve(reg); // getToken waits for the worker
            return;
          }

          // Force skip waiting if stuck
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }

          if (sw.state === 'activated') {
            resolve(reg);
            return;
          }

          // Watch the registration's own installing/waiting worker directly —
          // never navigator.serviceWorker.ready, which only resolves for the
          // CURRENT page's controller and never fires for a page outside this
          // SW's scope (e.g. any normal storefront page, since our scope is
          // the /apps/cartncodform/ proxy path, not the page itself).
          var done = false;
          var timeout = setTimeout(function () {
            if (done) return;
            done = true;
            resolve(reg); // resolve, not reject — getToken waits for the worker
          }, 10000);

          sw.addEventListener('statechange', function () {
            if (done) return;
            if (sw.state === 'activated' || sw.state === 'redundant') {
              done = true;
              clearTimeout(timeout);
              resolve(reg);
            }
          });
        }).catch(function(err) {
          console.error('[CCF] SW registration failed:', err.message);
          reject(err);
        });
      }).catch(function(err) {
        console.error('[CCF] SW setup error:', err.message);
        reject(err);
      });
    });
  }

  // ============================================
  // PUSH SUBSCRIPTION (phase 170: our own keys, no Google library or key)
  // ============================================
  // The browser's subscription travels as one string, the same way backend/utils/webPush.js reads it.

  var PUSH_KEY_CACHE = 'ccf_push_key'; // sessionStorage

  function ccfPushKey() {
    var saved = null;
    try { saved = sessionStorage.getItem(PUSH_KEY_CACHE); } catch (e) {}
    if (saved) return Promise.resolve(saved);
    return fetch(window.location.origin + '/apps/cartncodform/push-key')
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.key) throw new Error('No push key');
        try { sessionStorage.setItem(PUSH_KEY_CACHE, d.key); } catch (e) {}
        return d.key;
      });
  }

  function ccfBase64Url(buffer) {
    var bytes = new Uint8Array(buffer);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function ccfKeyBytes(key) {
    var bin = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((key.length + 3) % 4));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  // Browsers only subscribe a worker that is already running.
  function ccfWorkerActive(reg) {
    if (reg.active) return Promise.resolve();
    return new Promise(function (resolve) {
      var tries = 0;
      var timer = setInterval(function () {
        tries += 1;
        if (reg.active || tries > 100) { clearInterval(timer); resolve(); }
      }, 100);
    });
  }

  function ccfSubscribe(swReg) {
    var pushKey;
    return Promise.all([ccfPushKey(), ccfWorkerActive(swReg)]).then(function (r) {
      pushKey = r[0];
      return swReg.pushManager.getSubscription();
    }).then(function (sub) {
      var usedKey = sub && sub.options && sub.options.applicationServerKey;
      if (usedKey && ccfBase64Url(usedKey) === pushKey) return sub;
      // New here, or signed up under the old Google key: fetch the newest worker, then sign up with ours.
      try { Promise.resolve(swReg.update()).catch(function () {}); } catch (e) {}
      return Promise.resolve(sub ? sub.unsubscribe().catch(function () {}) : null).then(function () {
        return swReg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: ccfKeyBytes(pushKey) });
      });
    }).then(function (sub) {
      var parts = JSON.stringify([sub.endpoint, ccfBase64Url(sub.getKey('p256dh')), ccfBase64Url(sub.getKey('auth'))]);
      return 'wp1.' + btoa(parts).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }).catch(function (err) {
      console.error('[ccf] push sign-up failed:', err && err.name, err && err.message);
      // A code marks it as ours, so the alert boxes say "Could not save. Try again." and not these words.
      throw Object.assign(new Error('push sign-up failed'), { code: 'push/sign-up' });
    });
  }

  function saveToken(token) {
    var oldToken = localStorage.getItem(TOKEN_KEY);
    var isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    var deviceType = isMobile ? 'mobile' : 'desktop';

    var customerId = (window.Shopify && window.Shopify.customerId)
      ? String(window.Shopify.customerId)
      : null;

    // Fetch Shopify cart token to link this subscription to the cart.
    // Falls back to no cartToken rather than blocking the subscribe POST
    // if /cart.js is unavailable.
    return fetch('/cart.js')
      .then(function(r) { return r.json(); })
      .catch(function(err) {
        console.warn('[ccf] cart fetch failed, subscribing without cartToken');
        return { token: '' };
      })
      .then(function(cart) {
        // Normalize: strip ?key=... suffix so it matches the webhook token.
        var rawCartToken = cart.token || null;
        var cartToken = rawCartToken ? rawCartToken.split('?')[0].trim() || null : null;

        return fetch(window.location.origin + '/apps/cartncodform/subscribe-customer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shopDomain: SHOP_DOMAIN,
            token: token,
            oldToken: oldToken,
            page: window.location.pathname,
            deviceType: deviceType,
            cartToken: cartToken,
            customerId: customerId,
            ccfSessionId: getSessionId()
          })
        });
      })
      .then(function(r) {
        return r.json();
      })
      .then(function(data) {
        if (data.success) {
          localStorage.setItem(TOKEN_KEY, token);
          localStorage.setItem(SUBSCRIBED_KEY, '1');
          // Latch so the PAGE_LOAD trigger never re-prompts this browser.
          try { localStorage.setItem(PAGE_LOAD_TOKEN_KEY, '1'); } catch (e) {}
        } else {
          // Backend rejected the token — clear latch so next visit
          // triggers a fresh getToken() instead of re-saving this one.
          localStorage.removeItem(SUBSCRIBED_KEY);
          console.warn('[CCF] Token save failed — will retry on next visit');
        }

        // Discount is handled by the Allow button click handler
        // which correctly detects email/phone action type.

        // discount-feature: saveToken() also runs when permission was
        // ALREADY 'granted' (checkAndInit's returning-customer path), where
        // showSoftPrompt/finishDiscount never ran on this page load. Show
        // the main popup (email/phone fields) for discount capture there —
        // canPromptForDiscount() guards against showing it twice.
        // getPageType() (not a bare `pageType` var — saveToken() has no such
        // variable in scope; that'd throw a ReferenceError and silently kill
        // this whole discount-capture branch via the outer .catch below).
        var alreadyRedirected = false;
        try { alreadyRedirected = !!sessionStorage.getItem('ccf_disc_redirected') || !!ccfGetClaim(); } catch(e) {}

        if (ccfDiscountEnabled() && canPromptForDiscount() && getPageType() !== 'product' &&
            !alreadyRedirected && !promptAlreadyShown()) {
          setTimeout(function() {
            showSoftPrompt('page_load', null);
          }, 1500);
        }

        console.log('[ccf] subscribe POST success');
        return { success: true };
      })
      .catch(function(err) {
        console.error('[ccf] subscribe POST failed', err);
        throw err;
      });
  }

  // ============================================
  // CHECK TOKEN + INIT
  // ============================================

  function checkAndInit() {
    if (!('Notification' in window)) {
      return;
    }


    if (Notification.permission === 'denied') return;
    if (sessionStorage.getItem('ccf_denied_session')) return;

    if (Notification.permission === 'granted') {
      // Always re-read the current push token to detect a change.
      registerSW().then(function(reg) {
        return getToken(reg);
      }).then(function(currentToken) {
        var storedToken = localStorage.getItem(TOKEN_KEY);
        if (currentToken !== storedToken) {
          // Update localStorage IMMEDIATELY so any concurrent
          // saveToken() calls (from trackCart) use the new token,
          // not the stale one. This prevents two rows being created.
          localStorage.setItem(TOKEN_KEY, currentToken);
          localStorage.removeItem(SUBSCRIBED_KEY);
        }
        return saveToken(currentToken);
      }).then(function() {
        // discount-feature: saveToken()'s own success handler (above) is
        // what schedules the discount-capture showSoftPrompt() call for
        // this already-granted path — nothing extra needed here.
      }).catch(function(err) {
        console.error('[CCF] Token verify failed:', err.message);
        // If getToken fails entirely, fall back to saving the stored token.
        var fallback = localStorage.getItem(TOKEN_KEY);
        if (fallback) {
          saveToken(fallback);
        }
      });
      return;
    }

    // Permission is 'default' — nothing to do here. The soft prompt is shown
    // by intent triggers (initIntentTriggers), not on a timer.
  }

  // ============================================
  // CART TRACKING
  // ============================================

  function trackCart() {
    document.addEventListener('click', function(e) {
      var btn = e.target.closest('[name="add"], .product-form__submit, [data-testid="add-to-cart"]');
      if (!btn) return;
      var form = btn.closest('form[action*="/cart"]');
      if (!form) return;


      var token = localStorage.getItem(TOKEN_KEY);
      if (token) {
        fetch(BACKEND_URL + '/api/push/cart-activity', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shopDomain: SHOP_DOMAIN,
            token: token,
            event: 'add_to_cart',
            url: window.location.href
          })
        }).catch(function(e) {
        });
      }

      // Token/cartToken refresh now happens post-request in the
      // window.fetch monkey-patch (initTracking), after the cart
      // token has actually rotated — see fetchPromise.then() there.

      // Phase 109c: "Taps Add to cart" moment (any page, seller's choice), after the wait.
      try { ccfCartMoment(CCF_CART_TAP_WAIT_MS); } catch (e) {}
    });
  }

  // ============================================================
  // EVENT TRACKING
  // ============================================================
  var CCF_SESSION_KEY = 'ccf_analytics_session_' + SHOP_DOMAIN;
  var eventQueue = [];
  var flushTimer = null;

  // Generate a stable analytics session UUID — persists in
  // localStorage across page loads and cart token rotations.
  function generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      var r = Math.random() * 16 | 0;
      var v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  function getSessionId() {
    var existing = localStorage.getItem(CCF_SESSION_KEY);
    if (existing) return existing;
    var newId = generateUUID();
    localStorage.setItem(CCF_SESSION_KEY, newId);
    return newId;
  }

  function setSessionId(id) {
    // No-op — sessionId is now managed by getSessionId() via localStorage.
    // Kept for compatibility with existing calls.
  }

  function getPageType() {
    try {
      return (window.ShopifyAnalytics &&
              window.ShopifyAnalytics.meta &&
              window.ShopifyAnalytics.meta.page &&
              window.ShopifyAnalytics.meta.page.pageType) || null;
    } catch(e) { return null; }
  }

  function getProductMeta() {
    try {
      var p = window.ShopifyAnalytics &&
              window.ShopifyAnalytics.meta &&
              window.ShopifyAnalytics.meta.product;
      if (!p) return null;

      var imageUrl = null;
      try {
        var ogImage = document.querySelector('meta[property="og:image"]');
        if (ogImage) imageUrl = ogImage.getAttribute('content');
      } catch(e) {}

      // The product title is rendered server-side (Liquid) onto
      // #ccf-embed-root's data-product-title attribute (see the .liquid
      // block) — prefer
      // it over window.ShopifyAnalytics (theme-dependent, can lag or be
      // absent), then fall back to a cleaned-up document.title.
      var liquidTitle = null;
      try {
        var embedRoot = document.getElementById('ccf-embed-root');
        liquidTitle = embedRoot ? embedRoot.getAttribute('data-product-title') : null;
      } catch(e) {}

      var cleanedDocTitle = document.title
        .replace(' – ' + SHOP_DOMAIN.split('.')[0], '')
        .trim();

      var productTitle = liquidTitle || p.title || cleanedDocTitle;

      return {
        productId: p.id ? String(p.id) : null,
        productTitle: productTitle,
        productPrice: p.price || null,
        title: p.title || null,
        vendor: p.vendor || null,
        type: p.type || null,
        price: p.price || null,
        variantId: (p.variants && p.variants[0] && p.variants[0].id) || null,
        imageUrl: imageUrl
      };
    } catch(e) { return null; }
  }

  function getCollectionMeta() {
    try {
      var c = window.ShopifyAnalytics &&
              window.ShopifyAnalytics.meta &&
              window.ShopifyAnalytics.meta.collection;
      if (!c) return null;
      return { collectionId: c.id || null, handle: c.handle || null };
    } catch(e) { return null; }
  }

  function trackEvent(type, meta) {
    var token = localStorage.getItem(TOKEN_KEY);
    var customerId = (window.Shopify && window.Shopify.customerId)
      ? String(window.Shopify.customerId) : null;
    var sessionId = getSessionId();

    eventQueue.push({
      type: type,
      path: window.location.pathname,
      pageType: getPageType(),
      meta: meta || null,
      ts: new Date().toISOString()
    });

    // Flush after 2s idle (debounce) or immediately for exit events.
    if (flushTimer) clearTimeout(flushTimer);
    if (type === 'page_exit') {
      flushEvents(token, customerId, sessionId);
    } else {
      flushTimer = setTimeout(function() {
        flushEvents(token, customerId, sessionId);
      }, 2000);
    }
  }

  // Phase AR6: visit tracking follows the shopper's answer on the store's privacy banner (Shopify Customer
  // Privacy API). No API on the page = no banner for this store or region, so tracking is allowed.
  function ccfTrackingAllowed() {
    try {
      var cp = window.Shopify && window.Shopify.customerPrivacy;
      if (cp && typeof cp.analyticsProcessingAllowed === 'function') return !!cp.analyticsProcessingAllowed();
    } catch (e) {}
    return true;
  }

  function flushEvents(token, customerId, sessionId) {
    if (eventQueue.length === 0) return;
    if (!ccfTrackingAllowed()) { eventQueue.splice(0); return; }
    var batch = eventQueue.splice(0);
    var payload = JSON.stringify({
      shopDomain: SHOP_DOMAIN,
      sessionId:  sessionId  || null,
      customerId: customerId || null,
      token:      token      || null,
      events:     batch,
      // Phase 1 attribution — tags this whole batch with the notification
      // job (if any) this session is currently attributed to, per
      // getAttributionJob() above. undefined is dropped by JSON.stringify,
      // so the key is simply absent when there's no active attribution.
      ccf_job:    getAttributionJob() || undefined,
      // Phase 100 — first ad / landing source (undefined = key absent).
      firstTouch: ccfFirstTouch()
    });

    // Use sendBeacon for exit events (survives page unload).
    // Use fetch for normal events.
    if (navigator.sendBeacon) {
      navigator.sendBeacon(BACKEND_URL + '/api/events', payload);
    } else {
      fetch(BACKEND_URL + '/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload
      }).catch(function() {});
    }
  }

  function initTracking() {
    var pageType = getPageType();

    // Phase AR6: ask Shopify for the Customer Privacy API so ccfTrackingAllowed() can read the shopper's choice.
    try {
      if (window.Shopify && typeof window.Shopify.loadFeatures === 'function') {
        window.Shopify.loadFeatures([{ name: 'consent-tracking-api', version: '0.1' }], function() {});
      }
    } catch (e) {}

    // PUSH CLICK ATTRIBUTION
    // If this page load came from a CartnCodForm automated push, the URL
    // carries ?ccf_job=<jobId>. Record the click server-side and stamp the
    // job id onto the Shopify cart so it re-emerges in orders/create.
    (function handlePushClickAttribution() {
      try {
        var ccfJob = new URLSearchParams(window.location.search).get('ccf_job');
        if (!ccfJob) return;

        var dedupeKey = 'ccf_click_recorded_' + ccfJob;
        try {
          if (sessionStorage.getItem(dedupeKey)) return;
          sessionStorage.setItem(dedupeKey, '1');
        } catch (e) {}

        var token = null;
        try { token = localStorage.getItem(TOKEN_KEY); } catch (e) {}
        var customerId = (window.Shopify && window.Shopify.customerId)
          ? String(window.Shopify.customerId) : null;

        fetch('/cart.js').then(function(r) { return r.json(); })
          .then(function(cart) {
            var rawCartToken = cart && cart.token ? cart.token : null;
            var cartToken = rawCartToken ? (rawCartToken.split('?')[0].trim() || null) : null;

            fetch(BACKEND_URL + '/api/attribution/click', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                shopDomain: SHOP_DOMAIN,
                jobId: ccfJob,
                cartToken: cartToken,
                customerId: customerId,
                subscriptionToken: token || null
              })
            }).catch(function() {});

            // Persist onto the cart so orders/create sees it in note_attributes.
            fetch('/cart/update.js', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ attributes: { _ccf_job: ccfJob } })
            }).catch(function() {});

          }).catch(function() {});
      } catch (e) {}
    })();

    // Phase 195: opened from the link of an email or WhatsApp message: tell the server which one, so it knows its
    // customer on this browser too. After 2 seconds, like the visit events, so the privacy choice is known.
    (function ccfMessageVisit() {
      try {
        var q = new URLSearchParams(window.location.search);
        var me = q.get('ccf_me');
        var job = q.get('ccf_src') === 'push' ? null : q.get('ccf_job');
        if (me) { // out of the address bar, so a copied link doesn't carry it
          window.history.replaceState(window.history.state, '', window.location.pathname
            + window.location.search.replace(/([?&])ccf_me=[^&]*(&|$)/, function(all, first, last) { return last ? first : ''; })
            + window.location.hash);
        }
        if (!me && !job) return;
        setTimeout(function() {
          if (!ccfTrackingAllowed()) return;
          fetch(BACKEND_URL + '/api/attribution/visit', {
            method: 'POST',
            keepalive: true,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ shopDomain: SHOP_DOMAIN, sessionId: getSessionId(), job: job || undefined, me: me || undefined })
          }).catch(function() {});
        }, 2000);
      } catch (e) {}
    })();

    // PAGE VIEW
    trackEvent('page_view', {
      title: document.title,
      referrer: document.referrer || null,
      pageType: pageType
    });

    // PRODUCT VIEW
    if (pageType === 'product') {
      trackEvent('product_view', getProductMeta());
    }

    // COLLECTION VIEW
    if (pageType === 'collection') {
      trackEvent('collection_view', getCollectionMeta());
    }

    // SEARCH
    if (pageType === 'search') {
      var q = new URLSearchParams(window.location.search).get('q');
      trackEvent('search', { query: q || null });
    }

    // CART VIEW
    if (pageType === 'cart') {
      trackEvent('cart_view', null);
    }

    // CHECKOUT BUTTON CLICK
    document.addEventListener('click', function(e) {
      var btn = e.target.closest(
        'button[name="checkout"], a[href="/checkout"], [data-testid="Checkout-button"]'
      );
      if (btn) {
        fetch('/cart.js').then(function(r) { return r.json(); })
          .then(function(cart) {
            trackEvent('reached_checkout', {
              cartValue: cart.total_price ? cart.total_price / 100 : null,
              itemCount: cart.item_count || null
            });
          }).catch(function() {
            trackEvent('reached_checkout', null);
          });
      }
    });

    // Re-sync the subscription's cartToken after an add/change,
    // using sendBeacon so the write survives immediate page unload.
    function resyncCartTokenBeacon(token) {
      fetch('/cart.js').then(function(r) { return r.json(); })
        .then(function(cart) {
          var rawCartToken = cart.token || null;
          var cartToken = rawCartToken ? rawCartToken.split('?')[0].trim() || null : null;
          var isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
          var deviceType = isMobile ? 'mobile' : 'desktop';
          var customerId = (window.Shopify && window.Shopify.customerId)
            ? String(window.Shopify.customerId) : null;

          var payload = JSON.stringify({
            shopDomain: SHOP_DOMAIN,
            token: token,
            oldToken: token,
            page: window.location.pathname,
            deviceType: deviceType,
            cartToken: cartToken,
            customerId: customerId,
            ccfSessionId: getSessionId()
          });

          if (navigator.sendBeacon) {
            var blob = new Blob([payload], { type: 'application/json' });
            navigator.sendBeacon(window.location.origin + '/apps/cartncodform/subscribe-customer', blob);
          } else {
            fetch(window.location.origin + '/apps/cartncodform/subscribe-customer', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: payload
            }).catch(function() {});
          }
        }).catch(function() {});
    }

    // CART ADD (intercept fetch to /cart/add.js)
    var origFetch = window.fetch;
    window.fetch = function(input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var isCartAdd = url.indexOf('/cart/add') !== -1;
      var isCartChange = url.indexOf('/cart/change') !== -1 || url.indexOf('/cart/update') !== -1;

      if (isCartAdd) {
        try {
          var body = init && init.body;
          var parsed = typeof body === 'string' ? JSON.parse(body) : null;
          var addedPid = parsed && (parsed.id || parsed.items && parsed.items[0] && parsed.items[0].id) || null;

          // Fetch the current cart token so the backend can link it onto
          // the profile (POST /api/events, cartToken-link block) — needed
          // for cart_abandon to fire (signalEngine.js computeCartAbandon()
          // matches ONLY via identifiers.cartTokens). Kept out of the
          // synchronous path below so it never delays showSoftPrompt().
          var addToCartMeta = {
            productId: addedPid,
            quantity: parsed && (parsed.quantity || 1) || 1,
            url: window.location.href
          };
          fetch('/cart.js')
            .then(function(r) { return r.json(); })
            .then(function(cart) {
              addToCartMeta.cartToken = cart.token ? cart.token.split('?')[0].trim() : null;
              trackEvent('add_to_cart', addToCartMeta);
            })
            .catch(function() {
              // Still record the event even if the cart token lookup fails.
              trackEvent('add_to_cart', addToCartMeta);
            });

          // Phase 109c: "Taps Add to cart" moment (any page, seller's choice), after the wait.
          try { ccfCartMoment(CCF_CART_TAP_WAIT_MS); } catch (e) {}
        } catch(e) {}
      }
      if (isCartChange) {
        try {
          var cbody = init && init.body;
          var cparsed = typeof cbody === 'string' ? JSON.parse(cbody) : null;
          var qty = cparsed && cparsed.quantity;
          trackEvent(qty === 0 ? 'remove_from_cart' : 'cart_update', {
            line: cparsed && cparsed.line || null,
            id: cparsed && cparsed.id || null,
            quantity: qty
          });
        } catch(e) {}
      }

      var fetchPromise = origFetch.apply(this, arguments);
      if (isCartAdd) {
        fetchPromise.then(function () { ccfCartMoment(CCF_CART_AFTER_ADD_MS); }, function () {});
      }

      // After a cart add/change completes, re-sync the subscription's
      // cartToken so it reflects the POST-rotation cart state — this
      // keeps the Customer Journey resolve() lookup working.
      // Uses sendBeacon (via resyncCartTokenBeacon) so the write
      // survives immediate page unload/navigation.
      if (isCartAdd || isCartChange) {
        fetchPromise.then(function() {
          var existingToken = localStorage.getItem(TOKEN_KEY);
          if (existingToken && Notification.permission === 'granted') {
            resyncCartTokenBeacon(existingToken);
          }
        }).catch(function() {});
      }

      return fetchPromise;
    };

    // PAGE EXIT — dwell time + scroll depth
    var pageLoadTime = Date.now();
    var maxScroll = 0;
    window.addEventListener('scroll', function() {
      var scrollPct = Math.round(
        (window.scrollY / (document.body.scrollHeight - window.innerHeight)) * 100
      );
      if (scrollPct > maxScroll) maxScroll = scrollPct;
    }, { passive: true });

    document.addEventListener('visibilitychange', function() {
      if (document.visibilityState === 'hidden') {
        trackEvent('page_exit', {
          dwellSeconds: Math.round((Date.now() - pageLoadTime) / 1000),
          scrollDepth: maxScroll,
          pageType: pageType
        });
      }
    });
  }

  // ============================================
  // START
  // ============================================

  var ccfStarted = false;
  function start() {
    if (ccfStarted) return;
    ccfStarted = true;
    ccfCaptureFirstTouch();
    trackCart();
    checkAndInit();
    initTracking();

    // discount-feature: if a CCF discount was minted earlier this session,
    // badge every product price on this page (collection / home / search / PDP).
    checkActiveDiscount();

    // Banner uses stale-while-revalidate so it renders from cache instantly,
    // before waiting for the full config fetch below.
    ccfInitBirthdayBanner();

    // popup-customizer + discount-feature: load appearance + discount config
    // first, then wire the intent triggers (which is where the dwell timer
    // starts) and the product-page nudge — both read popupConfig/
    // discountConfig, so both wait on this same Promise.all rather than a
    // bare setTimeout racing the config fetch (which can lose on a cold
    // backend and silently never show the nudge).
    Promise.all([fetchPopupConfig(), fetchDiscountConfig()]).then(function () {
      // Phase 109c: the seller's chosen moments replace the old fixed timers
      // (initIntentTriggers / ccfProductPopupLoop are no longer started).
      ccfStartMoments();
      ccfKeepProductLine(); // Phase 108y
      ccfSyncDetailsAttr();

      // Phase 100 — product page "Unlock your price" line. Runs for push
      // subscribers too: they can still unlock with email (no second push reward).
      setTimeout(function() {
        injectProductNudge();
      }, 1000);
    });
  }

  // Public hook for other app blocks (Back in stock "Notify me"): asks for permission if needed,
  // saves the subscription like the normal prompt does, and resolves with this browser's push token.
  window.CCFPush = window.CCFPush || {};
  window.CCFPush.canPush = function () {
    return ('Notification' in window) && ('serviceWorker' in navigator) &&
      ('PushManager' in window) && Notification.permission !== 'denied';
  };
  window.CCFPush.subscribe = function () {
    if (!window.CCFPush.canPush()) return Promise.reject(new Error('unsupported'));
    var ask = Notification.permission === 'granted' ? 'granted' : Notification.requestPermission();
    return Promise.resolve(ask).then(function (p) {
      if (p !== 'granted') throw new Error('denied');
      return registerSW();
    }).then(function (reg) {
      return getToken(reg);
    }).then(function (token) {
      // A failed save must not lose the token — the restock request carries it anyway.
      return Promise.resolve(saveToken(token)).then(function () { return token; }, function () { return token; });
    });
  };

  // test-only hook: exposed when window.__ccf_test is set BEFORE script load
  if (typeof window !== 'undefined' && window.__ccf_test) {
    window.__ccf_test.showBirthdayStep = ccfShowBirthdayStep;
    window.__ccf_test.askPushAfterDetails = ccfAskPushAfterDetails; // Phase 169
    window.__ccf_test.trackEvent = trackEvent; // Phase AR6
    window.__ccf_test.trackingAllowed = ccfTrackingAllowed; // Phase AR6
    window.__ccf_test.productPopupLoop = ccfProductPopupLoop; // Phase 108w
    window.__ccf_test.startMoments = ccfStartMoments; // Phase 109c
    window.__ccf_test.moment = ccfMoment; // Phase 109c
    window.__ccf_test.raysLook = ccfRaysLook; // Phase 108z3
    window.__ccf_test.withDesktopRays = ccfWithDesktopRays; // Phase 108z4
    window.__ccf_test.keepProductLine = ccfKeepProductLine; // Phase 108y
    window.__ccf_test.getDiscountConfig = function() { return discountConfig; };
    window.__ccf_test.setDiscountConfig = function(v) { discountConfig = v; };
    window.__ccf_test.CCF_BDAY_KEY = CCF_BDAY_KEY;
    window.__ccf_test.renderBirthdayForm = ccfRenderBirthdayForm;
    window.__ccf_test.injectBirthdayStyles = ccfInjectBirthdayStyles;
    window.__ccf_test.showSoftPrompt = showSoftPrompt;
    window.__ccf_test.injectProductNudge = injectProductNudge;
    window.__ccf_test.openUnlockSheet = ccfOpenUnlockSheet;
    window.__ccf_test.unlockPrices = ccfUnlockPrices;
    window.__ccf_test.captureFirstTouch = ccfCaptureFirstTouch;
    window.__ccf_test.firstTouch = ccfFirstTouch;
    window.__ccf_test.saveClaim = ccfSaveClaim;
    window.__ccf_test.getClaim = ccfGetClaim;
    window.__ccf_test.canPromptForDiscount = canPromptForDiscount;
    window.__ccf_test.renderDiscountCode = renderDiscountCode;
    window.__ccf_test.setPopupConfig = function(v) { popupConfig = v; ccfPopupLoaded = true; };
    window.__ccf_test.setMobilePopupConfig = function(v) { mobilePopupConfig = v; };
    window.__ccf_test.autoApply = ccfAutoApply;
    window.__ccf_test.enhanceCaptureFields = ccfEnhanceCaptureFields;
    window.__ccf_test.contactCheck = ccfContactCheck;
    window.__ccf_test.setGoogleOn = function (v) { ccfGoogleOn = !!v; };
    window.__ccf_test.unlockConfetti = ccfUnlockConfetti;
    window.__ccf_test.bannerCreate = ccfBannerCreate;
    window.__ccf_test.bannerApplyConfig = ccfBannerApplyConfig;
    window.__ccf_test.resolveBannerColors = ccfResolveBannerColors;
    window.__ccf_test.injectBannerStyles = ccfInjectBannerStyles;
    window.__ccf_test.CCF_BN_CACHE_KEY = CCF_BN_CACHE_KEY;
    window.__ccf_test.getBannerRefs = function() {
      return { wrap: ccfBannerWrap, bar: ccfBannerBar, text: ccfBannerTextEl, cta: ccfBannerCtaBtn, shine: ccfBannerShineEl };
    };
    window.__ccf_test.ccfCopy = ccfCopy;
    window.__ccf_test.fgOn = fgOn;
    window.__ccf_test.ccfIsDarkColor = ccfIsDarkColor;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  window.addEventListener('load', function() {
    if (!ccfStarted) start();
  });

})();
