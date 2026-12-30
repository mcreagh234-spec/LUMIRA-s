/* LUMIRA on-site checkout — our own Shopify-style form + Whop's secure card field (Whop Elements).
   Flow: the card field makes a single-use confirmation token in the browser; our Netlify function
   (/.netlify/functions/whop-pay) creates the payment with the secret API key. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const PH = 'images/placeholder.svg';
  const CART_KEY = 'tt_cart_v2';
  const FORM_KEY = 'tt_checkout_contact';
  const API = '/.netlify/functions/whop-pay';
  const ELEMENTS_SRC = 'https://cdn.whop.com/elements/amber/elements.js';
  // Used only if our payment server isn't reachable: send the shopper to the plan's own Whop checkout.
  let CAT, CFG, payments, totalCents = 0, busy = false, ready = false, LINE = null;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (c) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(c / 100);
  const readCart = () => { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; } };
  const product = (h) => CAT.products.find((p) => p.handle === h);
  const optVal = (p, n, v) => p.options?.find((o) => o.name === n)?.values.find((x) => x.name === v);
  const lines = () => readCart().filter((l) => product(l.handle) && Array.isArray(l.units));
  const tierOf = (l) => product(l.handle).bundles?.tiers.find((x) => x.id === l.tier) || null;
  const linePrice = (l) => { const t = tierOf(l); return t ? t.price_cents : product(l.handle).price_cents; };

  function renderState() {} // no state/province field needed for DE/AT/CH/LU/NL/BE

  /* The whole cart is charged in one Whop payment: each bundle is a Whop plan, sent with its quantity. */
  function renderSummary() {
    const ls = lines();
    if (!ls.length) { $('.co-wrap').hidden = true; $('.co-sum-toggle').hidden = true; $('.co-empty').hidden = false; return false; }
    LINE = ls[0];
    $('.co-lines').innerHTML = ls.map((l) => {
      const p = product(l.handle), t = tierOf(l), q = Math.max(1, l.qty || 1);
      const thumb = optVal(p, 'Variant', l.units[0]?.Variant)?.thumb || p.images?.[0] || PH;
      return `<div class="co-line"><div class="co-thumb"><img src="${esc(thumb)}" alt="" onerror="this.src='${PH}'"><span>${q}</span></div>
        <div class="co-li"><b>${esc(p.title)}</b>${t ? `<small>${esc(t.title)}</small>` : ''}</div><b>${money(linePrice(l) * q)}</b></div>`;
    }).join('');
    $('.co-ships').innerHTML = `<label class="co-ship on"><input type="radio" name="ship" value="standard" checked><span class="rdo"></span>
      <span class="co-ship-name"><b>${esc(CAT.store.shipping_options?.[0]?.label || 'Gratis Versand')}</b><small>${esc(CAT.store.shipping_options?.[0]?.eta || '7–14 Werktage')}</small></span><b class="co-ship-price">GRATIS</b></label>`;
    totalCents = ls.reduce((n, l) => n + linePrice(l) * Math.max(1, l.qty || 1), 0);
    $('.co-sub-v').textContent = money(totalCents);
    $('.co-ship-v').textContent = 'GRATIS';
    $('.co-ship-lbl').textContent = 'Versand';
    $('.co-total').textContent = money(totalCents);
    $('.co-total-sm').textContent = money(totalCents);
    $('#pay-btn').textContent = `Zahlungspflichtig bestellen · ${money(totalCents)}`;
    return true;
  }
  const cartItems = () => lines().map((l) => ({ tier: l.tier || 'single', qty: Math.max(1, Math.min(10, l.qty || 1)) }));
  const itemCount = () => cartItems().reduce((n, i) => n + i.qty, 0);
  const cartIds = () => [...new Set(lines().map((l) => l.handle))];

  const showError = (msg) => { const e = $('.co-error'); e.textContent = msg; e.hidden = !msg; if (msg) e.scrollIntoView({ behavior: 'smooth', block: 'center' }); };

  function customer() {
    const v = (id) => $('#' + id)?.value.trim() || '';
    return { email: v('email'), phone: v('phone'), firstName: v('firstName'), lastName: v('lastName'),
      address: { line1: v('line1'), line2: v('line2'), city: v('city'), state: v('state'), zip: v('zip'), country: v('country') } };
  }
  function validate() {
    for (const el of $$('input[required],select[required]', $('#co-form'))) {
      if (el.type === 'email') el.value = el.value.replace(/\s+/g, '');
      if (!el.value.trim() || (el.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(el.value.trim()))) {
        el.closest('.f')?.classList.add('bad'); el.focus();
        showError(el.type === 'email' ? 'Bitte gib eine gültige E-Mail-Adresse ein.' : 'Bitte fülle alle Pflichtfelder für die Lieferung aus.');
        return false;
      }
    }
    if (!ready) { showError('Bitte vervollständige deine Kartendaten.'); return false; }
    return true;
  }
  const saveForm = () => { try { localStorage.setItem(FORM_KEY, JSON.stringify(customer())); } catch {} };
  function restoreForm() {
    try {
      const c = JSON.parse(localStorage.getItem(FORM_KEY)); if (!c) return;
      for (const k of ['email', 'phone', 'firstName', 'lastName']) if (c[k]) $('#' + k).value = c[k];
      if (c.address) { $('#country').value = c.address.country || 'DE'; renderState(); for (const k of ['line1', 'line2', 'city', 'state', 'zip']) if (c.address[k] && $('#' + k)) $('#' + k).value = c.address[k]; }
    } catch {}
  }

  function done(paymentId) {
    try { sessionStorage.setItem('tt_purchase', JSON.stringify({ value: totalCents / 100, ids: cartIds(), num: itemCount(), order: paymentId })); sessionStorage.removeItem('tt_pending'); } catch {}
    try { localStorage.removeItem(CART_KEY); } catch {}
    location.href = `thank-you.html?order=${encodeURIComponent(paymentId || '')}`;
  }
  let payLabel = '';
  const fail = (msg) => { busy = false; if (payLabel) $('#pay-btn').textContent = payLabel; $('.co-overlay').hidden = true; $('#pay-btn').disabled = !ready; showError(msg || ''); };

  const VERSION = 'v3';
  // Put Whop's branding on screen. Waits only if we had to scroll, so wallet sheets keep the shopper's tap.
  async function showBranding(force) {
    const el = $('#whop-branding'), b = el.getBoundingClientRect();
    if (!force && b.top >= 60 && b.bottom <= innerHeight - 10) return;
    document.activeElement?.blur?.();
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    await new Promise((ok) => setTimeout(ok, force ? 500 : 250));
  }

  async function run() {
    if (busy) return;
    showError('');
    if (!validate()) return;
    saveForm();
    // Whop checks that its branding is visible while it creates the token, so nothing may cover the page yet.
    busy = true; payLabel = $('#pay-btn').textContent; $('#pay-btn').disabled = true; $('#pay-btn').textContent = 'Wird verarbeitet…';
    await showBranding(false);
    const c = customer(), name = `${c.firstName} ${c.lastName}`.trim();
    const address = { line1: c.address.line1, line2: c.address.line2 || undefined, city: c.address.city, state: c.address.state || undefined, postal_code: c.address.zip, country: c.address.country };
    try {
      let tok;
      try {
        const opts = { billingDetails: { email: c.email, name, phone: c.phone || undefined, address } };
        try { tok = await payments.createConfirmationToken(opts); }
        catch (e) {
          if (!String(e?.code || '').concat(e?.message || '').includes('BRANDING_HIDDEN')) throw e;
          await showBranding(true); // refused before anything was charged: show it and ask once more
          tok = await payments.createConfirmationToken(opts);
        }
      } catch (e) {
        if (String(e?.code || e?.message || '').includes('payment_request_cancelled')) return fail('');
        console.error('Whop token failed', e);
        if (/^\[[A-Z_]+\]/.test(e?.message || '')) throw new Error(`Die Zahlung konnte nicht gestartet werden. Deine Karte wurde nicht belastet. Bitte lade die Seite neu und versuche es erneut. (${e.message.match(/[A-Z_]{3,}/)?.[0]} ${VERSION})`);
        throw new Error(e?.message ? `Bitte prüfe deine Kartendaten: ${e.message}` : 'Bitte prüfe deine Kartendaten.');
      }
      $('.co-overlay').hidden = false; // token is created: safe to cover the page now
      try { sessionStorage.setItem('tt_pending', JSON.stringify({ value: totalCents / 100, ids: cartIds(), num: itemCount() })); } catch {}
      const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: cartItems(), expectedTotal: totalCents, confirmationToken: tok.confirmationToken, email: c.email, phone: c.phone, name, address }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error(j.error || 'Zahlung fehlgeschlagen. Bitte versuche es erneut.');
      if (j.status === 'paid') return done(j.id);
      if (!j.clientSecret) throw new Error('Die Zahlung konnte nicht abgeschlossen werden. Bitte versuche es erneut.');
      $('.co-overlay').hidden = true; // keep any bank verification step uncovered
      const r = await window.WhopElements().payments.handleNextAction({ clientSecret: j.clientSecret, returnUrl: location.origin + '/thank-you.html' });
      if (r.redirected) return; // bank/3DS page; they come back to thank-you.html
      if (r.status === 'succeeded' || r.status === 'paid' || r.status === 'processing') return done(j.id);
      throw new Error(r.lastPaymentError?.message || 'Deine Karte wurde nicht belastet. Bitte versuche es erneut oder nutze eine andere Karte.');
    } catch (e) {
      fail(e.message || 'Zahlung fehlgeschlagen. Bitte versuche es erneut.');
    }
  }

  const loadScript = (src) => new Promise((ok, bad) => {
    if (window.WhopElements) return ok();
    const s = document.createElement('script'); s.src = src; s.setAttribute('data-whop-elements', ''); s.onload = ok; s.onerror = bad; document.head.append(s);
  });

  async function initWhop() {
    const unavailable = (msg) => { $('#card-container').innerHTML = `<p class="co-loading">${esc(msg)}</p>`; };
    // Start loading Whop's script while we ask our server which plan to use.
    const scriptP = loadScript(ELEMENTS_SRC);
    try {
      const r = await fetch(API);
      CFG = await r.json();
      if (!r.ok || !CFG.ok) throw new Error(CFG.error || 'config');
    } catch (e) {
      console.error(e);
      return unavailable('Die sichere Zahlung ist gerade nicht verfügbar. Bitte lade die Seite gleich neu oder kontaktiere uns.');
    }
    const missing = cartItems().find((i) => !CFG.plans?.[i.tier]);
    if (missing) return unavailable('Ein Artikel in deinem Warenkorb ist gerade nicht verfügbar. Bitte kontaktiere uns.');
    const plan = CFG.plans[cartItems()[0].tier];
    try {
      await scriptP;
      payments = window.WhopElements().payments.create({ accountId: CFG.accountId, plan, returnUrl: location.origin + '/thank-you.html' });
      $('#card-container').innerHTML = '';
      payments.create('payment', { onChange: (e) => { ready = !!e?.complete; $('#pay-btn').disabled = !ready || busy; } }).mount('#card-container');
      payments.create('branding').mount('#whop-branding');
    } catch (e) {
      console.error('Whop elements failed', e);
      unavailable('Die sichere Zahlung konnte nicht geladen werden. Bitte lade die Seite neu.');
    }
  }

  function applyTheme() {
    const t = CAT.store.theme; if (!t) return;
    const r = document.documentElement.style;
    if (t.primary) r.setProperty('--olive', t.primary);
    if (t.primary_dark) r.setProperty('--olive-dark', t.primary_dark);
    if (t.accent) r.setProperty('--accent', t.accent);
    if (t.font) r.setProperty('--font', t.font);
  }
  async function boot() {
    try { CAT = await (await fetch('data/catalog.json')).json(); }
    catch { showError('Shopdaten konnten nicht geladen werden. Bitte lade die Seite neu.'); return; }
    applyTheme();
    renderState();
    restoreForm();
    if (!renderSummary()) return;
    window.ttPixel?.track('InitiateCheckout', { content_ids: cartIds(), content_type: 'product', value: totalCents / 100, currency: 'EUR', num_items: itemCount() });
    const st = new URLSearchParams(location.search).get('status');
    if (st && st !== 'succeeded') showError(st === 'canceled' ? 'Die Zahlung wurde abgebrochen. Bitte versuche es erneut.' : 'Deine Zahlung ist nicht durchgegangen. Bitte versuche es erneut.');
        $('#co-form').addEventListener('input', (e) => e.target.closest('.f')?.classList.remove('bad'));
    $('#co-form').addEventListener('submit', (e) => { e.preventDefault(); if (payments) run(); });
    const t = $('.co-sum-toggle');
    t.addEventListener('click', () => { const open = document.body.classList.toggle('sum-open'); t.setAttribute('aria-expanded', open); t.querySelector('span').firstChild.textContent = open ? 'Bestellübersicht ausblenden ' : 'Bestellübersicht anzeigen '; });
    initWhop();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
})();
