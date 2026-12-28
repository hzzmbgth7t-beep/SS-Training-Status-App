/* SS Training Status - STAGE 2 PRACTICE (database move, batch B). PRACTICE VIEW ONLY: loaded by preview.html, never by the live app.
   Made-up records kept in the PRACTICE AREA of the database, reached only through the one pass-through (ts_practice_call), which the database
   opens to App Data Admins' own sign-ins only. Nothing here reads or writes a real training.
   IMPERSONATE (decisions 52 to 54): in this practice view only, an App Data Admin can save AS a made-up practice person. The database decides
   everything: it refuses any person who is not on the practice list, any approval or admin-only action, and records each such save with the
   admin's own sign-in. Impersonate of a REAL person (the app's own Impersonate, formerly View As) is still view only: the database refuses it. */
(function () {
  'use strict';
  var A = function () { return window.S2app || {}; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt = function (iso) { if (!iso) return ''; var d = new Date(iso + 'T12:00:00'); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };

  // ---- who is signed in, and the one door to the practice area ----
  var st = { recs: [], people: [], waitRows: [], me: { email: '', name: '', approver: false }, ok: false, msg: 'Loading the practice area\u2026', loading: false, setting: 'everyone', imp: null };
  var SAVES = { create: 1, edit: 1, attempt_add: 1, status_set: 1, status_clear: 1, approve: 1, reject: 1, settle: 1, withdraw: 1, ack: 1 };
  // The app's own Impersonate (a real person; view only). When it is on, Impersonate of a practice person is switched off: the two are never on together.
  var viewAs = function () { var v = A().viewAs ? A().viewAs() : null; if (v && st.imp) st.imp = null; return v; };
  // Every read and every save goes through the one pass-through. Under Impersonate of a real person a save carries that person's name, and the
  // database refuses it. Under Impersonate of a practice person EVERY save carries that person's address, and the database decides what it allows.
  function call(fn, args) {
    args = args || {};
    if (SAVES[fn] && viewAs()) args.view_as = viewAs();
    if (SAVES[fn] && st.imp) args.impersonate = st.imp.email;
    return A().sb.rpc('ts_practice_call', { p_fn: fn, p_args: args }).then(function (r) { if (r.error) throw new Error(plain(r.error.message, r.error.code, fn)); return r.data; }, function (e) { throw new Error(plain(e && e.message, '', fn)); });
  }
  // A failure that is not a rule of the database (the sign-in ran out; no connection) is said in plain words (test 25). The form stays open, so nothing typed is lost.
  function plain(m, code, fn) {
    m = String(m || ''); var tail = SAVES[fn] ? ' Nothing was saved. What you typed is still here.' : '';
    if (/jwt|token.*expired|not authenticated|invalid claim/i.test(m) || /^PGRST30[123]$/.test(String(code || ''))) return 'Your sign-in has run out.' + tail + (SAVES[fn] ? ' Copy anything you need, then reload and sign in again.' : ' Reload and sign in again.');
    if (/failed to fetch|networkerror|network request failed|load failed|fetch/i.test(m)) return 'No connection.' + tail + (SAVES[fn] ? ' Check your connection, then press Save again.' : ' Check your connection, then press Reload.');
    return m || 'No answer from the database.' + tail;
  }
  var PEOPLE = [];
  var me = function () { return st.me.name || st.me.email; };
  // Who the screen is being used as: the practice person under Impersonate, otherwise the signed-in App Data Admin.
  function actor() { viewAs(); return st.imp ? { email: st.imp.email, name: st.imp.name, admin: false, approver: false } : { email: st.me.email, name: me(), admin: true, approver: st.me.approver }; }
  function mayEdit() { return st.setting !== 'approver' || actor().approver; } // the "who may edit" setting (decision 51)
  function practicePeople() { return (st.people || []).filter(function (p) { return /@example\.invalid$/i.test(String(p.email || '')); }); }
  function has(list, email) { return (list || []).some(function (x) { return String(x || '').trim().toLowerCase() === email; }); }
  var fmtTs = function (ts) { if (!ts) return ''; return new Date(ts).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'; };

  // ---- fields ----
  var LABEL = { agency: 'Agency', state: 'State', product: 'Product', module: 'Module', trainers: 'Trainer', pm: 'PM', delivery: 'Delivery', start_date: 'Start Date',
    end_date: 'Completion Date', date_assigned: 'Date Assigned', days_delivered: 'Days Delivered', contact_name: 'Agency Contact', contact_phone: 'Contact Phone',
    contact_email: 'Contact Email', closed_by_agency: 'Closed by Agency', closed_date: 'Closed Date', request_date: 'Request Date', requested_by: 'Requested By',
    requester_email: 'Requester Email', evidence_source: 'Evidence Source', status_set: 'Status Set by Hand', trainer_emails: 'Trainer Sign-In Email', pm_emails: 'PM Sign-In Email' };
  var ORDER = ['agency', 'state', 'product', 'module', 'trainers', 'pm', 'delivery', 'start_date', 'end_date', 'date_assigned', 'days_delivered', 'contact_name',
    'contact_phone', 'contact_email', 'closed_by_agency', 'closed_date', 'request_date', 'requested_by', 'requester_email', 'evidence_source'];
  var F_TRAINER = ['start_date', 'delivery', 'contact_name', 'contact_phone', 'contact_email', 'days_delivered'];
  var F_PM = F_TRAINER.concat(['trainers', 'end_date', 'closed_by_agency', 'closed_date', 'date_assigned']);
  var F_ADMIN = F_PM.concat(['pm', 'agency', 'state', 'product', 'module', 'request_date', 'requested_by', 'requester_email', 'evidence_source']);
  var DATES = ['start_date', 'end_date', 'date_assigned', 'closed_date', 'request_date'];
  var NEEDS_APPROVAL = ['start_date', 'end_date'];
  var NOT_APPROVED_DAYS = 7;

  // ---- the practice records, read from the practice area of the database ----
  var recs = [];
  function mapRec(r, waitRows, extra) {
    var t = {}; Object.keys(r).forEach(function (k) { t[k] = r[k]; });
    t.s2 = true; t.status = r.status_shown || r.status; t.attemptCount = r.attempts || 0;
    t.days_delivered = r.days_delivered == null ? '' : String(r.days_delivered);
    t.trainer_list = r.trainer_list || []; t.pending = {}; t.conflicts = []; t.notApproved = {};
    t.sset = r.status_set ? { status: r.status_set, by: r.status_set_by || '', at: fmtTs(r.status_set_at), reason: r.status_set_reason || '' } : null;
    waitRows.forEach(function (p) {
      if (p.training_id !== r.training_id) return;
      if (p.kind === 'conflict') t.conflicts.push({ id: p.id, field: p.field, record: p.approved_value, queued: p.pending_value, from: [p.source, p.evidence].filter(Boolean).join(' - ') || 'Sweep finding', at: fmtTs(p.at) });
      else t.pending[p.field] = { id: p.id, value: p.pending_value, approved: p.approved_value, by: p.by_name || p.by_email, by_email: String(p.by_email || '').toLowerCase(), at: fmtTs(p.at), kind: p.kind };
    });
    // Not Approved (Q9): the newest decided item for a field is a rejection, nothing waits for it now, and the field has not been changed since.
    var dec = (extra && extra.decided) || [], hist = (extra && extra.history) || [], newest = {};
    dec.forEach(function (d) { if (!newest[d.field] || d.id > newest[d.field].id) newest[d.field] = d; });
    Object.keys(newest).forEach(function (f) {
      var d = newest[f]; if (d.status !== 'rejected' || d.kind === 'conflict' || t.pending[f]) return;
      if (d.ack_at) return; // the person who entered it tapped Got It (Ronn 12/27)
      if (Date.now() - new Date(d.decided_at).getTime() > NOT_APPROVED_DAYS * 86400000) return; // Ronn 12/27: not on display for ever; the rejection stays in History
      var later = hist.some(function (h) { return h.field === f && new Date(h.at) >= new Date(d.decided_at); });
      if (!later) t.notApproved[f] = { id: d.id, reason: d.reason || '', by: d.decided_by_name || '', at: fmtTs(d.decided_at), editor: d.by_name || d.by_email, by_email: String(d.by_email || '').toLowerCase(), tried: d.pending_value };
    });
    return t;
  }
  function swap() { var s = A().state; if (s && s.trainings) s.trainings = s.trainings.filter(function (x) { return !x.s2; }).concat(recs); }
  function load() {
    if (!A().sb) return Promise.resolve();
    st.loading = true;
    return A().sb.auth.getSession().then(function (g) {
      var ses = g && g.data && g.data.session;
      if (!ses) { st.ok = false; st.msg = 'Sign in to use the practice area.'; recs = []; return; }
      st.me.email = String(ses.user.email || '').toLowerCase();
      return Promise.all([call('trainings'), call('people'), call('waiting'), A().sb.rpc('is_owner_user'), A().sb.rpc('ts_my_trainer_name'), call('setting')]).then(function (res) {
        st.people = res[1] || []; PEOPLE = st.people; st.waitRows = res[2] || []; st.setting = res[5] === 'everyone' ? 'everyone' : 'approver';
        if (st.imp && !practicePeople().some(function (p) { return p.email === st.imp.email; })) st.imp = null;
        st.me.approver = !res[3].error && res[3].data === true; st.me.name = (!res[4].error && res[4].data) || st.me.email;
        var rows = res[0] || [], mine = rows.filter(function (r) { return r.record_owner === 'app'; });
        return Promise.all(mine.map(function (r) { return Promise.all([call('decided', { training_id: r.training_id }), call('history', { training_id: r.training_id })]); })).then(function (ex) {
          var by = {}; mine.forEach(function (r, i) { by[r.training_id] = { decided: ex[i][0] || [], history: ex[i][1] || [] }; });
          recs = rows.map(function (r) { return mapRec(r, st.waitRows, by[r.training_id]); });
          st.ok = true; st.msg = '';
        });
      });
    }).catch(function (e) { st.ok = false; st.msg = String(e.message || e); recs = []; }).then(function () { st.loading = false; swap(); if (A().render) A().render(); bar(); });
  }
  function worked(t) { return [t.status_worked_out || '', t.status_detail || '']; }
  function finished(t) { return !!t.finished; }
  // Edit level on this record, or null. The signed-in person is always an App Data Admin here. Under Impersonate the level is the practice
  // person's own: PM or trainer on the record by sign-in address, nothing on a finished record, nothing on a record they are not on.
  // When the "who may edit" setting is on the approver only, nobody but Ronn has a level. The screen only mirrors the rules; the database decides.
  function level(t) {
    if (!(t.s2 && t.record_owner === 'app' && st.ok) || !mayEdit()) return null;
    if (!st.imp) return 'admin';
    if (finished(t)) return null;
    return has(t.pm_emails, st.imp.email) ? 'pm' : has(t.trainer_emails, st.imp.email) ? 'trainer' : null;
  }
  function fieldsFor(l) { return l === 'admin' ? F_ADMIN : l === 'pm' ? F_PM : l === 'trainer' ? F_TRAINER : []; }
  var LEVEL_NAME = { admin: 'App Data Admin', pm: 'PM on this record', trainer: 'trainer on this record' };
  function isFreePaid(t) { return /free|paid/i.test(String(t.category || '')); }
  function show(v, f) { if (f === 'closed_by_agency') return (v === true || v === 'true') ? 'Yes' : 'No'; if (DATES.indexOf(f) >= 0) return v ? fmt(v) : ''; return v == null ? '' : String(v); }
  function waiting() { return (st.waitRows || []).length; }

  // ---- what a card shows (called from the app's own card code) ----
  var chip = function (txt, cls) { return '<span class="chip s2-chip ' + (cls || '') + '">' + esc(txt) + '</span>'; };
  var btn = function (act, id, txt, cls) { return '<button type="button" class="' + (cls || 'ghost') + ' small s2-btn" data-s2="' + act + '" data-id="' + esc(id) + '">' + esc(txt) + '</button>'; };
  var line = function (label, html) { return '<span class="nuc-line"><strong>' + label + ':</strong> ' + html + '</span>'; };
  function dateHtml(t) {
    if (!t.s2) return '';
    var p = t.pending.start_date, pe = t.pending.end_date, out = t.start_date ? esc(fmt(t.start_date)) : '<span class="muted">No date</span>';
    if (p) out += ' ' + chip('Pending Approval', 's2-pend') + ' <span class="muted">Last approved: ' + (p.approved ? esc(fmt(p.approved)) : 'none') + '</span>';
    if (t.end_date) out += ' &middot; Completed ' + esc(fmt(t.end_date)) + (pe ? ' ' + chip('Pending Approval', 's2-pend') : '');
    return out;
  }
  function statusHtml(t) {
    if (!t.s2) return '';
    var w = worked(t), out;
    if (t.sset) {
      out = esc(t.sset.status) + ' <span class="muted">Set by ' + esc(t.sset.by) + ', ' + esc(t.sset.at) + '. Reason: ' + esc(t.sset.reason) + '</span>';
      if (t.status_flag) out += ' <span class="s2-flag">Check: the record\u2019s dates say ' + esc(w[0]) + '</span>';
    } else out = esc(t.status || w[0]) + (w[1] ? ' <span class="muted">' + esc(w[1]) + '</span>' : '');
    return out;
  }
  // Shown on the CLOSED card, so a waiting change is seen without opening it (Ronn 12/22).
  function summaryChips(rows) {
    var n = 0; rows.forEach(function (t) { if (t.s2 && t.pending) n += Object.keys(t.pending).length; });
    return n ? chip('Pending Approval' + (n > 1 ? ' (' + n + ')' : ''), 's2-pend') : '';
  }
  function extras(t, layout) {
    if (!isFreePaid(t)) return '';
    if (!t.s2 || t.record_owner !== 'app') return '<span class="nuc-line">' + chip('Not Editable Yet', 's2-lock') + ' <span class="muted small">Still kept on its sheet</span></span>';
    var out = '', l = level(t);
    if (layout === 'product') { out += line('Date', dateHtml(t)); if (t.sset || worked(t)[1]) out += line('Status', statusHtml(t)); }
    Object.keys(t.pending).forEach(function (f) {
      var p = t.pending[f];
      out += '<span class="nuc-line s2-box">' + chip('Pending Approval', 's2-pend') + ' ' + esc(LABEL[f] || f) + ' ' + (p.value ? esc(fmt(p.value)) : 'blank') + ', entered by ' + esc(p.by) + ', ' + esc(p.at) +
        '. Last approved: ' + (p.approved ? esc(fmt(p.approved)) : 'none') + '.' + (p.by_email === actor().email && mayEdit() ? ' ' + btn('withdraw', p.id, 'Withdraw') : '') + '</span>';
    });
    Object.keys(t.notApproved).forEach(function (f) {
      var r = t.notApproved[f]; // shown to the person who made the change and to App Data Admins (Q9)
      if (!actor().admin && r.by_email !== actor().email) return;
      out += '<span class="nuc-line s2-box s2-no">' + chip('Not Approved', 's2-rej') + ' ' + esc(LABEL[f] || f) + ' ' + (r.tried ? esc(fmt(r.tried)) : 'blank') + ' entered by ' + esc(r.editor) + '. Reason: ' + esc(r.reason) +
        ' <span class="muted">(' + esc(r.by) + ', ' + esc(r.at) + ')</span>' + (r.by_email === actor().email ? ' ' + btn('ack', r.id, 'Got It') : '') + '</span>';
    });
    out += line('Agency Contact', esc([t.contact_name, t.contact_phone, t.contact_email].filter(Boolean).join(' \u00b7 ')) || '<span class="muted">none</span>');
    out += line('Attempts', t.attemptCount + (t.last_attempt ? ' <span class="muted">Last Attempt ' + esc(fmt(t.last_attempt)) + '</span>' : ''));
    var b = '';
    if (l) b += btn('edit', t.training_id, 'Edit', 'primary') + btn('attempt', t.training_id, 'Add Attempt');
    if (actor().admin && st.ok) b += btn('hist', t.training_id, 'History'); // History is for App Data Admins only (Q11)
    if (b) out += '<span class="nuc-line s2-actions">' + b + '</span>';
    return out;
  }

  // ---- overlay ----
  var ov, busy = false;
  function open(html) { ov.innerHTML = '<div class="card sheet s2-sheet">' + html + '</div>'; ov.hidden = false; ov.scrollTop = 0; }
  function close() { ov.hidden = true; ov.innerHTML = ''; }
  function find(id) { return recs.filter(function (t) { return t.training_id === id; })[0]; }
  function findWait(id) { return (st.waitRows || []).filter(function (p) { return String(p.id) === String(id); })[0]; }
  var head = function (title) { return '<div class="sheet-head"><strong>' + esc(title) + '</strong><span class="spacer"></span><button type="button" class="primary small" data-s2="close">Close</button></div>'; };
  function say(txt, ok) { var m = document.getElementById('s2Msg'); if (m) { m.textContent = txt; m.className = 'msg' + (ok ? ' ok' : ''); } else toast(txt); }
  // One save at a time. The database decides; whatever it answers is shown as it is. Then the practice records are read again.
  function send(fn, args, done, after) {
    if (busy) return; busy = true; say('Saving\u2026', true);
    call(fn, args).then(function (d) { return load().then(function () { busy = false; if (after) after(d); else close(); toast(typeof done === 'function' ? done(d) : done); }); })
      .catch(function (e) { busy = false; say(String(e.message || e)); });
  }

  function input(t, f, can) {
    var v = t[f];
    if (!can) return '<div class="s2-ro">' + (esc(show(v, f)) || '<span class="muted">blank</span>') + '</div>';
    if (f === 'trainers' || f === 'pm') { var names = PEOPLE.map(function (p) { return p.name; }); if (v && names.indexOf(v) < 0) names.unshift(v);
      return '<select data-f="' + f + '"><option value="">' + (f === 'trainers' ? 'Unassigned' : 'Not set') + '</option>' + names.map(function (n) { return '<option' + (n === v ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select>'; }
    if (f === 'delivery') { var ds = ['Remote', 'Onsite', 'Hybrid']; if (v && ds.indexOf(v) < 0) ds.unshift(v); return '<select data-f="delivery"><option value=""></option>' + ds.map(function (d) { return '<option' + (d === v ? ' selected' : '') + '>' + esc(d) + '</option>'; }).join('') + '</select>'; }
    if (f === 'closed_by_agency') return '<label class="s2-check"><input type="checkbox" data-f="' + f + '"' + (v ? ' checked' : '') + '> Yes</label>';
    if (DATES.indexOf(f) >= 0) return '<input type="date" data-f="' + f + '" value="' + esc(v || '') + '">';
    return '<input type="text" data-f="' + f + '" value="' + esc(v == null ? '' : v) + '">';
  }
  function editForm(t) {
    var l = level(t), can = fieldsFor(l);
    var rows = ORDER.map(function (f) {
      var note = '';
      if (NEEDS_APPROVAL.indexOf(f) >= 0 && can.indexOf(f) >= 0) note = actor().approver ? 'Your own change counts as approved.' : 'A change here shows as Pending Approval until Ronn approves it.';
      if (t.pending[f]) note = 'Pending Approval. Last approved: ' + (t.pending[f].approved ? fmt(t.pending[f].approved) : 'none') + '.';
      if ((f === 'trainers' || f === 'pm') && l === 'admin') { var p = PEOPLE.filter(function (x) { return x.name === t[f]; })[0]; note = 'Sign-in email: ' + (p && p.email ? p.email : 'none') + ' (shown to App Data Admins only)'; }
      var canF = can.indexOf(f) >= 0, waits = canF && NEEDS_APPROVAL.indexOf(f) >= 0 && !actor().approver;
      return '<div class="s2-row' + (canF ? ' s2-can' : ' s2-cannot') + '"><label>' + LABEL[f] + (waits ? ' <span class="s2-waits">Needs Approval</span>' : '') + '</label><div>' + input(t, f, canF) + (note ? '<div class="muted small">' + esc(note) + '</div>' : '') + '</div></div>';
    }).join('');
    var stt = '<div class="s2-status"><strong>Status:</strong> ' + statusHtml(t) + '<div class="s2-actions">';
    if (l === 'trainer') stt += '<span class="muted small">Only the PM or an App Data Admin can change the status.</span>';
    else if (t.sset) stt += btn('clear', t.training_id, 'Clear ' + t.sset.status); else stt += btn('hold', t.training_id, 'Set On Hold') + btn('cancel', t.training_id, 'Set Cancelled');
    stt += '</div><div class="muted small">Complete and Closed are never set by hand. They come from the Completion Date and Closed by Agency.</div></div>';
    open(head('Edit ' + t.agency + ' (' + t.state + ') - ' + t.category + ' ' + t.product) +
      '<p class="muted small">' + (st.imp ? '<strong>Impersonating ' + esc(st.imp.name) + '</strong> (' + LEVEL_NAME[l] + '). The save is made as this practice person and recorded with your sign-in, ' + esc(me()) + '.'
        : 'You are editing as ' + esc(me()) + ' (App Data Admin' + (st.me.approver ? ', approver' : '') + ').') + (viewAs() ? ' Impersonate is on: nothing can be saved.' : '') + '</p>' +
      '<p class="small"><span class="s2-key">Highlighted</span> fields are the ones ' + esc(actor().name) + ' can change. The rest are shown only.' + (actor().approver ? '' : ' A field marked Needs Approval waits for Ronn.') + '</p>' +
      '<div class="s2-form" data-id="' + esc(t.training_id) + '">' + rows + '</div>' + stt +
      '<div class="s2-row"><label>Notes</label><div class="s2-ro">' + (esc(t.notes) || '<span class="muted">blank</span>') + '<div class="muted small">Notes are not edited here. Add a project note on the card instead.</div></div></div>' +
      '<p class="msg" id="s2Msg"></p>' +
      '<div class="sheet-foot s2-actions">' + btn('save', t.training_id, 'Save', 'primary') + '<button type="button" class="ghost small" data-s2="close">Cancel</button></div>');
  }
  function save(t) {
    var can = fieldsFor(level(t)), ch = {}, n = 0;
    ov.querySelectorAll('.s2-form [data-f]').forEach(function (el) {
      var f = el.dataset.f; if (can.indexOf(f) < 0) return;
      var nv = el.type === 'checkbox' ? (el.checked ? 'true' : 'false') : (el.value || '').trim(), ov0 = t[f];
      var was = f === 'closed_by_agency' ? (ov0 ? 'true' : 'false') : (ov0 == null ? '' : String(ov0));
      if (was === nv) return;
      ch[f] = nv; n++;
    });
    if (!n) { close(); return toast('Nothing was changed.'); }
    send('edit', { training_id: t.training_id, changes: ch, version: t.row_version }, function (d) {
      var c = (d && d.changed) || 0, np = (d && d.pending) || 0;
      return c ? c + ' change' + (c === 1 ? '' : 's') + ' saved' + (np ? ' (' + np + ' waiting for Ronn\u2019s approval)' : '') + '.' : 'Nothing was changed.';
    });
  }
  function reasonForm(title, act, id, lead) {
    open(head(title) + '<p>' + esc(lead) + '</p><textarea id="s2Reason" rows="3" maxlength="300" style="width:100%" placeholder="Reason (required)"></textarea><p class="msg" id="s2Msg"></p>' +
      '<div class="sheet-foot s2-actions">' + btn(act, id, title, 'primary') + '<button type="button" class="ghost small" data-s2="close">Cancel</button></div>');
  }
  function reason() { var r = (document.getElementById('s2Reason').value || '').trim(); if (!r) { say('Enter a short reason.'); return null; } return r; }
  function attemptForm(t) {
    open(head('Add Attempt - ' + t.agency) + '<div class="s2-form">' +
      '<div class="s2-row"><label>Date</label><div><input type="date" id="s2aDate" value="' + (A().todayIso ? A().todayIso() : '') + '"></div></div>' +
      '<div class="s2-row"><label>Method</label><div><select id="s2aMethod"><option>Email</option><option>Phone</option><option>Voicemail</option><option>In Person</option></select></div></div>' +
      '<div class="s2-row"><label>Who</label><div class="s2-ro">' + esc(actor().name) + '</div></div>' +
      '<div class="s2-row"><label>Outcome</label><div><input type="text" id="s2aOut" maxlength="200" placeholder="What happened"></div></div></div>' +
      '<p class="muted small">An attempt cannot be edited or removed once added.</p><p class="msg" id="s2Msg"></p>' +
      '<div class="sheet-foot s2-actions">' + btn('attempt-save', t.training_id, 'Add Attempt', 'primary') + '<button type="button" class="ghost small" data-s2="close">Cancel</button></div>');
  }
  // History in plain words (Ronn 12/27, 8A): no database wording on screen.
  function histVal(v) { v = v == null ? '' : String(v); if (!v) return 'blank'; return /^\d{4}-\d{2}-\d{2}$/.test(v) ? fmt(v) : v; }
  function histLine(x) {
    var m = /^\(([a-z ]+)\)\s*(.*)$/.exec(String(x.field || '')), kind = m ? m[1] : '', f = m ? m[2] : String(x.field || ''), L = esc(LABEL[f] || f);
    var o = esc(histVal(x.old_value)), n = esc(histVal(x.new_value)), ev = x.evidence ? esc(x.evidence) : '', b = function (t) { return '<strong>' + t + '</strong>'; };
    if (kind === 'created') {
      var d = null; try { d = JSON.parse(x.new_value); } catch (e) { d = null; }
      var parts = d && typeof d === 'object' ? Object.keys(d).filter(function (k) { return d[k] !== null && d[k] !== ''; }).map(function (k) { return esc(LABEL[k] || k) + ': ' + esc(histVal(d[k])); }) : [];
      return b('Training Added') + (parts.length ? ' ' + parts.join(' \u00b7 ') : '');
    }
    if (kind === 'attempt added') return b('Contact Attempt Added') + ' ' + esc(String(x.new_value || '').split('|').map(function (p) { return histVal(p.trim()); }).join(' \u00b7 '));
    if (kind === 'rejected') return b(L + ' Not Approved') + ' ' + o + ' was entered; it stays ' + n + '.' + (ev ? ' Reason: ' + ev : '');
    if (kind === 'approved') return b(L + ' Approved') + ' ' + o + ' \u2192 ' + n;
    if (kind === 'not approved seen') return b(L + ' Not Approved: Seen') + ' The person who entered it tapped Got It.';
    if (kind === 'withdrawn') return b(L + ' Change Withdrawn') + ' ' + o + ' was entered; it stays ' + n + '.';
    if (kind === 'note added') return b('Note Added') + ' ' + n + (ev ? ' <span class="muted">' + ev + '</span>' : '');
    if (kind === 'conflict settled') return b(L + ' Conflict Settled') + ' The record now says ' + n + '.' + (ev ? ' <span class="muted">' + ev + '</span>' : '');
    if (kind) return b(L + ' (' + esc(kind) + ')') + ' ' + o + ' \u2192 ' + n + (ev ? ' <span class="muted">' + ev + '</span>' : '');
    return b(L) + ' ' + (x.old_value || x.new_value ? o + ' \u2192 ' + n : '') + (ev ? ' <span class="muted">' + (ev === 'Pending Approval' ? 'Waiting for approval' : ev) + '</span>' : '');
  }
  function histView(t) {
    open(head('History - ' + t.agency + ' ' + t.training_id) + '<p class="muted small">Every change to this record, newest first. App Data Admins only.</p><p class="msg ok" id="s2Msg">Loading\u2026</p><div id="s2Hist"></div>');
    Promise.all([call('history', { training_id: t.training_id }), call('attempts', { training_id: t.training_id })]).then(function (res) {
      var h = res[0] || [], at = res[1] || [], box = document.getElementById('s2Hist'); if (!box) return;
      say('', true);
      box.innerHTML = h.slice().reverse().map(function (x) {
        return '<div class="s2-hist">' + histLine(x) + '<div class="muted small">' + esc(x.by_name || x.by_email) + ', ' + esc(fmtTs(x.at)) + (x.via === 'script' ? ', by the sync' : x.via === 'app' ? ', in the app' : x.via ? ', ' + esc(x.via) : '') + '</div></div>'; }).join('') +
        '<p><strong>Contact attempts (' + at.length + ')</strong></p>' + (at.length ? at.slice().reverse().map(function (a) {
          return '<div class="s2-hist">' + esc(fmt(a.attempt_date)) + ' ' + esc(a.method || '') + ': ' + esc(a.outcome || '') + '<div class="muted small">' + esc(a.who || a.added_by_name || '') + ', added ' + esc(fmtTs(a.added_at)) + '</div></div>'; }).join('') : '<p class="muted">None.</p>');
    }).catch(function (e) { say(String(e.message || e)); });
  }
  function approvals(note) {
    var items = st.waitRows || [], canDecide = actor().approver;
    open(head('Approvals (' + items.length + ')') +
      (canDecide ? '' : '<p class="muted small">You can see what is waiting. Only Ronn can approve or reject.</p>') +
      (items.length ? '' : '<p class="muted">Nothing is waiting.</p>') + '<p class="msg' + (note ? ' ok' : '') + '" id="s2Msg">' + esc(note || '') + '</p>' +
      items.map(function (p) {
        var t = find(p.training_id) || { agency: p.training_id, state: '', category: '', product: '' };
        var title = '<div class="s2-ap-t"><strong>' + esc(t.agency) + ' (' + esc(t.state) + ')</strong> ' + esc(t.category) + ' ' + esc(t.product) + ' <span class="muted small">' + esc(p.training_id) + '</span></div>';
        var when = '<div class="muted small">' + esc(p.kind === 'conflict' ? ([p.source, p.evidence].filter(Boolean).join(' - ') || 'Sweep finding') : 'Entered by ' + (p.by_name || p.by_email)) + ', ' + esc(fmtTs(p.at)) + '</div>';
        if (p.kind !== 'conflict') return '<div class="s2-ap">' + title + '<div>' + chip(p.kind === 'completion' ? 'Completion' : 'Date', 's2-pend') + ' <strong>' + esc(LABEL[p.field] || p.field) + '</strong></div>' +
          '<div class="s2-two"><div><span class="muted small">New value</span><br>' + (p.pending_value ? esc(show(p.pending_value, p.field)) : 'blank') + '</div><div><span class="muted small">Last approved</span><br>' + (p.approved_value ? esc(show(p.approved_value, p.field)) : 'none') + '</div></div>' + when +
          (canDecide ? '<div class="s2-actions">' + btn('approve', p.id, 'Approve', 'primary') + btn('reject', p.id, 'Reject') + '</div>' : '') + '</div>';
        return '<div class="s2-ap">' + title + '<div>' + chip('Conflict', 's2-rej') + ' <strong>' + esc(LABEL[p.field] || p.field) + '</strong></div>' +
          '<div class="s2-two"><div><span class="muted small">The record says</span><br>' + (esc(show(p.approved_value, p.field)) || 'blank') + '</div><div><span class="muted small">The new finding says</span><br>' + (esc(show(p.pending_value, p.field)) || 'blank') + '</div></div>' + when +
          (p.earlier || []).map(function (e) { return '<div class="muted small">An earlier finding said: <strong>' + (esc(show(e.value, p.field)) || 'blank') + '</strong>' + ((e.queue_id || e.evidence) ? ' (' + esc([e.queue_id, e.evidence].filter(Boolean).join(' - ')) + ')' : '') + '</div>'; }).join('') +
          (canDecide ? '<div class="s2-actions">' + btn('keep', p.id, 'Keep Record Value') + btn('use', p.id, 'Use New Value', 'primary') + '</div>' : '') + '</div>';
      }).join(''));
  }
  function createForm(match) {
    var v = function (id) { var e = document.getElementById(id); return e ? e.value : ''; };
    var keep = { a: v('s2cA'), s: v('s2cS') || 'ZZ', p: v('s2cP') || 'RMS', t: v('s2cT'), d: v('s2cD') };
    open(head('Add Training') + '<p class="muted small">App Data Admins only. Practice: use a made-up agency.</p><div class="s2-form">' +
      '<div class="s2-row"><label>Agency</label><div><input type="text" id="s2cA" value="' + esc(keep.a) + '" placeholder="Practice Agency 60"></div></div>' +
      '<div class="s2-row"><label>State</label><div><input type="text" id="s2cS" maxlength="2" value="' + esc(keep.s) + '"></div></div>' +
      '<div class="s2-row"><label>Product</label><div><select id="s2cP">' + ['RMS', 'JMS', 'Classic QMS'].map(function (p) { return '<option' + (p === keep.p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="s2-row"><label>Trainer</label><div><select id="s2cT"><option value="">Unassigned</option>' + PEOPLE.map(function (p) { return '<option' + (p.name === keep.t ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="s2-row"><label>Start Date</label><div><input type="date" id="s2cD" value="' + esc(keep.d) + '"><div class="muted small">' + (st.me.approver ? 'Your own date counts as approved.' : 'Shows as Pending Approval until Ronn approves it.') + '</div></div></div></div>' +
      (match ? '<div class="s2-box s2-no"><strong>An open record already exists for this agency, state and product:</strong><br>' + esc(match.agency) + ' (' + esc(match.state) + ') ' + esc(match.product) + ', ' + esc(match.training_id) + ', status ' + esc(match.status) + '.<br>Create a second one only if it really is a separate training.</div>' : '') +
      '<p class="msg" id="s2Msg"></p><div class="sheet-foot s2-actions">' + btn(match ? 'create-any' : 'create', '', match ? 'Create Anyway' : 'Add Training', 'primary') + '<button type="button" class="ghost small" data-s2="close">Cancel</button></div>');
  }
  function create(force) {
    var g = function (id) { return (document.getElementById(id).value || '').trim(); }, a = g('s2cA'), s = g('s2cS').toUpperCase(), p = g('s2cP'), d = g('s2cD'), tr = g('s2cT');
    if (!a || !s || !p) { say('A new training needs an Agency, a State and a Product.'); return; }
    var m = recs.filter(function (t) { return String(t.agency || '').toLowerCase() === a.toLowerCase() && t.state === s && t.product === p && !finished(t); })[0];
    if (m && !force) return createForm(m);
    var f = { agency: a, state: s, product: p }; if (tr) f.trainers = tr; if (d) f.start_date = d;
    send('create', { fields: f }, function (id) { var t = find(id); return 'Added ' + id + (t && t.pending.start_date ? '. Its Start Date waits for Ronn\u2019s approval.' : '.'); });
  }
  var toastT;
  function toast(txt) { var el = document.getElementById('s2Toast'); el.textContent = txt; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { el.hidden = true; }, 6000); }

  // ---- the practice bar and the Menu item ----
  function bar() {
    var el = document.getElementById('s2Bar'); if (!el) return;
    var n = waiting(), mi = document.getElementById('s2Menu');
    if (!st.ok) { el.innerHTML = '<span><strong>Stage 2 practice</strong> - ' + esc(st.msg || '') + '</span>' + btn('reload', '', 'Reload'); if (mi) mi.hidden = true; return; }
    var a = actor(), pp = practicePeople();
    var pick = viewAs() ? '' : '<label class="s2-imp">Impersonate a practice person: <select data-s2c="imp"><option value="">Off</option>' +
      pp.map(function (p) { return '<option value="' + esc(p.email) + '"' + (st.imp && st.imp.email === p.email ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select></label>';
    el.className = st.imp ? 's2-imp-on' : '';
    el.innerHTML = '<span><strong>Stage 2 practice</strong> - made-up records kept in the practice area of the database. Nothing here touches a real training. Signed in as ' + esc(me()) +
      ' (App Data Admin' + (st.me.approver ? ', approver' : '') + ').' + (viewAs() ? ' <strong>Impersonate is on: nothing can be saved.</strong>' : '') +
      (st.imp ? ' <strong class="s2-imp-name">IMPERSONATING ' + esc(st.imp.name) + ', a made-up practice person. What you save is saved as this person and recorded with your sign-in.</strong>' : '') +
      (st.setting === 'approver' ? ' <strong>Editing is limited to Ronn for now.</strong>' : '') + '</span>' + pick +
      (st.imp ? btn('imp-off', '', 'Stop Impersonating', 'primary') : '') +
      (a.admin ? btn('approvals', '', 'Approvals (' + n + ')', n ? 'primary' : 'ghost') : '') + (a.admin && mayEdit() ? btn('create-open', '', 'Add Training') : '') + btn('reload', '', 'Reload');
    if (mi) { mi.hidden = !a.admin; mi.textContent = 'Approvals (' + n + ')'; }
    strip();
  }
  // While Impersonate of a practice person is on, a strip stays on the screen wherever the page is scrolled, naming the person (Design's ask, decision 54).
  function strip() {
    var el = document.getElementById('s2ImpStrip'); if (!el) return;
    var on = !!(st.ok && st.imp);
    el.hidden = !on; document.body.classList.toggle('s2-imp-pad', on);
    if (on) el.innerHTML = '<span>Impersonating: <strong>' + esc(st.imp.name) + '</strong> &middot; practice person &middot; saves as this person</span>' + btn('imp-off', '', 'Stop Impersonating', 'primary');
  }
  // Turning Impersonate of a practice person on or off. Nothing is asked of the database until a save is made.
  function setImp(email) {
    var p = practicePeople().filter(function (x) { return x.email === email; })[0];
    st.imp = p ? { email: String(p.email).toLowerCase(), name: p.name } : null;
    close(); swap(); if (A().render) A().render(); bar();
    toast(st.imp ? 'Impersonating ' + st.imp.name + '. What you save is saved as this practice person.' : 'Impersonate is off. You are ' + me() + ' again.');
  }
  function act(a, id) {
    var t = find(id), p, r;
    if (a === 'close') return close();
    if (a === 'imp-off') return setImp('');
    if (a === 'reload') { if (!st.loading) load().then(function () { toast(st.ok ? 'Practice records read again.' : st.msg); }); return; }
    if (!st.ok) return;
    if (a === 'approvals') { if (!actor().admin) return; return approvals(); }
    if (a === 'create-open') return createForm(null);
    if (a === 'create') return create(false);
    if (a === 'create-any') return create(true);
    // items on the Approvals list and Withdraw carry the waiting item's own number
    if (a === 'ack') { if (busy) return; busy = true; return call('ack', { id: Number(id) }).then(function () { return load(); }).then(function () { busy = false; toast('Marked as seen. It stays in the training\u2019s History.'); }).catch(function (e) { busy = false; toast(String(e.message || e)); }); }
    if (a === 'withdraw') { if (busy) return; busy = true; return call('withdraw', { id: Number(id) }).then(function () { return load(); }).then(function () { busy = false; toast('Withdrawn. The last approved value is back.'); }).catch(function (e) { busy = false; toast(String(e.message || e)); }); }
    if (a === 'approve') return send('approve', { id: Number(id) }, 'Approved.', function () { approvals('Approved.'); });
    if (a === 'reject') { p = findWait(id); if (!p) return; return reasonForm('Reject', 'reject-go', id, 'The ' + (LABEL[p.field] || p.field) + ' goes back to the last approved value, and ' + (p.by_name || p.by_email) + ' sees your reason on the card.'); }
    if (a === 'reject-go') { r = reason(); if (!r) return; return send('reject', { id: Number(id), reason: r }, 'Rejected.', function () { approvals('Rejected.'); }); }
    if (a === 'keep' || a === 'use') return send('settle', { id: Number(id), choice: a === 'use' ? 'queued' : 'record' }, 'Settled.', function () { approvals('Settled.'); });
    if (!t) return;
    if (a === 'edit') return editForm(t);
    if (a === 'save') return save(t);
    if (a === 'hist') return histView(t);
    if (a === 'attempt') return attemptForm(t);
    if (a === 'attempt-save') {
      var d = document.getElementById('s2aDate').value, o = document.getElementById('s2aOut').value.trim();
      if (!d || !o) { say('Enter the date and what happened.'); return; }
      return send('attempt_add', { training_id: t.training_id, date: d, method: document.getElementById('s2aMethod').value, who: actor().name, outcome: o }, 'Attempt added.');
    }
    if (a === 'hold') return reasonForm('Set On Hold', 'hold-go', t.training_id, 'On Hold keeps this training on the Free and Paid Trainings page. Say why.');
    if (a === 'cancel') return reasonForm('Set Cancelled', 'cancel-go', t.training_id, 'Cancelled moves this training to the Completed page. Say why.');
    if (a === 'hold-go' || a === 'cancel-go') { r = reason(); if (!r) return; var sname = a === 'hold-go' ? 'On Hold' : 'Cancelled'; return send('status_set', { training_id: t.training_id, status: sname, reason: r }, 'Status set to ' + sname + '.'); }
    if (a === 'clear') return send('status_clear', { training_id: t.training_id }, 'Cleared. The worked-out status is back.');
  }
  function init() {
    var css = document.createElement('style');
    css.textContent = '.nuc-only #s2Bar,.nuc-only #s2ImpStrip{display:none !important}#s2Bar{background:#fff7ed;border-bottom:1px solid #fdba74;color:#7c2d12;padding:6px 10px;font-size:13px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}' +
      ':root[data-theme="dark"] #s2Bar{background:#3a2a06;border-color:#92400e;color:#fde68a}#s2Bar select{max-width:100%;font-size:13px;padding:4px}' +
      '.s2-chip{font-weight:700}.s2-pend{background:#fef3c7;color:#92400e;border:1px solid #f59e0b}.s2-rej{background:#fee2e2;color:#991b1b;border:1px solid #ef4444}.s2-lock{background:var(--chip);color:var(--muted);border:1px dashed var(--line)}' +
      '#s2Bar.s2-imp-on{background:#fee2e2;border-bottom:3px solid #dc2626;color:#7f1d1d}:root[data-theme="dark"] #s2Bar.s2-imp-on{background:#450a0a;border-color:#f87171;color:#fecaca}.s2-imp-name{display:block;font-size:14px}.s2-imp{display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap}' +
      '.s2-flag{display:inline-block;color:#991b1b;font-weight:700}.s2-box{border:1px solid #f59e0b;border-radius:8px;padding:6px 8px;margin:4px 0;display:block}.s2-box.s2-no{border-color:#ef4444}' +
      '.s2-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px}.s2-btn{white-space:nowrap}.s2-sheet{max-width:760px}' +
      '.s2-row{display:grid;grid-template-columns:minmax(110px,32%) 1fr;gap:8px;padding:7px 0;border-top:1px solid var(--line);align-items:start}.s2-row label{font-weight:600;font-size:14px;padding-top:6px}' +
      '.s2-row.s2-can{background:#fef9c3;border-left:4px solid #ca8a04;padding-left:8px;padding-right:6px}:root[data-theme="dark"] .s2-row.s2-can{background:#3f3a12;border-left-color:#facc15}.s2-row.s2-cannot label{font-weight:400;color:var(--muted,#64748b)}.s2-waits{display:inline-block;font-size:11px;font-weight:700;background:#c2410c;color:#fff;border-radius:999px;padding:1px 7px;margin-left:4px;white-space:nowrap}.s2-key{display:inline-block;background:#fef9c3;border-left:4px solid #ca8a04;padding:1px 8px;font-weight:600;color:#111}' +
      '.s2-row input[type=text],.s2-row input[type=date],.s2-row select{width:100%;box-sizing:border-box;font-size:16px;padding:6px}.s2-ro{padding-top:6px;overflow-wrap:anywhere}.s2-check{display:inline-flex;gap:6px;align-items:center;padding-top:6px}' +
      '.s2-status{border:1px solid var(--line);border-radius:8px;padding:10px;margin:10px 0}.s2-hist{border-top:1px solid var(--line);padding:7px 0;overflow-wrap:anywhere}' +
      '.s2-ap{border:1px solid var(--line);border-radius:10px;padding:10px;margin:10px 0}.s2-ap-t{margin-bottom:6px;overflow-wrap:anywhere}.s2-two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:8px 0}' +
      '#s2ImpStrip{position:fixed;left:0;right:0;bottom:0;z-index:60;background:#b91c1c;color:#fff;padding:8px 12px;font-size:14px;display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}#s2ImpStrip[hidden]{display:none}body.s2-imp-pad{padding-bottom:120px}body.s2-imp-pad #s2Toast{bottom:128px}' +
      '#s2Toast{position:fixed;left:50%;transform:translateX(-50%);bottom:18px;z-index:90;background:#111827;color:#fff;padding:10px 14px;border-radius:10px;max-width:92vw;font-size:14px}';
    document.head.appendChild(css);
    var b = document.createElement('div'); b.id = 's2Bar'; var first = document.body.firstElementChild; document.body.insertBefore(b, first ? first.nextSibling : null);
    ov = document.createElement('div'); ov.id = 's2Overlay'; ov.className = 'overlay'; ov.hidden = true; document.body.appendChild(ov);
    var ts = document.createElement('div'); ts.id = 's2Toast'; ts.hidden = true; document.body.appendChild(ts);
    var sp = document.createElement('div'); sp.id = 's2ImpStrip'; sp.hidden = true; document.body.appendChild(sp);
    var hb = document.getElementById('helpBtn');
    if (hb) { var mi = document.createElement('button'); mi.type = 'button'; mi.id = 's2Menu'; mi.className = 'menu-item'; mi.dataset.s2 = 'approvals'; mi.hidden = true; hb.parentNode.insertBefore(mi, hb); }
    document.addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('[data-s2]') : null; if (!el) return;
      e.preventDefault(); e.stopPropagation();
      if (el.id === 's2Menu') { var mp = document.getElementById('menuPanel'); if (mp) mp.hidden = true; }
      act(el.dataset.s2, el.dataset.id);
    }, true);
    document.addEventListener('change', function (e) { var el = e.target; if (el && el.dataset && el.dataset.s2c === 'imp') setImp(el.value); }, true);
    bar();
  }
  // The app calls S2.start() once its own data is loaded (signed in), and S2.refreshBar() when its own Impersonate (formerly View As) turns on or off.
  window.S2 = { records: function () { return recs; }, dateHtml: dateHtml, statusHtml: statusHtml, extras: extras, summaryChips: summaryChips, waiting: waiting, start: function () { return load(); }, refreshBar: bar };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
