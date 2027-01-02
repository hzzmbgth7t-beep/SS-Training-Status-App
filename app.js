/* SS Training Status — read-only viewer. Data source: Training Status Master - LIVE (via Supabase). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var cfg = window.SS_CONFIG || {};
  if (!window.supabase || !cfg.SUPABASE_URL || /YOUR-/.test(cfg.SUPABASE_URL + cfg.SUPABASE_ANON_KEY)) {
    $('fatal').textContent = 'App is not configured yet (config.js) or the Supabase library failed to load.';
    $('fatal').hidden = false;
    return;
  }
  var VA_REFUSED = 'View only - nothing can be changed while impersonating.';
  // ---------- View As / Impersonate: ONE place where every save is refused (Ronn 12/26, decision 58: "Everything should be view only") ----------
  // While a person is being viewed, anything this app sends to the database that is not known to be a read is stopped HERE, before it leaves the page.
  // The buttons are still blocked by name further down so the person sees the message at once; this is the net under them, so a new button cannot be missed.
  var VA_READS = { ts_view_as_list: 1, ts_view_as: 1, ts_view_as_cards: 1, ts_view_as_card_image: 1, ts_nucleus_page: 1, ts_note_history: 1, ts_my_trainer_name: 1, ts_is_app_data_admin: 1, ts_is_admin: 1, ts_can_admin_settings: 1, my_app_access: 1, is_owner_user: 1 };
  function vaIsRead(url, method) {
    var u = String(url || ''), m = String(method || 'GET').toUpperCase(), x;
    if (u.indexOf(cfg.SUPABASE_URL) !== 0) return true;                       // not the database
    var path = u.slice(cfg.SUPABASE_URL.length).split('?')[0];
    if ((x = /^\/rest\/v1\/rpc\/([^\/]+)$/.exec(path))) return VA_READS[x[1]] === 1;
    if (/^\/rest\/v1\//.test(path)) return m === 'GET' || m === 'HEAD';
    if (/^\/auth\/v1\/(token|logout)$/.test(path)) return true;              // staying signed in, and Sign Out
    if (/^\/auth\/v1\//.test(path)) return m === 'GET';
    return m === 'GET' || m === 'HEAD';                                       // files and anything else
  }
  function vaFetch(input, init) {
    var url = typeof input === 'string' ? input : (input && input.url), method = (init && init.method) || (input && input.method) || 'GET';
    if (typeof va !== 'undefined' && va && va.on && !vaIsRead(url, method)) {
      try { vaMsg(); } catch (e) { }
      return Promise.resolve(new Response(JSON.stringify({ code: 'VIEW_ONLY', message: VA_REFUSED, msg: VA_REFUSED, error_description: VA_REFUSED, details: null, hint: null }), { status: 403, headers: { 'content-type': 'application/json' } }));
    }
    return fetch(input, init);
  }
  var sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { global: { fetch: vaFetch } });

  var state = { trainings: [], trainers: [], view: 'trainings', loaded: false };
  var DONE = /^(completed?|cancell?ed|closed|done|not included)$/i;
  var FILTER_KEY = 'ssts.filters.v1';

  // ---------- helpers ----------
  // Nucleus QMS is one product: every 'Nucleus QM', 'Nucleus QMS', 'Nucleus Agency Operations' or 'Nucleus QM + Nucleus Agency Operations'
  // is shown as 'Nucleus QMS and Agency Operations' (00, Product names; Ronn 12/13). Display only - the data is unchanged.
  var QMS_RE = /\bNucleus\s+(?:QMS?|Agency\s+Operations)\b(?:\s*(?:\+|&|and)\s*(?:Nucleus\s+)?(?:Agency\s+Operations|QMS?)\b)?/gi;
  // A bare 'QM' (product column, notes) is shown as 'QMS' (Ronn 12/13: 'STOP USING QM'); IDs like QM-012 are left alone.
  function qmsName(s) { return String(s == null ? '' : s).replace(QMS_RE, 'Nucleus QMS and Agency Operations').replace(/\bQM\b(?!-\d)/g, 'QMS'); }
  function escAttr(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function esc(s) {
    return qmsName(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function safeUrl(u) { u = String(u || '').trim(); return /^https?:\/\//i.test(u) ? u : ''; }
  function todayIso() {
    var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function addDays(iso, n) { var d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso + 'T12:00:00');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function fmtRange(t) {
    if (!t.start_date && !t.end_date) return '<span class="muted">No date</span>';
    if (!t.end_date || t.end_date === t.start_date) return fmtDate(t.start_date || t.end_date);
    if (!t.start_date) return 'until ' + fmtDate(t.end_date);
    return fmtDate(t.start_date) + ' – ' + fmtDate(t.end_date);
  }
  function catClass(c) {
    c = String(c || '').toLowerCase();
    if (c.indexOf('free') === 0) return 'cat-free';
    if (c.indexOf('paid') === 0) return 'cat-paid';
    if (c.indexOf('rms') >= 0) return 'cat-rms';
    if (c.indexOf('qm') >= 0) return 'cat-qm';
    if (c.indexOf('sting') >= 0) return 'cat-sting';
    if (c.indexOf('product') === 0) return 'cat-product';
    return 'cat-other';
  }
  function isDone(t) { return DONE.test(String(t.status || '').trim()); }
  function endOf(t) { return t.end_date || t.start_date || ''; }
  function inProgress(t, today) { return t.start_date && t.start_date <= today && endOf(t) >= today && !isDone(t); }
  // "Current" = not finished: ends today or later, or undated and not marked done.
  function isCurrent(t, today) { var e = endOf(t); return e ? e >= today && !isDone(t) : !isDone(t); }
  function uniq(arr) {
    var seen = {}, out = [];
    arr.forEach(function (v) { v = String(v || '').trim(); if (v && !seen[v.toLowerCase()]) { seen[v.toLowerCase()] = 1; out.push(v); } });
    return out.sort(function (a, b) { return a.localeCompare(b); });
  }

  // ---------- auth ----------
  var CHOICE_KEY = 'ssts.chosen';
  function only(view) {
    ['loginView', 'gateView', 'appView'].forEach(function (id) { $(id).hidden = id !== view; });
  }
  function showLogin() { state.access = null; only('loginView'); $('loginForm').hidden = false; $('resetForm').hidden = true; }
  function showReset() { only('loginView'); $('loginForm').hidden = true; $('resetForm').hidden = false; }
  function gateMsg(html) { only('gateView'); $('gateMsg').innerHTML = html; }
  function choose(app) { try { sessionStorage.setItem(CHOICE_KEY, app); } catch (e) { /* ignore */ } }
  function chosen() { try { return sessionStorage.getItem(CHOICE_KEY); } catch (e) { return null; } }
  function openConference() { choose('conference'); location.href = cfg.CONFERENCE_URL; }

  // Decide which app this person sees: anyone with Training Status goes straight in (no app choice on the
  // training address, Ronn 11/26); conference only -> Conference Tracker.
  function routeSession(session) {
    $('userEmail').textContent = session.user.email || '';
    $('gateEmail').textContent = session.user.email || '';
    if (state.access) return state.access.nucleus_only ? enterNucleusOnly() : enterTraining();
    gateMsg('Checking your access…');
    sb.rpc('my_app_access').then(function (r) {
      if (r.error) throw r.error;
      var a = state.access = r.data || {};
      updateSwitch();
      if (a.nucleus_only) {
        enterNucleusOnly();
      } else if (a.training) {
        enterTraining();
      } else if (a.conference) {
        gateMsg('Opening Conference Tracker…');
        location.replace(cfg.CONFERENCE_URL);
      } else {
        gateMsg('Your account does not have access to Training Status or Conference Tracker yet. Ask Ronn Brigman to add you.');
      }
    }).catch(function (err) {
      state.access = null;
      gateMsg('Could not check your access: ' + esc(err.message || err));
    });
  }
  function enterTraining() {
    choose('training'); only('appView');
    if (!state.loaded) loadData();
    maybeStartTiles();
  }
  // Nucleus Projects only (Ronn 12/9: 1A 2A 3A 4A): straight to the Nucleus Projects page; Menu = Help, Set Up Face ID / Passkey,
  // Change Password, Sign Out. The database lets these accounts read the Nucleus Projects page and nothing else (ts_is_nucleus_viewer).
  var nucOnly = false;
  function enterNucleusOnly() {
    choose('training'); only('appView');
    if (nucOnly) return;
    nucOnly = true; document.body.classList.add('nuc-only');
    var box = document.createElement('div'); box.className = 'menu-btns'; box.id = 'nucAcct';
    box.appendChild($('passkeySetup')); box.appendChild($('changePwBtn'));
    var nav = document.querySelector('#menuPanel .menu-pages'); nav.parentNode.insertBefore(box, nav.nextSibling);
    box.parentNode.insertBefore($('pkMsg'), box.nextSibling); $('pkMsg').parentNode.insertBefore($('pwForm'), $('pkMsg').nextSibling);
    var t = document.querySelector('.tab[data-view="nuc"]'); if (t) t.click();
    setTimeout(maybeSetupTip, 1200);
  }
  // Switch App: administrators with both apps only; goes straight to the Conference Tracker (Ronn 11/18).
  $('switchApp').addEventListener('click', function () { openConference(); });
  $('gateSignOut').addEventListener('click', function () { sb.auth.signOut(); });

  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = $('loginMsg'); msg.className = 'msg'; msg.textContent = 'Signing in…';
    sb.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value }).then(function (r) {
      if (r.error) { msg.textContent = 'Sign-in failed: ' + r.error.message; return; }
      msg.textContent = '';
    });
  });
  $('forgotBtn').addEventListener('click', function () {
    var msg = $('loginMsg'); var email = $('email').value.trim();
    if (!email) { msg.className = 'msg'; msg.textContent = 'Enter your email above first.'; return; }
    sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }).then(function (r) {
      msg.className = r.error ? 'msg' : 'msg ok';
      msg.textContent = r.error ? r.error.message : 'If that email is on the team list, a reset link is on its way.';
    });
  });
  $('resetForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = $('resetMsg');
    sb.auth.updateUser({ password: $('newPassword').value }).then(function (r) {
      if (r.error) { msg.className = 'msg'; msg.textContent = r.error.message; return; }
      msg.className = 'msg ok'; msg.textContent = 'Password saved.';
      sb.auth.getSession().then(function (s) { if (s.data.session) routeSession(s.data.session); });
    });
  });
  $('signOut').addEventListener('click', function () {
    try { sessionStorage.removeItem(CHOICE_KEY); } catch (e) { /* ignore */ }
    sb.auth.signOut();
  });

  var recovering = /type=(recovery|invite)/.test(location.hash);
  sb.auth.onAuthStateChange(function (event, session) {
    if (event === 'PASSWORD_RECOVERY' || (recovering && session && event === 'SIGNED_IN')) { recovering = false; showReset(); return; }
    if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') return;
    if (session) routeSession(session);
    else { state.loaded = false; showLogin(); }
  });

  // ---------- data ----------
  function fetchAll(table, order) {
    var page = 1000, out = [];
    function next(from) {
      return sb.from(table).select('*').order(order).range(from, from + page - 1).then(function (r) {
        if (r.error) throw r.error;
        out = out.concat(r.data);
        return r.data.length === page ? next(from + page) : out;
      });
    }
    return next(0);
  }
  function loadData() {
    state.loaded = true;
    $('agencyList').innerHTML = '<div class="empty">Loading…</div>';
    Promise.resolve().then(function () {
      return Promise.all([
      fetchAll('ts_trainings', 'training_id'),
      fetchAll('ts_trainers', 'name'),
      sb.from('ts_sync_log').select('synced_at,note').order('synced_at', { ascending: false }).limit(1)
    ]);
    }).then(function (res) {
      if (!res) return;
      state.trainings = res[0];
      if (window.S2) window.S2.start(); // database move, Stage 3: the edit screens for app-kept trainings (edit.js); they do nothing for anyone the database does not answer
    // Trainers tab Role column (Ronn 12/17): a person counts as a trainer when their Role includes RMS, JMS, QMS or Hub.
    // Blank Role or the older word "Trainer" still counts, so nobody drops off before the master's Role values change.
    state.people = res[1];
    state.trainers = res[1].filter(function (r) { var ro = String(r.role || '').trim().toLowerCase(); return !ro || /rms|jms|qms|hub|trainer/.test(ro); });
      var last = res[2].data && res[2].data[0];
      $('syncInfo').textContent = last
        ? 'Synced from master sheet ' + new Date(last.synced_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
        : 'Not synced yet';
      if (!mineTouched && typeof defaultMine === 'function') { state.mine = defaultMine(); document.querySelectorAll('.mine-btn').forEach(function (b) { b.textContent = mineLabel(b); b.classList.toggle('on', mineLabel(b) !== 'Show My Projects' && !!state.mine); }); }
      buildFilterOptions(); restoreFilters(); render();
    }).catch(function (err) {
      state.loaded = false;
      $('agencyList').innerHTML = '<div class="empty">Could not load data: ' + esc(err.message || err) + '</div>';
    });
  }

  // ---------- filters ----------
  var F = ['fDate', 'fFrom', 'fTo', 'fState', 'fTrainer', 'fCategory', 'fProduct', 'fStatus', 'fPM', 'fSearch', 'fSort', 'fSortDir'];
function nameList(v) { return String(v || '').split(/[,;&\/]| and /i).map(function (s) { return s.trim(); }).filter(String); }
function pmList(t) { return nameList(t.pm); }
// A project may have a lead and a 2nd PM, and a lead and a 2nd trainer; the first name is the lead (Ronn 1/2/2027; replaces "never a co-PM" of 12/8). Each on its own line.
function nth(i) { return i === 0 ? '' : i === 1 ? '2nd ' : i === 2 ? '3rd ' : (i + 1) + 'th '; }
function whoLines(label, v, none) {
  var n = nameList(v); if (!n.length) return none ? '<span class="nuc-line"><strong>' + label + ':</strong> ' + none + '</span>' : '';
  return n.map(function (x, i) { return '<span class="nuc-line"><strong>' + nth(i) + label + ':</strong> ' + esc(x) + '</span>'; }).join('');
}
// Products that share one portal project are separate records, linked by the number (Ronn 1/2/2027). Worked out from the number each time; nothing is stored twice.
function prodShown(t) { return { rms: 'Nucleus RMS', qms: 'Nucleus QMS and Agency Operations', sting: 'Nucleus STING', animal: 'Nucleus Animal Services' }[trainKind(t)] || [t.category, t.product].filter(String).join(' '); }
function portalNo(t) { var p = String(t.portal_project || '').trim(); return /^\d+$/.test(p) ? p : ''; }
function shareLine(t) {
  var p = portalNo(t); if (!p) return '';
  var o = state.trainings.filter(function (x) { return x.training_id !== t.training_id && portalNo(x) === p; }); if (!o.length) return '';
  return '<span class="nuc-line"><strong>Shares Portal ' + esc(p) + ' With:</strong> ' + o.map(function (x) {
    var ag = String(x.agency_std || x.agency || ''), same = ag.toLowerCase() === String(t.agency_std || t.agency || '').toLowerCase();
    return '<button type="button" class="ghost small" data-jump="' + escAttr(x.training_id) + '">' + esc((same ? '' : ag + ' - ') + prodShown(x)) + '</button>'; }).join(' ') + '</span>';
}
  function fillSelect(id, label, values) {
    var el = $(id), cur = el.value;
    el.innerHTML = '<option value="">All ' + esc(label) + '</option>' +
      values.map(function (v) { return '<option value="' + escAttr(v) + '">' + esc(v) + '</option>'; }).join('');
    if (cur && values.indexOf(cur) >= 0) el.value = cur;
  }
  function buildFilterOptions() {
    var T = state.trainings;
    fillSelect('fState', 'states', uniq(T.map(function (t) { return t.state; })));
    var names = [].concat.apply([], T.map(function (t) { return t.trainer_list || []; }))
      .concat(state.trainers.filter(function (r) { return r.active; }).map(function (r) { return r.name; }));
    fillSelect('fTrainer', 'trainers', uniq(names));
    $('fTrainer').insertAdjacentHTML('beforeend', '<option value="__none">— Unassigned —</option>');
    fillSelect('fCategory', 'categories', uniq(['Free', 'Paid', 'Nucleus RMS Upgrade', 'Nucleus QM Upgrade', 'STING Upgrade', 'Product', 'Other']
      .concat(T.map(function (t) { return t.category; }))));
    fillSelect('fProduct', 'products', uniq(T.map(function (t) { return t.product; })));
    fillSelect('fStatus', 'statuses', uniq(T.map(function (t) { return t.status; })));
fillSelect('fPM', 'PMs', uniq([].concat.apply([], T.map(pmList))));
  }
  function saveFilters() {
    var o = {}; F.forEach(function (id) { o[id] = $(id).value; });
    try { localStorage.setItem(FILTER_KEY, JSON.stringify(o)); } catch (e) { /* ignore */ }
  }
  function restoreFilters() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(FILTER_KEY) || 'null'); } catch (e) { o = null; }
    if (o) F.forEach(function (id) {
      if (o[id] == null) return;
      var el = $(id);
      if (el.tagName === 'SELECT' && !Array.prototype.some.call(el.options, function (op) { return op.value === o[id]; })) return;
      el.value = o[id];
    });
    toggleRange();
  }
  function toggleRange() {
    var on = $('fDate').value === 'range';
    document.querySelectorAll('.range').forEach(function (l) { l.hidden = !on; });
  }
  F.forEach(function (id) {
    $(id).addEventListener(id === 'fSearch' ? 'input' : 'change', function () { toggleRange(); saveFilters(); render(); });
  });
  $('clearFilters').addEventListener('click', function () {
    F.forEach(function (id) { $(id).value = ''; }); $('fDate').value = 'current';
    toggleRange(); saveFilters(); render();
  });

  function matchDate(t, mode, today) {
    var s = t.start_date || t.end_date, e = endOf(t);
    switch (mode) {
      case 'all': return true;
      case 'current': return isCurrent(t, today);
      case 'past': return !!e && e < today;
      case 'nodate': return !s;
      case 'month': {
        var m0 = today.slice(0, 8) + '01', m1 = addDays(addDays(m0, 32).slice(0, 8) + '01', -1);
        return !!s && s <= m1 && e >= m0;
      }
      case 'next30': return !!s && s <= addDays(today, 30) && e >= today;
      case 'range': {
        var from = $('fFrom').value, to = $('fTo').value;
        if (!s) return false;
        return (!from || e >= from) && (!to || s <= to);
      }
    }
    return true;
  }
  // Trainings page choice list (Ronn 12/13, 3A): which kinds of training show there. Free and Paid are Classic RMS and have their own page
  // (Classic Free and Paid, Ronn 12/13, 4); they are off the Trainings page unless ticked. Completed shows everything (5B).
  // Completed has its own list, every kind ticked by default (Ronn 12/13: 'Completed should have a list of all items to choose from').
  var INC_DEFAULT = ['rms', 'qms', 'sting', 'animal'], INC_ALL = ['rms', 'qms', 'sting', 'animal', 'free', 'paid'];
  function incKey() { return state.view === 'completed' ? 'ssts.include.completed.v1' : 'ssts.include.v1'; }
  function trainKind(t) {
    var c = String(t.category || '').toLowerCase();
    if (/^free\b/.test(c)) return 'free';
    if (/^paid\b/.test(c)) return 'paid';
    if (/sting/.test(c)) return 'sting';
    if (/animal/.test(c)) return 'animal';
    if (/\bqms?\b|agency\s+operations/.test(c)) return 'qms';
    if (/\brms\b|nucleus/.test(c)) return 'rms';
    return 'other';
  }
  function incGet() {
    var v = null; try { v = JSON.parse(localStorage.getItem(incKey()) || 'null'); } catch (e) { v = null; }
    return Array.isArray(v) ? v : (state.view === 'completed' ? INC_ALL : INC_DEFAULT).slice();
  }
  function incCount() { var all = document.querySelectorAll('#incBox input[data-kind]'), on = 0; all.forEach(function (i) { if (i.checked) on++; }); $('incCount').textContent = on + ' of ' + all.length; }
  function incShow() { var v = incGet(); document.querySelectorAll('#incBox input[data-kind]').forEach(function (i) { i.checked = v.indexOf(i.dataset.kind) >= 0; }); incCount(); }
  function incSave() {
    var v = []; document.querySelectorAll('#incBox input[data-kind]').forEach(function (i) { if (i.checked) v.push(i.dataset.kind); });
    try { localStorage.setItem(incKey(), JSON.stringify(v)); } catch (e) { /* ignore */ }
    incCount();
  }
  document.querySelectorAll('#incBox input[data-kind]').forEach(function (i) { i.addEventListener('change', function () { incSave(); render(); }); });
  incShow();
  function filtered(other) { // other = true: the same filters, but only projects that are NOT the person's (or the selected trainers')
    var today = todayIso(), v = {
      date: $('fDate').value || 'current', state: $('fState').value, trainer: $('fTrainer').value,
      cat: $('fCategory').value, prod: $('fProduct').value, status: $('fStatus').value, pm: $('fPM').value,
      q: $('fSearch').value.trim().toLowerCase()
    };
    var lc = function (x) { return String(x || '').toLowerCase(); };
    var page = state.view === 'completed' ? 'completed' : 'active', inc = incGet();
    return state.trainings.filter(function (t) {
      if ((page === 'completed') !== isDone(t)) return false; // Ronn 12/16, 1A: Cancelled (and Done, Not Included) show on Completed with their status
      var kind = trainKind(t);
      if (state.view === 'classic' && kind !== 'free' && kind !== 'paid') return false;
      if ((state.view === 'trainings' || state.view === 'completed') && kind !== 'other' && inc.indexOf(kind) < 0) return false;
      // Trainings and Free and Paid pages (Ronn 12/16, 2A): an unfinished training stays until it is marked Complete or Cancelled, even after its last date.
      var keep = (state.view === 'trainings' || state.view === 'classic') && v.date === 'current' && !isDone(t);
      if (!keep && !matchDate(t, page === 'completed' && v.date === 'current' ? 'all' : v.date, today)) return false;
      if (state.mine) { var isMine = (t.trainer_list || []).some(function (n) { return state.mine.indexOf(lc(n)) >= 0; }); if (other ? isMine : !isMine) return false; }
      if (v.state && lc(t.state) !== lc(v.state)) return false;
      if (v.cat && lc(t.category) !== lc(v.cat)) return false;
      if (v.prod && lc(t.product) !== lc(v.prod)) return false;
      if (v.status && lc(t.status) !== lc(v.status)) return false;
if (v.pm && !pmList(t).some(function (n) { return lc(n) === lc(v.pm); })) return false;
      if (v.trainer === '__none') { if ((t.trainer_list || []).length) return false; }
      else if (v.trainer && !(t.trainer_list || []).some(function (n) { return lc(n) === lc(v.trainer); })) return false;
      if (v.q) {
        var hay = [t.training_id, t.agency, t.agency_std, t.state, t.category, t.product, t.trainers, t.status, t.notes, t.portal_project, t.source_ref, t.pm].join(' '); hay = (hay + ' ' + qmsName(hay)).toLowerCase();
        if (hay.indexOf(v.q) < 0) return false;
      }
      return true;
    });
  }

  // ---------- render ----------
  function render() {
    if (state.view === 'trainings' || state.view === 'completed' || state.view === 'classic') renderTrainings(); else renderTrainers();
  }
  window.S2app = { render: function () { render(); }, state: state, todayIso: todayIso, sb: sb, viewAs: function () { return (typeof va !== 'undefined' && va && va.on && va.person) ? (va.person.name || va.person.email || 'Impersonate') : null; } }; // hook for the edit screens (edit.js)
  function trainingRow(t, today) {
    var links = [];
    var dl = safeUrl(t.drive_link); if (dl) links.push('<a href="' + esc(dl) + '" target="_blank" rel="noopener">Drive</a>');
    var pp = safeUrl(t.portal_project);
    if (pp) links.push('<a href="' + esc(pp) + '" target="_blank" rel="noopener">Portal</a>');
    else if (/^y(es)?$/i.test(String(t.portal_project).trim())) links.push('<span class="muted">In portal</span>');
    else if (t.portal_project) links.push('<span class="muted">Portal: ' + esc(t.portal_project) + '</span>');
    return '<tr class="t-row" title="Tap to show notes">' +
      '<td class="nowrap"><span class="tw"></span>' + fmtRange(t) + (window.S2 ? S2.mark(t) : '') + (inProgress(t, today) ? ' <span class="chip badge-now">Now</span>' : '') + '</td>' +
      '<td>' + (t.category ? '<span class="chip cat ' + catClass(t.category) + '">' + esc(t.category) + '</span>' : '') + '</td>' +
      '<td>' + esc(t.product) + '</td>' +
      '<td>' + (t.trainers ? esc(t.trainers) : '<span class="warn">Unassigned</span>') + '</td>' +
      '<td>' + esc(t.status) + '</td>' +
      '<td>' + esc(t.pm) + '</td>' +
      '<td>' + esc(t.delivery) + '</td>' +
      '<td class="nowrap small">' + links.join(' · ') + '<div class="muted">' + esc(t.training_id) + '</div></td>' +
      '</tr><tr class="t-detail" hidden><td colspan="8">' + notesBox(t) + '</td></tr>';
  }
  // Show My Projects / Select Trainer(s) (Ronn 12/27, 1A 2A 4B): the person's own projects stay on top, and a closed
  // "Other Projects" section below holds the rest. Both follow the page's filters, layout and sort.
  function renderTrainings() {
    var today = todayIso(), a = trainCards(filtered(), today), o = state.mine ? trainCards(filtered(true), today) : null;
    $('tSummary').textContent = a.count + ' training' + (a.count === 1 ? '' : 's') + ' across ' +
      a.agencies + ' agenc' + (a.agencies === 1 ? 'y' : 'ies') + ' (of ' + state.trainings.length + ' total)' + (o ? ' \u00b7 ' + o.count + ' other' : '');
    var none = '<div class="empty card">' + (state.trainings.length ? 'No trainings match these filters.' : 'No data yet \u2014 the master sheet has not been synced.') + '</div>';
    if (!o) { $('agencyList').innerHTML = a.html || none; return; }
    $('agencyList').innerHTML = '<div class="oth-head"><span class="pm-sec-t">' + (me.admin ? 'Selected Trainers\u2019 Projects' : 'My Projects') + '</span><span class="chip">' + a.count + '</span></div>' +
      (a.html || '<div class="empty card">None match these filters.</div>') +
      '<details class="pm-sec oth-sec"' + (state.otherOpen ? ' open' : '') + '><summary><span class="pm-sec-t">Other Projects</span><span class="chip">' + o.count + '</span></summary>' +
      (o.html || '<div class="empty card">None match these filters.</div>') + '</details>';
    var d = document.querySelector('#agencyList details.oth-sec'); if (d) d.addEventListener('toggle', function () { state.otherOpen = d.open; });
  }
  function trainCards(list, today) {
    var groups = {};
    list.forEach(function (t) { var k = (t.agency_std || t.agency || '(No agency)') + (t.state ? ' (' + t.state + ')' : ''); (groups[k] = groups[k] || []).push(t); });
    Object.keys(groups).forEach(function (k) { groups[k].sort(function (x, y) { return cmpTrain(x, y) || idCmp(x, y); }); });
    var names = Object.keys(groups).sort(cmpGroups(groups));
    return { count: list.length, agencies: names.length, html: names.length ? trainCardsHtml(names, groups, today) : '' };
  }
  function trainCardsHtml(names, groups, today) {
    // Layout (Ronn 12/14, pages keep their own defaults): Trainings and Free and Paid Trainings start with one card per product;
    // Completed keeps its earlier one card per agency (a row per training). The other layout is a choice on each page.
    if (pageLayout() === 'agency') {
    // One Card per Agency layout on Trainings, Free and Paid Trainings and Completed (Ronn 12/18, 1A 2A): inside an opened agency each training's items are stacked as rows (label: value), not table columns; its Notes section (with Add Project Note) is sits below them: the notes start collapsed behind Show Notes (n), while + Add Project Note stays visible (Ronn 12/19).
    var openC = names.length <= 8;
    return names.map(function (n) {
      var rows = groups[n];
      var st = uniq(rows.map(function (t) { return t.state; })).join(', ');
      var cats = uniq(rows.map(function (t) { return t.category; }));
      return '<details class="agency card"' + (openC ? ' open' : '') + '><summary>' +
        '<span class="agency-name">' + esc(n) + '</span>' +
        (st ? '<span class="chip">' + esc(st) + '</span>' : '') +
        '<span class="muted small">' + rows.length + ' training' + (rows.length === 1 ? '' : 's') + '</span>' +
        cats.map(function (c) { return '<span class="chip cat ' + catClass(c) + '">' + esc(c) + '</span>'; }).join('') + (window.S2 ? S2.summaryChips(rows) : '') +
        '</summary>' + rows.map(function (t) {
          var links = [];
          var dl = safeUrl(t.drive_link); if (dl) links.push('<a href="' + esc(dl) + '" target="_blank" rel="noopener">Drive</a>');
          var pp = safeUrl(t.portal_project);
          if (pp) links.push('<a href="' + esc(pp) + '" target="_blank" rel="noopener">Portal</a>');
          else if (/^y(es)?$/i.test(String(t.portal_project).trim())) links.push('<span class="muted">In portal</span>');
          else if (t.portal_project) links.push('<span class="muted">Portal: ' + esc(t.portal_project) + '</span>');
          var line = function (label, v) { return v ? '<span class="nuc-line"><strong>' + label + ':</strong> ' + v + '</span>' : ''; };
          return '<div class="t-item" data-tid="' + escAttr(t.training_id) + '"><div class="t-item-rows"><span class="nuc-lines">' +
            line('Date', (window.S2 && S2.dateHtml(t)) || (fmtRange(t) + (inProgress(t, today) ? ' <span class="chip badge-now">Now</span>' : ''))) +
            line('Category', t.category ? '<span class="chip cat ' + catClass(t.category) + '">' + esc(t.category) + '</span>' : '') +
            line('Product', esc(t.product)) +
            whoLines('Trainer', t.trainers, '<span class="warn">Unassigned</span>') +
            line('Status', (window.S2 && S2.statusHtml(t)) || esc(t.status)) +
            whoLines('PM', t.pm) +
            line('Delivery', esc(t.delivery)) + shareLine(t) + (window.S2 ? S2.extras(t, 'agency') : '') +
            '<span class="nuc-line small">' + links.join(' · ') + (links.length ? ' · ' : '') + '<span class="muted">' + esc(t.training_id) + '</span></span>' +
            '</span></div><div class="t-item-notes t-notes-closed"><button type="button" class="ghost small t-notes-toggle" data-n="' + noteCount(t) + '">\u25B8 Project Notes (' + noteCount(t) + ')</button>' + notesBox(t) + '</div></div>';
        }).join('') + '</details>';
    }).join('');
    }
    // One card per training (product); an agency's cards stay together, in the page's sort order (Ronn 12/13, 2A).
    return names.map(function (n) {
      return groups[n].map(function (t) {
        var links = [];
        var dl = safeUrl(t.drive_link); if (dl) links.push('<a href="' + esc(dl) + '" target="_blank" rel="noopener">Drive</a>');
        var pp = safeUrl(t.portal_project);
        if (pp) links.push('<a href="' + esc(pp) + '" target="_blank" rel="noopener">Portal</a>');
        else if (/^y(es)?$/i.test(String(t.portal_project).trim())) links.push('<span class="muted">In portal</span>');
        else if (t.portal_project) links.push('<span class="muted">Portal: ' + esc(t.portal_project) + '</span>');
        var what = t.category ? esc(t.category) : esc(t.product || ''); // title names the training once; the product is not repeated (Ronn 12/13)
        var nx = trainNextEvent(t, today);
        return '<details class="agency card t-card" data-tid="' + escAttr(t.training_id) + '"><summary>' +
          '<span class="agency-name">' + esc(n) + (what ? ' <span class="nuc-pg">– ' + what + '</span>' : '') + '</span>' +
          '<span class="chip">' + esc(t.status || 'No status') + '</span>' +
          '<span class="nuc-lines"><span class="nuc-line"><strong>Next:</strong> ' + (nx ? esc(nx.label) + ' ' + esc(fmtDate(nx.d)) + (nx.end !== nx.d ? ' to ' + esc(fmtDate(nx.end)) : '') + (nx.d <= today ? ' <span class="chip badge-now">Now</span>' : '') : '<span class="muted">No upcoming date</span>') + (window.S2 ? S2.mark(t) : '') + '</span>' +
          whoLines('PM', t.pm, 'not set') +
          whoLines('Trainer', t.trainers, '<span class="warn">Unassigned</span>') +
          (t.delivery ? '<span class="nuc-line"><strong>Delivery:</strong> ' + esc(t.delivery) + '</span>' : '') + shareLine(t) + (window.S2 ? S2.extras(t, 'product') : '') +
          '<span class="nuc-line small">' + links.join(' · ') + (links.length ? ' · ' : '') + '<span class="muted">' + esc(t.training_id) + '</span></span></span>' +
          '</summary><div class="pm-body">' + notesBox(t) + '</div></details>';
      }).join('');
    }).join('');
  }
  $('expandAll').addEventListener('click', function () { document.querySelectorAll('details.agency').forEach(function (d) { d.open = true; }); });
  $('collapseAll').addEventListener('click', function () { document.querySelectorAll('details.agency').forEach(function (d) { d.open = false; }); });

