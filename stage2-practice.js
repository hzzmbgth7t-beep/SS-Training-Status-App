/* SS Training Status - STAGE 2 PRACTICE (database move, batch A). PRACTICE VIEW ONLY: loaded by preview.html, never by the live app.
   Made-up records held in this page. Nothing here reads or writes the database. Reload the page to start over. */
(function () {
  'use strict';
  var A = function () { return window.S2app || {}; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt = function (iso) { if (!iso) return ''; var d = new Date(iso + 'T12:00:00'); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
  var nowEt = function () { return new Date().toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'; };

  // ---- made-up people (the practice trainer list) ----
  var PEOPLE = [
    { name: 'Terry Trainer', email: 'terry.trainer@example.com' }, { name: 'Jordan Coach', email: 'jordan.coach@example.com' },
    { name: 'Pat Manager', email: 'pat.manager@example.com' }, { name: 'Alex Admin', email: 'alex.admin@example.com' },
    { name: 'Ronn Brigman', email: 'ronn@example.com' }
  ];
  var ROLES = {
    ronn: { label: 'Ronn Brigman (approver, App Data Admin)', name: 'Ronn Brigman' },
    admin: { label: 'Alex Admin (App Data Admin, not the approver)', name: 'Alex Admin' },
    pm: { label: 'Pat Manager (PM on the practice records)', name: 'Pat Manager' },
    trainer: { label: 'Terry Trainer (trainer on the practice records)', name: 'Terry Trainer' },
    other: { label: 'Sam Other (signed in, not on any record)', name: 'Sam Other' }
  };
  var role = 'ronn';
  var me = function () { return ROLES[role].name; };

  // ---- fields ----
  var LABEL = { agency: 'Agency', state: 'State', product: 'Product', module: 'Module', trainers: 'Trainer', pm: 'PM', delivery: 'Delivery', start_date: 'Start Date',
    end_date: 'Completion Date', date_assigned: 'Date Assigned', days_delivered: 'Days Delivered', contact_name: 'Agency Contact', contact_phone: 'Contact Phone',
    contact_email: 'Contact Email', closed_by_agency: 'Closed by Agency', closed_date: 'Closed Date', request_date: 'Request Date', requested_by: 'Requested By',
    requester_email: 'Requester Email', evidence_source: 'Evidence Source' };
  var ORDER = ['agency', 'state', 'product', 'module', 'trainers', 'pm', 'delivery', 'start_date', 'end_date', 'date_assigned', 'days_delivered', 'contact_name',
    'contact_phone', 'contact_email', 'closed_by_agency', 'closed_date', 'request_date', 'requested_by', 'requester_email', 'evidence_source'];
  var F_TRAINER = ['start_date', 'delivery', 'contact_name', 'contact_phone', 'contact_email', 'days_delivered'];
  var F_PM = F_TRAINER.concat(['trainers', 'end_date', 'closed_by_agency', 'closed_date', 'date_assigned']);
  var F_ADMIN = F_PM.concat(['pm', 'agency', 'state', 'product', 'module', 'request_date', 'requested_by', 'requester_email', 'evidence_source']);
  var DATES = ['start_date', 'end_date', 'date_assigned', 'closed_date', 'request_date'];
  var NEEDS_APPROVAL = ['start_date', 'end_date'];

  // ---- made-up records ----
  var seq = 80, recs = null;
  function mk(o) {
    var t = { training_id: 'FREE-TR-9' + String(o.n).padStart(2, '0'), agency: 'Practice Agency ' + String(o.n).padStart(2, '0'), state: 'ZZ', category: 'Free', product: 'RMS',
      module: '', trainers: 'Terry Trainer', pm: 'Pat Manager', delivery: 'Remote', start_date: null, end_date: null, date_assigned: '2026-12-01', days_delivered: '',
      contact_name: 'Chief Pat Practice', contact_phone: '555-0100', contact_email: 'chief@practice.example', closed_by_agency: false, closed_date: null,
      request_date: '2026-11-20', requested_by: 'Chief Pat Practice', requester_email: 'chief@practice.example', evidence_source: 'Practice email thread',
      notes: 'Made-up practice record. Imported notes show here and are not edited in the app.', source: 'Practice', record_owner: 'app', s2: true,
      pending: {}, notApproved: {}, conflicts: [], attempts: [], hist: [], status_set: null };
    Object.keys(o).forEach(function (k) { if (k !== 'n') t[k] = o[k]; });
    t.agency_std = t.agency; t.trainer_list = t.trainers ? t.trainers.split(/\s*,\s*/) : [];
    return t;
  }
  function build() {
    recs = [
      mk({ n: 1, start_date: '2027-03-10', attempts: [{ date: '2026-12-10', method: 'Email', who: 'Terry Trainer', outcome: 'Agency picked March 10' }] }),
      mk({ n: 2, start_date: '2027-03-22', pending: { start_date: { value: '2027-03-22', approved: '2027-03-15', by: 'Terry Trainer', role: 'trainer', at: 'Dec 22, 2026 9:14 AM ET', kind: 'date' } } }),
      mk({ n: 3, start_date: '2027-04-08', notApproved: { start_date: { reason: 'Agency is not available that week.', by: 'Ronn Brigman', at: 'Dec 21, 2026 3:40 PM ET', editor: 'Terry Trainer', tried: '2027-04-20' } } }),
      mk({ n: 4, product: 'JMS', start_date: '2027-01-20', end_date: '2027-01-21', days_delivered: '2', pending: { end_date: { value: '2027-01-21', approved: null, by: 'Pat Manager', role: 'pm', at: 'Dec 22, 2026 10:02 AM ET', kind: 'completion' } } }),
      mk({ n: 5, start_date: '2027-02-18', conflicts: [{ field: 'delivery', record: 'Remote', queued: 'Onsite', from: 'Email found by the sweep (thread of Jan 13, 2027)', at: 'Dec 22, 2026 11:30 AM ET' }] }),
      mk({ n: 6, start_date: '2027-05-04', status_set: { status: 'On Hold', by: 'Pat Manager', at: 'Dec 20, 2026', reason: 'Agency is changing its records clerk; asked us to wait.' } }),
      mk({ n: 7, start_date: '2026-11-10', end_date: '2026-11-11', days_delivered: '2', status_set: { status: 'Cancelled', by: 'Alex Admin', at: 'Dec 19, 2026', reason: 'Entered twice by mistake.' } }),
      mk({ n: 8, trainers: '', start_date: null }),
      mk({ n: 9, start_date: null, closed_by_agency: true, closed_date: '2026-12-05' }),
      mk({ n: 10, start_date: '2026-10-06', end_date: '2026-10-07', days_delivered: '2' }),
      mk({ n: 11, start_date: '2027-03-02', record_owner: 'sheet', source: 'Practice (still on its sheet)' }),
      mk({ n: 12, category: 'Paid', start_date: '2027-03-16', record_owner: 'sheet', source: 'Practice (still on its sheet)' })
    ];
    recs[11].training_id = 'PAID-PT-912';
    recs.forEach(function (t) { t.hist.push({ at: 'Dec 15, 2026 8:00 AM ET', by: 'Import', field: '(record made)', oldv: '', newv: t.training_id }); setStatus(t); });
    return recs;
  }
  function worked(t) {
    if (t.end_date && !t.pending.end_date) return ['Complete', ''];
    if (t.closed_by_agency) return ['Closed', ''];
    if (t.start_date) return ['Scheduled', ''];
    return ['Pending', t.trainers ? 'Awaiting scheduling' : 'Awaiting assignment'];
  }
  function setStatus(t) { t.status = t.status_set ? t.status_set.status : worked(t)[0]; }
  function finished(t) { var w = worked(t)[0]; return w === 'Complete' || w === 'Closed' || (t.status_set && t.status_set.status === 'Cancelled'); }
  function onRow(t) {
    if (role === 'ronn' || role === 'admin') return 'admin';
    if (role === 'pm' && t.pm === me()) return 'pm';
    if (role === 'trainer' && (t.trainer_list || []).indexOf(me()) >= 0) return 'trainer';
    return null;
  }
  // Edit level on this record, or null. A finished record is edited by App Data Admins only (decisions 41, 44).
  function level(t) { if (!t.s2 || t.record_owner !== 'app') return null; var l = onRow(t); if (finished(t) && l !== 'admin') return null; return l; }
  function fieldsFor(l) { return l === 'admin' ? F_ADMIN : l === 'pm' ? F_PM : l === 'trainer' ? F_TRAINER : []; }
  function isFreePaid(t) { return /free|paid/i.test(String(t.category || '')); }
  function log(t, field, oldv, newv, note) { t.hist.push({ at: nowEt(), by: me(), field: field, oldv: oldv == null ? '' : String(oldv), newv: newv == null ? '' : String(newv), note: note || '' }); }
  function show(v, f) { if (f === 'closed_by_agency') return v ? 'Yes' : 'No'; if (DATES.indexOf(f) >= 0) return v ? fmt(v) : ''; return v == null ? '' : String(v); }
  function waiting() { var n = 0; (recs || []).forEach(function (t) { n += Object.keys(t.pending).length + t.conflicts.length; }); return n; }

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
    if (t.status_set) {
      out = esc(t.status_set.status) + ' <span class="muted">Set by ' + esc(t.status_set.by) + ', ' + esc(t.status_set.at) + '. Reason: ' + esc(t.status_set.reason) + '</span>';
      if (w[0] === 'Complete' || w[0] === 'Closed') out += ' <span class="s2-flag">Check: the record\u2019s dates say ' + esc(w[0]) + '</span>';
    } else out = esc(w[0]) + (w[1] ? ' <span class="muted">' + esc(w[1]) + '</span>' : '');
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
    var out = '', l = level(t), row = onRow(t), admin = role === 'ronn' || role === 'admin';
    if (layout === 'product') { out += line('Date', dateHtml(t)); if (t.status_set || worked(t)[1]) out += line('Status', statusHtml(t)); }
    Object.keys(t.pending).forEach(function (f) {
      var p = t.pending[f];
      out += '<span class="nuc-line s2-box">' + chip('Pending Approval', 's2-pend') + ' ' + esc(LABEL[f]) + ' ' + esc(fmt(p.value)) + ', entered by ' + esc(p.by) + ', ' + esc(p.at) +
        '. Last approved: ' + (p.approved ? esc(fmt(p.approved)) : 'none') + '.' + (p.by === me() ? ' ' + btn('withdraw', t.training_id + '|' + f, 'Withdraw') : '') + '</span>';
    });
    Object.keys(t.notApproved).forEach(function (f) {
      var r = t.notApproved[f];
      if (r.editor !== me() && !admin) return; // only the person who made the change and App Data Admins see it (Q9)
      out += '<span class="nuc-line s2-box s2-no">' + chip('Not Approved', 's2-rej') + ' ' + esc(LABEL[f]) + ' ' + esc(fmt(r.tried)) + ' entered by ' + esc(r.editor) + '. Reason: ' + esc(r.reason) +
        ' <span class="muted">(' + esc(r.by) + ', ' + esc(r.at) + ')</span></span>';
    });
    out += line('Agency Contact', esc([t.contact_name, t.contact_phone, t.contact_email].filter(Boolean).join(' \u00b7 ')) || '<span class="muted">none</span>');
    var last = t.attempts.map(function (a) { return a.date; }).sort().pop();
    out += line('Attempts', t.attempts.length + (last ? ' <span class="muted">Last Attempt ' + esc(fmt(last)) + '</span>' : ''));
    var b = '';
    if (l) b += btn('edit', t.training_id, 'Edit', 'primary');
    if (l) b += btn('attempt', t.training_id, 'Add Attempt');
    if (admin) b += btn('hist', t.training_id, 'History');
    if (!l && row) b += '<span class="muted small">Finished record: only an App Data Admin can edit it. You can still add a project note.</span>';
    if (b) out += '<span class="nuc-line s2-actions">' + b + '</span>';
    return out;
  }

  // ---- overlay ----
  var ov;
  function open(html) { ov.innerHTML = '<div class="card sheet s2-sheet">' + html + '</div>'; ov.hidden = false; ov.scrollTop = 0; }
  function close() { ov.hidden = true; ov.innerHTML = ''; }
  function rerender() { recs.forEach(setStatus); if (A().render) A().render(); bar(); }
  function find(id) { return recs.filter(function (t) { return t.training_id === id; })[0]; }
  var head = function (title) { return '<div class="sheet-head"><strong>' + esc(title) + '</strong><span class="spacer"></span><button type="button" class="ghost small" data-s2="close">Back to Previous Page</button></div>'; };

  function input(t, f, can) {
    var v = t[f];
    if (!can) return '<div class="s2-ro">' + (esc(show(v, f)) || '<span class="muted">blank</span>') + '</div>';
    if (f === 'trainers' || f === 'pm') return '<select data-f="' + f + '"><option value="">' + (f === 'trainers' ? 'Unassigned' : 'Not set') + '</option>' + PEOPLE.map(function (p) {
      return '<option' + (p.name === v ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select>';
    if (f === 'delivery') return '<select data-f="delivery">' + ['Remote', 'Onsite', 'Hybrid'].map(function (d) { return '<option' + (d === v ? ' selected' : '') + '>' + d + '</option>'; }).join('') + '</select>';
    if (f === 'closed_by_agency') return '<label class="s2-check"><input type="checkbox" data-f="' + f + '"' + (v ? ' checked' : '') + '> Yes</label>';
    if (DATES.indexOf(f) >= 0) return '<input type="date" data-f="' + f + '" value="' + esc(v || '') + '">';
    return '<input type="text" data-f="' + f + '" value="' + esc(v == null ? '' : v) + '">';
  }
  function editForm(t, msg) {
    var l = level(t), can = fieldsFor(l), admin = l === 'admin';
    var rows = ORDER.map(function (f) {
      var note = '';
      if (NEEDS_APPROVAL.indexOf(f) >= 0 && can.indexOf(f) >= 0) note = role === 'ronn' ? 'Your own change counts as approved.' : 'A change here shows as Pending Approval until Ronn approves it.';
      if (t.pending[f]) note = 'Pending Approval. Last approved: ' + (t.pending[f].approved ? fmt(t.pending[f].approved) : 'none') + '.';
      if ((f === 'trainers' || f === 'pm') && admin) { var p = PEOPLE.filter(function (x) { return x.name === t[f]; })[0]; note = 'Sign-in email: ' + (p ? p.email : 'none') + ' (shown to App Data Admins only)'; }
      return '<div class="s2-row"><label>' + LABEL[f] + '</label><div>' + input(t, f, can.indexOf(f) >= 0) + (note ? '<div class="muted small">' + esc(note) + '</div>' : '') + '</div></div>';
    }).join('');
    var st = '';
    if (l === 'pm' || l === 'admin') {
      st = '<div class="s2-status"><strong>Status:</strong> ' + statusHtml(t) + '<div class="s2-actions">';
      if (t.status_set) { if (t.status_set.status === 'On Hold' || admin) st += btn('clear', t.training_id, 'Clear ' + t.status_set.status); else st += '<span class="muted small">Only an App Data Admin can clear Cancelled.</span>'; }
      else st += btn('hold', t.training_id, 'Set On Hold') + btn('cancel', t.training_id, 'Set Cancelled');
      st += '</div><div class="muted small">Complete and Closed are never set by hand. They come from the Completion Date and Closed by Agency.</div></div>';
    }
    open(head('Edit ' + t.agency + ' (' + t.state + ') - ' + t.category + ' ' + t.product) +
      '<p class="muted small">You are editing as ' + esc(me()) + ' (' + (l === 'admin' ? 'App Data Admin' : l === 'pm' ? 'PM on this record' : 'trainer on this record') + '). Fields you cannot change are shown as plain text.</p>' +
      '<div class="s2-form" data-id="' + esc(t.training_id) + '">' + rows + '</div>' + st +
      '<div class="s2-row"><label>Notes</label><div class="s2-ro">' + esc(t.notes) + '<div class="muted small">Notes are not edited here. Add a project note on the card instead.</div></div></div>' +
      '<p class="msg' + (msg && msg.ok ? ' ok' : '') + '" id="s2Msg">' + esc(msg ? msg.text : '') + '</p>' +
      '<div class="sheet-foot s2-actions">' + btn('save', t.training_id, 'Save', 'primary') + '<button type="button" class="ghost small" data-s2="close">Cancel</button></div>');
  }
  function save(t) {
    var l = level(t), can = fieldsFor(l), n = 0, np = 0;
    ov.querySelectorAll('.s2-form [data-f]').forEach(function (el) {
      var f = el.dataset.f; if (can.indexOf(f) < 0) return;
      var nv = el.type === 'checkbox' ? el.checked : (el.value || '').trim(), ov0 = t[f];
      if (el.type !== 'checkbox' && DATES.indexOf(f) >= 0 && !nv) nv = null;
      if ((ov0 == null ? '' : String(ov0)) === (nv == null ? '' : String(nv))) return;
      delete t.notApproved[f];
      if (NEEDS_APPROVAL.indexOf(f) >= 0 && role !== 'ronn') {
        var p = t.pending[f];
        if (p && (p.approved || '') === (nv || '')) { delete t.pending[f]; log(t, f, ov0, nv, 'Withdrawn: the approved value was put back'); }
        else { t.pending[f] = { value: nv, approved: p ? p.approved : ov0, by: me(), role: role, at: nowEt(), kind: f === 'end_date' ? 'completion' : 'date' }; log(t, f, ov0, nv, 'Pending Approval'); np++; }
      } else {
        if (t.pending[f]) { delete t.pending[f]; log(t, '(pending replaced) ' + f, '', '', 'Replaced by Ronn\u2019s own change'); }
        log(t, f, ov0, nv, NEEDS_APPROVAL.indexOf(f) >= 0 ? 'Ronn\u2019s own change (approved)' : '');
      }
      t[f] = nv; n++;
      if (f === 'trainers') t.trainer_list = nv ? [nv] : [];
      if (f === 'agency') t.agency_std = nv;
    });
    rerender(); close();
    toast(n ? n + ' change' + (n === 1 ? '' : 's') + ' saved' + (np ? ' (' + np + ' waiting for Ronn\u2019s approval)' : '') + '.' : 'Nothing was changed.');
  }
  function reasonForm(title, act, id, lead) {
    open(head(title) + '<p>' + esc(lead) + '</p><textarea id="s2Reason" rows="3" maxlength="300" style="width:100%" placeholder="Reason (required)"></textarea><p class="msg" id="s2Msg"></p>' +
      '<div class="sheet-foot s2-actions">' + btn(act, id, title, 'primary') + '<button type="button" class="ghost small" data-s2="close">Cancel</button></div>');
  }
  function reason() { var r = (document.getElementById('s2Reason').value || '').trim(); if (!r) { document.getElementById('s2Msg').textContent = 'Enter a short reason.'; return null; } return r; }
  function attemptForm(t) {
    open(head('Add Attempt - ' + t.agency) + '<div class="s2-form">' +
      '<div class="s2-row"><label>Date</label><div><input type="date" id="s2aDate" value="' + (A().todayIso ? A().todayIso() : '') + '"></div></div>' +
      '<div class="s2-row"><label>Method</label><div><select id="s2aMethod"><option>Email</option><option>Phone</option><option>Voicemail</option><option>In Person</option></select></div></div>' +
      '<div class="s2-row"><label>Who</label><div class="s2-ro">' + esc(me()) + '</div></div>' +
      '<div class="s2-row"><label>Outcome</label><div><input type="text" id="s2aOut" maxlength="200" placeholder="What happened"></div></div></div>' +
      '<p class="muted small">An attempt cannot be edited or removed once added.</p><p class="msg" id="s2Msg"></p>' +
      '<div class="sheet-foot s2-actions">' + btn('attempt-save', t.training_id, 'Add Attempt', 'primary') + '<button type="button" class="ghost small" data-s2="close">Cancel</button></div>');
  }
  function histView(t) {
    open(head('History - ' + t.agency + ' ' + t.training_id) + '<p class="muted small">Every change to this record, newest first. App Data Admins only.</p>' +
      t.hist.slice().reverse().map(function (h) {
        return '<div class="s2-hist"><strong>' + esc(LABEL[h.field] || h.field) + '</strong> ' + (h.oldv || h.newv ? esc(h.oldv || 'blank') + ' \u2192 ' + esc(h.newv || 'blank') : '') +
          (h.note ? ' <span class="muted">' + esc(h.note) + '</span>' : '') + '<div class="muted small">' + esc(h.by) + ', ' + esc(h.at) + '</div></div>'; }).join(''));
  }
  function approvals() {
    var items = [], canDecide = role === 'ronn';
    recs.forEach(function (t) {
      Object.keys(t.pending).forEach(function (f) { items.push({ t: t, f: f, p: t.pending[f] }); });
      t.conflicts.forEach(function (c, i) { items.push({ t: t, c: c, i: i }); });
    });
    open(head('Approvals (' + items.length + ')') +
      (canDecide ? '' : '<p class="muted small">You can see what is waiting. Only Ronn can approve or reject.</p>') +
      (items.length ? '' : '<p class="muted">Nothing is waiting.</p>') +
      items.map(function (x) {
        var t = x.t, k = t.training_id + '|' + (x.f || x.i), title = '<div class="s2-ap-t"><strong>' + esc(t.agency) + ' (' + esc(t.state) + ')</strong> ' + esc(t.category) + ' ' + esc(t.product) + ' <span class="muted small">' + esc(t.training_id) + '</span></div>';
        if (x.p) return '<div class="s2-ap">' + title + '<div>' + chip(x.p.kind === 'completion' ? 'Completion' : 'Date', 's2-pend') + ' <strong>' + esc(LABEL[x.f]) + '</strong></div>' +
          '<div class="s2-two"><div><span class="muted small">New value</span><br>' + (x.p.value ? esc(fmt(x.p.value)) : 'blank') + '</div><div><span class="muted small">Last approved</span><br>' + (x.p.approved ? esc(fmt(x.p.approved)) : 'none') + '</div></div>' +
          '<div class="muted small">Entered by ' + esc(x.p.by) + ', ' + esc(x.p.at) + '</div>' +
          (canDecide ? '<div class="s2-actions">' + btn('approve', k, 'Approve', 'primary') + btn('reject', k, 'Reject') + '</div>' : '') + '</div>';
        return '<div class="s2-ap">' + title + '<div>' + chip('Conflict', 's2-rej') + ' <strong>' + esc(LABEL[x.c.field]) + '</strong></div>' +
          '<div class="s2-two"><div><span class="muted small">The record says</span><br>' + esc(show(x.c.record, x.c.field)) + '</div><div><span class="muted small">The new finding says</span><br>' + esc(show(x.c.queued, x.c.field)) + '</div></div>' +
          '<div class="muted small">' + esc(x.c.from) + ', ' + esc(x.c.at) + '</div>' +
          (canDecide ? '<div class="s2-actions">' + btn('keep', k, 'Keep Record Value') + btn('use', k, 'Use New Value', 'primary') + '</div>' : '') + '</div>';
      }).join(''));
  }
  function createForm(match) {
    var v = function (id) { var e = document.getElementById(id); return e ? e.value : ''; };
    var keep = { a: v('s2cA'), s: v('s2cS') || 'ZZ', p: v('s2cP') || 'RMS', t: v('s2cT'), d: v('s2cD') };
    open(head('Add Training') + '<p class="muted small">App Data Admins only. Practice: use a made-up agency.</p><div class="s2-form">' +
      '<div class="s2-row"><label>Agency</label><div><input type="text" id="s2cA" value="' + esc(keep.a) + '" placeholder="Practice Agency 20"></div></div>' +
      '<div class="s2-row"><label>State</label><div><input type="text" id="s2cS" maxlength="2" value="' + esc(keep.s) + '"></div></div>' +
      '<div class="s2-row"><label>Product</label><div><select id="s2cP">' + ['RMS', 'JMS', 'Classic QMS'].map(function (p) { return '<option' + (p === keep.p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="s2-row"><label>Trainer</label><div><select id="s2cT"><option value="">Unassigned</option>' + PEOPLE.map(function (p) { return '<option' + (p.name === keep.t ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="s2-row"><label>Start Date</label><div><input type="date" id="s2cD" value="' + esc(keep.d) + '"><div class="muted small">' + (role === 'ronn' ? 'Your own date counts as approved.' : 'Shows as Pending Approval until Ronn approves it.') + '</div></div></div></div>' +
      (match ? '<div class="s2-box s2-no"><strong>An open record already exists for this agency, state and product:</strong><br>' + esc(match.agency) + ' (' + esc(match.state) + ') ' + esc(match.product) + ', ' + esc(match.training_id) + ', status ' + esc(match.status) + '.<br>Create a second one only if it really is a separate training.</div>' : '') +
      '<p class="msg" id="s2Msg"></p><div class="sheet-foot s2-actions">' + btn(match ? 'create-any' : 'create', '', match ? 'Create Anyway' : 'Add Training', 'primary') + '<button type="button" class="ghost small" data-s2="close">Cancel</button></div>');
  }
  function create(force) {
    var g = function (id) { return (document.getElementById(id).value || '').trim(); }, a = g('s2cA'), s = g('s2cS').toUpperCase(), p = g('s2cP'), d = g('s2cD') || null, tr = g('s2cT');
    if (!a || !s || !p) { document.getElementById('s2Msg').textContent = 'A new training needs an Agency, a State and a Product.'; return; }
    var m = recs.filter(function (t) { return t.agency.toLowerCase() === a.toLowerCase() && t.state === s && t.product === p && !finished(t); })[0];
    if (m && !force) return createForm(m);
    var t = mk({ n: 0, agency: a, state: s, product: p, trainers: tr, start_date: d, contact_name: '', contact_phone: '', contact_email: '', requested_by: '', requester_email: '', request_date: null, evidence_source: '', notes: '' });
    t.training_id = 'FREE-TR-' + (++seq > 99 ? seq : '0' + seq); t.agency_std = a; t.hist = []; log(t, '(record made)', '', t.training_id);
    if (d && role !== 'ronn') t.pending.start_date = { value: d, approved: null, by: me(), role: role, at: nowEt(), kind: 'date' };
    recs.push(t); if (A().state) A().state.trainings.push(t);
    rerender(); close(); toast('Added ' + t.training_id + (t.pending.start_date ? '. Its Start Date waits for Ronn\u2019s approval.' : '.'));
  }
  var toastT;
  function toast(txt) { var el = document.getElementById('s2Toast'); el.textContent = txt; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { el.hidden = true; }, 5000); }

  // ---- the practice bar and the Menu item ----
  function bar() {
    var el = document.getElementById('s2Bar'); if (!el) return;
    var admin = role === 'ronn' || role === 'admin', n = waiting();
    el.innerHTML = '<span><strong>Stage 2 practice</strong> - made-up records only, nothing is saved. Acting as </span><select id="s2Role">' + Object.keys(ROLES).map(function (k) {
      return '<option value="' + k + '"' + (k === role ? ' selected' : '') + '>' + esc(ROLES[k].label) + '</option>'; }).join('') + '</select>' +
      (admin ? btn('approvals', '', 'Approvals (' + n + ')', n ? 'primary' : 'ghost') + btn('create-open', '', 'Add Training') : '') + btn('reset', '', 'Start Over');
    var mi = document.getElementById('s2Menu'); if (mi) { mi.hidden = !admin; mi.textContent = 'Approvals (' + n + ')'; }
  }
  function act(a, id, e) {
    var parts = String(id || '').split('|'), t = find(parts[0]), f = parts[1], r;
    if (a === 'close') return close();
    if (a === 'reset') { var st = A().state; if (st) st.trainings = st.trainings.filter(function (x) { return !x.s2; }).concat(build()); rerender(); close(); return toast('Practice records are back to how they started.'); }
    if (a === 'approvals') return approvals();
    if (a === 'create-open') return createForm(null);
    if (a === 'create') return create(false);
    if (a === 'create-any') return create(true);
    if (!t) return;
    if (a === 'edit') return editForm(t);
    if (a === 'save') return save(t);
    if (a === 'hist') return histView(t);
    if (a === 'attempt') return attemptForm(t);
    if (a === 'attempt-save') {
      var d = document.getElementById('s2aDate').value, o = document.getElementById('s2aOut').value.trim();
      if (!d || !o) { document.getElementById('s2Msg').textContent = 'Enter the date and what happened.'; return; }
      t.attempts.push({ date: d, method: document.getElementById('s2aMethod').value, who: me(), outcome: o }); log(t, 'Attempt', '', fmt(d) + ' ' + document.getElementById('s2aMethod').value + ': ' + o);
      rerender(); close(); return toast('Attempt added.');
    }
    if (a === 'withdraw') { var p = t.pending[f]; if (!p || p.by !== me()) return; log(t, f, p.value, p.approved, 'Withdrawn by the person who entered it'); t[f] = p.approved; delete t.pending[f]; rerender(); return toast('Withdrawn. The last approved value is back.'); }
    if (a === 'hold') return reasonForm('Set On Hold', 'hold-go', t.training_id, 'On Hold keeps this training on the Free and Paid Trainings page. Say why.');
    if (a === 'cancel') return reasonForm('Set Cancelled', 'cancel-go', t.training_id, 'Cancelled moves this training to the Completed page. After that only an App Data Admin can edit it or clear it. Say why.');
    if (a === 'hold-go' || a === 'cancel-go') { r = reason(); if (!r) return; t.status_set = { status: a === 'hold-go' ? 'On Hold' : 'Cancelled', by: me(), at: nowEt(), reason: r }; log(t, 'Status set by hand', '', t.status_set.status, r); rerender(); close(); return toast('Status set to ' + t.status_set.status + '.'); }
    if (a === 'clear') { log(t, 'Status set by hand', t.status_set.status, '', 'Cleared'); t.status_set = null; rerender(); close(); return toast('Cleared. The worked-out status is back.'); }
    if (role !== 'ronn') return; // only Ronn decides
    if (a === 'approve') { var pa = t.pending[f]; delete t.pending[f]; log(t, '(approved) ' + f, pa.approved, pa.value, 'Approved by Ronn'); rerender(); approvals(); return toast('Approved.'); }
    if (a === 'reject') return reasonForm('Reject', 'reject-go', id, 'The ' + LABEL[f] + ' goes back to the last approved value, and ' + t.pending[f].by + ' sees your reason on the card.');
    if (a === 'reject-go') { r = reason(); if (!r) return; var pr = t.pending[f]; t.notApproved[f] = { reason: r, by: me(), at: nowEt(), editor: pr.by, tried: pr.value }; t[f] = pr.approved; delete t.pending[f]; log(t, '(rejected) ' + f, pr.value, pr.approved, r); rerender(); approvals(); return toast('Rejected.'); }
    if (a === 'keep' || a === 'use') { var c = t.conflicts.splice(Number(f), 1)[0]; if (a === 'use') t[c.field] = c.queued; log(t, '(conflict settled) ' + c.field, c.record, a === 'use' ? c.queued : c.record, a === 'use' ? 'New value used' : 'Record value kept'); rerender(); approvals(); return toast('Settled.'); }
  }
  function init() {
    var css = document.createElement('style');
    css.textContent = '#s2Bar{background:#fff7ed;border-bottom:1px solid #fdba74;color:#7c2d12;padding:6px 10px;font-size:13px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}' +
      ':root[data-theme="dark"] #s2Bar{background:#3a2a06;border-color:#92400e;color:#fde68a}#s2Bar select{max-width:100%;font-size:13px;padding:4px}' +
      '.s2-chip{font-weight:700}.s2-pend{background:#fef3c7;color:#92400e;border:1px solid #f59e0b}.s2-rej{background:#fee2e2;color:#991b1b;border:1px solid #ef4444}.s2-lock{background:var(--chip);color:var(--muted);border:1px dashed var(--line)}' +
      '.s2-flag{display:inline-block;color:#991b1b;font-weight:700}.s2-box{border:1px solid #f59e0b;border-radius:8px;padding:6px 8px;margin:4px 0;display:block}.s2-box.s2-no{border-color:#ef4444}' +
      '.s2-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px}.s2-btn{white-space:nowrap}.s2-sheet{max-width:760px}' +
      '.s2-row{display:grid;grid-template-columns:minmax(110px,32%) 1fr;gap:8px;padding:7px 0;border-top:1px solid var(--line);align-items:start}.s2-row label{font-weight:600;font-size:14px;padding-top:6px}' +
      '.s2-row input[type=text],.s2-row input[type=date],.s2-row select{width:100%;box-sizing:border-box;font-size:16px;padding:6px}.s2-ro{padding-top:6px;overflow-wrap:anywhere}.s2-check{display:inline-flex;gap:6px;align-items:center;padding-top:6px}' +
      '.s2-status{border:1px solid var(--line);border-radius:8px;padding:10px;margin:10px 0}.s2-hist{border-top:1px solid var(--line);padding:7px 0;overflow-wrap:anywhere}' +
      '.s2-ap{border:1px solid var(--line);border-radius:10px;padding:10px;margin:10px 0}.s2-ap-t{margin-bottom:6px;overflow-wrap:anywhere}.s2-two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:8px 0}' +
      '#s2Toast{position:fixed;left:50%;transform:translateX(-50%);bottom:18px;z-index:90;background:#111827;color:#fff;padding:10px 14px;border-radius:10px;max-width:92vw;font-size:14px}';
    document.head.appendChild(css);
    var b = document.createElement('div'); b.id = 's2Bar'; var first = document.body.firstElementChild; document.body.insertBefore(b, first ? first.nextSibling : null);
    ov = document.createElement('div'); ov.id = 's2Overlay'; ov.className = 'overlay'; ov.hidden = true; document.body.appendChild(ov);
    var ts = document.createElement('div'); ts.id = 's2Toast'; ts.hidden = true; document.body.appendChild(ts);
    var hb = document.getElementById('helpBtn');
    if (hb) { var mi = document.createElement('button'); mi.type = 'button'; mi.id = 's2Menu'; mi.className = 'menu-item'; mi.dataset.s2 = 'approvals'; hb.parentNode.insertBefore(mi, hb); }
    document.addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('[data-s2]') : null; if (!el) return;
      e.preventDefault(); e.stopPropagation();
      if (el.id === 's2Menu') { var mp = document.getElementById('menuPanel'); if (mp) mp.hidden = true; }
      act(el.dataset.s2, el.dataset.id, e);
    }, true);
    document.addEventListener('change', function (e) { if (e.target && e.target.id === 's2Role') { role = e.target.value; close(); rerender(); } });
    if (!recs) build();
    bar();
  }
  window.S2 = { records: function () { return recs || build(); }, dateHtml: dateHtml, statusHtml: statusHtml, extras: extras, summaryChips: summaryChips, waiting: waiting, setRole: function (r) { role = r; rerender(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
