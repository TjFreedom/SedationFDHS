/*! FDH consent module v1.1.0 (2026-12-29). First-party, no dependencies.
 *
 * Load this file synchronously in <head>, after an inline
 *   window.FDH_CONSENT_CONFIG = { ... }
 * and before any other script. Nothing non-essential is loaded until the
 * visitor accepts. See README.md next to the master copy for the config shape.
 *
 * Master copy: "Consent Banner Rollout/shared/fdh-consent.js". Each site
 * carries an identical copy; change the master and re-copy, do not fork it.
 */
(function () {
  'use strict';
  var VERSION = '1.1.0';
  var w = window, d = document;
  if (w.FDHConsent) return;

  var cfg = w.FDH_CONSENT_CONFIG || {};
  var KEY = 'fdh_consent';
  var MAX_AGE = 365 * 24 * 60 * 60 * 1000; // ask again after 12 months
  var google = cfg.google || {};
  var gaIds = (google.analytics || []).slice();
  var adIds = (google.ads || []).slice();
  var vendors = cfg.vendors || {};
  var hasAnalytics = !!(vendors.analytics && vendors.analytics.length);
  var hasAds = !!(vendors.advertising && vendors.advertising.length);
  var gpc = false;
  try { gpc = navigator.globalPrivacyControl === true; } catch (e) {}

  // Build-time prerenderers must not capture the banner or load trackers.
  var prerender = !!w.__PRERENDER_INJECTED ||
    /HeadlessChrome|jsdom|Prerender|ReactSnap/i.test(navigator.userAgent || '');

  /* ---------- Google Consent Mode v2 defaults (always, before anything) --- */
  w.dataLayer = w.dataLayer || [];
  function push() { w.dataLayer.push(arguments); }
  // Site code calls gtag() as usual. Calls addressed to Google Ads (AW-) or
  // Floodlight (DC-) are held until the visitor allows advertising: once the
  // Google tag is running for Analytics alone it would otherwise still send
  // them to Google Ads. Held calls are sent if advertising is allowed later
  // on the same page view, and dropped otherwise.
  // Do not redefine gtag() anywhere else on the site; that would bypass this.
  var AD_ID = /^(AW|DC)-/;
  var adsOn = false;
  var heldAds = [];
  function isAd(t) { return typeof t === 'string' && AD_ID.test(t); }
  function notAd(t) { return !isAd(t); }
  w.gtag = function (cmd, a, b) {
    if (!adsOn) {
      if (cmd === 'config' && isAd(a)) { heldAds.push([cmd, a, b]); return; }
      if (cmd === 'event' && b && b.send_to) {
        var to = [].concat(b.send_to), ad = to.filter(isAd);
        if (ad.length) {
          var rest = to.filter(notAd), forAds = {}, forRest = {}, k;
          for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) { forAds[k] = b[k]; forRest[k] = b[k]; }
          forAds.send_to = ad.length === 1 ? ad[0] : ad;
          heldAds.push([cmd, a, forAds]);
          if (rest.length) { forRest.send_to = rest.length === 1 ? rest[0] : rest; push(cmd, a, forRest); }
          return;
        }
      }
    }
    w.dataLayer.push(arguments);
  };
  w.gtag('consent', 'default', {
    ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
    analytics_storage: 'denied'
  });

  /* ---------- stored choice ------------------------------------------------ */
  function read() {
    try {
      var s = JSON.parse(w.localStorage.getItem(KEY));
      if (s && typeof s.analytics === 'boolean' && Date.now() - s.ts <= MAX_AGE) return s;
    } catch (e) {}
    // One-time carry-over from a site's earlier banner, if it had one.
    if (cfg.legacyKey) {
      try {
        var old = JSON.parse(w.localStorage.getItem(cfg.legacyKey));
        if (old && old.choice && Date.now() - old.ts <= MAX_AGE) {
          return { analytics: old.choice === 'granted', advertising: false, ts: old.ts, id: newId(), legacy: true };
        }
      } catch (e2) {}
    }
    return null;
  }
  function newId() {
    try { return w.crypto.randomUUID(); } catch (e) {
      return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
    }
  }
  var state = read();

  function effective() {
    return {
      analytics: !!(state && state.analytics && hasAnalytics),
      // A Global Privacy Control signal always wins for advertising.
      advertising: !!(state && state.advertising && hasAds && !gpc)
    };
  }

  /* ---------- loaders ------------------------------------------------------ */
  var loaded = {};
  function addScript(src, attrs) {
    if (loaded[src]) return;
    loaded[src] = true;
    var s = d.createElement('script');
    s.async = true; s.src = src;
    if (attrs) for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) s.setAttribute(k, attrs[k]);
    d.head.appendChild(s);
  }
  var configured = {};
  function loadGoogle(eff) {
    var ids = [];
    if (eff.analytics) ids = ids.concat(gaIds);
    if (eff.advertising) ids = ids.concat(adIds);
    if (!ids.length) return;
    if (!loaded.__gtag) {
      loaded.__gtag = true;
      w.gtag('js', new Date());
      addScript('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(google.loaderId || ids[0]));
    }
    for (var i = 0; i < ids.length; i++) {
      if (configured[ids[i]]) continue;
      configured[ids[i]] = true;
      w.gtag('config', ids[i], (google.config && google.config[ids[i]]) || {});
    }
  }
  function loadClarity(eff) {
    // Session recording never runs for a visitor who sends Global Privacy Control.
    if (!cfg.clarity || gpc || !eff.analytics) return;
    if (!w.clarity) {
      (function (c, l, a, r, i, t, y) {
        c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
        t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i;
        y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
      })(w, d, 'clarity', 'script', cfg.clarity);
    }
    w.clarity('consentv2', { ad_Storage: eff.advertising ? 'granted' : 'denied', analytics_Storage: 'granted' });
  }
  var hooksRun = {};
  function runCategory(cat) {
    var list = cfg.scripts || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].category === cat) addScript(list[i].src, list[i].attrs);
    }
    if (!hooksRun[cat] && cfg.onGrant && typeof cfg.onGrant[cat] === 'function') {
      hooksRun[cat] = true;
      try { cfg.onGrant[cat](); } catch (e) { if (w.console) console.error('[fdh-consent] onGrant.' + cat, e); }
    }
  }

  function apply() {
    var eff = effective();
    w.gtag('consent', 'update', {
      analytics_storage: eff.analytics ? 'granted' : 'denied',
      ad_storage: eff.advertising ? 'granted' : 'denied',
      ad_user_data: eff.advertising ? 'granted' : 'denied',
      ad_personalization: eff.advertising ? 'granted' : 'denied'
    });
    adsOn = eff.advertising;
    if (prerender) return eff;
    loadGoogle(eff);
    if (adsOn && heldAds.length) {
      var held = heldAds; heldAds = [];
      for (var i = 0; i < held.length; i++) {
        if (held[i][0] === 'config') {
          if (configured[held[i][1]]) continue;
          configured[held[i][1]] = true;
        }
        push.apply(null, held[i][2] === undefined ? held[i].slice(0, 2) : held[i]);
      }
    }
    loadClarity(eff);
    if (eff.analytics) runCategory('analytics');
    if (eff.advertising) runCategory('advertising');
    try { w.dispatchEvent(new CustomEvent('fdh:consent', { detail: eff })); } catch (e) {}
    return eff;
  }

  /* ---------- withdrawing --------------------------------------------------- */
  var COOKIE_RE = /^(_ga|_gid|_gat|_gcl|_gac|_clck|_clsk|_fbp|_fbc|_uet|sa-user-id|calltrk_|__kla_id|_tccl_)/;
  function clearCookies(isWithdrawal) {
    var names = d.cookie.split(';').map(function (c) { return c.split('=')[0].trim(); })
      .filter(function (n) { return COOKIE_RE.test(n); });
    var parts = w.location.hostname.split('.');
    var domains = [''];
    for (var i = 0; i < parts.length - 1; i++) domains.push('; domain=.' + parts.slice(i).join('.'));
    names.forEach(function (n) {
      domains.forEach(function (dom) {
        d.cookie = n + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + dom;
      });
    });
    if (isWithdrawal && typeof cfg.onWithdraw === 'function') { try { cfg.onWithdraw(); } catch (e) {} }
  }

  /* ---------- consent record ------------------------------------------------ */
  function log(action) {
    if (!cfg.logEndpoint || prerender) return;
    var body = JSON.stringify({
      id: state.id, action: action, analytics: !!state.analytics, advertising: !!state.advertising,
      gpc: gpc, version: VERSION, path: w.location.pathname, site: w.location.hostname
    });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(cfg.logEndpoint, new Blob([body], { type: 'application/json' }))) return;
      w.fetch(cfg.logEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true });
    } catch (e) {}
  }

  function save(choice, action) {
    var before = effective();
    state = {
      v: 1, id: (state && state.id) || newId(), ts: Date.now(),
      analytics: !!choice.analytics, advertising: !!choice.advertising && !gpc, gpc: gpc
    };
    try { w.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    log(action);
    var after = effective();
    var withdrew = (before.analytics && !after.analytics) || (before.advertising && !after.advertising);
    if (withdrew) {
      // Tools already running on this page cannot be unloaded: clear and reload.
      if (w.clarity && !after.analytics) { try { w.clarity('consent', false); } catch (e2) {} }
      w.gtag('consent', 'update', {
        analytics_storage: after.analytics ? 'granted' : 'denied',
        ad_storage: after.advertising ? 'granted' : 'denied',
        ad_user_data: after.advertising ? 'granted' : 'denied',
        ad_personalization: after.advertising ? 'granted' : 'denied'
      });
      clearCookies(true);
      w.location.reload();
      return;
    }
    apply();
  }

  /* ---------- UI ------------------------------------------------------------ */
  var host, root, view = null, lastFocus = null;
  var accent = cfg.accent || '#1d4ed8';
  var CSS =
    ':host{all:initial}' +
    '*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}' +
    '.bar{position:fixed;left:0;right:0;bottom:0;z-index:2147483000;background:#fff;color:#111827;' +
      'border-top:1px solid #d1d5db;box-shadow:0 -4px 24px rgba(0,0,0,.12);padding:16px}' +
    '.in{max-width:1100px;margin:0 auto;display:flex;gap:16px;align-items:center;flex-wrap:wrap}' +
    '.txt{flex:1 1 420px;font-size:14px;line-height:1.5;margin:0}' +
    '.txt strong{display:block;font-size:15px;margin-bottom:2px}' +
    'a{color:' + accent + ';text-decoration:underline}' +
    '.btns{display:flex;gap:8px;flex-wrap:wrap}' +
    'button{font-size:14px;font-weight:600;line-height:1;padding:11px 16px;border-radius:6px;cursor:pointer;' +
      'border:2px solid ' + accent + ';min-height:44px}' +
    '.b{background:' + accent + ';color:#fff}' +
    '.l{background:#fff;color:' + accent + ';border-color:transparent;text-decoration:underline;font-weight:500}' +
    'button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid #111827;outline-offset:2px}' +
    '.ov{position:fixed;inset:0;z-index:2147483001;background:rgba(17,24,39,.55);display:flex;' +
      'align-items:center;justify-content:center;padding:16px}' +
    '.dlg{background:#fff;color:#111827;border-radius:10px;max-width:560px;width:100%;max-height:90vh;' +
      'overflow:auto;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,.3)}' +
    'h2{font-size:20px;margin:0 0 8px}' +
    '.dlg p{font-size:14px;line-height:1.5;margin:0 0 12px}' +
    '.cat{border:1px solid #d1d5db;border-radius:8px;padding:12px 14px;margin:0 0 10px}' +
    '.cat label{display:flex;gap:10px;align-items:flex-start;font-size:15px;font-weight:600;cursor:pointer}' +
    '.cat input{width:20px;height:20px;margin:1px 0 0;flex:none;accent-color:' + accent + '}' +
    '.cat small{display:block;font-size:13px;font-weight:400;line-height:1.45;color:#374151;margin-top:4px}' +
    '.note{background:#f3f4f6;border-radius:6px;padding:8px 10px;font-size:13px}' +
    '.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}' +
    '@media (max-width:560px){.btns,.row{width:100%}.btns button,.row button{flex:1 1 auto}}';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ensureRoot() {
    if (root) return;
    var stale = d.getElementById('fdh-consent-root');
    if (stale) stale.parentNode.removeChild(stale);
    host = d.createElement('div');
    host.id = 'fdh-consent-root';
    d.body.appendChild(host);
    root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
  }
  function purposes() {
    var p = [];
    if (hasAnalytics) {
      p.push('measure how this website is used' +
        (cfg.clarity && !gpc ? ', including recording how visitors click and scroll,' : ''));
    }
    if (hasAds) p.push('measure and show our advertising');
    return p.join(' and ');
  }
  function policyLink() {
    return cfg.privacyUrl ? ' <a href="' + esc(cfg.privacyUrl) + '">Privacy policy</a>' : '';
  }
  function render() {
    ensureRoot();
    var html = '<style>' + CSS + '</style>';
    if (view === 'bar') {
      html += '<div class="bar" role="region" aria-label="Privacy choices"><div class="in">' +
        '<p class="txt"><strong>Your privacy choices</strong>' + esc(cfg.siteName || 'This website') +
        ' would like to use cookies and similar tools from our partners to ' + purposes() +
        '. They stay off unless you accept.' + policyLink() + '</p>' +
        '<div class="btns"><button class="b" data-a="accept">Accept all</button>' +
        '<button class="b" data-a="reject">Reject all</button>' +
        '<button class="l" data-a="prefs">Choose</button></div></div></div>';
    } else if (view === 'prefs') {
      var eff = { analytics: !!(state && state.analytics), advertising: !!(state && state.advertising) && !gpc };
      html += '<div class="ov"><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="fdh-t">' +
        '<h2 id="fdh-t">Your privacy choices</h2>' +
        '<p>Choose which tools ' + esc(cfg.siteName || 'this website') + ' may use. You can change this at any time from ' +
        '&ldquo;Your Privacy Choices&rdquo; at the bottom of any page.' + policyLink() + '</p>' +
        '<div class="cat"><label><input type="checkbox" checked disabled> <span>Essential' +
        '<small>Needed to deliver the website, keep it secure and remember this choice. Always on.</small></span></label></div>';
      if (hasAnalytics) {
        html += '<div class="cat"><label><input type="checkbox" id="fdh-an"' + (eff.analytics ? ' checked' : '') + '> <span>Analytics' +
          '<small>Helps us see which pages are used and how visitors arrive. Providers: ' + esc(vendors.analytics.join(', ')) + '.' +
          (cfg.clarity ? ' Microsoft Clarity records clicks, scrolling and mouse movement as a session recording.' +
            (gpc ? ' It stays off because your browser sends a Global Privacy Control signal.' : '') : '') +
          '</small></span></label></div>';
      }
      if (hasAds) {
        html += '<div class="cat"><label><input type="checkbox" id="fdh-ad"' + (eff.advertising ? ' checked' : '') + (gpc ? ' disabled' : '') + '> <span>Advertising' +
          '<small>Lets us measure whether our ads led to a visit or enquiry and show our ads to past visitors on other websites. ' +
          'This shares identifiers and your activity on this website with: ' + esc(vendors.advertising.join(', ')) + '.</small>' +
          (gpc ? '<small class="note">Off because your browser sends a Global Privacy Control signal, which we treat as an opt-out.</small>' : '') +
          '</span></label></div>';
      }
      html += '<div class="row"><button class="b" data-a="save">Save choices</button>' +
        '<button class="b" data-a="accept">Accept all</button>' +
        '<button class="b" data-a="reject">Reject all</button></div></div></div>';
    }
    root.innerHTML = html;
    if (view === 'prefs') {
      var first = root.querySelector('#fdh-an') || root.querySelector('button');
      if (first) first.focus();
    }
  }
  function close() {
    view = null;
    if (root) root.innerHTML = '';
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
    lastFocus = null;
  }
  function open() {
    if (prerender) return;
    lastFocus = d.activeElement;
    view = 'prefs';
    render();
  }
  function onClick(e) {
    var t = e.target;
    var a = t && t.getAttribute && t.getAttribute('data-a');
    if (!a) return;
    if (a === 'prefs') { open(); return; }
    var choice;
    if (a === 'accept') choice = { analytics: true, advertising: true };
    else if (a === 'reject') choice = { analytics: false, advertising: false };
    else {
      var an = root.querySelector('#fdh-an'), ad = root.querySelector('#fdh-ad');
      choice = { analytics: !!(an && an.checked), advertising: !!(ad && ad.checked) };
    }
    close();
    save(choice, a === 'accept' ? 'accept_all' : a === 'reject' ? 'reject_all' : 'save');
  }
  function onKey(e) {
    if (view !== 'prefs') return;
    if (e.key === 'Escape') {
      // Leaving without saving keeps whatever was in force; a first-time visitor sees the bar again.
      if (state) close(); else { view = 'bar'; render(); }
      return;
    }
    if (e.key !== 'Tab') return;
    var f = root.querySelectorAll('button,a[href],input:not([disabled])');
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1], cur = root.activeElement;
    if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
  }

  /* ---------- click-to-load embeds ------------------------------------------ */
  // <div data-fdh-embed="https://…" data-fdh-embed-label="map" title="…"></div>
  function embedHost(src) { try { return new URL(src, w.location.href).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
  function embedOk(h) { try { return w.sessionStorage.getItem('fdh_embed_' + h) === '1'; } catch (e) { return false; } }
  function fillEmbed(el) {
    if (el.__fdh) return;
    el.__fdh = true;
    var src = el.getAttribute('data-fdh-embed');
    var h = embedHost(src);
    var label = el.getAttribute('data-fdh-embed-label') || 'content';
    function load() {
      try { w.sessionStorage.setItem('fdh_embed_' + h, '1'); } catch (e) {}
      var f = d.createElement('iframe');
      f.src = src;
      f.title = el.getAttribute('title') || label;
      f.setAttribute('loading', 'lazy');
      f.setAttribute('allowfullscreen', '');
      f.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');
      f.style.cssText = 'border:0;width:100%;height:100%;display:block';
      el.innerHTML = '';
      el.appendChild(f);
    }
    if (prerender) return;
    if (embedOk(h)) { load(); return; }
    var b = d.createElement('button');
    b.type = 'button';
    b.textContent = 'Load ' + label;
    b.style.cssText = 'font:600 15px system-ui,sans-serif;padding:12px 18px;border-radius:6px;cursor:pointer;' +
      'background:#fff;color:#111827;border:2px solid #111827;min-height:44px';
    var p = d.createElement('p');
    p.textContent = 'Loading this ' + label + ' connects your browser to ' + h + ', which may set its own cookies.';
    p.style.cssText = 'font:13px/1.45 system-ui,sans-serif;color:#374151;margin:10px 0 0;max-width:36ch;text-align:center';
    var wrap = d.createElement('div');
    wrap.style.cssText = 'width:100%;height:100%;min-height:180px;display:flex;flex-direction:column;align-items:center;' +
      'justify-content:center;background:#f3f4f6;border:1px solid #d1d5db;border-radius:8px;padding:16px';
    wrap.appendChild(b); wrap.appendChild(p);
    el.innerHTML = '';
    el.appendChild(wrap);
    b.addEventListener('click', load);
  }
  function scanEmbeds(node) {
    if (!node || !node.querySelectorAll) return;
    if (node.hasAttribute && node.hasAttribute('data-fdh-embed')) fillEmbed(node);
    var list = node.querySelectorAll('[data-fdh-embed]');
    for (var i = 0; i < list.length; i++) fillEmbed(list[i]);
  }

  /* ---------- start --------------------------------------------------------- */
  w.FDHConsent = {
    version: VERSION,
    get: effective,
    has: function (cat) { return !!effective()[cat]; },
    open: open,
    gpc: gpc
  };

  // Returning visitor with a stored choice: apply it straight away, in <head>.
  // No consent in force: remove tracking cookies left by an earlier visit, or
  // rewritten by a tool as the page reloaded after consent was withdrawn.
  if (!prerender && !effective().analytics && !effective().advertising) clearCookies(false);
  if (state) apply();

  function ready() {
    ensureRoot();
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);
    d.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-fdh-consent-open]') : null;
      if (t) { e.preventDefault(); open(); }
    });
    scanEmbeds(d.body);
    if (w.MutationObserver) {
      new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          for (var j = 0; j < muts[i].addedNodes.length; j++) scanEmbeds(muts[i].addedNodes[j]);
        }
      }).observe(d.body, { childList: true, subtree: true });
    }
    if (!state && !prerender && (hasAnalytics || hasAds)) { view = 'bar'; render(); }
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', ready); else ready();
})();