// Tap a product on the Shares Portal line: its own record opens. If the page's filters hide it, they are reset first, and the person is told.
function jumpTo(id) {
  var t = state.trainings.filter(function (x) { return x.training_id === id; })[0]; if (!t) return;
  var kind = trainKind(t), view = isDone(t) ? 'completed' : (kind === 'free' || kind === 'paid') ? 'classic' : 'trainings', said = '';
  var card = function () { return Array.prototype.filter.call(document.querySelectorAll('#agencyList [data-tid]'), function (e) { return e.dataset.tid === id; })[0]; };
  if (state.view !== view) { var tab = document.querySelector('.tab[data-view="' + view + '"]'); if (tab) tab.click(); said = 'This one is on the ' + PAGE_NAMES[view] + ' page.'; }
  var box = view === 'classic' ? null : document.querySelector('#incBox input[data-kind="' + kind + '"]');
  if (!card() && box && !box.checked) { box.checked = true; incSave(); render(); said = prodShown(t) + ' was added to Products Shown.'; }
  if (!card()) { $('clearFilters').click(); said = 'The filters were reset to show this one.'; }
  var el = card(); if (!el) return;
  for (var p = el; p && p.id !== 'agencyList'; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true;
  el.scrollIntoView({ block: 'center' }); el.style.outline = '3px solid #2563eb'; setTimeout(function () { el.style.outline = ''; }, 2500);
  if (said && window.S2 && S2.toast) S2.toast(said);
}
document.addEventListener('click', function (e) {
  var b = e.target.closest ? e.target.closest('[data-jump]') : null; if (!b) return;
  e.preventDefault(); e.stopPropagation(); jumpTo(b.dataset.jump);
}, true);

// Trainers page: one collapsible card per trainer (Ronn 11/15).
function renderTrainers() {
var today = todayIso(), showInactive = $('showInactive').checked;
var byName = {}, unassigned = [];
var trMine = (me.admin || mineTouched) ? state.mine : null; // Ronn 12/27, 1A: the Trainers page is left as it is; the new default does not narrow it
state.trainers.forEach(function (r) { byName[r.name.toLowerCase()] = { info: r, items: [] }; });
state.trainings.forEach(function (t) {
if (isDone(t)) return; // Ronn 12/16: a past date never hides an unfinished training
if (!(t.trainer_list || []).length) { unassigned.push(t); return; } // Ronn 12/18: no trainer yet -> the Unassigned card
(t.trainer_list || []).forEach(function (n) {
var k = n.toLowerCase();
if (!byName[k]) byName[k] = { info: { name: n, active: true, missing: true }, items: [] };
byName[k].items.push(t);
});
});
var people = Object.keys(byName).map(function (k) { return byName[k]; })
.filter(function (p) { return showInactive || p.info.active || p.items.length; })
.filter(function (p) { return !trMine || trMine.indexOf(p.info.name.toLowerCase()) >= 0; })
.sort(function (a, b) { return b.items.length - a.items.length || a.info.name.localeCompare(b.info.name); });
var busy = people.filter(function (p) { return p.items.length; }).length;
// Unassigned card (Ronn 12/18): every unfinished training with no trainer, listed last; not shown with Show My Projects / Select Trainer(s).
if (unassigned.length && !trMine) people.push({ info: { name: 'Unassigned', unassigned: true }, items: unassigned });
$('rSummary').textContent = (people.length - (unassigned.length && !trMine ? 1 : 0)) + ' trainers · ' + busy + ' with current assignments' + (unassigned.length && !trMine ? ' · ' + unassigned.length + ' unassigned' : '');
if (!people.length) { $('trainerList').innerHTML = '<div class="empty card">No trainers yet — the master sheet has not been synced.</div>'; return; }
$('trainerList').innerHTML = people.map(function (p) {
var r = p.info;
var items = p.items.sort(function (a, b) { return (a.start_date || '9999').localeCompare(b.start_date || '9999') || idCmp(a, b); });
var now = items.filter(function (t) { return inProgress(t, today); }).length;
return '<details class="agency card trainer"><summary>' +
'<span class="agency-name">' + esc(r.name) + '</span>' +
'<span class="chip">' + items.length + (r.unassigned ? ' with no trainer' : ' current') + '</span>' +
(now ? '<span class="chip badge-now">' + now + ' now</span>' : '') +
(r.active === false ? '<span class="chip">Inactive</span>' : '') +
(r.missing ? '<span class="warn">Not on the Trainers tab</span>' : '') +
'</summary><div class="trainer-body">' +
'<div class="meta">' + (r.unassigned ? 'Unfinished trainings with no trainer on the master sheet yet.' : [r.email ? '<a href="mailto:' + esc(r.email) + '">' + esc(r.email) + '</a>' : '', esc(r.products)].filter(String).join(' · ')) +
(r.missing ? '<div class="warn">Named on a training but not on the Trainers tab of the master sheet</div>' : '') + '</div>' +
(items.length ? '<ul>' + items.map(function (t) {
return '<li><div class="line1"><strong>' + esc(t.agency_std || t.agency) + '</strong><span class="small">' + fmtRange(t) + (window.S2 ? S2.mark(t) : '') +
(inProgress(t, today) ? ' <span class="chip badge-now">Now</span>' : '') + '</span></div>' +
'<div class="line2">' + [t.category ? '<span class="chip cat ' + catClass(t.category) + '">' + esc(t.category) + '</span>' : '',
esc(t.product), esc(t.state), esc(t.delivery), esc(t.status)].filter(String).join(' · ') + '</div>' +
((t.trainer_list || []).length > 1 ? '<div class="line2 small">' + whoLines('Trainer', (t.trainer_list || []).join(', ')) + '</div>' : '') +
(r.unassigned && t.pm ? '<div class="line2 small">' + whoLines('PM', t.pm) + '</div>' : '') + '</li>';
}).join('') + '</ul>' : '<div class="muted small">No current assignments.</div>') + '</div></details>';
}).join('');
}
  $('showInactive').addEventListener('change', renderTrainers);
  $('trExpand').addEventListener('click', function () { document.querySelectorAll('details.trainer').forEach(function (d) { d.open = true; }); });
  $('trCollapse').addEventListener('click', function () { document.querySelectorAll('details.trainer').forEach(function (d) { d.open = false; }); });

  // ---------- tabs ----------
  // Per-page defaults (Ronn 12/14): sort - Trainings and Free and Paid Trainings 'Next Date, then Date Signed', Completed 'Date Signed'
  // (its default before 12/13); layout - Completed 'agency', the others 'product'. A saved My Settings sort still applies to every page.
  var viewTouched = {}, layoutPick = {}, prefsSortSaved = false;
  function pageSortDefault(v) { v = v || state.view; if (prefsSortSaved && typeof prefs !== 'undefined') return prefs.sort_default; return v === 'completed' ? 'signed' : v === 'classic' ? 'nextsa' : 'next'; }
  function pageLayoutDefault(v) { v = v || state.view; return v === 'trainings' ? 'product' : 'agency'; } // Free and Paid Trainings: one card per agency (Ronn 12/14)
  function pageLayout() { return layoutPick[state.view] || pageLayoutDefault(); }
  function setView(v) {
    state.view = v;
    if (!viewTouched[v] && $('fSort')) $('fSort').value = pageSortDefault(v);
    if ($('fLayout')) $('fLayout').value = pageLayout();
    document.querySelectorAll('.tab').forEach(function (b) {
      var on = b.dataset.view === v; b.classList.toggle('active', on); b.setAttribute('aria-selected', on);
    });
    $('trainingsView').hidden = v !== 'trainings' && v !== 'completed' && v !== 'classic';
    $('incBox').hidden = v !== 'trainings' && v !== 'completed';
    incShow();
    $('trainersView').hidden = v !== 'trainers';
    if (location.hash !== '#' + v && !/access_token|type=/.test(location.hash)) history.replaceState(null, '', '#' + v);
    if (state.loaded) render();
  }
  $('fSort').addEventListener('change', function () { viewTouched[state.view] = true; });
  $('fLayout').addEventListener('change', function () { layoutPick[state.view] = $('fLayout').value; render(); });
  document.querySelectorAll('.tab').forEach(function (b) { b.addEventListener('click', function () { setView(b.dataset.view); }); });
  setView({ '#trainers': 'trainers', '#completed': 'completed', '#classic': 'classic' }[location.hash] || 'trainings');
// ---------- Face ID / passkey sign-in and Help (added 2026-11-15) ----------
var canPasskey = !!(window.PublicKeyCredential && sb.auth.signInWithPasskey && sb.auth.registerPasskey);
if (!canPasskey) { $('passkeyBtn').hidden = true; $('passkeySetup').hidden = true; }
function pkCancelled(err) { return /abort|notallowed|cancel/i.test(String(err.code || '') + ' ' + err.message + ' ' + String((err.cause && err.cause.name) || '')); }
$('passkeyBtn').addEventListener('click', function () {
var msg = $('loginMsg'); msg.className = 'msg'; msg.textContent = 'Waiting for Face ID or passkey…';
sb.auth.signInWithPasskey().then(function (r) {
if (r.error) {
msg.textContent = pkCancelled(r.error) ? 'Face ID / passkey sign-in was cancelled.'
: 'Face ID / passkey sign-in did not work on this device. Sign in with your password, then tap Set Up Face ID / Passkey in My Settings.';
return;
}
msg.textContent = '';
try { localStorage.setItem('ts-passkey-set', '1'); } catch (e) { /* ignore */ }
}).catch(function (err) { msg.textContent = 'Face ID / passkey sign-in did not work: ' + (err.message || err); });
});
$('passkeySetup').addEventListener('click', function () {
var m = $('pkMsg'); m.className = 'small'; m.textContent = 'Setting up…';
sb.auth.registerPasskey().then(function (r) {
if (r.error) {
var t = String(r.error.code || '') + ' ' + r.error.message;
if (pkAlready(r.error)) { m.textContent = 'Face ID is already set up on this device.'; try { localStorage.setItem('ts-passkey-set', '1'); } catch (e) { /* ignore */ } return; }
m.className = 'small warn';
m.textContent = pkCancelled(r.error) ? 'Set-up was cancelled.'
: /disabled|not enabled|not_found|404/i.test(t) ? 'Face ID / passkey sign-in is not turned on for this app yet.'
: 'Face ID / passkey could not be set up on this device.';
return;
}
m.textContent = 'Done. Next time, tap "Sign In with Face ID or Passkey".';
try { localStorage.setItem('ts-passkey-set', '1'); } catch (e) { /* ignore */ }
}).catch(function (err) { m.className = 'small warn'; m.textContent = 'Could not set up: ' + (err.message || err); });
});

sb.auth.onAuthStateChange(function (event) {
if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') $('helpPage').hidden = true;
});
var helpReturn = null;
function openHelp() {
helpReturn = ['loginView', 'gateView', 'appView'].filter(function (id) { return !$(id).hidden; })[0] || 'loginView';
$(helpReturn).hidden = true; $('helpPage').hidden = false; window.scrollTo(0, 0);
}
$('helpBtn').addEventListener('click', openHelp);
$('helpLink').addEventListener('click', openHelp);
$('helpBack').addEventListener('click', function () {
$('helpPage').hidden = true; $(helpReturn || 'loginView').hidden = false; window.scrollTo(0, 0);
});
// ---------- Users: managed in the Conference Tracker (Ronn 11/15) ----------
// The owner's Users page is now a link to the shared Users page in the Conference Tracker (Menu > Admin > Users).
function setOwner(on) {
$('usersTab').hidden = !on;
if (!on) { $('usersView').hidden = true; if (state.view === 'users') setView('trainings'); }
}
sb.auth.onAuthStateChange(function (event, session) {
if (!session) { setOwner(false); return; }
if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && !va.on) {
sb.rpc('is_owner_user').then(function (r) { setOwner(!r.error && r.data === true); });
}
});
document.querySelectorAll('.tab').forEach(function (b) {
b.addEventListener('click', function () { $('usersView').hidden = b.dataset.view !== 'users'; });
});

// ---------- Menu button and Day / Night (added 2026-11-15) ----------
var THEME_KEY = 'ssts.theme';
var darkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function themeChoice() { try { return localStorage.getItem(THEME_KEY) || 'light'; } catch (e) { return 'light'; } }
function applyTheme(choice) {
if (choice) { try { localStorage.setItem(THEME_KEY, choice); } catch (e) { /* ignore */ } } else { choice = themeChoice(); }
var night = choice === 'dark' || (choice === 'auto' && darkMq && darkMq.matches);
document.documentElement.setAttribute('data-theme', night ? 'dark' : 'light');
$('themeBtn').textContent = night ? '☀︎' : '☾';
$('themeBtn').title = night ? 'Switch to Day' : 'Switch to Night';
document.querySelectorAll('[data-theme-choice]').forEach(function (b) { b.classList.toggle('on', b.dataset.themeChoice === choice); });
}
if (darkMq && darkMq.addEventListener) darkMq.addEventListener('change', function () { if (themeChoice() === 'auto') applyTheme(); });
$('themeBtn').addEventListener('click', function () {
applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
});
document.querySelectorAll('[data-theme-choice]').forEach(function (b) {
b.addEventListener('click', function () { applyTheme(b.dataset.themeChoice); });
});
applyTheme();

var PAGE_NAMES = { trainings: 'Trainings', classic: 'Free and Paid Trainings', trainers: 'Trainers', users: 'Users', settings: 'My Settings' };
function openMenu(on) {
$('menuPanel').hidden = !on;
$('menuBtn').setAttribute('aria-expanded', on ? 'true' : 'false');
}
$('menuBtn').addEventListener('click', function (e) { e.stopPropagation(); openMenu($('menuPanel').hidden); });
document.addEventListener('click', function (e) {
if (!$('menuPanel').hidden && !$('menuPanel').contains(e.target) && e.target !== $('menuBtn')) openMenu(false);
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') openMenu(false); });
document.querySelectorAll('.tab').forEach(function (b) {
b.addEventListener('click', function () { $('pageName').textContent = PAGE_NAMES[b.dataset.view] || ''; openMenu(false); window.scrollTo(0, 0); });
});
$('pageName').textContent = PAGE_NAMES[state.view] || '';
$('helpBtn').addEventListener('click', function () { openMenu(false); });
$('signOut').addEventListener('click', function () { openMenu(false); });
$('switchApp').addEventListener('click', function () { openMenu(false); });

$('changePwBtn').addEventListener('click', function () { $('pwForm').hidden = !$('pwForm').hidden; $('pwMsg').textContent = ''; });
$('pwForm').addEventListener('submit', function (e) {
e.preventDefault();
var m = $('pwMsg'); m.className = 'msg'; m.textContent = 'Saving…';
sb.auth.updateUser({ password: $('pwNew').value }).then(function (r) {
if (r.error) { m.textContent = 'Not changed: ' + r.error.message; return; }
m.className = 'msg ok'; m.textContent = 'Password changed.'; $('pwNew').value = '';
});
});
// ---------- PM Projects page (added 2026-11-15; renamed from Active PM Projects, Ronn 12/18) ----------
// Two collapsible sections (Ronn 12/18): Completed first (starts closed), then Active (starts open).
// Completed = Complete/Completed/Project Completed/Cancelled/Closed/Done/Not Included. On Hold stays hidden (Ronn 11/9 1B, 12/18 B). Dates ignored.
PAGE_NAMES.pm = 'PM Projects';
var pmState = { rows: [], loaded: false, open: { done: false, act: true } };
var PM_DONE = /^(project\s+)?(completed?|cancell?ed|closed|done|not included)$/i, PM_HOLD = /hold/i;
function pmHold(r) { return PM_HOLD.test(String(r.project_status || '')); }
function pmDone(r) { return !pmHold(r) && PM_DONE.test(String(r.project_status || '').trim()); }
function pmShown(r) { return !pmHold(r); }
function loadPm() {
$('pmList').innerHTML = '<div class="empty">Loading…</div>';
sb.from('ts_pm_projects').select('*').order('project').then(function (r) {
if (r.error) throw r.error;
pmState.rows = r.data || []; pmState.loaded = true;
var act = pmState.rows.filter(pmShown);
fillSelect('pmState', 'states', uniq(act.map(function (x) { return x.state; })));
fillSelect('pmStatus', 'statuses', uniq(act.map(function (x) { return x.project_status; })));
fillSelect('pmPM', 'PMs', uniq([].concat.apply([], act.map(function (x) { return nameList(x.project_manager); }))));
renderPm();
}).catch(function (err) {
$('pmList').innerHTML = '<div class="empty card">Could not load projects: ' + esc(err.message || err) + '</div>';
});
}
function pmField(label, v) {
v = String(v == null ? '' : v).trim();
if (!v || /^other or na$/i.test(v)) return '';
return '<div class="pm-f"><span class="muted small">' + esc(label) + '</span><div>' + esc(v) + '</div></div>';
}
function renderPm() {
var lc = function (x) { return String(x || '').toLowerCase(); };
var st = $('pmState').value, ss = $('pmStatus').value, pm = $('pmPM').value, q = $('pmSearch').value.trim().toLowerCase();
var act = pmState.rows.filter(pmShown);
var list = act.filter(function (r) {
if (st && lc(r.state) !== lc(st)) return false;
if (ss && lc(r.project_status) !== lc(ss)) return false;
if (pm && !nameList(r.project_manager).some(function (n) { return lc(n) === lc(pm); })) return false;
if (q && [r.project, r.state, r.deliverables, r.project_status, r.project_manager, r.account_manager, r.it_staff, r.cad_trainer, r.rms_trainer, r.jms_trainer, r.mdis_trainer, r.hardware, r.notes].join(' ').toLowerCase().indexOf(q) < 0) return false;
return true;
}).sort(function (a, b) { return String(a.project).localeCompare(String(b.project)); });
var hidden = pmState.rows.length - act.length;
// Show My Projects / Select Trainer(s) (Ronn 12/27): own projects on top, Other Projects below, closed.
var isMineP = function (r) { return state.mine.some(function (n) { return [r.cad_trainer, r.rms_trainer, r.jms_trainer, r.mdis_trainer].join(' | ').toLowerCase().indexOf(n) >= 0; }); };
var others = state.mine ? list.filter(function (r) { return !isMineP(r); }) : null; if (state.mine) list = list.filter(isMineP);
var done = list.filter(pmDone), open = list.filter(function (r) { return !pmDone(r); });
$('pmSummary').textContent = list.length + ' project' + (list.length === 1 ? '' : 's') + ': ' + done.length + ' completed, ' + open.length + ' active' +
(list.length < act.length ? ' (of ' + act.length + ')' : '') + (others ? ' \u00b7 ' + others.length + ' other' : '') + (hidden ? ' · ' + hidden + ' on hold not shown' : '');
if (!pmState.rows.length) { $('pmList').innerHTML = '<div class="empty card">No projects yet - the master sheet has not been synced.</div>'; return; }
var card = function (r) {
return '<details class="agency card"><summary>' +
'<span class="agency-name">' + esc(r.project) + '</span>' +
(r.state ? '<span class="chip">' + esc(r.state) + '</span>' : '') +
(r.project_status ? '<span class="chip' + (pmDone(r) ? '' : ' badge-now') + '">' + esc(r.project_status) + '</span>' : '') +
(nameList(r.project_manager).length ? nameList(r.project_manager) : ['not set']).map(function (n, i) { return '<span class="muted small">' + nth(i) + 'PM: ' + esc(n) + '</span>'; }).join('') +
'</summary><div class="pm-body">' +
pmField('Deliverables', r.deliverables) + pmField('Date Received', r.date_received ? fmtDate(r.date_received) : '') +
pmField('Account Manager', r.account_manager) + pmField('IT Staff', r.it_staff) +
pmField('CAD Trainer', r.cad_trainer) + pmField('RMS Trainer', r.rms_trainer) + pmField('JMS Trainer', r.jms_trainer) +
pmField('MDIS Trainer', r.mdis_trainer) + pmField('Hardware', r.hardware) +
'<div class="pm-f pm-notes"><span class="muted small">Notes</span><div>' + (esc(r.notes) || '<span class="muted">None</span>') + '</div></div>' +
'<div class="pm-f pm-notes muted small">Board last updated: ' + esc(r.last_updated_report || 'not shown') + '</div>' +
'</div></details>';
};
var sec = function (key, title, rows) {
return '<details class="pm-sec" data-sec="' + key + '"' + ((key in pmState.open ? pmState.open[key] : key === 'oact') ? ' open' : '') + '><summary><span class="pm-sec-t">' + title + '</span><span class="chip">' + rows.length + '</span></summary>' +
(rows.length ? rows.map(card).join('') : '<div class="empty card">' + (list.length < act.length ? 'None match these filters.' : 'None.') + '</div>') + '</details>';
};
$('pmList').innerHTML = (others ? '<div class="oth-head"><span class="pm-sec-t">' + (me.admin ? 'Selected Trainers\u2019 Projects' : 'My Projects') + '</span><span class="chip">' + list.length + '</span></div>' : '') +
sec('done', 'Completed', done) + sec('act', 'Active', open) +
(others ? '<details class="pm-sec oth-sec" data-sec="other"' + (pmState.open.other ? ' open' : '') + '><summary><span class="pm-sec-t">Other Projects</span><span class="chip">' + others.length + '</span></summary>' +
sec('odone', 'Completed', others.filter(pmDone)) + sec('oact', 'Active', others.filter(function (r) { return !pmDone(r); })) + '</details>' : '');
document.querySelectorAll('#pmList details.pm-sec').forEach(function (d) { d.addEventListener('toggle', function () { pmState.open[d.dataset.sec] = d.open; }); });
}
['pmState', 'pmStatus', 'pmPM'].forEach(function (id) { $(id).addEventListener('change', renderPm); });
$('pmSearch').addEventListener('input', renderPm);
$('pmClear').addEventListener('click', function () { ['pmState', 'pmStatus', 'pmPM', 'pmSearch'].forEach(function (id) { $(id).value = ''; }); renderPm(); });
document.querySelectorAll('.tab').forEach(function (b) {
b.addEventListener('click', function () {
var on = b.dataset.view === 'pm';
$('pmView').hidden = !on;
if (on) loadPm();
});
});

// ---------- Nucleus Projects page (Ronn 12/6, 1A 2A) ----------
// Source: one database read, ts_nucleus_page: QMS, STING and Animal Services from the app's own records, the rest from the master tab "Nucleus Projects" (hourly sync). All statuses shown; everyone with Training access.
PAGE_NAMES.nuc = 'Nucleus Projects';
var nucState = { rows: [], loaded: false };
// Product names (Ronn 12/8): first letter of each word capitalized; STING all caps (acronym); RMS and QM stay as acronyms.
// 'Nucleus QM' is shown as 'Nucleus QMS and Agency Operations' (Ronn 12/13, 3A); order is Ronn's title order.
var NUC_ORDER = ['Nucleus RMS', 'Nucleus QMS and Agency Operations', 'Nucleus STING', 'Nucleus Animal Services', 'Nucleus Lost and Found'];
function nucProduct(s) {
  var k = String(s || '').trim().replace(/^nucleus\s+/i, '').toLowerCase();
  if (!k) return '';
  var known = { 'rms': 'Nucleus RMS', 'qm': 'Nucleus QMS and Agency Operations', 'qms': 'Nucleus QMS and Agency Operations', 'agency operations': 'Nucleus QMS and Agency Operations', 'agency ops': 'Nucleus QMS and Agency Operations', 'qms and agency operations': 'Nucleus QMS and Agency Operations',
    'sting': 'Nucleus STING', 'animal services': 'Nucleus Animal Services', 'animal control': 'Nucleus Animal Services',
    'lost and found': 'Nucleus Lost and Found' };
  if (known[k]) return known[k];
  return 'Nucleus ' + k.replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
}
function nucList(v) {
  var out = uniq(String(v || '').split(/[,;\n]/).map(nucProduct).filter(String));
  return out.sort(function (a, b) { var x = NUC_ORDER.indexOf(a), y = NUC_ORDER.indexOf(b); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || a.localeCompare(b); });
}
// Ronn 12/8: data comes only from the sheets (via the master); the app never adds products itself.
function nucHubs(r) { return nucList(r.nucleus_hub); }
// Sorts (Ronn 12/8). Calendar dates come from the master tab's 'Calendar Dates' column when it exists: segments split by ; | or new line, each '<label> MM/DD/YYYY' or '<label> MM/DD/YYYY-MM/DD/YYYY'. A date counts until its last day has passed.
function nucToday() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function nucDates(r) {
  return String(r.calendar_dates || '').split(/[;|\n]/).map(function (seg) {
    var m = seg.match(/\d{1,2}\/\d{1,2}\/\d{4}/g); if (!m) return null;
    var iso = function (t) { var p = t.split('/'); return p[2] + '-' + ('0' + p[0]).slice(-2) + '-' + ('0' + p[1]).slice(-2); };
    return { label: seg.slice(0, seg.indexOf(m[0])).replace(/[\s:,-]+$/, '').trim(), start: iso(m[0]), end: iso(m[m.length - 1]) };
  }).filter(Boolean);
}
function nucNext(r, today) {
  var up = nucDates(r).filter(function (d) { return d.end >= today; }).sort(function (x, y) { return x.start < y.start ? -1 : x.start > y.start ? 1 : 0; });
  return up[0] || null;
}
// Date lines (Ronn 12/9, 4A + 'each product in the Tile should have its own date line ... sorted with the next first and Live with date at the bottom'):
// one line per product group under the title - next upcoming date for that product (from the master's Calendar Dates, labelled by product),
// soonest first; products with no upcoming date next; a passed Go Live date last. Nucleus QM and Nucleus Agency Operations share one line.
// Nothing is worked out beyond the labels the trackers wrote; if no product has a date, the tile shows Date signed.
var NUC_GROUPS = [
  { name: 'Nucleus RMS', hubs: ['Nucleus RMS'], re: /^nucleus\s+rms\b/i },
  { name: 'Nucleus QMS and Agency Operations', hubs: ['Nucleus QMS and Agency Operations'], re: /^nucleus\s+(qms?|agency\s+operations)\b/i },
  { name: 'Nucleus Animal Services', hubs: ['Nucleus Animal Services'], re: /^nucleus\s+animal\s+services\b/i },
  { name: 'Nucleus STING', hubs: ['Nucleus STING'], re: /^nucleus\s+sting\b/i },
  { name: 'Nucleus Lost and Found', hubs: ['Nucleus Lost and Found'], re: /^nucleus\s+lost\s+and\s+found\b/i }
];
function nucRange(d) { return fmtDate(d.start) + (d.end !== d.start ? ' to ' + fmtDate(d.end) : ''); }
// One row per agency + product group (Ronn 12/9, IN-651/652): when the master has 'Product Group', each row is its own tile with only that group's dates,
// and 'Live Date' (from the tracker's completion field) shows as 'Live <date>' at the bottom. Until then the tile shows every product group of the agency.
function nucIso(s) {
  s = String(s || '').trim(); var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? m[3] + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2) : '';
}
function nucGroupOf(r) { var pg = String(r.product_group || '').trim(); if (!pg) return null; return NUC_GROUPS.filter(function (g) { return g.re.test(pg); })[0] || { name: pg, hubs: [], re: /^$/ }; }
function nucDateLines(r) {
  var today = nucToday(), hubs = nucHubs(r), dates = nucDates(r), up = [], none = [], live = [], only = nucGroupOf(r);
  // Each product on the tile gets its own line (Ronn 12/13: 'each product gets its own line').
  var gs = NUC_GROUPS.filter(function (g) { return g.hubs.some(function (h) { return hubs.indexOf(h) >= 0; }); });
  if (!gs.length) gs = only ? [only] : [];
  gs.forEach(function (g, gi) {
    if (only && r.live_date && gi === 0) {
      var li = nucIso(r.live_date);
      live.push({ k: li || String(r.live_date), h: '<strong>' + esc(g.name) + ':</strong> Live ' + esc(li ? fmtDate(li) : String(r.live_date)) });
    }
    var mine = dates.filter(function (d) { return g.re.test(d.label); }).map(function (d) { return { label: d.label.replace(g.re, '').trim(), start: d.start, end: d.end }; });
    var next = mine.filter(function (d) { return d.end >= today; }).sort(function (x, y) { return x.start < y.start ? -1 : x.start > y.start ? 1 : 0; })[0];
    var gl = mine.filter(function (d) { return d.end < today && /go\s*live/i.test(d.label); }).sort(function (x, y) { return x.end < y.end ? 1 : -1; })[0];
    if (next) up.push({ k: next.start, h: '<strong>' + esc(g.name) + ':</strong> ' + esc(next.label || 'Date') + ' ' + esc(nucRange(next)) });
    else if (only && r.live_date && gi === 0) { /* the Live line above stands in for a passed Go Live */ }
    else if (gl) live.push({ k: gl.end, h: '<strong>' + esc(g.name) + ':</strong> Go Live ' + esc(nucRange(gl)) });
    else none.push({ k: '', h: '<strong>' + esc(g.name) + ':</strong> <span class="muted">No upcoming date</span>' });
  });
  up.sort(function (x, y) { return x.k < y.k ? -1 : x.k > y.k ? 1 : 0; });
  live.sort(function (x, y) { return x.k < y.k ? -1 : x.k > y.k ? 1 : 0; });
  var lines = up.concat(none, live).map(function (x) { return '<span class="nuc-line">' + x.h + '</span>'; });
  if (!up.length && !live.length) lines = (r.date_signed ? ['<span class="nuc-line"><strong>Signed</strong> ' + esc(fmtDate(r.date_signed)) + '</span>'] : []).concat(none.map(function (x) { return '<span class="nuc-line">' + x.h + '</span>'; }));
  return lines.length ? '<span class="nuc-lines">' + lines.join('') + '</span>' : '';
}
// Trainer column (Ronn 12/8, 2A; 12/10): shown exactly as the master writes it (e.g. 'Nucleus QM + Nucleus Agency Operations: Debbie Stevens').
// Only an old short prefix with no 'Nucleus' (e.g. 'QM: ...') is written out in full; a full label is never changed.
function nucTrainer(r) {
  return String(r.trainer || '').split(';').map(function (p) {
    p = p.trim(); if (!p) return '';
    var m = p.match(/^([^:]+):\s*(.+)$/);
    if (!m) return p;
    var lbl = m[1].trim();
    if (/^nucleus\s+(qms?|agency\s+operations)\b/i.test(lbl)) lbl = 'Nucleus QMS and Agency Operations';
    return (/^nucleus\b/i.test(lbl) ? lbl : nucProduct(lbl)) + ': ' + m[2].trim();
  }).filter(String).join('; ');
}
// Notes are shown as written. (Until 1/2/2027 a co-PM named in them was taken out; Ronn now wants a 2nd PM shown.)
function nucNotes(r) { return String(r.notes || ''); }
function nucTrainers(r) { var s = nucTrainer(r); return s.indexOf(';') >= 0 ? [s] : nameList(s.replace(/^[^:]+:\s*/, '')); }   // a sheet line that names several products keeps its one text

// Conversion: the sheet's lines name products; the app's own records say Yes, No or Partial, shown as it is.
function nucConv(r) { return /^(yes|no|partial)$/i.test(String(r.conversion || '').trim()) ? String(r.conversion).trim() : nucList(r.conversion).join(', '); }
function nucNoteLines(r) { return nucNotes(r).split(r.training_id || /^(yes|no|partial)$/i.test(String(r.conversion || '')) ? /\s\|\s|\n/ : /\s\|\s/).map(function (x) { return x.trim(); }).filter(String); }
function nucNotesFor(r) { return r.training_id ? appNotesBlock('training', r.training_id) : appNotesBlock('nucleus', noteKeyNuc(r)); } // a record in the app has ONE set of project notes, the same on both pages
function loadNuc() {
  $('nucList').innerHTML = '<div class="empty">Loading…</div>';
  sb.rpc('ts_nucleus_page').then(function (r) {   // the app's own records, plus the sheet's lines of what has not moved (first move, 2027-01)
    if (r.error) throw r.error;
    nucState.rows = r.data || []; nucState.loaded = true;
    var R = nucState.rows;
    fillSelect('nucState', 'states', uniq(R.map(function (x) { return x.state; })));
    fillSelect('nucStatus', 'statuses', uniq(R.map(function (x) { return x.status || 'Not set'; })));
    fillSelect('nucPM', 'PMs', uniq([].concat.apply([], R.map(function (x) { return nameList(x.project_manager); }))));
    var prods = uniq([].concat.apply([], R.map(nucHubs)));
    fillSelect('nucHub', 'products', NUC_ORDER.filter(function (p) { return prods.indexOf(p) >= 0; }).concat(prods.filter(function (p) { return NUC_ORDER.indexOf(p) < 0; })));
    renderNuc();
  }).catch(function (err) {
    $('nucList').innerHTML = '<div class="empty card">Could not load Nucleus projects: ' + esc(err.message || err) + '</div>';
  });
}
function renderNuc() {
  var lc = function (x) { return String(x || '').toLowerCase(); };
  var st = $('nucState').value, ss = $('nucStatus').value, pm = $('nucPM').value, hub = $('nucHub').value, q = $('nucSearch').value.trim().toLowerCase();
  var list = nucState.rows.filter(function (r) {
    if (st && lc(r.state) !== lc(st)) return false;
    if (ss && lc(r.status || 'Not set') !== lc(ss)) return false;
    if (pm && !nameList(r.project_manager).some(function (n) { return lc(n) === lc(pm); })) return false;
    if (hub && !nucHubs(r).some(function (h) { return lc(h) === lc(hub); })) return false;
    if (q && [r.agency, r.product_group, r.state, r.status, r.project_manager, nucHubs(r).join(' '), nucConv(r), nucTrainer(r), nucNotes(r)].map(function (x) { return String(x == null ? '' : x) + ' ' + qmsName(x); }).join(' ').toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  // Layout (Ronn 12/14): default one card per agency; one card per product is a choice.
  if (($('nucLayout').value || 'agency') === 'product') {
  var mode = $('nucSort').value || 'agency', today = nucToday();
  list.forEach(function (r) { r._next = nucNext(r, today); });
  // Default sort keeps each agency's entries together (Ronn 12/10, 1A): an agency is placed by its
  // soonest upcoming date (or, with none, its oldest date signed); its own entries follow in the same order.
  var nucKey = function (r) { return String(r.state || '') + '|' + String(r.agency || ''); };
  var grp = {};
  list.forEach(function (r) {
    var g = grp[nucKey(r)] || (grp[nucKey(r)] = { n: '', s: '' });
    var n = r._next ? r._next.start : '', s = r.date_signed || '';
    if (n && (!g.n || n < g.n)) g.n = n;
    if (s && (!g.s || s < g.s)) g.s = s;
  });
  var cmpOne = function (an, bn, as, bs, tie) {
    if (an && bn) return an < bn ? -1 : an > bn ? 1 : tie;
    if (an) return -1; if (bn) return 1;
    if (as && bs) return as < bs ? -1 : as > bs ? 1 : tie;
    if (as) return -1; if (bs) return 1; return tie;
  };
  // Agency A-Z (the default, Ronn 12/13) and State A-Z: an agency's own tiles go in product order (Ronn 12/13, 2B).
  var pOrd = function (r) { var g = nucGroupOf(r), n = g ? g.name : (nucHubs(r)[0] || ''); var i = NUC_ORDER.indexOf(n); return i < 0 ? 99 : i; };
  list.sort(function (a, b) {
    var ag = String(a.agency).localeCompare(String(b.agency));
    if (mode === 'agency') return ag || String(a.state).localeCompare(String(b.state)) || pOrd(a) - pOrd(b);
    if (mode === 'state') return String(a.state).localeCompare(String(b.state)) || ag || pOrd(a) - pOrd(b);
    var ka = nucKey(a), kb = nucKey(b);
    if (ka !== kb) { var ga = grp[ka], gb = grp[kb]; return cmpOne(ga.n, gb.n, ga.s, gb.s, ag || String(a.state).localeCompare(String(b.state))); }
    return cmpOne(a._next ? a._next.start : '', b._next ? b._next.start : '', a.date_signed || '', b.date_signed || '', String(a.product_group || '').localeCompare(String(b.product_group || '')));
  });
  var all = nucState.rows.length;
  $('nucSummary').textContent = list.length + ' project' + (list.length === 1 ? '' : 's') + (list.length !== all ? ' (of ' + all + ')' : '');
  if (!list.length) { $('nucList').innerHTML = '<div class="empty card">' + (all ? 'No projects match these filters.' : 'No Nucleus projects yet - the master sheet has not been synced.') + '</div>'; return; }
  var html = '', cur = null;
  list.forEach(function (r) {
    var s = r.state || 'No state';
    if (mode === 'state' && s !== cur) { html += '<h3 class="nuc-state">' + esc(s) + '</h3>'; cur = s; }
    var notes = nucNoteLines(r);
    // Tile order (Ronn 12/13, 1A - the same order with one or several tiles per agency): title, next training event (one line per product),
    // PM, trainer, then (tap) all calendar dates, date signed, conversion, proposal link on its own line, notes.
    var tProds = nucHubs(r).map(function (p) { return p.replace(/^Nucleus\s+/, ''); });
    var tTitle = tProds.length ? 'Nucleus ' + tProds.join(', ') : (r.product_group ? String(r.product_group) : '');
    var pl = safeUrl(r.proposal_link);
    var cal = nucDates(r).sort(function (x, y) { return x.start < y.start ? -1 : x.start > y.start ? 1 : 0; });
    html += '<details class="agency card"><summary>' +
      '<span class="agency-name">' + esc(r.agency) + (tTitle ? ' <span class="nuc-pg">– ' + esc(tTitle) + '</span>' : '') + (mode !== 'state' ? ' <span class="muted small">' + esc(r.state || '') + '</span>' : '') + '</span>' +
      '<span class="chip badge-now">' + esc(r.status || 'Not set') + '</span>' +
      nucDateLines(r) +
      '<span class="nuc-lines">' + whoLines('PM', r.project_manager, 'not set') +
      (nucTrainers(r).length > 1 ? whoLines('Trainer', nucTrainers(r).join(', ')) : '<span class="nuc-line"><strong>Trainer:</strong> ' + (nucTrainer(r) ? esc(nucTrainer(r)) : '<span class="muted">not named yet</span>') + '</span>') + '</span>' +
      '</summary><div class="pm-body">' +
      '<div class="pm-f"><span class="muted small">Calendar Dates</span><div>' + (cal.length ? cal.map(function (d) { return '<div>' + esc(d.label || 'Date') + ' ' + esc(nucRange(d)) + '</div>'; }).join('') : '<span class="muted">None yet</span>') + '</div></div>' +
      pmField('Date Signed', r.date_signed ? fmtDate(r.date_signed) : '') + pmField('Conversion', nucConv(r)) +
      '<div class="pm-f"><span class="muted small">Proposal</span><div>' + (pl ? '<a href="' + esc(pl) + '" target="_blank" rel="noopener">Open Proposal</a>' : '<span class="muted">Link not recorded yet</span>') + '</div></div>' +
      '<div class="pm-f pm-notes"><span class="muted small">Notes</span><div>' + nucNotesFor(r) +
      (notes.length ? notes.map(function (n) { return '<div>' + esc(n) + '</div>'; }).join('') : '<span class="muted">None</span>') + '</div></div>' +
      '</div></details>';
  });
  $('nucList').innerHTML = html;
  return;
  }
  var mode = $('nucSort').value || 'agency', today = nucToday();
  // ONE card per agency, one line per product (00 'Nucleus Projects page shows one card per agency'; Ronn 12/13).
  // Card order (Ronn 12/13, 1A): title, next training event (a line per product), PM, trainer; tap: all calendar dates, date signed, conversion, proposal link, notes.
  var pName = function (r) { var g = nucGroupOf(r); return g ? g.name : (nucHubs(r).join(', ') || 'Nucleus'); };
  var pOrd = function (r) { var i = NUC_ORDER.indexOf(pName(r)); return i < 0 ? 99 : i; };
  var nextOf = function (r) { var n = nucNext(r, today); return n ? n.start : ''; };
  var nextText = function (r) {
    var g = nucGroupOf(r), n = nucNext(r, today);
    if (n) return esc((g ? n.label.replace(g.re, '').trim() : n.label) || 'Date') + ' ' + esc(nucRange(n));
    if (r.live_date) { var li = nucIso(r.live_date); return 'Live ' + esc(li ? fmtDate(li) : String(r.live_date)); }
    return '<span class="muted">No upcoming date</span>';
  };
  var cards = {}, keys = [];
  list.forEach(function (r) {
    var k = String(r.state || '') + '|' + String(r.agency || '');
    if (!cards[k]) { cards[k] = { agency: r.agency, state: r.state, rows: [], n: '', s: '' }; keys.push(k); }
    var c = cards[k], n = nextOf(r), sg = nucIso(r.date_signed) || String(r.date_signed || '');
    c.rows.push(r);
    if (n && (!c.n || n < c.n)) c.n = n;
    if (sg && (!c.s || sg < c.s)) c.s = sg;
  });
  var byNext = function (x, y) { return x.n && y.n ? (x.n < y.n ? -1 : x.n > y.n ? 1 : 0) : x.n ? -1 : y.n ? 1 : x.s && y.s ? (x.s < y.s ? -1 : x.s > y.s ? 1 : 0) : x.s ? -1 : y.s ? 1 : 0; };
  keys.forEach(function (k) {
    cards[k].rows.sort(function (a, b) {
      if (mode === 'next') return byNext({ n: nextOf(a), s: nucIso(a.date_signed) }, { n: nextOf(b), s: nucIso(b.date_signed) }) || pOrd(a) - pOrd(b);
      return pOrd(a) - pOrd(b); // Agency A-Z / State A-Z: product order (Ronn 12/13, 2B)
    });
  });
  keys.sort(function (ka, kb) {
    var x = cards[ka], y = cards[kb], ag = String(x.agency).localeCompare(String(y.agency)), st = String(x.state).localeCompare(String(y.state));
    if (mode === 'agency') return ag || st;
    if (mode === 'state') return st || ag;
    return byNext(x, y) || ag || st;
  });
  var all = nucState.rows.length;
  $('nucSummary').textContent = keys.length + ' agenc' + (keys.length === 1 ? 'y' : 'ies') + ' · ' + list.length + ' product' + (list.length === 1 ? '' : 's') + (list.length !== all ? ' (of ' + all + ')' : '');
  if (!keys.length) { $('nucList').innerHTML = '<div class="empty card">' + (all ? 'No projects match these filters.' : 'No Nucleus projects yet - the master sheet has not been synced.') + '</div>'; return; }
  var one = function (vals) { return uniq(vals.filter(String)); };
  var perProd = function (rows, f) { // one line if every product has the same value, else one line per product
    var v = one(rows.map(f));
    if (v.length <= 1) return v.length ? esc(v[0]) : '';
    return rows.map(function (r) { var x = f(r); return x ? '<div><strong>' + esc(pName(r)) + ':</strong> ' + esc(x) + '</div>' : ''; }).join('');
  };
  var html = '', cur = null;
  keys.forEach(function (k) {
    var c = cards[k], rows = c.rows, s = c.state || 'No state';
    if (mode === 'state' && s !== cur) { html += '<h3 class="nuc-state">' + esc(s) + '</h3>'; cur = s; }
    var prods = NUC_ORDER.filter(function (p) { return rows.some(function (r) { return pName(r) === p || nucHubs(r).indexOf(p) >= 0; }); });
    rows.forEach(function (r) { var p = pName(r); if (prods.indexOf(p) < 0 && NUC_ORDER.indexOf(p) < 0) prods.push(p); });
    var title = prods.length ? 'Nucleus ' + prods.map(function (p) { return p.replace(/^Nucleus\s+/, ''); }).join(', ') : '';
    // One line per place (lead, 2nd): the same for every product = the name; only on some = the name and its product.
    var people = function (label, f, none) {
      var lists = rows.map(f), most = Math.max.apply(null, lists.map(function (l) { return l.length; })), out = '';
      for (var i = 0; i < Math.max(most, 1); i++) {
        var v = lists.map(function (l) { return l[i] || ''; }), u = one(v), html = u.length === 0 ? none : u.length === 1 && (i === 0 || v.every(String)) ? esc(u[0])
          : i === 0 ? rows.map(function (r, k) { return v[k] ? '<div><strong>' + esc(pName(r)) + ':</strong> ' + esc(v[k]) + '</div>' : ''; }).join('')
          : rows.map(function (r, k) { return v[k] ? esc(v[k]) + ' (' + esc(pName(r)) + ')' : ''; }).filter(String).join(', ');
        out += '<span class="nuc-line"><strong>' + nth(i) + label + ':</strong> ' + html + '</span>';
      }
      return out;
    };
    var cal = [].concat.apply([], rows.map(nucDates)).sort(function (x, y) { return x.start < y.start ? -1 : x.start > y.start ? 1 : 0; });
    var links = rows.map(function (r) { return safeUrl(r.proposal_link); });
    var linkHtml = one(links).length === 0 ? '<span class="muted">Link not recorded yet</span>'
      : one(links).length === 1 ? '<a href="' + esc(one(links)[0]) + '" target="_blank" rel="noopener">Open Proposal</a>'
      : rows.map(function (r, i) { return links[i] ? '<div><strong>' + esc(pName(r)) + ':</strong> <a href="' + esc(links[i]) + '" target="_blank" rel="noopener">Open Proposal</a></div>' : ''; }).join('');
    var notesHtml = rows.map(function (r) {
      var ns = nucNoteLines(r);
      var an = nucNotesFor(r);
      if (!ns.length && !an) return '';
      return (rows.length > 1 ? '<div class="small"><strong>' + esc(pName(r)) + '</strong></div>' : '') + an + ns.map(function (n) { return '<div>' + esc(n) + '</div>'; }).join('');
    }).join('');
    html += '<details class="agency card"><summary>' +
      '<span class="agency-name">' + esc(c.agency) + (title ? ' <span class="nuc-pg">– ' + esc(title) + '</span>' : '') + (mode !== 'state' ? ' <span class="muted small">' + esc(c.state || '') + '</span>' : '') + '</span>' +
      '<span class="nuc-lines">' + rows.map(function (r) { return '<span class="nuc-line"><strong>' + esc(pName(r)) + '</strong> <span class="chip badge-now">' + esc(r.status || 'Not set') + '</span> ' + nextText(r) + '</span>'; }).join('') + '</span>' +
      '<span class="nuc-lines">' + people('PM', function (r) { return nameList(r.project_manager); }, 'not set') + people('Trainer', nucTrainers, '<span class="muted">not named yet</span>') + '</span>' +
      '</summary><div class="pm-body">' +
      '<div class="pm-f"><span class="muted small">Calendar Dates</span><div>' + (cal.length ? cal.map(function (d) { return '<div>' + esc(d.label || 'Date') + ' ' + esc(nucRange(d)) + '</div>'; }).join('') : '<span class="muted">None yet</span>') + '</div></div>' +
      '<div class="pm-f"><span class="muted small">Date Signed</span><div>' + (perProd(rows, function (r) { return r.date_signed ? fmtDate(r.date_signed) : ''; }) || '<span class="muted">Not set</span>') + '</div></div>' +
      '<div class="pm-f"><span class="muted small">Conversion</span><div>' + (perProd(rows, function (r) { return nucConv(r); }) || '<span class="muted">Not set</span>') + '</div></div>' +
      '<div class="pm-f"><span class="muted small">Proposal</span><div>' + linkHtml + '</div></div>' +
      '<div class="pm-f pm-notes"><span class="muted small">Notes</span><div>' + (notesHtml || '<span class="muted">None</span>') + '</div></div>' +
      '</div></details>';
  });
  $('nucList').innerHTML = html;
}
['nucState', 'nucStatus', 'nucPM', 'nucHub', 'nucSort', 'nucLayout'].forEach(function (id) { $(id).addEventListener('change', renderNuc); });
$('nucSearch').addEventListener('input', renderNuc);
$('nucClear').addEventListener('click', function () { ['nucState', 'nucStatus', 'nucPM', 'nucHub', 'nucSearch'].forEach(function (id) { $(id).value = ''; }); $('nucLayout').value = 'agency'; $('nucSort').value = nucSortDefault(); nucSortTouched = false; renderNuc(); });
// Default sort for this page is set in My Settings (Ronn 12/9, 5A); the page's Sort list changes it just for now.
var nucSortTouched = false;
function nucSortDefault() { var v = (typeof prefs !== 'undefined' && prefs.nuc_sort) || 'agency'; return /^(next|agency|state)$/.test(v) ? v : 'agency'; }
$('nucSort').addEventListener('change', function () { nucSortTouched = true; });
document.querySelectorAll('.tab').forEach(function (b) {
  b.addEventListener('click', function () {
    var on = b.dataset.view === 'nuc';
    $('nucView').hidden = !on;
    if (on) loadNuc();
  });
});

// ---------- Project notes (were 'app notes'; renamed by Ronn 12/14; Add Note pilot; 00 'Data origin' App notes, Ronn 12/13) ----------
// Notes live in their own table (ts_app_notes), never in the synced data. Who may add, edit or delete is checked by the database;
// the screen only hides buttons a person cannot use. Plain text, at most 1,000 characters. 'Logged' once the master's notes carry the text.
var appNotes = { list: [], admin: false, name: '', loaded: false };
var NOTE_WARN = 'No Passwords. No Sensitive Information. Absolutely No CJIS Data.';
function noteKeyNuc(r) { return String(r.state || '').toLowerCase() + '|' + String(r.agency || '').toLowerCase() + '|' + String(r.product_group || '').toLowerCase(); }
function noteWhen(iso) { try { return new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'; } catch (e) { return String(iso || ''); } }
function noteNucOnly() { return document.body.classList.contains('nuc-only'); }
function noteRow(page, key) {
  if (page === 'training') return (state.trainings || []).filter(function (t) { return t.training_id === key; })[0] || null;
  return ((typeof nucState !== 'undefined' && nucState.rows) || []).filter(function (r) { return noteKeyNuc(r) === key; })[0] || null;
}
function noteCanAdd(page, key) {
  if (noteNucOnly() || !me.id) return false;
  if (appNotes.admin) return true;
  var nm = String(appNotes.name || '').toLowerCase(); if (!nm) return false;
  var r = noteRow(page, key); if (!r) return false;
  var who = page === 'training' ? [r.trainers, r.pm] : [r.trainer, r.project_manager];
  return who.some(function (x) { return String(x || '').toLowerCase().indexOf(nm) >= 0; });
}
function noteCanChange(n) { return !noteNucOnly() && (appNotes.admin || (me.email && String(n.author_email || '').toLowerCase() === String(me.email).toLowerCase())); }
function noteLogged(n) {
  var r = noteRow(n.page, n.proj_key); if (!r) return false;
  var squash = function (s) { return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(); };
  var b = squash(n.body).slice(0, 60); return !!b && squash(r.notes).indexOf(b) >= 0;
}
function appNotesInner(page, key) {
  var list = appNotes.list.filter(function (n) { return n.page === page && n.proj_key === key; })
    .sort(function (x, y) { return x.created_at < y.created_at ? 1 : -1; });
  var html = '<div class="an-head"><strong>Project Notes</strong>' + (noteCanAdd(page, key) ? ' <button type="button" class="primary an-add" data-note-act="add">Add Notes</button>' : '') + '</div><div class="an-form"></div>';
  html += list.length ? list.map(function (n) {
    return '<div class="an-note" data-note-id="' + n.id + '"><div class="an-body">' + esc(n.body) + '</div>' +
      '<div class="muted small">Added in app by ' + esc(n.author_name || n.author_email) + ', ' + esc(noteWhen(n.created_at)) +
      (n.edited_at ? ' · edited ' + esc(noteWhen(n.edited_at)) : '') + ' · ' + (noteLogged(n) ? '<span class="chip">Logged</span>' : 'Not logged yet') + '</div>' +
      (noteCanChange(n) ? '<div class="an-btns"><button type="button" class="ghost small" data-note-act="edit">Edit</button> <button type="button" class="ghost small" data-note-act="del">Delete</button></div>' : '') +
      '</div>';
  }).join('') : '<div class="muted small">No project notes.</div>';
  return html;
}
function appNotesBlock(page, key) {
  if (!appNotes.loaded) return '';
  return '<div class="app-notes" data-page="' + escAttr(page) + '" data-key="' + escAttr(key) + '">' + appNotesInner(page, key) + '</div>';
}
function refreshNoteBlocks(page, key) {
  document.querySelectorAll('.app-notes').forEach(function (b) { if (b.dataset.page === page && b.dataset.key === key) b.innerHTML = appNotesInner(page, key); });
}
function loadAppNotes(then) {
  if (!me.id) return;
  Promise.all([
    sb.from('ts_app_notes').select('*'),
    sb.rpc('ts_is_app_data_admin'),
    sb.rpc('ts_my_trainer_name')
  ]).then(function (res) {
    if (res[0].error) return;
    appNotes.list = res[0].data || []; appNotes.admin = res[1].data === true; appNotes.name = res[2].data || ''; appNotes.loaded = true;
    $('noteHistTab').hidden = !appNotes.admin || noteNucOnly();
    if (then) then(); else { if (state.loaded) render(); if (typeof nucState !== 'undefined' && nucState.loaded) renderNuc(); }
  });
}
function noteForm(box, kind, n) {
  var f = box.querySelector('.an-form');
  if (kind === 'del') {
    f.innerHTML = '<div class="an-edit"><label class="small">Reason for deleting (required)<input type="text" class="an-reason" maxlength="200"></label>' +
      '<div class="an-btns"><button type="button" data-note-act="do-del" data-id="' + n.id + '">Delete Note</button> <button type="button" class="ghost" data-note-act="cancel">Cancel</button></div><div class="an-msg small"></div></div>';
    f.querySelector('.an-reason').focus(); return;
  }
  f.innerHTML = '<div class="an-edit"><div class="an-warn"><strong>' + NOTE_WARN + '</strong></div>' +
    '<textarea class="an-text" maxlength="1000" rows="4"></textarea><div class="muted small"><span class="an-count">0</span> / 1,000 characters · plain text</div>' +
    '<div class="an-btns"><button type="button" data-note-act="' + (kind === 'edit' ? 'do-edit' : 'do-add') + '"' + (n ? ' data-id="' + n.id + '"' : '') + '>Save</button> <button type="button" class="ghost" data-note-act="cancel">Cancel</button></div><div class="an-msg small"></div></div>';
  var ta = f.querySelector('.an-text'); if (n) ta.value = n.body;
  var cnt = function () { f.querySelector('.an-count').textContent = ta.value.length; }; ta.addEventListener('input', cnt); cnt(); ta.focus();
}
document.addEventListener('click', function (e) {
  var btn = e.target.closest('[data-note-act]'); if (!btn) return;
  var box = btn.closest('.app-notes'); if (!box) return;
  e.preventDefault(); e.stopPropagation();
  var page = box.dataset.page, key = box.dataset.key, act = btn.dataset.noteAct;
  var noteEl = btn.closest('.an-note'), id = btn.dataset.id || (noteEl && noteEl.dataset.noteId);
  var n = appNotes.list.filter(function (x) { return String(x.id) === String(id); })[0];
  var msg = function (t, bad) { var m = box.querySelector('.an-msg'); if (m) { m.textContent = t; m.className = 'an-msg small ' + (bad ? 'warn' : 'ok'); } };
  var done = function () { loadAppNotes(function () { refreshNoteBlocks(page, key); }); };
  var fail = function (r) { msg((r && r.error && r.error.message) || 'Could not save.', true); };
  if (act === 'add') return noteForm(box, 'add');
  if (act === 'edit') return noteForm(box, 'edit', n);
  if (act === 'del') return noteForm(box, 'del', n);
  if (act === 'cancel') { box.querySelector('.an-form').innerHTML = ''; return; }
  if (va && va.on) { msg('Impersonate is view only - nothing is saved.', true); return; }
  if (act === 'do-add' || act === 'do-edit') {
    var body = box.querySelector('.an-text').value.trim();
    if (!body) { msg('Type a note first.', true); return; }
    if (body.length > 1000) { msg('A note can be at most 1,000 characters.', true); return; }
    msg('Saving...');
    var p = act === 'do-add' ? sb.rpc('ts_note_add', { p_page: page, p_key: key, p_body: body }) : sb.rpc('ts_note_edit', { p_id: Number(id), p_body: body });
    p.then(function (r) { if (r.error) return fail(r); done(); }, fail);
    return;
  }
  if (act === 'do-del') {
    var why = box.querySelector('.an-reason').value.trim();
    if (why.length < 3) { msg('A short reason is required to delete a note.', true); return; }
    msg('Deleting...');
    sb.rpc('ts_note_delete', { p_id: Number(id), p_reason: why }).then(function (r) { if (r.error) return fail(r); done(); }, fail);
  }
}, true);
sb.auth.onAuthStateChange(function (event, session) {
  if (!session) { appNotes = { list: [], admin: false, name: '', loaded: false }; $('noteHistTab').hidden = true; return; }
  if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') setTimeout(function () { loadAppNotes(); }, 400);
});
// Note History (App Data Admins and the owner only; the database refuses everyone else).
PAGE_NAMES.notehist = 'Note History';
function loadNoteHistory() {
  $('nhList').innerHTML = '<div class="empty">Loading...</div>';
  sb.rpc('ts_note_history').then(function (r) {
    if (r.error) { $('nhList').innerHTML = '<div class="empty card">' + esc(r.error.message) + '</div>'; return; }
    var rows = r.data || [];
    if (!rows.length) { $('nhList').innerHTML = '<div class="empty card">No project notes yet.</div>'; return; }
    var act = { add: 'Added', edit: 'Edited', 'delete': 'Deleted' };
    $('nhList').innerHTML = '<div class="table-wrap card"><table><thead><tr><th>When</th><th>Agency</th><th>Product</th><th>Action</th><th>By</th><th>Text</th><th>Reason</th><th>Note Now</th></tr></thead><tbody>' +
      rows.map(function (x) {
        var txt = x.action === 'edit' ? '<div class="muted small">Was: ' + esc(x.old_body) + '</div><div>Now: ' + esc(x.new_body) + '</div>' : esc(x.action === 'delete' ? x.old_body : x.new_body);
        return '<tr><td class="nowrap small">' + esc(noteWhen(x.at)) + '</td><td>' + esc(x.agency) + (x.state ? ' (' + esc(x.state) + ')' : '') + '</td><td>' + esc(x.product) + '</td><td>' + esc(act[x.action] || x.action) + '</td><td>' + esc(x.by_name || x.by_email) + '</td><td>' + txt + '</td><td>' + esc(x.reason || '') + '</td><td>' + (x.hidden ? 'Deleted (hidden)' : 'Showing') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  });
}
document.querySelectorAll('.tab').forEach(function (b) {
  b.addEventListener('click', function () { var on = b.dataset.view === 'notehist'; $('nhView').hidden = !on; if (on) loadNoteHistory(); });
});

// ---------- My Settings page (Ronn 12/9, 1A 2A 3B 4B 5A) ----------
document.querySelectorAll('.tab').forEach(function (b) {
  b.addEventListener('click', function () { $('setView').hidden = b.dataset.view !== 'settings'; });
});

// ---------- Day / Night saved with the account (added 2026-11-15) ----------
var themeUser = null;
function saveTheme() {
if (!themeUser) return;
if (typeof va !== 'undefined' && va && va.on) return; // view only: Day / Night saves nothing while a person is being viewed (Ronn 12/26)
sb.from('ts_user_settings').upsert({ user_id: themeUser, theme: themeChoice(), updated_at: new Date().toISOString() }).then(function () { /* best effort */ });
}
$('themeBtn').addEventListener('click', saveTheme);
document.querySelectorAll('[data-theme-choice]').forEach(function (b) { b.addEventListener('click', saveTheme); });
sb.auth.onAuthStateChange(function (event, session) {
if (!session) { themeUser = null; return; }
if (event !== 'SIGNED_IN' && event !== 'INITIAL_SESSION') return;
themeUser = session.user.id;
sb.from('ts_user_settings').select('theme').eq('user_id', themeUser).maybeSingle().then(function (r) {
if (r.error) return;
if (r.data && r.data.theme) { if (r.data.theme !== themeChoice()) applyTheme(r.data.theme); }
else saveTheme();
});
});

// ---------- List order, my defaults, Reset, notes box, Completed page, My Projects (Ronn 11/15) ----------
// Sort fields come from new master-sheet date columns (requested from the Compiler, 1A); until they exist, items without the date go last, by start date.
var SORTS = {
next: { label: 'Next Date, then Date Signed' },
nextsa: { label: 'Next Date, then Date Signed, then Date Assigned' },
alpha: { label: 'Alphabetical' },
signed: { label: 'Date Signed', f: 'date_signed' },
assigned: { label: 'Date Assigned', f: 'date_assigned' },
kickoff: { label: 'Kickoff Meeting', f: 'kickoff_date' },
admin: { label: 'Admin Training', f: 'admin_training_date' },
user: { label: 'User Training', f: 'user_training_date' },
golive: { label: 'Go Live', f: 'go_live_date' }
};
var prefs = { sort_default: 'next', sort_dir: 'asc', notes_order: 'newest', nuc_sort: 'agency' };
var lastChange = null;
var me = { id: null, email: '', admin: false };
state.mine = null;
PAGE_NAMES.completed = 'Completed';
function lcs(x) { return String(x || '').toLowerCase(); }
// Two trainings that tie on the sort are put in order of their NUMBER, not their ID read as text, so 1000 comes after 999 (DB Switch test 19).
// Only when both IDs have the same lettering before the number; otherwise the order is left as it was.
function idCmp(a, b) { var x = /^(.*?)(\d+)$/.exec(String(a.training_id || '')), y = /^(.*?)(\d+)$/.exec(String(b.training_id || '')); return x && y && x[1] === y[1] ? Number(x[2]) - Number(y[2]) : 0; }
function sortOptions() {
return Object.keys(SORTS).map(function (k) { return '<option value="' + k + '">' + esc(SORTS[k].label) + '</option>'; }).join('');
}
$('fSort').innerHTML = sortOptions(); $('dSort').innerHTML = sortOptions();
function sortKey(t) { var s = SORTS[$('fSort').value]; return s && s.f ? String(t[s.f] || '') : ''; }
function sortDir() { return $('fSortDir').value === 'desc' ? -1 : 1; }
// Default sort (Ronn 12/13): next upcoming scheduled date (Kickoff Meeting, Admin Training, User Training, Go Live or the training dates;
// a range counts until its last day), then, with nothing scheduled, date signed. Agencies are placed by their first entry, so each agency's entries stay together.
// Next or current event only (Ronn 12/13): Kickoff Meeting, Admin Training, User Training, Go Live; the overall start-end span
// is used only when a training has none of those (Free / Paid trainings).
function trainEvents(t) {
var c = [];
TRAIN_DATES.forEach(function (m) { var v = t[m[0]]; if (v) { var x = String(v).slice(0, 10); c.push({ d: x, end: x, label: m[1] }); } });
if (!c.length) { var s = t.start_date ? String(t.start_date).slice(0, 10) : '', e = t.end_date ? String(t.end_date).slice(0, 10) : s; if (s || e) c.push({ d: s || e, end: e || s, label: 'Training' }); }
return c;
}
function trainNextEvent(t, today) { return trainEvents(t).filter(function (x) { return x.end >= today; }).sort(function (x, y) { return x.d < y.d ? -1 : x.d > y.d ? 1 : 0; })[0] || null; }
function trainNext(t, today) { var n = trainNextEvent(t, today); return n ? n.d : ''; }
function cmpTrain(a, b) {
if ($('fSort').value === 'next' || $('fSort').value === 'nextsa') {
var dn = sortDir(), today = todayIso(), na = trainNext(a, today), nb = trainNext(b, today);
if (na && nb && na !== nb) return na < nb ? -dn : dn;
if (na && !nb) return -1;
if (!na && nb) return 1;
if (!na && !nb) {
var sa = String(a.date_signed || '').slice(0, 10), sg = String(b.date_signed || '').slice(0, 10);
if (sa && sg && sa !== sg) return sa < sg ? -dn : dn;
if (sa && !sg) return -1;
if (!sa && sg) return 1;
// Free and Paid Trainings (Ronn 12/14): most Free trainings have no signed date - then the date assigned.
if (!sa && !sg && $('fSort').value === 'nextsa') {
var xa = String(a.date_assigned || '').slice(0, 10), xb = String(b.date_assigned || '').slice(0, 10);
if (xa && xb && xa !== xb) return xa < xb ? -dn : dn;
if (xa && !xb) return -1;
if (!xa && xb) return 1;
}
}
return (a.start_date || '9999').localeCompare(b.start_date || '9999');
}
var d = sortDir(), ka = sortKey(a), kb = sortKey(b);
if (ka && kb && ka !== kb) return ka < kb ? -d : d;
if (ka && !kb) return -1;
if (!ka && kb) return 1;
return (a.start_date || '9999').localeCompare(b.start_date || '9999');
}
function cmpGroups(groups) {
return function (a, b) {
if ($('fSort').value === 'alpha') return sortDir() * a.localeCompare(b);
return cmpTrain(groups[a][0], groups[b][0]) || a.localeCompare(b);
};
}

// Notes box: split notes into dated entries. Lines from the Compiler (one entry per line, 2A) or, until then, sentences starting with a date (2B).
function isoFrom(m, d, y, ref) {
var yr = y ? (String(y).length === 2 ? 2000 + +y : +y) : +String(ref).slice(0, 4);
var iso = yr + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2);
if (!y && iso > addDays(ref, 1)) iso = (yr - 1) + iso.slice(4);
return iso;
}
function noteEntries(t) {
var txt = String(t.notes || '').trim(); if (!txt) return [];
var ref = /^\d{4}-\d{2}-\d{2}/.test(String(t.last_updated)) ? String(t.last_updated).slice(0, 10) : todayIso();
var dated = [], undated = [], n = 0;
txt.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(String).forEach(function (line) {
var re = /(^|[.;]\s+)\(?(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?)(?=[\s:,)\-])/g, cuts = [], m;
while ((m = re.exec(line))) cuts.push({ at: m.index + m[1].length, iso: m[2] ? m[2] + '-' + m[3] + '-' + m[4] : isoFrom(m[5], m[6], m[7], ref) });
if (!cuts.length || cuts[0].at > 0) undated.push(line.slice(0, cuts.length ? cuts[0].at : line.length).trim());
cuts.forEach(function (c, i) {
var s = line.slice(c.at, i + 1 < cuts.length ? cuts[i + 1].at : line.length).trim();
if (s) dated.push({ iso: c.iso, text: s, n: n++ });
});
});
var dir = prefs.notes_order === 'oldest' ? 1 : -1;
dated.sort(function (a, b) { return a.iso === b.iso ? a.n - b.n : (a.iso < b.iso ? -dir : dir); });
undated = undated.filter(String);
if (undated.length) dated.push({ iso: '', text: undated.join(' ') });
return dated;
}
function notesBox(t) {
var f = [];
if (t.agency && t.agency_std && t.agency !== t.agency_std) f.push('Agency in tracker: ' + esc(t.agency));
if (t.source) f.push('Source: ' + esc(t.source) + (t.source_ref ? ' (' + esc(t.source_ref) + ')' : ''));
if (t.last_updated) f.push('Last updated: ' + esc(fmtDate(String(t.last_updated).slice(0, 10))));
var ents = noteEntries(t);
return '<div class="nbox">' + trainHead(t) + (f.length ? '<div class="nfields">' + f.map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div>' : '') +
appNotesBlock('training', t.training_id) + // Project Notes at the top of the note list (Ronn 12/14)
(ents.length ? ents.map(function (e) {
return '<div class="nentry"><div class="ndate">' + (e.iso ? esc(fmtDate(e.iso)) : '<span class="muted">Undated</span>') + '</div><div class="ntext">' + esc(e.text) + '</div></div>';
}).join('') : '<div class="muted small">No notes.</div>') + '</div>';
}
// Title, then the date line (next upcoming date and what it is; else Date signed), then notes (Ronn 12/9, 4A 5A).
var TRAIN_DATES = [['kickoff_date', 'Kickoff Meeting'], ['admin_training_date', 'Admin Training'], ['user_training_date', 'User Training'], ['go_live_date', 'Go Live']];
function trainHead(t) {
var today = todayIso();
var next = trainNextEvent(t, today);
var line = next ? esc(next.label) + ' ' + esc(fmtDate(next.d)) + (next.end && next.end !== next.d ? ' to ' + esc(fmtDate(next.end)) : '')
  : t.date_signed ? 'Signed ' + esc(fmtDate(String(t.date_signed).slice(0, 10))) : '<span class="muted">No upcoming date</span>';
var title = [t.category, t.product].filter(Boolean).map(esc).join(' \u00b7 ');
return '<div class="nt-head"><div class="nt-title">' + (title || esc(t.training_id || '')) + '</div><div class="nt-date">' + line + (window.S2 ? S2.mark(t) : '') + '</div></div>';
}
function noteCount(t) { return noteEntries(t).length + (appNotes.loaded ? appNotes.list.filter(function (n) { return n.page === 'training' && n.proj_key === t.training_id; }).length : 0); }
function setNotesOpen(box, open) {
box.classList.toggle('t-notes-closed', !open);
var b = box.querySelector('.t-notes-toggle'); if (b) b.textContent = (open ? '\u25BE' : '\u25B8') + ' Project Notes (' + b.dataset.n + ')';
}
$('agencyList').addEventListener('click', function (e) {
var tg = e.target.closest('.t-notes-toggle');
if (tg) { var bx = tg.closest('.t-item-notes'); setNotesOpen(bx, bx.classList.contains('t-notes-closed')); return; }
var ad = e.target.closest('[data-note-act="add"]');
if (ad) { var bx2 = ad.closest('.t-item-notes'); if (bx2 && bx2.classList.contains('t-notes-closed')) setNotesOpen(bx2, true); }
if (e.target.closest('a')) return;
var tr = e.target.closest('tr.t-row'); if (!tr) return;
var d = tr.nextElementSibling; if (!d || !d.classList.contains('t-detail')) return;
d.hidden = !d.hidden; tr.classList.toggle('open', !d.hidden);
});

// Reset = put the last changed control back to its default; Reset all = your default settings.
function defaultFor(id) {
if (id === 'fDate') return 'current';
if (id === 'fSort') { viewTouched[state.view] = false; return pageSortDefault(); }
if (id === 'fSortDir') return prefs.sort_dir;
return '';
}
F.forEach(function (id) { $(id).addEventListener(id === 'fSearch' ? 'input' : 'change', function () { lastChange = id; }); });
$('resetLast').addEventListener('click', function () {
if (!lastChange) return;
if (lastChange === 'mine') applyDefaultMine();
else { $(lastChange).value = defaultFor(lastChange); toggleRange(); saveFilters(); render(); }
lastChange = null;
});
$('clearFilters').addEventListener('click', function () {
try { localStorage.removeItem(incKey()); } catch (e) { /* ignore */ }
incShow();
viewTouched[state.view] = false; delete layoutPick[state.view]; $('fLayout').value = pageLayout();
$('fSort').value = pageSortDefault(); $('fSortDir').value = prefs.sort_dir;
lastChange = null; saveFilters(); applyDefaultMine();
});
(function () { // first visit on this device: start from the default order
var saved = null; try { saved = JSON.parse(localStorage.getItem(FILTER_KEY) || 'null'); } catch (e) { saved = null; }
$('fSort').value = pageSortDefault(); // each page starts with its own default sort (Ronn 12/14)
if (!saved || !saved.fSort) { $('fSortDir').value = prefs.sort_dir; }
// One time per device (Ronn 12/13): the old default 'Date signed' saved on this device moves to the new default.
try { if (!localStorage.getItem('ts-sort-next-1')) { localStorage.setItem('ts-sort-next-1', '1'); if (saved && saved.fSort === 'signed') { $('fSort').value = 'next'; saveFilters(); } } } catch (e) { /* ignore */ }
})();

// My defaults (saved with the account)
function showPrefs() { $('dSort').value = prefs.sort_default; $('dSortDir').value = prefs.sort_dir; $('dNotes').value = prefs.notes_order; $('dNucSort').value = nucSortDefault(); if (!nucSortTouched) $('nucSort').value = nucSortDefault(); }
function savePrefs() {
prefs = { sort_default: $('dSort').value, sort_dir: $('dSortDir').value, notes_order: $('dNotes').value, nuc_sort: $('dNucSort').value }; prefsSortSaved = true;
if (!nucSortTouched) $('nucSort').value = nucSortDefault();
var m = $('dMsg'); m.textContent = 'Saving…';
if (!me.id) { m.textContent = 'Not saved: not signed in.'; return; }
sb.from('ts_user_settings').upsert({ user_id: me.id, sort_default: prefs.sort_default, sort_dir: prefs.sort_dir, notes_order: prefs.notes_order, nuc_sort: prefs.nuc_sort, updated_at: new Date().toISOString() })
.then(function (r) { m.textContent = r.error ? 'Not saved: ' + r.error.message : 'Saved. Your pages now start with these.'; });
if (state.loaded) render();
}
['dSort', 'dSortDir', 'dNotes', 'dNucSort'].forEach(function (id) { $(id).addEventListener('change', savePrefs); });
showPrefs();
// Start Screen setting (Ronn 12/8): same wording and Off / On buttons as the Conference Tracker v3.8.26. Own setting only here; admins set it for other users only in the Conference Tracker's Admin section (Ronn 12/8: 'There should only be one admin section. The one in conference app').
function onOffHtml(on, attrs) {
  return '<span class="onoff"' + (attrs || '') + '><button type="button" class="small ' + (on ? 'ghost' : 'primary') + '" data-v="off">Off</button><button type="button" class="small ' + (on ? 'primary' : 'ghost') + '" data-v="on">On</button></span>';
}
function loadStartChoice() {
  if (!me.email) return;
  sb.from('ts_start_choice').select('show_choice').eq('email', me.email).maybeSingle().then(function (r) { $('dStart').innerHTML = onOffHtml(!r.error && r.data && r.data.show_choice); });
}
function setStartChoice(email, on, msg, name) {
  msg.textContent = 'Saving…';
  sb.rpc('ts_set_start_choice', { p_email: email, p_show: on }).then(function (r) {
    if (r.error) { msg.textContent = 'Not saved: ' + r.error.message; return; }
    msg.textContent = email ? name + ': Start Screen ' + (on ? 'On' : 'Off') + ' (from their next sign-in).' : 'Start Screen ' + (on ? 'On' : 'Off') + ' (from your next sign-in).';
    loadStartChoice();
  });
}
$('dStart').addEventListener('click', function (e) { var b = e.target.closest('button[data-v]'); if (b) setStartChoice(null, b.dataset.v === 'on', $('dMsg')); });

// Switch App shows only for administrators (owner or Training Admin) who also have the Conference Tracker.
function updateSwitch() { var a = state.access || {}; $('switchApp').hidden = !(me && me.admin && a.training && a.conference); }

// Show My Projects / Select Trainer(s)
function myNames() { return (state.people || state.trainers).filter(function (r) { return r.email && lcs(r.email) === me.email; }).map(function (r) { return lcs(r.name); }); }
// Default (Ronn 12/27): a person on the trainer list starts on their own projects. Admins keep Select Trainer(s), which starts with nobody selected.
var mineTouched = false;
function defaultMine() { if (!me || !me.adminKnown || me.admin || !me.email) return null; var m = myNames(); if (!m.length) return null;
  // only for someone who is the trainer on at least one training; a person with none (a PM, for example) keeps the one list
  return (state.trainings || []).some(function (t) { return (t.trainer_list || []).some(function (n) { return m.indexOf(lcs(n)) >= 0; }); }) ? m : null; }
function applyDefaultMine() { mineTouched = false; state.otherOpen = false; if (typeof pmState !== 'undefined') delete pmState.open.other; setMine(defaultMine()); }
function mineLabel(b) {
if (!me.admin && b && b.closest && b.closest('#trainersView') && !mineTouched) return 'Show My Projects';
if (me.admin) return state.mine ? 'Trainers: ' + state.mine.length + ' selected' : 'Select Trainer(s)';
return state.mine ? 'Show All Projects' : 'Show My Projects';
}
function setMine(list) {
state.mine = list && list.length ? list : null;
document.querySelectorAll('.mine-btn').forEach(function (b) { b.textContent = mineLabel(b); b.classList.toggle('on', mineLabel(b) !== 'Show My Projects' && !!state.mine); });
if (state.loaded) render();
if (state.view === 'pm' && pmState.loaded) renderPm();
}
function openPick() {
var names = uniq(state.trainers.map(function (r) { return r.name; })
.concat([].concat.apply([], state.trainings.map(function (t) { return t.trainer_list || []; }))));
$('pickList').innerHTML = names.map(function (n) {
var on = state.mine && state.mine.indexOf(lcs(n)) >= 0;
return '<label><input type="checkbox" value="' + esc(n) + '"' + (on ? ' checked' : '') + '> ' + esc(n) + '</label>';
}).join('') || '<div class="muted small">No trainers yet.</div>';
$('trPick').hidden = false;
}
document.querySelectorAll('.mine-btn').forEach(function (b) {
b.addEventListener('click', function () {
if (me.admin) { openPick(); return; }
if (state.mine && !mineTouched && b.closest('#trainersView')) { lastChange = 'mine'; mineTouched = true; setMine(state.mine); return; } // first tap on the Trainers page: narrow it to me
if (state.mine) { lastChange = 'mine'; mineTouched = true; setMine(null); return; }
var mine = myNames();
if (!mine.length) { b.textContent = 'Your email is not on the Trainers tab'; setTimeout(function () { b.textContent = mineLabel(b); }, 3500); return; }
lastChange = 'mine'; mineTouched = true; setMine(mine);
});
});
$('pickApply').addEventListener('click', function () {
var list = Array.prototype.map.call($('pickList').querySelectorAll('input:checked'), function (i) { return lcs(i.value); });
$('trPick').hidden = true; lastChange = 'mine'; mineTouched = true; setMine(list);
});
$('pickAll').addEventListener('click', function () { $('pickList').querySelectorAll('input').forEach(function (i) { i.checked = false; }); });
$('pickCancel').addEventListener('click', function () { $('trPick').hidden = true; });

sb.auth.onAuthStateChange(function (event, session) {
if (!session) { me = { id: null, email: '', admin: false }; mineTouched = false; setMine(null); updateSwitch(); return; }
if (event !== 'SIGNED_IN' && event !== 'INITIAL_SESSION') return;
if (va.on) return; // View As keeps the viewed person until Exit View
me.id = session.user.id; me.email = lcs(session.user.email);
sb.rpc('ts_is_admin').then(function (r) { me.admin = !r.error && r.data === true; me.adminKnown = true; document.body.classList.toggle('ts-admin', me.admin); if (mineTouched) setMine(state.mine); else applyDefaultMine(); updateSwitch(); loadStartChoice(); });
sb.from('ts_user_settings').select('sort_default,sort_dir,notes_order,nuc_sort').eq('user_id', me.id).maybeSingle().then(function (r) {
if (r.error || !r.data) return;
var hadDefault = $('fSort').value === prefs.sort_default && $('fSortDir').value === prefs.sort_dir;
prefs = { sort_default: r.data.sort_default || prefs.sort_default, sort_dir: r.data.sort_dir || prefs.sort_dir, notes_order: r.data.notes_order || prefs.notes_order, nuc_sort: r.data.nuc_sort || prefs.nuc_sort };
prefsSortSaved = !!r.data.sort_default;
showPrefs();
if (hadDefault && !viewTouched[state.view]) { $('fSort').value = pageSortDefault(); $('fSortDir').value = prefs.sort_dir; saveFilters(); }
if (state.loaded) render();
});
});

// ---------- Card Reader (Ronn 11/21-22) ----------
// Own ts_ tables, separate from the Conference Tracker. Agency replaces the conference field (Ronn 11/21, 1).
PAGE_NAMES.cards = 'Card Reader';
var CF = ['first_name', 'last_name', 'title', 'agency', 'department', 'work_email', 'mobile', 'office_phone', 'office_ext',
  'city', 'state', 'website', 'linkedin', 'badge_code', 'date_met', 'notes'];
var cards = { list: [], reasons: [], exp: {}, shares: {}, loaded: false, editing: null, image: null, otherReason: null, pendingSave: null };
var TESS_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
var JSQR_URL = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
function loadScript(url) {
  return new Promise(function (ok, bad) {
    if (document.querySelector('script[src="' + url + '"]')) return ok();
    var s = document.createElement('script'); s.src = url; s.onload = ok; s.onerror = function () { bad(new Error('Could not load ' + url)); };
    document.head.appendChild(s);
  });
}
function cMe() { return (me && me.email) || ''; }
function cName(c) { return [c.first_name, c.last_name].filter(Boolean).join(' ') || c.work_email || '(no name)'; }
function cIsNew(c) { var e = cards.exp[c.id]; return !e || e < c.updated_at; }
function cDigits(s) { return String(s || '').replace(/\D/g, '').slice(-10); }
function cMsg(t, ok) { var m = $('cfMsg'); m.className = 'msg' + (ok ? ' ok' : ''); m.textContent = t || ''; }

// ---- load and list ----
function loadCards() {
  if (!me.id || nucOnly) return Promise.resolve();
  if (va.on) return vaLoadCards();
  if (expPending()) return expFlush().then(function (r) { return loadCardsNow().then(function () { if (!r.ok && $('cSummary')) $('cSummary').textContent = 'Your last export made its file, but it is still not recorded: ' + r.why + '. It will be tried again.'; }); });
  return loadCardsNow();
}
function loadCardsNow() {
  return Promise.all([
    sb.from('ts_contacts').select('*').order('updated_at', { ascending: false }),
    sb.from('ts_card_reasons').select('reason,active').order('reason'),
    sb.from('ts_contact_exports').select('contact_id,exported_at'),
    sb.from('ts_contact_shares').select('contact_id,email')
  ]).then(function (r) {
    var err = r.filter(function (x) { return x.error; })[0];
    if (err) throw err.error;
    cards.list = r[0].data || [];
    cards.reasons = (r[1].data || []).filter(function (x) { return x.active !== false; }).map(function (x) { return x.reason; });
    cards.inactive = (r[1].data || []).filter(function (x) { return x.active === false; }).map(function (x) { return x.reason; });
    cards.exp = {}; (r[2].data || []).forEach(function (x) { cards.exp[x.contact_id] = x.exported_at; });
    cards.shares = {}; (r[3].data || []).forEach(function (x) { (cards.shares[x.contact_id] = cards.shares[x.contact_id] || []).push(x.email); });
    cards.loaded = true;
    cardCounts(); renderCards();
  }).catch(function (e) {
    $('cardList').innerHTML = '<div class="empty card">Could not load cards: ' + esc(e.message || e) + '</div>';
  });
}
function cardCounts() {
  var n = cards.list.filter(cIsNew), mine = n.filter(function (c) { return c.created_by_email === cMe(); }).length;
  $('cardCounts').innerHTML = (mine ? '<span class="chip">' + mine + ' mine</span>' : '') + (n.length ? '<span class="chip">' + n.length + ' all</span>' : '');
  $('tileCount').textContent = mine ? mine + ' of yours not exported' : ''; $('tileCount').hidden = !mine;
}
function renderCards() {
  var q = $('cSearch').value.trim().toLowerCase(), show = $('cShow').value;
  var list = cards.list.filter(function (c) {
    if (show === 'mine' && c.created_by_email !== cMe()) return false;
    if (show === 'new' && !cIsNew(c)) return false;
    if (q && [cName(c), c.title, c.agency, c.department, c.work_email, c.mobile, c.office_phone, c.city, c.state, c.reason, (c.tags || []).join(' '), c.notes]
      .join(' ').toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  var newCount = cards.list.filter(cIsNew).length;
  $('cSummary').textContent = list.length + ' card' + (list.length === 1 ? '' : 's') + ' shown · ' + newCount + ' not exported yet';
  $('cBackup').hidden = !me.admin;
  if (!list.length) { $('cardList').innerHTML = '<div class="empty card">' + (cards.list.length ? 'No cards match.' : 'No cards yet. Tap Add Card.') + '</div>'; return; }
  $('cardList').innerHTML = list.map(function (c) {
    return '<div class="card c-row" data-id="' + esc(c.id) + '"><div class="c-line1"><strong>' + esc(cName(c)) + '</strong>' +
      (c.reason ? '<span class="chip">' + esc(c.reason) + '</span>' : '') + (cIsNew(c) ? '<span class="chip badge-now">New</span>' : '') +
      (c.visibility === 'only_me' ? '<span class="chip">Only me</span>' : c.visibility === 'selected' ? '<span class="chip">Shared</span>' : '') + '</div>' +
      '<div class="small">' + [esc(c.title), esc(c.agency), esc(c.department)].filter(String).join(' · ') + '</div>' +
      '<div class="small muted">' + [esc(c.work_email), esc(c.mobile), esc(c.office_phone) + (c.office_ext ? ' x' + esc(c.office_ext) : '')].filter(function (x) { return x && x !== ' x'; }).join(' · ') +
      ' · saved by ' + esc(c.created_by_email) + '</div></div>';
  }).join('');
}
$('cardList').addEventListener('click', function (e) {
  var r = e.target.closest('.c-row'); if (!r) return;
  var c = cards.list.filter(function (x) { return x.id === r.dataset.id; })[0]; if (c) openCardForm(c);
});
$('cSearch').addEventListener('input', renderCards);
$('cShow').addEventListener('change', renderCards);
document.querySelectorAll('.tab').forEach(function (b) {
  b.addEventListener('click', function () {
    var on = b.dataset.view === 'cards';
    $('cardsView').hidden = !on;
    if (on) { $('cardList').innerHTML = cards.loaded ? $('cardList').innerHTML : '<div class="empty">Loading…</div>'; loadCards(); }
  });
});

// ---- form (matches the Conference Tracker's Add Card, v3.8.22; Ronn 11/26) ----
var ZXING_URL = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
var GRID_F = ['first_name', 'last_name', 'title', 'agency', 'department', 'work_email', 'mobile', 'office_phone', 'office_ext', 'city', 'state', 'website', 'linkedin'];
var F_LABEL = { first_name: 'First Name', last_name: 'Last Name', title: 'Title', agency: 'Agency', department: 'Department', work_email: 'Work Email', mobile: 'Mobile Phone',
  office_phone: 'Office Phone', office_ext: 'Ext.', city: 'City', state: 'State', website: 'Website', linkedin: 'LinkedIn', badge_code: 'Badge / code', tags: 'Tags' };
var cf = { editing: null, image: null, reads: [], hideBlank: false, touched: {}, base: '', dupOf: null, saved: false };
function fillReasons(sel) {
  var list = cards.reasons.slice();
  $('cf_reason').innerHTML = '<option value="">Choose…</option>' + list.map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('') +
    (sel && list.indexOf(sel) < 0 ? '<option value="' + esc(sel) + '">' + esc(sel) + ((cards.inactive || []).indexOf(sel) >= 0 ? ' (inactive)' : ' (this card only)') + '</option>' : '') +
    '<option value="__other">Other…</option>';
  $('cf_reason').value = sel || '';
}
function agencyList() {
  $('cfAgencies').innerHTML = uniq(state.trainings.map(function (t) { return t.agency_std || t.agency; })).map(function (a) { return '<option value="' + esc(a) + '">'; }).join('');
}
function setMark(f, m) {
  var el = document.querySelector('[data-mark="' + f + '"]'); if (!el) return;
  el.textContent = m === 'read' ? 'read' : m === 'check' ? 'check this' : ''; el.className = 'mark ' + (m || '');
}
function setMarks(marks) { CF.forEach(function (f) { setMark(f, marks && marks[f]); }); }
function formSnapshot() {
  var o = {}; CF.concat(['tags', 'reason', 'vis', 'share']).forEach(function (k) { var el = $('cf_' + k); o[k] = el ? el.value : ''; }); return JSON.stringify(o);
}
function cfDirty() { return !cf.saved && (formSnapshot() !== cf.base || !!$('cfText').value.trim()); }
function cfShow(which) { $('cfMain').hidden = which !== 'main'; $('cfDupView').hidden = which !== 'dup'; $('cfSavedView').hidden = which !== 'saved'; }
function cfMissing() {
  var m = [];
  if (!$('cf_reason').value || $('cf_reason').value === '__other') m.push('reason');
  if (!$('cf_last_name').value.trim() && !$('cf_agency').value.trim()) m.push('name');
  if (cfBadShares().length) m.push('share');
  return m;
}
// Selected Users must be company addresses (the shared Card Reader storage accepts nothing else). Only the saver can change the list.
function cfBadShares() {
  if ($('cf_vis').value !== 'selected' || $('cf_share').disabled) return [];
  return $('cf_share').value.split(/[,;\s]+/).map(function (s) { return s.trim().toLowerCase(); })
    .filter(function (s) { return s && !/^[^@\s]+@southernsoftware\.com$/.test(s); });
}
function cfNeedsText(m) {
  var core = m.filter(function (x) { return x !== 'share'; });
  var t = core.length === 2 ? 'To save, choose a Reason and add a last name or agency.' : core[0] === 'reason' ? 'To save, choose a Reason.' : core.length ? 'To save, add a last name or agency.' : '';
  if (m.indexOf('share') < 0) return t;
  return (t ? t + ' ' : 'To save, fix Selected Users. ') + 'Selected Users must be southernsoftware.com email addresses. Not accepted: ' + cfBadShares().join(', ');
}
function cfButtons() {
  // Save always responds to a tap; when something is missing it looks dimmed and says what is missing.
  var m = cfMissing(), ok = !m.length;
  $('cfSave').disabled = false; $('cfSave').classList.toggle('is-off', !ok);
  $('cfNeeds').hidden = ok; if (!ok) $('cfNeeds').textContent = cfNeedsText(m); else $('cfNeeds').classList.remove('alert');
  $('cfFillBtn').disabled = !$('cfText').value.trim();
  $('cfCancel').textContent = cfDirty() ? 'Cancel' : 'Close';
}
function cfFieldView() {
  var hidden = 0, anyVal = false;
  GRID_F.forEach(function (f) {
    var v = !!$('cf_' + f).value.trim(); if (v) anyVal = true;
    var hide = cf.hideBlank && !v && !cf.touched[f]; if (hide) hidden++;
    var lab = document.querySelector('[data-f="' + f + '"]'); if (lab) lab.hidden = hide;
  });
  var t = $('cfFieldsToggle'), marked = !!document.querySelector('#cfGrid .mark.read, #cfGrid .mark.check');
  if (cf.hideBlank && hidden) { t.hidden = false; t.textContent = 'Show All Fields (' + hidden + ' hidden)'; }
  else if (!cf.hideBlank && anyVal && marked) { t.hidden = false; t.textContent = 'Hide Blank Fields'; }
  else t.hidden = true;
}
$('cfFieldsToggle').addEventListener('click', function () {
  if (cf.hideBlank) cf.hideBlank = false; else { cf.touched = {}; cf.hideBlank = true; }
  cfFieldView();
});
function openCardForm(c) {
  cf = { editing: c || null, image: null, reads: [], hideBlank: false, touched: {}, base: '', dupOf: null, saved: false };
  $('cfTitle').textContent = c ? 'Edit Card' : 'Add Card';
  CF.forEach(function (f) { $('cf_' + f).value = c ? (c[f] == null ? '' : c[f]) : ''; });
  if (!c) $('cf_date_met').value = todayIso();
  $('cf_tags').value = c ? (c.tags || []).join(', ') : '';
  fillReasons(c ? c.reason : '');
  $('cf_vis').value = c ? c.visibility : 'everyone';
  $('cf_share').value = c ? (cards.shares[c.id] || []).join(', ') : '';
  var mine = !c || c.created_by_email === cMe();
  $('cf_vis').disabled = !mine; $('cf_share').disabled = !mine;
  $('cfShareRow').hidden = $('cf_vis').value !== 'selected';
  $('cfOther').hidden = true; $('cfAsk').hidden = true; $('cfReasonMsg').hidden = true; cMsg('');
  $('cfScanBox').hidden = !!c; $('cfText').value = ''; $('cfPicKept').hidden = true; cfBusy('');
  $('cfDelete').hidden = !(c && (c.created_by_email === cMe() || me.admin));
  $('cfViewImg').hidden = !c; $('cfImg').hidden = true; $('cfImg').src = '';
  $('cfSaved').textContent = c ? 'Saved by ' + c.created_by_email + (c.updated_by_email ? ' · last edit ' + c.updated_by_email : '') : '';
  $('cfSave').textContent = c ? 'Save Changes' : 'Save Card';
  agencyList(); setMarks(null);
  cf.base = formSnapshot(); cfFieldView(); cfButtons(); cfShow('main');
  $('cardForm').hidden = false; $('cardForm').scrollTop = 0;
}
function closeCardForm() { $('cardForm').hidden = true; $('cfLeave').hidden = true; stopCam(); }
$('cAdd').addEventListener('click', function () { openCardForm(null); });
$('cfCancel').addEventListener('click', function () { if (cfDirty()) $('cfLeave').hidden = false; else closeCardForm(); });
$('cfStay').addEventListener('click', function () { $('cfLeave').hidden = true; });
$('cfLeaveYes').addEventListener('click', closeCardForm);
$('cf_vis').addEventListener('change', function () { $('cfShareRow').hidden = $('cf_vis').value !== 'selected'; cfButtons(); });
$('cfMain').addEventListener('input', function (e) {
  var id = e.target.id || ''; if (id.indexOf('cf_') === 0) { var f = id.slice(3); setMark(f, null); cf.touched[f] = true; }
  cfButtons();
});
$('cf_reason').addEventListener('change', function () {
  $('cfAsk').hidden = true; $('cfReasonMsg').hidden = true;
  if ($('cf_reason').value !== '__other') { $('cfOther').hidden = true; cfButtons(); return; }
  $('cfOther').hidden = false; $('cfOtherText').value = ''; $('cfOtherText').focus();
  $('cfAddList').hidden = !me.admin; $('cfUseOnce').className = me.admin ? 'ghost small' : 'primary small'; cfButtons();
});
function reasonMsg(t) { $('cfReasonMsg').textContent = t; $('cfReasonMsg').hidden = !t; }
function useOther(addToList) {
  var r = $('cfOtherText').value.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!r) { reasonMsg('Type a reason.'); return; }
  if (addToList) {
    var hit = cards.reasons.filter(function (x) { return x.toLowerCase() === r.toLowerCase(); })[0];
    if (hit) { fillReasons(hit); $('cfOther').hidden = true; cfButtons(); return; }
    var off = (cards.inactive || []).filter(function (x) { return x.toLowerCase() === r.toLowerCase(); })[0];
    if (off) { fillReasons(off); $('cfOther').hidden = true; reasonMsg('"' + off + '" is set inactive, so it is used on this card only. An admin can reactivate it in the Conference Tracker Admin page.'); cfButtons(); return; }
    sb.from('ts_card_reasons').insert({ reason: r, added_by_email: cMe() }).then(function (x) {
      if (x.error) { reasonMsg('The reason could not be added to the list.'); return; }
      cards.reasons.push(r); cards.reasons.sort(); fillReasons(r); $('cfOther').hidden = true; reasonMsg('"' + r + '" was added to the Reason list.'); cfButtons();
    });
  } else {
    fillReasons(r); $('cfOther').hidden = true;
    if (!me.admin) { $('cfAskText').textContent = r; $('cfAsk').hidden = false; }
    cfButtons();
  }
}
$('cfAddList').addEventListener('click', function () { useOther(true); });
$('cfUseOnce').addEventListener('click', function () { useOther(false); });
$('cfOtherCancel').addEventListener('click', function () { $('cfOther').hidden = true; $('cf_reason').value = ''; cfButtons(); });
$('cfAskYes').addEventListener('click', function () {
  var r = $('cfAskText').textContent; $('cfAsk').hidden = true;
  sb.from('ts_reason_requests').insert({ reason: r, requested_by_email: cMe() }).then(function (x) {
    reasonMsg(x.error ? 'The request could not be sent.' : 'Request sent. A Training Admin will see it in the Conference Tracker: Admin → Training Status: Card Reader Reasons.');
  });
});
$('cfAskNo').addEventListener('click', function () { $('cfAsk').hidden = true; });

function formValues() {
  var o = {};
  CF.forEach(function (f) { var v = $('cf_' + f).value.trim(); o[f] = v || null; });
  if (o.work_email) o.work_email = o.work_email.toLowerCase();
  if (o.state) o.state = o.state.toUpperCase().slice(0, 2);
  o.tags = $('cf_tags').value.split(',').map(function (s) { return s.trim(); }).filter(String);
  o.reason = $('cf_reason').value === '__other' ? '' : $('cf_reason').value;
  o.visibility = $('cf_vis').value;
  return o;
}
// Duplicate score (same as the Conference Tracker): 35 or more = possible duplicate.
function nrm(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); }
function nPhone(s) { return String(s || '').replace(/\D+/g, '').replace(/^1(?=\d{10}$)/, ''); }
function nUrl(s) { return nrm(s).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, ''); }
function dupScore(a, b) {
  var n = 0;
  if (a.work_email && nrm(a.work_email) === nrm(b.work_email)) n += 55;
  var pa = [a.mobile, a.office_phone].map(nPhone).filter(String), pb = [b.mobile, b.office_phone].map(nPhone).filter(String);
  if (pa.some(function (x) { return pb.indexOf(x) >= 0; })) n += 45;
  if (a.linkedin && nUrl(a.linkedin) === nUrl(b.linkedin)) n += 50;
  if (nrm(a.first_name) && nrm(a.last_name) && nrm(a.first_name) === nrm(b.first_name) && nrm(a.last_name) === nrm(b.last_name)) n += 25;
  if (nrm(a.agency) && nrm(a.agency) === nrm(b.agency)) n += 20;
  if (nrm(a.city) && nrm(a.city) === nrm(b.city) && nrm(a.state) === nrm(b.state)) n += 10;
  return n;
}
function dupRows(fresh, old) {
  return GRID_F.concat(['badge_code', 'tags']).map(function (k) {
    var e = k === 'tags' ? (old.tags || []).join(', ') : String(old[k] == null ? '' : old[k]);
    var f = k === 'tags' ? (fresh.tags || []).join(', ') : String(fresh[k] == null ? '' : fresh[k]);
    return { key: k, label: F_LABEL[k], existing: e, fresh: f, ticked: !e.trim() };
  }).filter(function (r) { return r.fresh.trim() && nrm(r.fresh) !== nrm(r.existing); });
}
$('cfSave').addEventListener('click', function () {
  var m = cfMissing();
  if (m.length) {
    $('cfNeeds').textContent = cfNeedsText(m); $('cfNeeds').hidden = false; $('cfNeeds').classList.add('alert');
    var f = m[0] === 'share' ? $('cf_share') : m[0] === 'reason' ? $('cf_reason') : ($('cf_last_name').closest('[data-f]') && $('cf_last_name').closest('[data-f]').hidden ? $('cf_agency') : $('cf_last_name'));
    f.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(function () { try { f.focus(); } catch (e) { } }, 350);
    return;
  }
  trySave(false);
});
function trySave(asNew) {
  var o = formValues(); cMsg('');
  if (!cf.editing && !asNew) {
    var best = cards.list.map(function (c) { return [c, dupScore(o, c)]; }).filter(function (x) { return x[1] >= 35; })
      .sort(function (a, b) { return b[1] - a[1]; })[0];
    if (best) { showDup(best[0], o); return; }
  }
  saveCard(o, cf.editing);
}
function saveShares(c, o) {
  var shareList = $('cf_share').value.split(/[,;\s]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(function (s) { return /@/.test(s); });
  return sb.from('ts_contact_shares').delete().eq('contact_id', c.id).then(function () {
    if (o.visibility === 'selected' && shareList.length)
      return sb.from('ts_contact_shares').insert(shareList.map(function (e) { return { contact_id: c.id, email: e }; }));
  });
}
function saveCard(o, existing) {
  cfBusy('Saving…');
  var p = existing
    ? sb.from('ts_contacts').update(o).eq('id', existing.id).select().single()
    : sb.from('ts_contacts').insert(Object.assign({ created_by_email: cMe() }, o)).select().single();
  var withPic = false;
  p.then(function (r) {
    if (r.error) throw r.error;
    var c = r.data, jobs = [];
    if (c.created_by_email === cMe()) {
      jobs.push(saveShares(c, o));
      if (cf.image && !existing) { withPic = true; jobs.push(sb.from('ts_card_images').insert({ contact_id: c.id, image: cf.image, created_by: cMe() })); }
    }
    return Promise.all(jobs).then(function () { return c; });
  }).then(function (c) {
    cfBusy(''); readFinish(c);
    showSaved(existing ? 'Card updated.' : withPic ? 'Card saved, with its picture.' : 'Card saved.', c);
    loadCards();
  }).catch(function (e) { cfBusy(''); cMsg('The card could not be saved. ' + (e.message || e)); });
}
function showSaved(msg, c) {
  cf.saved = true; cf.image = null;
  $('cfSavedMsg').textContent = msg;
  var line2 = [c.title, c.agency].filter(Boolean).join(' · '), line3 = [c.work_email, c.mobile || c.office_phone].filter(Boolean).join(' · ');
  $('cfSavedSummary').innerHTML = '<div class="strong">' + esc(cName(c) === '(no name)' ? (c.agency || '') : cName(c)) + '</div>' +
    (line2 ? '<div class="small muted">' + esc(line2) + '</div>' : '') + (line3 ? '<div class="small muted">' + esc(line3) + '</div>' : '');
  $('cfTitle').textContent = cf.editing ? 'Edit Card' : 'Add Card';
  $('cfCancel').textContent = 'Close';
  cfShow('saved'); $('cardForm').scrollTop = 0;
}
$('cfAnother').addEventListener('click', function () { openCardForm(null); });
$('cfSavedBack').addEventListener('click', closeCardForm);
// Possible duplicate: side by side, like the Conference Tracker.
function showDup(c, o) {
  cf.dupOf = c; cf.dupNew = o;
  var rows = cf.dupRows = dupRows(o, c);
  $('cfDupName').textContent = cName(c) === '(no name)' ? (c.agency || '') : cName(c);
  $('cfDupAgency').textContent = c.agency ? ', ' + c.agency : '';
  $('cfDupTable').innerHTML = rows.length ? '<table><thead><tr><th>Field</th><th>Existing</th><th>New card</th><th>Update</th></tr></thead><tbody>' +
    rows.map(function (r) {
      return '<tr><td class="strong">' + esc(r.label) + '</td><td class="muted">' + (r.existing ? esc(r.existing) : '<em>empty</em>') + '</td><td>' + esc(r.fresh) +
        '</td><td><input type="checkbox" data-f="' + r.key + '"' + (r.ticked ? ' checked' : '') + '></td></tr>';
    }).join('') + '</tbody></table>' : '<p class="small muted">The new card has nothing that differs from the existing card.</p>';
  $('cfDupAll').hidden = !rows.length; $('cfDupUpdate').hidden = !rows.length; $('cfDupMsg').textContent = '';
  dupTickState(); cfShow('dup'); $('cardForm').scrollTop = 0;
}
function dupTickState() { $('cfDupUpdate').disabled = !$('cfDupTable').querySelector('input[data-f]:checked'); }
$('cfDupTable').addEventListener('change', dupTickState);
function dupApply(all) {
  var c = cf.dupOf, upd = {};
  cf.dupRows.forEach(function (r) {
    var box = $('cfDupTable').querySelector('input[data-f="' + r.key + '"]');
    if (all || (box && box.checked)) upd[r.key] = r.key === 'tags' ? cf.dupNew.tags : cf.dupNew[r.key];
  });
  $('cfDupAll').disabled = $('cfDupUpdate').disabled = true;
  sb.from('ts_contacts').update(upd).eq('id', c.id).select().single().then(function (r) {
    $('cfDupAll').disabled = false; dupTickState();
    if (r.error) { $('cfDupMsg').textContent = 'The card could not be saved.'; return; }
    readFinish(r.data); showSaved('Existing card updated.', r.data); loadCards();
  });
}
$('cfDupAll').addEventListener('click', function () { dupApply(true); });
$('cfDupUpdate').addEventListener('click', function () { dupApply(false); });
$('cfDupUse').addEventListener('click', function () { openCardForm(cf.dupOf); });
$('cfDupNew').addEventListener('click', function () { cfShow('main'); trySave(true); });
$('cfDupBack').addEventListener('click', function () { cfShow('main'); });
$('cfDelete').addEventListener('click', function () {
  var c = cf.editing; if (!c) return;
  if (!$('cfDelete').dataset.armed) { $('cfDelete').dataset.armed = '1'; $('cfDelete').textContent = 'Tap again to delete'; return; }
  delete $('cfDelete').dataset.armed; $('cfDelete').textContent = 'Delete';
  sb.from('ts_contacts').delete().eq('id', c.id).then(function (r) {
    if (r.error) { cMsg('Not deleted: ' + r.error.message); return; }
    closeCardForm(); loadCards();
  });
});
$('cfViewImg').addEventListener('click', function () {
  var c = cf.editing; if (!c) return;
  (va.on ? sb.rpc('ts_view_as_card_image', { p_email: va.person.email, p_id: c.id }).then(function (x) { return { error: x.error, data: x.data ? { image: x.data } : null }; })
    : sb.from('ts_card_images').select('image').eq('contact_id', c.id).maybeSingle()).then(function (r) {
    if (r.error || !r.data) { cMsg('No card picture (it is removed once the saver exports the card).'); return; }
    $('cfImg').src = r.data.image; $('cfImg').hidden = false;
  });
});

// ---- reading-quality record (admin only to read; like the Conference Tracker's card_reads) ----
function readStart(source, text, filled) {
  var f = {}; Object.keys(filled || {}).forEach(function (k) { if (filled[k] != null && String(filled[k]).trim()) f[k] = filled[k]; });
  sb.rpc('ts_add_card_read', { p_source: source, p_text: String(text || '').slice(0, 8000), p_filled: f }).then(function (r) {
    if (!r.error && r.data != null) cf.reads.push(r.data);
  }, function () { /* never blocks the card */ });
}
function readFinish(c) {
  var ids = cf.reads; cf.reads = []; if (!ids.length || !c) return;
  var saved = {}; CF.concat(['reason']).forEach(function (k) { var v = c[k]; if (v != null && String(v).trim()) saved[k] = v; });
  if (c.tags && c.tags.length) saved.tags = c.tags.join(', ');
  ids.forEach(function (id) { sb.rpc('ts_finish_card_read', { p_id: id, p_saved: saved, p_contact_id: c.id }).then(function () { }, function () { }); });
}

// ---- reading text into fields (the Conference Tracker's reader, same rules) ----
var US_ST = 'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' ');
var RX_EMAIL = /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, RX_WEB = /(?:https?:\/\/)?(?:www\.)?[A-Za-z0-9.-]+\.(?:com|org|net|gov|us|edu|info|biz|io|co)(?:\/[^\s,;]*)?/gi,
  RX_PHONE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?:\s*(?:x|ext\.?|extension)\s*\d+)?/gi;
function toUrl(e) { var t = e.trim().replace(/[.,;)]+$/, '').replace(/^https?:\/\//i, ''); return 'https://' + (/^www\./i.test(t) || /linkedin\.com/i.test(t) ? t : 'www.' + t); }
var AG_STRONG = ["sheriff's office", 'sheriffs office', 'sheriff’s office', 'police department', 'police dept', 'county', 'parish', 'city of', 'town of', 'village of', 'e911', 'communications district', 'university', 'college', 'inc', 'llc', 'corporation', 'authority', 'commission', 'association'],
  AG_WEAK = ['911', 'department', 'office', 'services', 'communications', 'state', 'agency', 'company', 'group', 'solutions', 'district', 'corp', 'police'],
  DEPT_W = ['division', 'unit', 'bureau', 'section', 'investigations', 'information technology', 'emergency communications', 'operations', 'patrol', 'records division'],
  TITLE_W = ['sheriff', 'chief', 'captain', 'lieutenant', 'sergeant', 'deputy', 'officer', 'director', 'manager', 'coordinator', 'supervisor', 'president', 'administrator', 'analyst', 'specialist', 'commander', 'major', 'colonel', 'detective', 'investigator', 'dispatcher', 'telecommunicator', 'owner', 'engineer', 'consultant', 'ceo', 'cfo', 'cto', 'technician', 'superintendent', 'clerk', 'marshal', 'trooper', 'agent', 'commissioner', 'executive', 'representative', 'liaison', 'assistant', 'planner', 'chair'];
function hasW(e, t) { return new RegExp('(^|[^a-z])' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 's?([^a-z]|$)', 'i').test(e); }
function agScore(e) { return AG_STRONG.reduce(function (t, n) { return t + (hasW(e, n) ? 2 : 0); }, 0) + AG_WEAK.reduce(function (t, n) { return t + (hasW(e, n) ? 1 : 0); }, 0); }
function tiScore(e) { return TITLE_W.reduce(function (t, n) { return t + (hasW(e, n) ? 2 : 0); }, 0) + (/^(it|sales)\b/i.test(e) ? 1 : 0); }
function deScore(e) { return DEPT_W.reduce(function (t, n) { return t + (hasW(e, n) ? 2 : 0); }, 0); }
function capWord(e) { return /^[A-Z][A-Z'’.-]+$/.test(e) && e.length > 1 ? e.toLowerCase().replace(/(^|['’-])([a-z])/g, function (t, n, s) { return n + s.toUpperCase(); }) : e; }
function fixOcr(e) {
  var t = '(com|org|net|gov|us|edu|info|biz|io|co)';
  return e.replace(/([\w.+-])\s*@\s*([\w-]+\.)/g, '$1@$2').replace(/\.(c0m|g0v|0rg|n3t)\b/gi, function (n) { return n.replace(/0/g, 'o').replace(/3/g, 'e'); })
    .replace(new RegExp('([\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)*)[ ,]+' + t + '\\b', 'gi'), '$1.$2')
    .replace(new RegExp('\\b(www)\\.?[ ,]+([a-z0-9-]+)\\.?[ ,]+' + t + '\\b', 'gi'), '$1.$2.$3')
    .replace(new RegExp('\\b(www)[ ,]+([a-z0-9-]+(?:\\.[a-z0-9-]+)*)[ ,]+' + t + '\\b', 'gi'), '$1.$2.$3')
    .replace(/\b(www)[ ,]+([a-z0-9-]+\.[a-z]{2,})/gi, '$1.$2');
}
// Returns { fields, conf } with conf 'High' (read) or 'Check' (check this). Field names here use mobile_phone like the Conference Tracker.
function parseCardText(text, big) {
  big = big || [];
  var n = fixOcr(String(text || '').replace(/\r/g, '')), s = n.split('\n').map(function (P) { return P.trim(); }).filter(Boolean), r = {}, a = {};
  var o = function (P, B, ne) { if (B && !r[P]) { r[P] = B; a[P] = ne; } };
  var l = n.match(RX_EMAIL) || [];
  if (l[0]) o('work_email', l[0].toLowerCase().replace(/^[^a-z0-9]+/, ''), 'High');
  (n.match(RX_WEB) || []).forEach(function (P) {
    if (l.some(function (ne) { return ne.toLowerCase().indexOf(P.toLowerCase().replace(/^https?:\/\//, '')) >= 0; })) return;
    var B = toUrl(P); if (/linkedin\.com/i.test(B)) o('linkedin', B, 'High'); else o('website', B, 'High');
  });
  s.forEach(function (P) {
    (P.match(RX_PHONE) || []).forEach(function (B) {
      var ie = (P.slice(0, P.indexOf(B)).toLowerCase().match(/([a-z]+)\s*[:.]?\s*$/) || [])[1] || '', le = P.slice(P.indexOf(B) + B.length).toLowerCase(), I = 'office';
      if (/^(f|fax)$/.test(ie) || /^\s*\(?fax\)?/.test(le)) I = 'fax'; else if (/^(c|m|cell|mobile|cellular)$/.test(ie) || /^\s*\(?(cell|mobile)\)?/.test(le)) I = 'mobile';
      var ext = (B.match(/(?:x|ext\.?|extension)\s*(\d+)/i) || [])[1] || '', te = B.replace(/\s*(?:x|ext\.?|extension)\s*\d+/i, '').trim();
      if (I === 'mobile') o('mobile_phone', te, 'High');
      else if (I === 'office') {
        if (r.office_phone && !ie && r.office_phone.replace(/\D/g, '') !== te.replace(/\D/g, '')) o('mobile_phone', te, 'Check');
        else { o('office_phone', te, 'High'); if (ext) o('office_ext', ext, 'High'); }
      }
    });
  });
  if (!r.office_phone || !r.mobile_phone) s.forEach(function (P) {
    var B = P.match(/\(?\d{3}\)?[\s.-]?\d{4}[\s.-]\d{4}\b/); if (!B) return;
    var ne = (P.slice(0, P.indexOf(B[0])).toLowerCase().match(/([a-z]+)\s*[:.]?\s*$/) || [])[1] || '';
    if (/^(c|m|cell|mobile)$/.test(ne)) o('mobile_phone', B[0], 'Check'); else if (!/^(f|fax)$/.test(ne)) o('office_phone', B[0], 'Check');
  });
  var c = function (P) { return /@/.test(P) || new RegExp(RX_PHONE.source, 'i').test(P) || /(www\.|https?:\/\/|\.(com|gov|org|net|us)\b)/i.test(P); };
  var d = s.filter(c).map(function (P) { return P.split(/\s+(?:office|cell|mobile|phone|direct|main|fax|tel|[pcmfeot]\s*:|\(?\d{3}\)?[\s.-]\d{3})/i)[0].trim(); })
    .filter(function (P) { return P && !c(P) && /^[A-Z]/.test(P); });
  var u = s.filter(function (P) { return !c(P); }).concat(d).map(function (P) { return P.replace(/^[A-Z]\s*:\s*/, ''); });
  var h = /^\d+\s+.*\b(st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|pkwy|parkway|hwy|highway|pl|place|suite|ste)\b\.?/i,
    m = /\b(st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|pkwy|parkway|hwy|highway|pl|place|suite|ste|west|east|north|south)\b\.?,?\s*/gi;
  var f = { alabama: 'AL', arkansas: 'AR', florida: 'FL', georgia: 'GA', kentucky: 'KY', louisiana: 'LA', mississippi: 'MS', 'north carolina': 'NC', 'south carolina': 'SC', tennessee: 'TN', texas: 'TX', virginia: 'VA', 'west virginia': 'WV', oklahoma: 'OK', missouri: 'MO', maryland: 'MD', ohio: 'OH', indiana: 'IN', illinois: 'IL', arizona: 'AZ', california: 'CA', colorado: 'CO', nevada: 'NV', 'new mexico': 'NM', pennsylvania: 'PA', 'new york': 'NY', 'new jersey': 'NJ', delaware: 'DE', michigan: 'MI' };
  var y = Object.keys(f).sort(function (P, B) { return B.length - P.length; }).join('|');
  var w = s.slice().sort(function (P, B) { return Number(/\d{5}/.test(B)) - Number(/\d{5}/.test(P)); });
  for (var wi = 0; wi < w.length; wi++) {
    var B = w[wi].replace(new RegExp('\\b(' + y + ')\\b(?=\\s*\\d{5}|\\s*$)', 'i'), function (ie) { return f[ie.toLowerCase()]; });
    var ne = B.match(/([A-Za-z .'-]+?),\s*([A-Z]{2})\b\.?(?:\s*(\d{5}(?:-\d{4})?))?/) || B.match(/([A-Za-z .'-]+?)\s+([A-Z]{2})\s+(\d{5})(?:-\d{4})?\b/);
    if (ne && US_ST.indexOf(ne[2]) >= 0 && agScore(ne[1]) < 2) {
      var ie = ne[1].replace(/^.*\d+\s+/, ''), le = ie.split(m); ie = le[le.length - 1] || ie;
      o('city', ie.replace(/^[,\s]+/, '').trim(), 'Check'); o('state', ne[2], 'High'); break;
    }
  }
  var S = u.filter(function (P) { return !h.test(P) && !/^p\.?\s*o\.?\s*box/i.test(P) && (!/,\s*[A-Z]{2}\b/.test(P) || agScore(P) >= 2 && !/\d{5}/.test(P)) && /^[A-Z0-9]/.test(P); });
  var p = S.map(function (P) { return { l: P, a: agScore(P), t: tiScore(P), d: deScore(P) }; });
  var g = (p.filter(function (P) { return P.a >= 2 && P.a > P.t && P.d === 0; }).sort(function (P, B) { return B.a - P.a; })[0] || {}).l ||
    (p.filter(function (P) { return P.a >= 1 && P.t === 0 && P.d === 0; }).sort(function (P, B) { return B.a - P.a; })[0] || {}).l;
  var v = (p.filter(function (P) { return P.l !== g && P.t > 0 && P.t >= P.a; })[0] || {}).l;
  var k = (p.filter(function (P) { return P.l !== g && P.l !== v && P.d > 0; })[0] || {}).l;
  var T = /^([A-Z][A-Za-z'’.-]*)(\s+[A-Z][A-Za-z'’.-]*){1,3}(,?\s+[A-Z][A-Za-z.]{1,6})?$/, used = [g, v, k];
  var N = S.filter(function (P) { return used.indexOf(P) < 0 && T.test(P.replace(/,\s*[A-Za-z.]+$/, '').trim()) && agScore(P) === 0 && tiScore(P) === 0 && deScore(P) === 0; });
  var L = (r.work_email || '').split('@')[0].replace(/[^a-z]/g, '');
  var Y = function (P) { var Bq = P.toLowerCase().replace(/[^a-z]/g, ''); return !!L && Bq.length >= 3 && L.indexOf(Bq) >= 0; };
  var W = function (P) { return P.replace(/,.*$/, '').split(/\s+/).slice(1).some(Y); };
  var H = N.filter(W)[0] || N.filter(function (P) { return big.some(function (Bq) { return Bq.trim() === P; }); })[0] || N[0];
  if (H) {
    var Pn = H.replace(/,.*$/, '').split(/\s+/).filter(function (x) { return /^[A-Z]/.test(x) && !/^(mr|mrs|ms|dr|rev|capt|cpt|lt|sgt|cpl|det|ofc|dep|maj|col|cmdr|insp)\.?$/i.test(x); }).map(capWord);
    var conf = W(H) ? 'High' : 'Check', ni = -1;
    Pn.forEach(function (x, i) { if (ni < 0 && i > 0 && Y(x)) ni = i; });
    if (Pn.length >= 2) { o('first_name', Pn[0], conf); o('last_name', Pn[ni > 0 ? ni : Pn.length - 1], conf); }
    else if (Pn.length === 1) o('last_name', Pn[0], 'Check');
  }
  if (!r.last_name && /^[a-z]{4,}$/.test(L)) {
    var cl = function (I) { return I.replace(/[^A-Za-z'’-]/g, ''); };
    var Bw = [].concat.apply([], u.map(function (I) { return I.split(/\s+/); })).map(cl).filter(function (I) { return I.length >= 2; });
    var nw = Bw.filter(function (I) { return I.length >= 3 && L.slice(-I.toLowerCase().replace(/[^a-z]/g, '').length) === I.toLowerCase().replace(/[^a-z]/g, '') && L.length - I.replace(/[^A-Za-z]/g, '').length <= 2; })[0];
    var lastN = nw ? capWord(nw) : L.slice(1, 2).toUpperCase() + L.slice(2);
    o('last_name', lastN, 'Check');
    var fw = Bw.filter(function (I) { return /^[A-Z][a-z]{1,}$/.test(I) && I[0].toLowerCase() === L[0] && used.indexOf(I) < 0 && I !== lastN && agScore(I) === 0 && tiScore(I) === 0; })[0];
    if (fw) o('first_name', fw, 'Check');
  }
  if (v) {
    // A title printed on two lines: join a modifier line above it ("Senior RMS Implementation" + "Specialist")
    // or a line below it when the title ends mid-phrase ("Director of" + "Public Safety").
    var TMOD = /\b(senior|sr|junior|jr|lead|principal|associate|assistant|deputy|chief|executive|regional|national|technical|implementation|project|program|account|sales|support|training|operations|records|systems|network|information|customer|field|product|software|business|public|safety|rms|cad|it|gis|911|e911|communications|emergency|services|solutions|client|partner|development|marketing)\b/i;
    var okPart = function (P) { return P && P !== H && P !== g && P !== k && !/\d|@|www\.|https?:/i.test(P) && P.split(/\s+/).length <= 5 && agScore(P) === 0 && deScore(P) === 0; };
    var vi = S.indexOf(v), above = vi > 0 ? S[vi - 1] : '', below = vi >= 0 ? S[vi + 1] : '';
    if (okPart(above) && TMOD.test(above) && tiScore(above) === 0) v = above + ' ' + v;
    else if (/\b(of|and|for|&)$/i.test(v) && below && below !== H && below !== g && !/\d|@|www\.|https?:/i.test(below) && below.split(/\s+/).length <= 5) { v = v + ' ' + below; if (k === below) { k = ''; } }
    o('title', v, 'Check');
  }
  var small = ['of', 'and', 'the', 'for', 'at', 'in', 'on'];
  if (g) o('agency', (function (P) {
    return /[a-z]/.test(P) ? P : P.toLowerCase().split(' ').map(function (Bq, ni2) { return ni2 > 0 && small.indexOf(Bq) >= 0 ? Bq : Bq.replace(/(^|['’-])([a-z])/g, function (x, le2, I) { return le2 + I.toUpperCase(); }); }).join(' ');
  })(g.replace(/,\s*[A-Z]{2}\.?$/, '')), 'Check');
  if (k) o('department', k, 'Check');
  if (r.work_email && r.first_name && r.last_name) {
    var parts = r.work_email.split('@'), ln = r.last_name.toLowerCase().replace(/[^a-z]/g, '');
    if (parts[0].length === ln.length + 1 && parts[0].slice(1) === ln && /[il1|]/.test(parts[0][0])) r.work_email = r.first_name[0].toLowerCase() + ln + '@' + parts[1];
  }
  if (!r.website && r.work_email) {
    var dom = r.work_email.split('@')[1] || '';
    if (dom && !/(gmail|yahoo|outlook|hotmail|aol|icloud)\./i.test(dom)) o('website', toUrl(dom), 'Check');
  }
  return { fields: r, conf: a };
}
// QR / badge text: vCard, MeCard, a link, or a plain code (kept in Badge / code).
function parseCode(e) {
  var t = String(e || '').trim(), n = {}, s = {}, r = function (k, v) { var l = String(v || '').trim(); if (l && !n[k]) { n[k] = l; s[k] = 'High'; } };
  if (/^BEGIN:VCARD/i.test(t)) {
    t.replace(/\r?\n[ \t]/g, '').split(/\r?\n/).forEach(function (line) {
      var i = line.indexOf(':'); if (i < 0) return;
      var key = line.slice(0, i).toUpperCase(), d = line.slice(i + 1).replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\n/gi, ' '), u = key.split(';')[0], x;
      if (u === 'N') { x = d.split(';'); r('last_name', x[0]); r('first_name', x[1]); }
      else if (u === 'FN' && !n.last_name) { x = d.split(/\s+/); if (x.length > 1) { r('first_name', x[0]); r('last_name', x[x.length - 1]); } else r('last_name', d); }
      else if (u === 'TITLE') r('title', d);
      else if (u === 'ORG') { x = d.split(';'); r('agency', x[0]); r('department', x[1]); }
      else if (u === 'EMAIL') r('work_email', d.toLowerCase());
      else if (u === 'TEL') { if (/CELL|MOBILE/.test(key)) r('mobile_phone', d); else if (!/FAX/.test(key)) r('office_phone', d); }
      else if (u === 'URL') { if (/linkedin\.com/i.test(d)) r('linkedin', toUrl(d)); else r('website', toUrl(d)); }
      else if (u === 'ADR') { x = d.split(';'); r('city', x[3]); r('state', (x[4] || '').toUpperCase().slice(0, 2)); }
    });
    return { fields: n, conf: s, kind: 'contact' };
  }
  if (/^MECARD:/i.test(t)) {
    t.slice(7).split(/(?<!\\);/).forEach(function (p) {
      var i = p.indexOf(':'); if (i < 0) return;
      var key = p.slice(0, i).toUpperCase(), v = p.slice(i + 1).replace(/\\(.)/g, '$1'), x;
      if (key === 'N') { x = v.split(','); r('last_name', x[0]); r('first_name', x[1]); }
      else if (key === 'ORG') r('agency', v); else if (key === 'TITLE') r('title', v); else if (key === 'TEL') r('office_phone', v);
      else if (key === 'EMAIL') r('work_email', v.toLowerCase()); else if (key === 'URL') r('website', toUrl(v));
    });
    return { fields: n, conf: s, kind: 'contact' };
  }
  if (/^https?:\/\//i.test(t) && !/\s/.test(t)) { if (/linkedin\.com/i.test(t)) r('linkedin', t); else r('website', t); return { fields: n, conf: s, kind: 'link' }; }
  r('badge_code', t.slice(0, 500)); return { fields: n, conf: s, kind: 'code' };
}
function toOurs(p) {
  var f = {}, m = {};
  Object.keys(p.fields).forEach(function (k) { var o = k === 'mobile_phone' ? 'mobile' : k; f[o] = p.fields[k]; m[o] = p.conf[k] === 'High' ? 'read' : 'check'; });
  return { fields: f, marks: m };
}
// Fill only empty fields; mark each "read" or "check this"; then show only the filled fields.
function applyParsed(p) {
  var q = toOurs(p), any = false;
  Object.keys(q.fields).forEach(function (k) {
    var el = $('cf_' + k); if (!el || !q.fields[k]) return;
    any = true;
    if (!el.value.trim()) { el.value = q.fields[k]; setMark(k, q.marks[k]); }
  });
  if (any) cf.hideBlank = true;
  cfFieldView(); cfButtons();
  return q;
}
function cfBusy(t) { $('cfBusy').textContent = t || ''; $('cfBusy').hidden = !t; $('cfReadBtn').disabled = $('cfPhotoBtn').disabled = $('cfScanBtn').disabled = !!t; }
$('cfText').addEventListener('input', cfButtons);
$('cfFillBtn').addEventListener('click', function () {
  var t = $('cfText').value; if (!t.trim()) return;
  var p = parseCardText(t); applyParsed(p); readStart('text', t, toOurs(p).fields);
});
function readDone(res) {
  $('cfText').value = ($('cfText').value ? $('cfText').value + '\n' : '') + res.text;
  var p = parseCardText(res.all, res.big); applyParsed(p); readStart('card', res.all, toOurs(p).fields);
}

// ---- pictures: find the card, clean it up, read it twice (same as the Conference Tracker) ----
function fileToCanvas(file, maxW) {
  maxW = maxW || 1600;
  return new Promise(function (ok, bad) {
    var url = URL.createObjectURL(file), im = new Image();
    im.onload = function () {
      var r = Math.min(1, maxW / im.naturalWidth), c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * r); c.height = Math.round(im.naturalHeight * r);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c);
    };
    im.onerror = function () { URL.revokeObjectURL(url); bad(new Error('unreadable picture')); };
    im.src = url;
  });
}
function findCard(e, t, n) { // bright, low-colour area
  var s = new Uint8Array(t * n), c, d, u;
  for (c = 0; c < t * n; c++) { var R = e[c * 4], G = e[c * 4 + 1], B = e[c * 4 + 2], lum = .299 * R + .587 * G + .114 * B, sat = Math.max(R, G, B) - Math.min(R, G, B); s[c] = lum > 170 && sat < 40 ? 1 : 0; }
  var r = -1, a = -1;
  for (c = 0; c < n; c++) { d = 0; for (u = 0; u < t; u++) d += s[c * t + u]; if (d / t > .25) { if (r < 0) r = c; a = c; } }
  if (r < 0) return null;
  var o = -1, l = -1;
  for (c = 0; c < t; c++) { d = 0; for (u = r; u <= a; u++) d += s[u * t + c]; if (d / (a - r + 1) > .35) { if (o < 0) o = c; l = c; } }
  return o < 0 || (l - o) * (a - r) < .08 * t * n ? null : { x0: o, y0: r, x1: l, y1: a };
}
function cleanForOcr(e, target) { // grey, evens out shadow and glare, light-on-dark turned dark-on-light
  var sc = Math.max(.5, Math.min(2.5, target / Math.max(1, e.width))), r = document.createElement('canvas');
  r.width = Math.max(1, Math.round(e.width * sc)); r.height = Math.max(1, Math.round(e.height * sc));
  var a = r.getContext('2d', { willReadFrequently: true }); a.imageSmoothingEnabled = true; a.imageSmoothingQuality = 'high';
  a.drawImage(e, 0, 0, r.width, r.height); e.width = 0; e.height = 0;
  var o = r.width, l = r.height, img = a.getImageData(0, 0, o, l), d = img.data, u = new Float32Array(o * l), i, x, yy, X, Y;
  for (i = 0; i < o * l; i++) u[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2];
  var h = Math.max(8, Math.round(o / 40)), m = Math.ceil(o / h), f = Math.ceil(l / h), mx = new Float32Array(m * f), mn = new Float32Array(m * f), av = new Float32Array(m * f);
  for (yy = 0; yy < f; yy++) for (x = 0; x < m; x++) {
    var hi = 0, lo = 255, sum = 0, cnt = 0;
    for (Y = yy * h; Y < Math.min(l, (yy + 1) * h); Y += 2) for (X = x * h; X < Math.min(o, (x + 1) * h); X += 2) { var P = u[Y * o + X]; if (P > hi) hi = P; if (P < lo) lo = P; sum += P; cnt++; }
    mx[yy * m + x] = hi; mn[yy * m + x] = lo; av[yy * m + x] = cnt ? sum / cnt : 255;
  }
  var dark = new Uint8Array(m * f); for (i = 0; i < m * f; i++) dark[i] = av[i] < 105 ? 1 : 0;
  var bg = new Float32Array(m * f);
  for (yy = 0; yy < f; yy++) for (x = 0; x < m; x++) {
    var me2 = yy * m + x, L = dark[me2] ? 255 : 0;
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      var H = yy + dy, D = x + dx; if (H < 0 || D < 0 || H >= f || D >= m) continue;
      var V = H * m + D; if (dark[V] === dark[me2]) L = dark[me2] ? Math.min(L, mn[V]) : Math.max(L, mx[V]);
    }
    bg[me2] = L;
  }
  var lerp = function (arr, px, py) {
    var Yf = Math.min(m - 1, Math.max(0, px / h - .5)), Wf = Math.min(f - 1, Math.max(0, py / h - .5)), H0 = Math.floor(Yf), D0 = Math.floor(Wf),
      V1 = Math.min(m - 1, H0 + 1), P1 = Math.min(f - 1, D0 + 1), Bx = Yf - H0, ny = Wf - D0;
    return (arr[D0 * m + H0] * (1 - Bx) + arr[D0 * m + V1] * Bx) * (1 - ny) + (arr[P1 * m + H0] * (1 - Bx) + arr[P1 * m + V1] * Bx) * ny;
  };
  for (Y = 0; Y < l; Y++) for (X = 0; X < o; X++) {
    var k = Y * o + X, cx = Math.min(m - 1, Math.floor(X / h)), cy = Math.min(f - 1, Math.floor(Y / h)), Hb = lerp(bg, X, Y), val;
    if (dark[cy * m + cx]) { var Dd = 255 - Hb; val = Dd > 20 ? Math.min(255, (255 - u[k]) / Dd * 255) : 255; }
    else val = Hb > 20 ? Math.min(255, u[k] / Hb * 255) : u[k];
    d[k * 4] = d[k * 4 + 1] = d[k * 4 + 2] = val; d[k * 4 + 3] = 255;
  }
  a.putImageData(img, 0, 0); return r;
}
function ocrLines(res, minConf, gap) { // drop words under minConf; split lines with a wide gap; note the largest text
  gap = gap || 1.2;
  var lines = (res.data && res.data.lines) || [];
  if (!lines.length) return { text: (res.data && res.data.text) || '', big: [] };
  var ok = function (w) { return w.confidence >= minConf && /[A-Za-z0-9]/.test(w.text) && (w.text.length >= 2 || /\d/.test(w.text)); }, out = [];
  lines.forEach(function (ln) {
    var ws = (ln.words || []).filter(ok).sort(function (p, q) { return ((p.bbox && p.bbox.x0) || 0) - ((q.bbox && q.bbox.x0) || 0); });
    if (!ws.length) return;
    var hs = ws.map(function (w) { return w.bbox ? w.bbox.y1 - w.bbox.y0 : 0; }).sort(function (p, q) { return p - q; }), med = hs[Math.floor(hs.length / 2)] || 0, cur = [];
    var flush = function () { if (cur.length) out.push({ text: cur.map(function (w) { return w.text; }).join(' '), h: med }); cur = []; };
    ws.forEach(function (w, i) { var pw = ws[i - 1]; if (pw && pw.bbox && w.bbox && med && w.bbox.x0 - pw.bbox.x1 > gap * med) flush(); cur.push(w); });
    flush();
  });
  return { text: out.map(function (x) { return x.text; }).join('\n'), big: out.slice().sort(function (p, q) { return q.h - p.h; }).slice(0, 3).map(function (x) { return x.text; }) };
}
function readCanvas(cv) { // read twice: about 1800 and 1100 px wide
  return loadScript(TESS_URL).then(function () {
    var T = window.Tesseract; if (!T) throw new Error('reader not available');
    var copy = document.createElement('canvas'); copy.width = cv.width; copy.height = cv.height; copy.getContext('2d').drawImage(cv, 0, 0);
    var res = [], passes = [[cv, 1800], [copy, 1100]];
    return passes.reduce(function (pr, ps) {
      return pr.then(function () {
        var c = cleanForOcr(ps[0], ps[1]);
        return T.recognize(c, 'eng').then(function (r) { res.push(ocrLines(r, 40)); c.width = 0; c.height = 0; });
      });
    }, Promise.resolve()).then(function () {
      return { text: res[0].text || res[1].text, all: res.map(function (x) { return x.text; }).join('\n'), big: res[1].big.concat(res[0].big) };
    });
  });
}
function readPictureFile(file) { // picture route: find the card first
  return fileToCanvas(file, 2400).then(function (cv) {
    var b = findCard(cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height);
    if (!b) return readCanvas(cv);
    var c = document.createElement('canvas'); c.width = b.x1 - b.x0 + 1; c.height = b.y1 - b.y0 + 1;
    c.getContext('2d').drawImage(cv, b.x0, b.y0, c.width, c.height, 0, 0, c.width, c.height); cv.width = 0; cv.height = 0;
    return readCanvas(c);
  });
}
function smallPicture(src) { // kept with the card: long side 900 px, JPEG 0.6 (0.4 if over 400 KB)
  var draw = function (w, h, fn) {
    if (!w || !h) return null;
    var r = Math.min(1, 900 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * r); c.height = Math.round(h * r);
    fn(c.getContext('2d'), c.width, c.height);
    var u = c.toDataURL('image/jpeg', .6); return u.length <= 4e5 ? u : c.toDataURL('image/jpeg', .4);
  };
  if (src instanceof HTMLCanvasElement) return Promise.resolve(draw(src.width, src.height, function (x, w, h) { x.drawImage(src, 0, 0, w, h); }));
  return new Promise(function (ok) {
    var url = URL.createObjectURL(src), im = new Image();
    im.onload = function () { ok(draw(im.naturalWidth, im.naturalHeight, function (x, w, h) { x.drawImage(im, 0, 0, w, h); })); setTimeout(function () { URL.revokeObjectURL(url); }, 1000); };
    im.onerror = function () { ok(null); }; im.src = url;
  });
}
function keepPicture(p) { p.then(function (u) { if (u) { cf.image = u; $('cfPicKept').hidden = false; } }, function () { }); }
function readFromInput() {
  var input = this, file = input.files && input.files[0]; if (!file) return;
  cMsg(''); cfBusy('Reading the card on this device…');
  var pic = smallPicture(file);
  readPictureFile(file).then(function (res) { readDone(res); keepPicture(pic); })
    .catch(function () { cMsg('The card could not be read. Try again, or type it.'); })
    .then(function () { cfBusy(''); input.value = ''; });
}
$('cfReadFile').addEventListener('change', readFromInput);
$('cfSavedFile').addEventListener('change', readFromInput);
function readCaptured(canvas) {
  cMsg(''); cfBusy('Reading the card on this device…');
  var pic = smallPicture(canvas);
  pic.then(function () { return readCanvas(canvas); }).then(function (res) { readDone(res); keepPicture(pic); })
    .catch(function () { cMsg('The card could not be read. Try again, or type it.'); })
    .then(function () { cfBusy(''); });
}
// Scan Code: a picture of the QR code or badge, read with ZXing (try harder).
$('cfScanFile').addEventListener('change', function () {
  var file = this.files && this.files[0]; if (!file) return;
  cMsg(''); cfBusy('Reading the code on this device…');
  loadScript(ZXING_URL).then(function () {
    var Z = window.ZXing; if (!Z) throw new Error('reader not available');
    return fileToCanvas(file, 2000).then(function (cv) {
      var hints = new Map(); hints.set(Z.DecodeHintType.TRY_HARDER, true);
      var rd = new Z.MultiFormatReader(); rd.setHints(hints);
      return String(rd.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(cv)))).getText() || '');
    });
  }).then(function (txt) {
    var p = parseCode(txt); applyParsed(p); readStart('code', txt, toOurs(p).fields);
    if (p.kind === 'code') cMsg('The code holds no contact details; it was kept in Badge / code.', true);
  }).catch(function () { cMsg('No code was found in that picture. Try again closer and in good light.'); })
    .then(function () { cfBusy(''); $('cfScanFile').value = ''; });
});
$('cfScanBtn').addEventListener('click', function () { $('cfScanFile').click(); });

// ---- camera screen: card outline, auto-capture, green lock (same as the Conference Tracker) ----
var cam = { stream: null, timer: null, done: false, state: 'starting', holding: false };
function stopCam() {
  if (cam.timer) clearInterval(cam.timer); cam.timer = null;
  if (cam.stream) cam.stream.getTracks().forEach(function (t) { t.stop(); }); cam.stream = null;
  $('camBox').hidden = true;
}
function camHint() {
  $('camHint').textContent = cam.state === 'starting' ? 'Starting the camera…' : cam.state === 'ready'
    ? (cam.holding ? 'Hold still…' : 'Fill the outline with the card and hold still. It takes the picture by itself, or tap Capture.') : '';
  $('camOutline').classList.toggle('hold', cam.holding);
  $('camBox').toggleAttribute('data-holding', cam.holding);
  $('camFailed').hidden = cam.state !== 'failed'; $('camCapture').disabled = cam.state !== 'ready';
}
function hasLiveCamera() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
function startCam() {
  cam = { stream: null, timer: null, done: false, state: 'starting', holding: false };
  $('camBox').hidden = false; camHint();
  navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false }).then(function (s) {
    if (cam.done || $('camBox').hidden) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
    cam.stream = s;
    var tr = s.getVideoTracks()[0];
    try { var caps = (tr.getCapabilities && tr.getCapabilities()) || {}; if (caps.focusMode && caps.focusMode.indexOf('continuous') >= 0) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(function () { }); } catch (e) { /* ignore */ }
    var v = $('camVideo'); v.srcObject = s;
    return v.play().catch(function () { }).then(function () { cam.state = 'ready'; camHint(); camWatch(); });
  }).catch(function () { cam.state = 'failed'; camHint(); });
}
function camRect() { // the outline, in video pixels (video fills the screen, cropped)
  var v = $('camVideo'), o = $('camOutline'); if (!v.videoWidth) return null;
  var S = v.getBoundingClientRect(), p = o.getBoundingClientRect(), g = Math.max(S.width / v.videoWidth, S.height / v.videoHeight),
    ox = (S.width - v.videoWidth * g) / 2, oy = (S.height - v.videoHeight * g) / 2;
  return { v: v, x: (p.left - S.left - ox) / g, y: (p.top - S.top - oy) / g, w: p.width / g, h: p.height / g };
}
function camCapture() {
  if (cam.done) return;
  var R = camRect(); if (!R) return;
  var v = R.v, x = Math.max(0, R.x), y = Math.max(0, R.y), w = Math.min(v.videoWidth - x, R.w), h = Math.min(v.videoHeight - y, R.h);
  var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  c.getContext('2d').drawImage(v, x, y, w, h, 0, 0, c.width, c.height);
  cam.done = true; stopCam(); readCaptured(c);
}
function edgeSides(g, W, H, ox, oy, ow, oh) { // how many outline sides show a card edge
  var px = function (x, y) { return g[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))]; };
  var side = function (horiz, pos, len, start, span) {
    var a = Math.round(pos - .15 * span), b = Math.round(pos + .15 * span), s0 = Math.round(start + .15 * len), s1 = Math.round(start + .85 * len), best = 0;
    for (var q = Math.max(1, a); q <= Math.min((horiz ? H : W) - 2, b); q++) {
      var hits = 0;
      for (var t = s0; t < s1; t++) { var dlt = horiz ? px(t, q + 1) - px(t, q - 1) : px(q + 1, t) - px(q - 1, t); if (Math.abs(dlt) > 24) hits++; }
      best = Math.max(best, hits / Math.max(1, s1 - s0));
    }
    return best >= .55 ? 1 : 0;
  };
  return side(true, oy, ow, ox, oh) + side(true, oy + oh, ow, ox, oh) + side(false, ox, oh, oy, ow) + side(false, ox + ow, oh, oy, ow);
}
function frameDiff(a, b) { if (a.length !== b.length || !a.length) return 255; var n = 0; for (var i = 0; i < a.length; i += 2) n += Math.abs(a[i] - b[i]); return n / Math.ceil(a.length / 2); }
function camWatch() {
  var cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true }), last = null, holdSince = 0, misses = 0, startAt = Date.now();
  cam.timer = setInterval(function () {
    if (cam.done) return;
    var T = camRect(); if (!T || !T.v.videoWidth) return;
    var mx = T.w * .2, my = T.h * .2, L = Math.max(0, T.x - mx), Y = Math.max(0, T.y - my), Wd = Math.min(T.v.videoWidth, T.x + T.w + mx), Hd = Math.min(T.v.videoHeight, T.y + T.h + my);
    var sc = 200 / Math.max(1, Wd - L), V = 200, P = Math.max(10, Math.round((Hd - Y) * sc));
    cv.width = V; cv.height = P; ctx.drawImage(T.v, L, Y, Wd - L, Hd - Y, 0, 0, V, P);
    var B = ctx.getImageData(0, 0, V, P).data, g = new Uint8Array(V * P);
    for (var i = 0; i < g.length; i++) g[i] = B[i * 4] * 77 + B[i * 4 + 1] * 150 + B[i * 4 + 2] * 29 >> 8;
    var still = last ? frameDiff(last, g) <= 11 : false; last = g;
    if (!(edgeSides(g, V, P, (T.x - L) * sc, (T.y - Y) * sc, T.w * sc, T.h * sc) >= 3 && still && Date.now() - startAt > 600)) {
      misses++;
      if (!holdSince || misses > 2) { holdSince = 0; misses = 0; if (cam.holding) { cam.holding = false; camHint(); } }
      return;
    }
    misses = 0;
    if (!holdSince) { holdSince = Date.now(); cam.holding = true; camHint(); return; }
    if (Date.now() - holdSince >= 1000) camCapture();
  }, 120);
}
$('camCapture').addEventListener('click', camCapture);
$('camClose').addEventListener('click', function () { cam.done = true; stopCam(); });
$('camPicker').addEventListener('click', function () { cam.done = true; stopCam(); $('cfReadFile').click(); });
$('cfPhotoBtn').addEventListener('click', function () { cMsg(''); $('cfSavedFile').click(); });
$('cfReadBtn').addEventListener('click', function () { cMsg(''); if (hasLiveCamera()) startCam(); else $('cfReadFile').click(); });

// ---- export: only new or changed cards; recorded per person ----
function vEsc(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1'); }
function toVcf(list) {
  return list.map(function (c) {
    var L = ['BEGIN:VCARD', 'VERSION:3.0', 'N:' + vEsc(c.last_name) + ';' + vEsc(c.first_name) + ';;;', 'FN:' + vEsc(cName(c))];
    if (c.agency || c.department) L.push('ORG:' + vEsc(c.agency) + (c.department ? ';' + vEsc(c.department) : ''));
    if (c.title) L.push('TITLE:' + vEsc(c.title));
    if (c.work_email) L.push('EMAIL;TYPE=WORK:' + c.work_email);
    if (c.mobile) L.push('TEL;TYPE=CELL:' + c.mobile);
    if (c.office_phone) L.push('TEL;TYPE=WORK:' + c.office_phone + (c.office_ext ? ' x' + c.office_ext : ''));
    if (c.city || c.state) L.push('ADR;TYPE=WORK:;;;' + vEsc(c.city) + ';' + vEsc(c.state) + ';;');
    if (c.website) L.push('URL:' + c.website);
    if (c.linkedin) L.push('URL;TYPE=LinkedIn:' + c.linkedin);
    L.push('NOTE:' + vEsc(['Reason: ' + c.reason, c.date_met ? 'Met: ' + c.date_met : '', (c.tags || []).length ? 'Tags: ' + c.tags.join(', ') : '', c.badge_code ? 'Badge: ' + c.badge_code : '', c.notes || ''].filter(String).join('. ')));
    L.push('END:VCARD'); return L.join('\r\n');
  }).join('\r\n') + '\r\n';
}
var CSV_COLS = [['First Name', 'first_name'], ['Last Name', 'last_name'], ['Title', 'title'], ['Agency', 'agency'], ['Department', 'department'], ['Email', 'work_email'],
  ['Mobile', 'mobile'], ['Office Phone', 'office_phone'], ['Ext', 'office_ext'], ['City', 'city'], ['State', 'state'], ['Website', 'website'], ['LinkedIn', 'linkedin'],
  ['Badge Code', 'badge_code'], ['Date Met', 'date_met'], ['Reason', 'reason'], ['Tags', 'tags'], ['Notes', 'notes'], ['Saved By', 'created_by_email'], ['Saved At', 'created_at']];
function toCsv(list) {
  var q = function (v) { v = Array.isArray(v) ? v.join(', ') : String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return [CSV_COLS.map(function (c) { return c[0]; }).join(',')].concat(list.map(function (c) { return CSV_COLS.map(function (k) { return q(c[k[1]]); }).join(','); })).join('\r\n') + '\r\n';
}
function download(name, text, type) {
  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
// ---- recording an export (fix 12/24/2026: on a phone the download could interrupt the page before the export was recorded, with no message) ----
// The cards being exported are noted on this device first, then the file is made, then the export is recorded.
// If the record does not get through, it is sent again the next time the cards load, and the person is told.
var EXP_KEY = 'ssts.pendingExport';
function expPending() { try { var p = JSON.parse(localStorage.getItem(EXP_KEY) || 'null'); return p && p.user === me.id && Array.isArray(p.ids) && p.ids.length ? p : null; } catch (e) { return null; } }
function expRecord(ids) {
  var now = new Date().toISOString();
  // Uses the shared Card Reader function when the database has it; otherwise the export is recorded the way it always was.
  return sb.rpc('cr_card_exported', { p_ids: ids }).then(function (r) {
    var missing = r.error && (r.error.code === 'PGRST202' || r.error.code === '42883' || /could not find the function/i.test(r.error.message || ''));
    if (!missing) return r;
    return sb.from('ts_contact_exports').upsert(ids.map(function (id) { return { user_id: me.id, contact_id: id, exported_at: now }; }));
  }).then(function (r) {
    if (r.error) { var w = String(r.error.message || ''); return { ok: false, why: !w || /fetch|network|load failed/i.test(w) ? 'no answer from the database' : w }; }
    try { localStorage.removeItem(EXP_KEY); } catch (e) { }
    return { ok: true };
  }).catch(function (e) { var w = String((e && e.message) || ''); return { ok: false, why: !w || /fetch|network|load failed/i.test(w) ? 'no answer from the database' : w }; });
}
// Called when the cards load: finishes an export record that did not get through earlier.
var expBusy = null;
function expFlush() {
  var p = expPending(); if (!p) return Promise.resolve({ ok: true });
  if (!expBusy) expBusy = expRecord(p.ids).then(function (r) { expBusy = null; return r; });
  return expBusy;
}
function exportNew(kind) {
  var list = cards.list.filter(cIsNew);
  if (!list.length) { $('cSummary').textContent = 'Nothing new to export.'; return; }
  var stamp = todayIso(), ids = list.map(function (c) { return c.id; });
  try { localStorage.setItem(EXP_KEY, JSON.stringify({ user: me.id, ids: ids, at: new Date().toISOString() })); } catch (e) { }
  if (kind === 'vcf') download('Training_Cards_' + stamp + '.vcf', toVcf(list), 'text/vcard');
  else download('Training_Cards_' + stamp + '.csv', toCsv(list), 'text/csv');
  expRecord(ids).then(function (r) {
    if (!r.ok) { $('cSummary').textContent = 'File made, but the export was not recorded: ' + r.why + '. It will be tried again when the cards next load.'; return; }
    loadCards();
  });
}
$('cExpVcf').addEventListener('click', function () { exportNew('vcf'); });
$('cExpCsv').addEventListener('click', function () { exportNew('csv'); });
$('cBackup').addEventListener('click', function () { download('Training_Cards_Backup_' + todayIso() + '.csv', toCsv(cards.list), 'text/csv'); });

// ---- start tiles: once per browser session after sign-in (also when arriving by Switch App) ----
var START_KEY = 'ts-start-picked';
// Sign-in choice (Ronn 12/8): shown only when the user's setting is on (ts_start_choice; default off). The user sets it in My defaults; an admin can set it for anyone.
function maybeStartTiles() {
  var picked = null; try { picked = sessionStorage.getItem(START_KEY); } catch (e) { picked = '1'; }
  if (picked) { setTimeout(maybeSetupTip, 1200); return; }
  sb.auth.getSession().then(function (s) {
    var u = s && s.data && s.data.session && s.data.session.user; var em = u ? String(u.email || '').toLowerCase() : '';
    if (!em) return;
    sb.from('ts_start_choice').select('show_choice').eq('email', em).maybeSingle().then(function (r) {
      if (!r.error && r.data && r.data.show_choice) $('startTiles').hidden = false;
      else setTimeout(maybeSetupTip, 1200);
    });
  });
}
function pickStart(v) {
  try { sessionStorage.setItem(START_KEY, v); } catch (e) { /* ignore */ }
  $('startTiles').hidden = true;
  setTimeout(maybeSetupTip, 800);
  if (v === 'cards') { var b = document.querySelector('.tab[data-view="cards"]'); if (b) b.click(); }
}
// Setup tip (Ronn 12/9, IN-630 1A 2A 3A): same format as the Conference Tracker's Home Screen tip ('Use SS Conferences like an app').
// Shows after sign-in on each device until Face ID is set up here and the app is added, or 'Don't show this again' is ticked.
// Only the steps this device still needs: phone/tablet = Face ID + Home Screen; computer = Face ID / Windows Hello + install with Chrome.
var TIP_NEVER = 'ts-setup-tip-never', TIP_LATER = 'ts-setup-tip-later', PK_SET = 'ts-passkey-set';
function tipGet(store, k) { try { return store.getItem(k); } catch (e) { return null; } }
function tipSet(store, k) { try { store.setItem(k, '1'); } catch (e) { /* ignore */ } }
function tipInstalled() { try { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return false; } }
function tipDevice() { var u = navigator.userAgent || ''; if (/iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return 'ios'; if (/Android/.test(u)) return 'android'; return 'computer'; }
// Face ID step is remembered per device (Ronn 12/9): set up here, signed in here with Face ID / passkey, or the device says it already has one.
// A browser cannot say whether a passkey exists without a Face ID prompt, so a device set up earlier but not used since shows the step once more.
function pkAlready(err) { return /PREVIOUSLY_REGISTERED|previously registered|InvalidStateError/i.test(String(err.code || '') + ' ' + err.message + ' ' + (err.cause && err.cause.name || '')); }
function setupNeeds(cb) {
  cb({ face: !!(window.PublicKeyCredential && sb.auth.registerPasskey) && !tipGet(localStorage, PK_SET), app: !tipInstalled(), computer: tipDevice() === 'computer' });
}
// Same layout and words as the CT App v3.8.28 (numbered steps, bold step name, en dash; 'All set on this ...' once nothing is left).
function renderSetupTip(n) {
  var where = n.computer ? 'computer' : 'phone or tablet', steps = [];
  if (n.face) steps.push(n.computer ? '<strong>Set up Face ID or Windows Hello</strong> \u2013 sign in without your password next time.' : '<strong>Set up Face ID</strong> \u2013 sign in with a glance next time.');
  if (n.app) steps.push(n.computer ? '<strong>Install with Chrome</strong> \u2013 its own icon and window, like an app.' : '<strong>Add to Home Screen</strong> \u2013 its own icon, opens full screen like an app.');
  $('setupTitle').textContent = 'Use SS Training like an app';
  $('setupBody').innerHTML = (steps.length
    ? '<p>' + (steps.length === 2 ? 'Two quick steps make' : 'One quick step makes') + ' SS Training easier on this ' + where + ':</p><ol class="tip-steps">' + steps.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ol>'
    : '<p>All set on this ' + where + '.</p>') +
    '<p>You can find these steps any time under Menu \u2192 Help.</p>';
  $('setupFace').hidden = !n.face; $('setupFace').disabled = false; $('setupFace').textContent = 'Set Up Face ID Now';
  $('setupHow').dataset.go = n.app ? 'helpHome' : 'helpFace';
  $('setupHow').className = n.face ? 'tip-outline' : 'tip-primary';
}
function maybeSetupTip() {
  if (!$('setupTip').hidden || !$('startTiles').hidden) return;
  if (tipGet(localStorage, TIP_NEVER) || tipGet(sessionStorage, TIP_LATER)) return;
  setupNeeds(function (n) {
    if (!$('setupTip').hidden || !$('startTiles').hidden) return;
    if (!n.face && !n.app) return;
    renderSetupTip(n);
    $('setupNever').checked = false; $('setupMsg').textContent = ''; $('setupMsg').className = 'tip-msg';
    $('setupTip').hidden = false;
  });
}
function closeSetupTip() {
  if ($('setupNever').checked) tipSet(localStorage, TIP_NEVER); else tipSet(sessionStorage, TIP_LATER);
  $('setupTip').hidden = true;
}
$('setupLater').addEventListener('click', closeSetupTip);
$('setupTip').addEventListener('click', function (e) { if (e.target === $('setupTip')) closeSetupTip(); });
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('setupTip').hidden) closeSetupTip(); });
$('setupHow').addEventListener('click', function () {
  var go = $('setupHow').dataset.go || 'helpHome';
  closeSetupTip();
  $('helpLink').click();
  setTimeout(function () { var d = $(go); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 250);
});
$('setupFace').addEventListener('click', function () {
  var b = $('setupFace'), m = $('setupMsg'); b.disabled = true; b.textContent = 'Setting Up\u2026'; m.textContent = '';
  sb.auth.registerPasskey().then(function (r) {
    if (r.error && pkAlready(r.error)) {
      tipSet(localStorage, PK_SET);
      m.className = 'tip-msg ok'; m.textContent = 'Face ID is already set up on this device.';
      renderSetupTip({ face: false, app: !tipInstalled(), computer: tipDevice() === 'computer' });
      return;
    }
    if (r.error) {
      b.disabled = false; b.textContent = 'Set Up Face ID Now'; m.className = 'tip-msg bad';
      m.textContent = pkCancelled(r.error) ? 'Set-up was cancelled.' : 'Face ID could not be set up on this device. Press Show Me How for the steps.';
      return;
    }
    tipSet(localStorage, PK_SET);
    m.className = 'tip-msg ok'; m.textContent = 'Done. Next time, tap "Sign In with Face ID or Passkey".';
    renderSetupTip({ face: false, app: !tipInstalled(), computer: tipDevice() === 'computer' });
  }).catch(function (err) { b.disabled = false; b.textContent = 'Set Up Face ID Now'; m.className = 'tip-msg bad'; m.textContent = 'Could not set up: ' + (err.message || err); });
});
// ---------- Collapsible search areas (Ronn 12/9: 1A 2B 3A 4A 5A; plus a Reset that returns everything to the defaults) ----------
// Each page's search area starts collapsed unless the person's default for that page is Open (My Settings; admins set it for others in the CT App's Admin section).
// A tap opens or closes it for this visit; the default applies again the next time the app opens. Stored in ts_search_open via ts_set_search_open().
var SP_PAGES = {
  trainings: { view: 'trainingsView', label: 'Search and Sort',
    count: function () { return F.filter(function (id) { return $(id).value !== defaultFor(id); }).length; },
    reset: function () { $('clearFilters').click(); } },
  pm: { view: 'pmView', label: 'Search',
    count: function () { return ['pmState', 'pmStatus', 'pmPM', 'pmSearch'].filter(function (id) { return $(id).value.trim() !== ''; }).length; },
    reset: function () { $('pmClear').click(); } },
  nuc: { view: 'nucView', label: 'Search and Sort',
    count: function () { return ['nucState', 'nucStatus', 'nucPM', 'nucHub', 'nucSearch'].filter(function (id) { return $(id).value.trim() !== ''; }).length + ($('nucSort').value !== nucSortDefault() ? 1 : 0); },
    reset: function () { $('nucClear').click(); } },
  cards: { view: 'cardsView', label: 'Search',
    count: function () { return ($('cSearch').value.trim() ? 1 : 0) + ($('cShow').value !== 'all' ? 1 : 0); },
    reset: function () { $('cSearch').value = ''; $('cShow').value = 'all'; renderCards(); } }
};
var spDefault = { trainings: false, pm: false, nuc: false, cards: false }, spOpen = {}, spTouched = {};
function spPanel(k) { return $(SP_PAGES[k].view).querySelector('.filters'); }
function spShow(k) {
  var open = !!spOpen[k], bar = $('sbar-' + k);
  spPanel(k).hidden = !open;
  bar.querySelector('.sbar-t').setAttribute('aria-expanded', open ? 'true' : 'false');
  bar.querySelector('.sbar-arrow').textContent = open ? '\u25BE' : '\u25B8';
  var n = 0; try { n = SP_PAGES[k].count(); } catch (e) { n = 0; }
  bar.querySelector('.sbar-n').textContent = n ? ' (' + n + ' in use)' : '';
  bar.classList.toggle('sbar-on', n > 0);
}
function spShowAll() { Object.keys(SP_PAGES).forEach(spShow); }
Object.keys(SP_PAGES).forEach(function (k) {
  var p = spPanel(k), bar = document.createElement('div');
  bar.className = 'sbar card'; bar.id = 'sbar-' + k;
  bar.innerHTML = '<button type="button" class="sbar-t" aria-expanded="false"><span class="sbar-arrow">\u25B8</span> ' + SP_PAGES[k].label + '<span class="sbar-n"></span></button>' +
    '<button type="button" class="ghost small sbar-r" title="Put the search, filters and sort back to your defaults">Reset</button>';
  p.parentNode.insertBefore(bar, p);
  bar.querySelector('.sbar-t').addEventListener('click', function () { spOpen[k] = !spOpen[k]; spTouched[k] = true; spShow(k); });
  bar.querySelector('.sbar-r').addEventListener('click', function () {
    SP_PAGES[k].reset(); spOpen[k] = spDefault[k]; spTouched[k] = false; setTimeout(function () { spShow(k); }, 0);
  });
  p.addEventListener('input', function () { setTimeout(function () { spShow(k); }, 0); });
  p.addEventListener('change', function () { setTimeout(function () { spShow(k); }, 0); });
  spOpen[k] = spDefault[k]; spShow(k);
});
['clearFilters', 'pmClear', 'nucClear'].forEach(function (id) { $(id).hidden = true; }); // replaced by the Reset on each page's bar
document.querySelectorAll('.tab').forEach(function (b) { b.addEventListener('click', function () { setTimeout(spShowAll, 0); }); });
function spApplyDefaults(row) {
  Object.keys(SP_PAGES).forEach(function (k) {
    spDefault[k] = !!(row && row[k]);
    if (!spTouched[k]) spOpen[k] = spDefault[k];
  });
  spShowAll(); spSettings();
}
function spSettings() {
  var box = $('dSearch'); if (!box) return;
  box.innerHTML = [['trainings', 'Trainings and Completed'], ['pm', 'PM Projects'], ['nuc', 'Nucleus Projects'], ['cards', 'Card Reader']].map(function (r) {
    var on = spDefault[r[0]];
    return '<div class="onoff-row"><span>' + r[1] + '</span><span class="onoff" data-page="' + r[0] + '">' +
      '<button type="button" class="small ' + (on ? 'ghost' : 'primary') + '" data-v="closed">Collapsed</button>' +
      '<button type="button" class="small ' + (on ? 'primary' : 'ghost') + '" data-v="open">Open</button></span></div>';
  }).join('');
}
$('dSearch').addEventListener('click', function (e) {
  var b = e.target.closest('button[data-v]'); if (!b) return;
  var k = b.parentNode.dataset.page, open = b.dataset.v === 'open', m = $('dMsg');
  m.textContent = 'Saving\u2026';
  sb.rpc('ts_set_search_open', { p_email: null, p_page: k, p_open: open }).then(function (r) {
    if (r.error) { m.textContent = 'Not saved: ' + r.error.message; return; }
    spDefault[k] = open; spOpen[k] = open; spTouched[k] = false; spShow(k); spSettings();
    m.textContent = 'Saved. ' + (open ? 'Open' : 'Collapsed') + ' is now your default for this page.';
  });
});
sb.auth.onAuthStateChange(function (event, session) {
  if (!session) { spApplyDefaults(null); return; }
  if (event !== 'SIGNED_IN' && event !== 'INITIAL_SESSION') return;
  if (va.on) return;
  sb.from('ts_search_open').select('trainings,pm,nuc,cards').eq('email', lcs(session.user.email)).maybeSingle().then(function (r) {
    spApplyDefaults(!r.error ? r.data : null);
  });
});
spSettings();
setTimeout(spShowAll, 2000);
// ---------- View As (Ronn 12/9: 1B 2A 3C 4A) ----------
// Admins (owner, Training Admin or any CT admin - ts_can_admin_settings) pick a person from Menu > View As and see the app as that person:
// their menu items, Show My Projects, their saved sorts, notes order, Nucleus Projects default sort and search areas, and every card they can see
// (incl. their 'Only me' cards). View only: nothing can be saved or changed. Exit View reloads the app as yourself. Day / Night stays yours.
var va = { on: false, person: null };
var VA_BLOCK = '#cAdd,#cExpVcf,#cExpCsv,#cBackup,#cfSave,#cfDelete,#cfAddList,#cfUseOnce,#cfAskYes,#cfDupUse,#cfDupAll,#cfDupUpdate,#cfDupNew,#cfAnother,#passkeySetup,#changePwBtn,#pwForm button,#dStart button,#dSearch button,#setupFace,#cfFillBtn,#cfReadBtn,#cfPhotoBtn,#cfScanBtn,#themeBtn,[data-theme-choice]';
function vaMsg() { var m = $('vaNote'); if (m) { m.textContent = VA_REFUSED; clearTimeout(vaMsg.t); vaMsg.t = setTimeout(function () { m.textContent = ''; }, 3000); } }
document.addEventListener('click', function (e) { if (!va.on) return; var t = e.target.closest(VA_BLOCK); if (t) { e.preventDefault(); e.stopPropagation(); vaMsg(); } }, true);
document.addEventListener('submit', function (e) { if (va.on && e.target.closest('#pwForm, #cardForm')) { e.preventDefault(); e.stopPropagation(); vaMsg(); } }, true);
document.addEventListener('change', function (e) { if (va.on && e.target.closest('#setView select')) { e.stopPropagation(); showPrefs(); vaMsg(); } }, true);
function vaLoadCards() {
  return Promise.all([
    sb.rpc('ts_view_as_cards', { p_email: va.person.email }),
    sb.from('ts_card_reasons').select('reason,active').order('reason')
  ]).then(function (r) {
    var err = r.filter(function (x) { return x.error; })[0]; if (err) throw err.error;
    var rows = r[0].data || [];
    cards.list = rows.map(function (x) { return x.card; });
    cards.reasons = (r[1].data || []).filter(function (x) { return x.active !== false; }).map(function (x) { return x.reason; });
    cards.inactive = (r[1].data || []).filter(function (x) { return x.active === false; }).map(function (x) { return x.reason; });
    cards.exp = {}; cards.shares = {};
    rows.forEach(function (x) { if (x.exported_at) cards.exp[x.card.id] = x.exported_at; if (x.shares) cards.shares[x.card.id] = x.shares; });
    cards.loaded = true; cardCounts(); renderCards();
  }).catch(function (e) { $('cardList').innerHTML = '<div class="empty card">Could not load cards: ' + esc(e.message || e) + '</div>'; });
}
function vaEnter(email) {
  sb.rpc('ts_view_as', { p_email: email }).then(function (r) {
    if (r.error) { $('vaPickMsg').textContent = 'Could not view: ' + r.error.message; return; }
    var p = r.data || {}; va.on = true; va.person = p; $('vaPick').hidden = true;
    // A form opened BEFORE this point is closed, so nothing typed in it can be saved while viewing (Ronn 12/26, decision 58).
    try { closeCardForm(); } catch (e) { }
    document.querySelectorAll('.app-notes .an-form').forEach(function (f) { f.innerHTML = ''; }); if (window.S2) window.S2.refreshBar();
    me.email = lcs(p.email); me.admin = p.admin === true; me.adminKnown = true; document.body.classList.toggle('ts-admin', me.admin);
    state.access = { training: true, conference: p.conference === true }; updateSwitch(); setOwner(p.owner === true);
    var s = p.settings || {};
    prefs = { sort_default: s.sort_default || 'next', sort_dir: s.sort_dir || 'asc', notes_order: s.notes_order || 'newest', nuc_sort: s.nuc_sort || 'agency' };
    nucSortTouched = false; showPrefs();
    $('fSort').value = prefs.sort_default; $('fSortDir').value = prefs.sort_dir;
    spTouched = {}; spApplyDefaults(p.search_open || null);
    applyDefaultMine(); loadStartChoice();
    $('userEmail').textContent = (p.name ? p.name + ' - ' : '') + p.email;
    document.querySelectorAll('#setView select').forEach(function (el) { el.disabled = true; });
    $('vaName').textContent = p.name || p.email; $('vaBar').hidden = false; document.body.classList.add('va-on');
    cards.loaded = false; loadCards();
    if (state.loaded) render();
    if (typeof renderNuc === 'function' && nucState.loaded) renderNuc();
  });
}
function vaOpenPick() {
  $('vaPick').hidden = false; $('vaPickList').innerHTML = '<div class="muted small">Loading\u2026</div>'; $('vaPickMsg').textContent = '';
  sb.rpc('ts_view_as_list').then(function (r) {
    if (r.error) { $('vaPickList').innerHTML = '<div class="warn small">' + esc(r.error.message) + '</div>'; return; }
    var rows = (r.data || []).filter(function (x) { return lcs(x.email) !== lcs(vaRealEmail); });
    $('vaPickList').innerHTML = rows.map(function (x) {
      return '<button type="button" class="va-person" data-email="' + esc(x.email) + '"><strong>' + esc(x.name || x.email) + '</strong> <span class="muted small">' + esc(x.email) + (x.has_account ? '' : ' \u00b7 no sign-in account yet') + '</span></button>';
    }).join('') || '<div class="muted small">No one to view.</div>';
  });
}
var vaRealEmail = '';
$('viewAsBtn').addEventListener('click', function () { openMenu(false); vaOpenPick(); });
$('vaPickList').addEventListener('click', function (e) { var b = e.target.closest('.va-person'); if (b) vaEnter(b.dataset.email); });
$('vaPickCancel').addEventListener('click', function () { $('vaPick').hidden = true; });
$('vaExit').addEventListener('click', function () { location.reload(); });
sb.auth.onAuthStateChange(function (event, session) {
  if (!session) { $('viewAsBtn').hidden = true; return; }
  if (event !== 'SIGNED_IN' && event !== 'INITIAL_SESSION') return;
  vaRealEmail = lcs(session.user.email);
  sb.rpc('ts_can_admin_settings').then(function (r) { $('viewAsBtn').hidden = !(!r.error && r.data === true); });
});
// Help pictures for the Card Reader load only when Help is opened (help-cards.js).
function loadHelpPictures() {
  if (window.TS_HELP_IMG) return fillHelpPictures();
  loadScript('help-cards.js?v=2026-12-09r').then(fillHelpPictures, function () { /* pictures are optional */ });
}
function fillHelpPictures() {
  document.querySelectorAll('img[data-help-img]').forEach(function (im) { var u = window.TS_HELP_IMG && window.TS_HELP_IMG[im.dataset.helpImg]; if (u && !im.src) im.src = u; });
}
['helpBtn', 'helpLink'].forEach(function (id) { var b = $(id); if (b) b.addEventListener('click', loadHelpPictures); });
$('tileCards').addEventListener('click', function () { pickStart('cards'); });
$('tileApp').addEventListener('click', function () { pickStart('app'); });
sb.auth.onAuthStateChange(function (event, session) {
  if (!session) { cards = { list: [], reasons: [], exp: {}, shares: {}, loaded: false }; $('cardCounts').innerHTML = ''; $('tileCount').hidden = true; return; }
  if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') setTimeout(loadCards, 800);
});
})();

// About in Help shows the version (Ronn 12/13): read from this script's ?v= in the page.
(function () {
  var s = document.querySelector('script[src*="app"][src*="v="]');
  var m = s ? String(s.getAttribute('src')).match(/[?&]v=([^&]+)/) : null;
  var el = document.getElementById('appVersion'); if (el) el.textContent = m ? m[1] : 'not known';
})();

// ---------- New-version check (Ronn 12/19: his phone kept showing an old copy) ----------
// Reads the live index.html (never from cache) when the app opens and whenever it comes back to the front.
// A newer version: reload at once when the app has just opened, otherwise show an Update Now bar (so typing is never lost).
(function () {
  var s = document.querySelector('script[src*="app"][src*="v="]');
  var m = s ? String(s.getAttribute('src')).match(/[?&]v=([^&]+)/) : null;
  if (!m || /preview/.test(String(s.getAttribute('src')))) return;
  var mine = m[1], opened = Date.now(), busy = false;
  function go(v) { location.replace(location.pathname + '?v=' + encodeURIComponent(v)); }
  function bar(v) {
    if (document.getElementById('newVerBar')) return;
    var d = document.createElement('div'); d.id = 'newVerBar';
    d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:9999;background:#1d4f91;color:#fff;padding:10px 14px;padding-bottom:max(10px,env(safe-area-inset-bottom));display:flex;gap:10px;align-items:center;justify-content:center;font-weight:600';
    d.innerHTML = '<span>A newer version of the app is ready.</span><button type="button" style="background:#fff;color:#1d4f91;border:0;border-radius:8px;padding:7px 14px;font-weight:700">Update Now</button>';
    d.querySelector('button').addEventListener('click', function () { go(v); });
    document.body.appendChild(d);
  }
  function check() {
    if (busy) return; busy = true;
    fetch('index.html?nc=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
      busy = false;
      var n = t.match(/app\.js\?v=([^"'&]+)/); if (!n || n[1] === mine) return;
      var tried = ''; try { tried = sessionStorage.getItem('ts-upd') || ''; } catch (e) {}
      var form = document.getElementById('s2Overlay'), formOpen = !!(form && !form.hidden);   // an edit form is open: never reload under it
      if (!formOpen && Date.now() - opened < 15000 && tried !== n[1]) { try { sessionStorage.setItem('ts-upd', n[1]); } catch (e) {} go(n[1]); }
      else bar(n[1]);
    }).catch(function () { busy = false; });
  }
  check();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  setInterval(function () { if (!document.hidden) check(); }, 15 * 60 * 1000);
})();
