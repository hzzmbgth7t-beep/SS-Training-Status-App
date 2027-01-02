/* SS Training Status - EDIT SCREENS for app-kept trainings (Free; and Paid, Nucleus QMS, STING and Animal Services once they have moved). Database move, Stage 3. Loaded by index.html before app.js.
   The screens tested in Stage 2, unchanged in what they show, pointed at the real door: every read and every save goes through ONE database
   function, ts_edit_call. The DATABASE decides everything; this file only shows what it answers.
   WHO SEES WHAT is answered by the database in ONE read ('start'), by level: an App Data Admin gets every app-kept training; a trainer or PM gets the ones
   they are on; everyone on the team gets the changes that wait for approval and who entered them (Ronn 1/1/2027), so an unapproved date is never shown as settled.
   While the "who may edit" setting is the approver only, the door refuses everyone but Ronn and this file does nothing for them. Under Impersonate
   (formerly View As) the edit screens are hidden, any open form is closed, and the page's own blocker stops every save. */
(function () {
  'use strict';
  var A = function () { return window.S2app || {}; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt = function (iso) { if (!iso) return ''; var d = new Date(iso + 'T12:00:00'); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };

  // ---- who is signed in, and the one door to the practice area ----
  var st = { recs: [], people: [], waitRows: [], me: { email: '', name: '', admin: false, approver: false }, marks: {}, ok: false, msg: '', loading: false, setting: 'everyone', imp: null };
  var SAVES = { create: 1, edit: 1, attempt_add: 1, status_set: 1, status_clear: 1, approve: 1, reject: 1, settle: 1, withdraw: 1, ack: 1 };
  // The app's own Impersonate (a real person; view only).
  var viewAs = function () { return A().viewAs ? A().viewAs() : null; };
  // Every read and every save goes through the one door. Under Impersonate the page's blocker stops the call; a save also carries the person's name, and the database refuses it.
  function call(fn, args) {
    args = args || {};
    if (SAVES[fn] && viewAs()) args.view_as = viewAs();
    return A().sb.rpc('ts_edit_call', { p_fn: fn, p_args: args }).then(function (r) { if (r.error) throw new Error(plain(r.error.message, r.error.code, fn)); return r.data; }, function (e) { throw new Error(plain(e && e.message, '', fn)); });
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
  // Who the screen is being used as: the signed-in person, with the level the database gave.
  function actor() { return { email: st.me.email, name: me(), admin: st.me.admin, approver: st.me.approver }; }
  function mayEdit() { return st.setting !== 'approver' || actor().approver; } // the "who may edit" setting (decision 51)
  function has(list, email) { return (list || []).some(function (x) { return String(x || '').trim().toLowerCase() === email; }); }
  var fmtTs = function (ts) { if (!ts) return ''; return new Date(ts).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'; };

  // ---- fields ----
  var LABEL = { agency: 'Agency', state: 'State', product: 'Product', module: 'Module', trainers: 'Trainer', pm: 'PM', delivery: 'Delivery', start_date: 'Start Date',
    end_date: 'Completion Date', date_assigned: 'Date Assigned', days_delivered: 'Days Delivered', contact_name: 'Agency Contact', contact_phone: 'Contact Phone',
    contact_email: 'Contact Email', closed_by_agency: 'Closed by Agency', closed_date: 'Closed Date', request_date: 'Request Date', requested_by: 'Requested By',
    requester_email: 'Requester Email', evidence_source: 'Evidence Source', kind: 'Kind', kickoff_date: 'Kickoff Meeting', admin_training_date: 'Admin Training', user_training_date: 'User Training', go_live_date: 'Go Live', date_signed: 'Date Signed',
    data_conversion: 'Data Conversion', data_received: 'Data Received', data_review_completed: 'Data Review Completed', nucleus_modules: 'Nucleus Modules Bought', contact_phone2: 'Second Phone', proposal_link: 'Proposal Link', portal_project: 'Portal Number', status_set: 'Status Set by Hand', trainer_emails: 'Trainer Sign-In Email', pm_emails: 'PM Sign-In Email' };
  var ORDER = ['agency', 'state', 'product', 'module', 'trainers', 'pm', 'delivery', 'start_date', 'end_date', 'date_assigned', 'days_delivered', 'contact_name',
    'contact_phone', 'contact_email', 'closed_by_agency', 'closed_date', 'request_date', 'requested_by', 'requester_email', 'portal_project', 'evidence_source'];
  // The kinds of training. QMS, STING and Animal Services have four event dates that apply at once (Ronn 1/1/2027); their start date is worked out. Paid works like Free.
  var EVENTS = ['kickoff_date', 'admin_training_date', 'user_training_date', 'go_live_date'];
  var KINDS = { 'Free': { name: 'Free' }, 'Paid': { name: 'Paid' }, 'Nucleus QMS Upgrade': { name: 'Nucleus QMS and Agency Operations', product: 'QMS', once: true }, 'STING Upgrade': { name: 'Nucleus STING', product: 'STING', once: true },
    'Nucleus Animal Services': { name: 'Nucleus Animal Services', product: 'Animal Services', once: true } };
  var KIND_ORDER = Object.keys(KINDS);
  function once(t) { return !!(KINDS[t.category] || {}).once; }
  function kindsHere() { var h = {}; recs.forEach(function (t) { h[t.category] = 1; }); return KIND_ORDER.filter(function (k) { return k === 'Free' || h[k]; }); }   // Free, and every kind that has moved
  function kindTitle(t) { var k = KINDS[t.category]; return k && k.once ? k.name : t.category + ' ' + t.product; }
  var ORDER_ONCE = ['agency', 'state', 'product', 'nucleus_modules', 'trainers', 'pm', 'delivery', 'date_signed', 'date_assigned', 'kickoff_date', 'admin_training_date', 'user_training_date', 'go_live_date', 'end_date', 'data_conversion', 'data_received', 'data_review_completed',
    'days_delivered', 'contact_name', 'contact_phone', 'contact_phone2', 'contact_email', 'portal_project', 'proposal_link', 'closed_by_agency', 'closed_date'];
  function orderFor(t) { if (once(t)) return ORDER_ONCE; if (t.category !== 'Paid') return ORDER; var o = ORDER.slice(); o.splice(o.indexOf('contact_phone') + 1, 0, 'contact_phone2'); return o.concat(['date_signed', 'proposal_link']); }
  // Lead and 2nd (Ronn 1/2/2027): a record holds the names in order, the lead first. On a form each has its own list.
  var PAIR = { trainers: '2nd Trainer', pm: '2nd PM' };
  function namesOf(v) { return String(v || '').split(/[,;&]/).map(function (x) { return x.trim(); }).filter(String); }
  function pick(attr, v, blank) { var names = PEOPLE.map(function (p) { return p.name; }); if (v && names.indexOf(v) < 0) names.unshift(v);
    return '<select ' + attr + '><option value="">' + blank + '</option>' + names.map(function (n) { return '<option' + (n === v ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select>'; }
  function pair(label, lead, second) {   // the two lists as one value, or a message when they cannot be right
    if (second && !lead) return { bad: 'Nothing was saved. Choose the ' + label + ' first, then the 2nd ' + label + '.' };
    if (second && second === lead) return { bad: 'Nothing was saved. The ' + label + ' and the 2nd ' + label + ' are the same person.' };
    return { v: [lead, second].filter(Boolean).join(', ') };
  }
  // State (Ronn 1/1/2027): chosen from the states checked for Trainings in the admin list, or from Other, which holds the rest. A state taken off the list still shows on its training.
  function stateBox(attr, v) {
    var all = st.states || [], name = function (c) { var x = all.filter(function (y) { return y.code === c; })[0]; return x ? x.name + ' (' + c + ')' : c; }, opt = function (c) { return '<option value="' + esc(c) + '"' + (c === v ? ' selected' : '') + '>' + esc(name(c)) + '</option>'; };
    var on = all.filter(function (x) { return x.trainings || x.code === v; }).map(function (x) { return x.code; }), rest = all.filter(function (x) { return on.indexOf(x.code) < 0; }); if (v && on.indexOf(v) < 0) on.unshift(v);
    return '<select ' + attr + ' data-s2st="1" aria-label="State">' + (v ? '' : '<option value="">Choose a State</option>') + on.map(opt).join('') + (rest.length ? '<option value="*">Other</option>' : '') + '</select>' +
      '<div class="s2-st2" hidden><select data-s2st2="1" aria-label="Other State"><option value="">Choose the Other State</option>' + rest.map(function (x) { return opt(x.code); }).join('') + '</select><div class="muted small">Once this training is saved, the state is on the list for everyone.</div></div>' +
      (all.length ? '' : '<div class="muted small">The list of states could not be read. Close this and press Reload to choose a state.</div>');
  }
  function stateVal(el) { if (!el) return ''; if (el.value !== '*') return el.value; var o = el.parentNode.querySelector('[data-s2st2]'); return o && o.value ? o.value : '*'; }   // '*' = Other, and no state chosen yet
  var STATE_BAD = 'Nothing was saved. You chose Other: choose the state in the second list.';
  function portalBad(v) { return v && !/^\d{3,8}$/.test(v) ? 'Nothing was saved. The Portal Number is digits only, for example 8633.' : ''; }
  function needsApproval(t, f) { return f === 'end_date' || (f === 'start_date' && !once(t)); }
  var F_TRAINER = ['start_date', 'end_date', 'delivery', 'contact_name', 'contact_phone', 'contact_email', 'days_delivered', 'contact_phone2', 'data_received', 'data_review_completed'].concat(EVENTS);
  var F_PM = F_TRAINER.concat(['trainers', 'closed_by_agency', 'closed_date', 'date_assigned', 'data_conversion']);
  var F_ADMIN = F_PM.concat(['pm', 'agency', 'state', 'product', 'module', 'request_date', 'requested_by', 'requester_email', 'evidence_source', 'date_signed', 'nucleus_modules', 'proposal_link', 'portal_project']);
  var DATES = ['start_date', 'end_date', 'date_assigned', 'closed_date', 'request_date', 'date_signed', 'data_review_completed'].concat(EVENTS);

  // ---- the app-kept records, read through the door ----
  var recs = [];
  function mapRec(r, waitRows, notices) {
    var t = {}; Object.keys(r).forEach(function (k) { t[k] = r[k]; });
    t.s2 = true; t.status = r.status_shown || r.status; t.attemptCount = r.attempts == null ? null : r.attempts;
    t.days_delivered = r.days_delivered == null ? '' : String(r.days_delivered);
    t.trainer_list = r.trainer_list || []; t.pending = {}; t.conflicts = []; t.notApproved = {};
    t.sset = r.status_set ? { status: r.status_set, by: r.status_set_by || '', at: fmtTs(r.status_set_at), reason: r.status_set_reason || '' } : null;
    waitRows.forEach(function (p) {
      if (p.training_id !== r.training_id) return;
      if (p.kind === 'conflict') t.conflicts.push({ id: p.id, field: p.field, record: p.approved_value, queued: p.pending_value, from: [p.source, p.evidence].filter(Boolean).join(' - ') || 'Sweep finding', at: fmtTs(p.at) });
      else t.pending[p.field] = { id: p.id, value: p.pending_value, approved: p.approved_value, by: p.by_name || p.by_email, by_email: String(p.by_email || '').toLowerCase(), at: fmtTs(p.at), kind: p.kind };
    });
    // Not Approved (Q9): the database sends only the notices this person may see, already without those tapped Got It, older than 7 days or changed since.
    (notices || []).forEach(function (d) { if (d.training_id === r.training_id) t.notApproved[d.field] = { id: d.id, reason: d.reason || '', by: d.by || '', at: fmtTs(d.at), editor: d.editor, by_email: d.by_email, tried: d.tried }; });
    return t;
  }
  var stash = {};   // the app's own row for each record this file has swapped, so it can be put back (Impersonate on, or the door stops answering)
  function swap() {
    var s = A().state; if (!s || !s.trainings) return;
    var on = st.ok && !viewAs(), by = {}; if (on) recs.forEach(function (r) { by[r.training_id] = r; });
    var seen = {}, out = [];
    s.trainings.forEach(function (x) {
      var id = x.training_id; if (!x.s2) stash[id] = x;
      if (by[id]) { out.push(by[id]); seen[id] = 1; } else if (!x.s2) out.push(x); else if (stash[id] && !stash[id].s2) out.push(stash[id]);
    });
    if (on) recs.forEach(function (r) { if (!seen[r.training_id]) out.push(r); });   // a record added since the app last read the table
    s.trainings = out;
  }
  function load() {
    if (!A().sb) return Promise.resolve();
    if (viewAs()) { st.loading = false; swap(); if (A().render) A().render(); bar(); return Promise.resolve(); }   // Impersonate: nothing is asked of the door
    st.loading = true;
    return A().sb.auth.getSession().then(function (g) {
      var ses = g && g.data && g.data.session;
      if (!ses) { st.ok = false; st.msg = ''; recs = []; return; }
      st.me.email = String(ses.user.email || '').toLowerCase();
      return call('start').then(function (d) {   // ONE read, whoever it is and however many trainings there are
        d = d || {}; var w = d.me || {};
        st.people = d.people || []; PEOPLE = st.people; st.waitRows = d.waiting || []; st.setting = d.setting === 'everyone' ? 'everyone' : 'approver'; st.marks = d.marks || {};
        st.me.name = w.name || st.me.email; st.me.admin = w.admin === true; st.me.approver = w.approver === true;
        recs = (d.trainings || []).map(function (r) { return mapRec(r, st.waitRows, d.not_approved); });   // every other training stays the app's own row
        st.ok = true; st.msg = '';
        if (!st.me.admin) return;   // only App Data Admins choose a State
        return A().sb.rpc('app_states_list').then(function (r) { st.states = r.error ? [] : (r.data || []); }, function () { st.states = []; });
      });
    }).catch(function (e) { var m = String(e.message || e); st.ok = false; recs = []; st.quiet = /limited to Ronn|not allowed|not signed in|permission denied|Could not find the function|Not on the list/i.test(m); if (st.quiet) st.marks = {}; st.msg = st.quiet ? '' : m; })
      .then(function () { st.loading = false; if (st.ok) st.wasOk = true; swap(); if (A().render) A().render(); bar(); });
  }
  function worked(t) { return [t.status_worked_out || '', t.status_detail || '']; }
  function finished(t) { return !!t.finished; }
  // Edit level on this record, or null: given by the database with each training (admin, pm, trainer; none on a finished one except for an App Data Admin).
  // The screen only mirrors the rules; every save is checked again in the database.
  function level(t) {
    if (!(t.s2 && t.record_owner === 'app' && st.ok) || viewAs() || !mayEdit()) return null;
    return t.level || null;
  }
  function fieldsFor(l, t) { var no = once(t) ? ['product', 'start_date'] : []; return (l === 'admin' ? F_ADMIN : l === 'pm' ? F_PM : l === 'trainer' ? F_TRAINER : []).filter(function (f) { return orderFor(t).indexOf(f) >= 0 && no.indexOf(f) < 0; }); }
  var LEVEL_NAME = { admin: 'App Data Admin', pm: 'PM on this record', trainer: 'trainer on this record' };
  function isFreePaid(t) { return /free|paid/i.test(String(t.category || '')); }
  function show(v, f) { if (f === 'closed_by_agency') return (v === true || v === 'true') ? 'Yes' : 'No'; if (DATES.indexOf(f) >= 0) return v ? fmt(v) : ''; return v == null ? '' : String(v); }
  function waiting() { return (st.waitRows || []).length; }

  // ---- what a card shows (called from the app's own card code) ----
  var chip = function (txt, cls) { return '<span class="chip s2-chip ' + (cls || '') + '">' + esc(txt) + '</span>'; };
  var btn = function (act, id, txt, cls) { return '<button type="button" class="' + (cls || 'ghost') + ' small s2-btn" data-s2="' + act + '" data-id="' + esc(id) + '">' + esc(txt) + '</button>'; };
  var line = function (label, html) { return '<span class="nuc-line"><strong>' + label + ':</strong> ' + html + '</span>'; };
  // Does this field wait for approval? Everyone who sees the training sees that, who entered it and the last approved value (decision 8; Ronn 1/1/2027).
  function pend(t, f) { return (t.pending && t.pending[f]) || (st.marks[t.training_id] || []).filter(function (m) { return m.field === f; })[0] || null; }
  function waits(t, f) { return !!pend(t, f); }
  function pendFields(t) { var o = {}; Object.keys(t.pending || {}).concat((st.marks[t.training_id] || []).map(function (m) { return m.field; })).forEach(function (k) { o[k] = 1; }); return Object.keys(o).sort(function (a, b) { return ORDER.indexOf(a) - ORDER.indexOf(b); }); }
  function pendBoxes(t) {
    return pendFields(t).map(function (f) {
      var p = pend(t, f), sent = !!(t.pending && t.pending[f]), own = sent && p.by_email === actor().email && mayEdit() && !viewAs();
      return '<span class="nuc-line s2-box">' + chip('Pending Approval', 's2-pend') + ' ' + esc(LABEL[f] || f) + ' ' + (p.value ? esc(fmt(p.value)) : 'blank') + ', entered by ' + esc(p.by) + ', ' + esc(sent ? p.at : fmtTs(p.at)) +
        '. Last approved: ' + (p.approved ? esc(fmt(p.approved)) : 'none') + '.' + (own ? ' ' + btn('withdraw', p.id, 'Withdraw') : '') + '</span>';
    }).join('');
  }
  function mark(t) { return waits(t, 'start_date') || waits(t, 'end_date') ? ' ' + chip('Pending Approval', 's2-pend') : ''; }   // for the app's own date lines
  function dateHtml(t) {
    if (!t.s2 && !st.marks[t.training_id]) return '';
    if (once(t) && !waits(t, 'end_date')) return '';   // these keep the card's own date line (their events), unless a completion waits
    var p = waits(t, 'start_date'), pv = pend(t, 'start_date'), pe = waits(t, 'end_date'), out = t.start_date ? esc(fmt(t.start_date)) : '<span class="muted">No date</span>';
    if (p) out += ' ' + chip('Pending Approval', 's2-pend') + (pv ? ' <span class="muted">Last approved: ' + (pv.approved ? esc(fmt(pv.approved)) : 'none') + '</span>' : '');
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
    var n = 0; rows.forEach(function (t) { n += pendFields(t).length; });
    return n ? chip('Pending Approval' + (n > 1 ? ' (' + n + ')' : ''), 's2-pend') : '';
  }
  function extras(t, layout) {
    if (!t.s2 || t.record_owner !== 'app' || !st.ok || viewAs()) return pendBoxes(t);   // a training this person cannot edit: the card as it always was, plus any change that waits for approval
    var out = '', l = level(t);
    if (layout === 'product') { if (!once(t) || waits(t, 'end_date')) out += line('Date', dateHtml(t)); if (t.sset || worked(t)[1]) out += line('Status', statusHtml(t)); }
    out += pendBoxes(t);
    Object.keys(t.notApproved).forEach(function (f) {
      var r = t.notApproved[f]; // shown to the person who made the change and to App Data Admins (Q9)
      if (!actor().admin && r.by_email !== actor().email) return;
      out += '<span class="nuc-line s2-box s2-no">' + chip('Not Approved', 's2-rej') + ' ' + esc(LABEL[f] || f) + ' ' + (r.tried ? esc(fmt(r.tried)) : 'blank') + ' entered by ' + esc(r.editor) + '. Reason: ' + esc(r.reason) +
        ' <span class="muted">(' + esc(r.by) + ', ' + esc(r.at) + ')</span>' + (r.by_email === actor().email ? ' ' + btn('ack', r.id, 'Got It') : '') + '</span>';
    });
    if (once(t)) {
      out += line('Dates', EVENTS.filter(function (f) { return t[f]; }).map(function (f) { return esc(LABEL[f]) + ' ' + esc(fmt(t[f])); }).join(' &middot; ') || '<span class="muted">none yet</span>');
      out += line('Data', [['Conversion', t.data_conversion], ['Received', t.data_received], ['Review Completed', t.data_review_completed ? fmt(t.data_review_completed) : '']].filter(function (x) { return x[1]; }).map(function (x) { return x[0] + ' ' + esc(x[1]); }).join(' &middot; ') || '<span class="muted">not set</span>');
      if (t.nucleus_modules) out += line('Modules Bought', esc(t.nucleus_modules));
    }
    if (/^https:\/\//i.test(String(t.proposal_link || ''))) out += line('Proposal', '<a href="' + esc(t.proposal_link) + '" target="_blank" rel="noopener">Open Proposal</a>');
    out += line('Agency Contact', esc([t.contact_name, t.contact_phone, t.contact_phone2, t.contact_email].filter(Boolean).join(' \u00b7 ')) || '<span class="muted">none</span>');
    if (t.attemptCount !== null) out += line('Attempts', t.attemptCount + (t.last_attempt ? ' <span class="muted">Last Attempt ' + esc(fmt(t.last_attempt)) + '</span>' : ''));
    var b = '';
    if (l) b += btn('edit', t.training_id, 'Edit', 'primary') + btn('attempt', t.training_id, 'Add Attempt');
    if (actor().admin && st.ok) b += btn('hist', t.training_id, 'History'); // History is for App Data Admins only (Q11)
    else if (t.attemptCount) b += btn('attempts', t.training_id, 'See Attempts');   // the trainer on it (Ronn 1/1/2027); App Data Admins see them in History
    if (b) out += '<span class="nuc-line s2-actions">' + b + '</span>';
    return out;
  }

  // ---- overlay ----
  var ov, busy = false;
  // keep = the same form shown again with what was typed (Add Training finding a match): it still counts as changed.
  function open(html, keep) { var was = keep && ov.getAttribute('data-dirty'); ov.innerHTML = '<div class="card sheet s2-sheet">' + html + '</div>'; if (was) ov.setAttribute('data-dirty', '1'); else ov.removeAttribute('data-dirty'); ov.hidden = false; ov.scrollTop = 0; }
  function close() { ov.hidden = true; ov.innerHTML = ''; ov.removeAttribute('data-dirty'); }
  // Has anything in the open form been typed or changed since it opened? Each field is compared with the value it was shown with.
  function dirty() {
    if (!ov || ov.hidden) return false;
    if (ov.getAttribute('data-dirty')) return true;
    return Array.prototype.some.call(ov.querySelectorAll('input:not([data-s2pick]), textarea, select'), function (e) {
      if (e.tagName === 'SELECT') { var d = 0; Array.prototype.forEach.call(e.options, function (o, i) { if (o.defaultSelected) d = i; }); return e.selectedIndex !== d; }
      if (e.type === 'checkbox' || e.type === 'radio') return e.checked !== e.defaultChecked;
      return e.value !== e.defaultValue;
    });
  }
  function askClose() {
    if (document.getElementById('s2Ask')) return;
    var q = document.createElement('div'); q.id = 's2Ask'; q.className = 's2-box s2-no';
    q.innerHTML = '<strong>Your changes are not saved.</strong><div class="s2-actions">' + btn('close-go', '', 'Close Without Saving') + btn('stay', '', 'Stay Here', 'primary') + '</div>';
    var h = ov.querySelector('.sheet-head'); if (h && h.parentNode) h.parentNode.insertBefore(q, h.nextSibling); else ov.appendChild(q);
    ov.scrollTop = 0;
  }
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

  // ---- dates are typed (1/12, 1-12, 1/12/27, Jan 12) or picked from the calendar button ----
  // A date typed without a year takes the year that puts it closest to today (Ronn 12/31/2026, 2A), and the full date is shown BEFORE it can be saved.
  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function realDate(y, m, d) { var x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d; }
  function us(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? m[2] + '/' + m[3] + '/' + m[1] : ''; }
  function parseDate(text, today) {   // {iso, guessed} or {blank} or {bad}
    var t = String(text || '').trim().replace(/\s+/g, ' '), m, y = null, mo, d;
    if (!t) return { blank: true };
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) { y = m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = /^(\d{1,2})\s?[\/.\-]\s?(\d{1,2})(?:\s?[\/.\-]\s?(\d{4}|\d{2}))?$/.exec(t))) { mo = +m[1]; d = +m[2]; y = m[3] || null; }
    else if ((m = /^([a-z]{3,9})\.? (\d{1,2})(?:,? (\d{4}|\d{2}))?$/i.exec(t))) {
      var w = m[1].toLowerCase(), full = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
      mo = MONTHS.indexOf(w.slice(0, 3)) + 1; if (!mo || (full[mo - 1].indexOf(w) !== 0 && w !== 'sept')) return { bad: true }; d = +m[2]; y = m[3] || null;
    } else return { bad: true };
    if (y !== null) { y = String(y).length === 2 ? 2000 + Number(y) : Number(y); return y >= 2000 && y <= 2099 && realDate(y, mo, d) ? { iso: y + '-' + two(mo) + '-' + two(d) } : { bad: true }; }
    var now = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today || ''), base = now ? Date.UTC(+now[1], now[2] - 1, +now[3]) : Date.now(), cy = new Date(base).getUTCFullYear(), best = null;
    for (var k = cy - 4; k <= cy + 4; k++) if (realDate(k, mo, d)) { var gap = Math.abs(Date.UTC(k, mo - 1, d) - base); if (!best || gap <= best.gap) best = { gap: gap, y: k }; }   // a tie goes to the later year
    return best ? { iso: best.y + '-' + two(mo) + '-' + two(d), guessed: true } : { bad: true };
  }
  function today() { return A().todayIso ? A().todayIso() : ''; }
  function dateBox(attr, text, label) {
    return '<div class="s2-date"><input type="text" ' + attr + ' data-s2d="1" autocomplete="off" placeholder="M/D/YYYY" aria-label="' + esc(label) + '" value="' + esc(text) + '">' +
      '<span class="s2-cal" title="Pick a Date"><span aria-hidden="true">&#128197;</span><input type="date" data-s2pick="1" aria-label="Pick ' + esc(label) + '"></span></div><div class="s2-dnote small" aria-live="polite"></div>';
  }
  function dnote(el, txt, bad) { var n = el.closest('.s2-date').nextElementSibling; if (n) { n.textContent = txt || ''; n.className = 's2-dnote small' + (bad ? ' s2-flag' : ''); } }
  // Called when the person leaves the box: the full date is written in the box. A year that was not typed is pointed out.
  function settleDate(el) {
    var p = parseDate(el.value, today());
    if (p.blank) { dnote(el, ''); return p; }
    if (p.bad) { dnote(el, 'Not a date. Try 1/12/2027.', true); return p; }
    if (el.value !== us(p.iso)) el.value = us(p.iso);
    if (p.guessed) { el.setAttribute('data-guess', String(Date.now())); dnote(el, 'Read as ' + fmt(p.iso) + '.'); } else if (!el.getAttribute('data-guess')) dnote(el, '');
    return p;
  }
  // Before any save: every date box holds a real, full date. If a year was filled in by this very press of the button, the save waits so the date is seen first.
  function datesReady() {
    var ok = true, first = null, seen = true;
    Array.prototype.forEach.call(ov.querySelectorAll('[data-s2d]'), function (el) {
      var p = settleDate(el), g = Number(el.getAttribute('data-guess') || 0);
      if (p.bad) { ok = false; first = first || el; } else if (g && Date.now() - g < 1500) { seen = false; first = first || el; }
    });
    if (!ok) { say('Nothing was saved. One date is not a date: ' + first.value); first.focus(); return false; }
    if (!seen) { Array.prototype.forEach.call(ov.querySelectorAll('[data-s2d]'), function (el) { el.removeAttribute('data-guess'); }); say('Nothing is saved yet. The date was read as ' + first.value + '. If that is right, press the button again.'); return false; }
    return true;
  }
  function dateVal(el) { var p = el ? parseDate(el.value, today()) : {}; return p.iso || ''; }

  function input(t, f, can) {
    var v = t[f]; if (PAIR[f] && !can) v = namesOf(v)[0] || '';
    if (!can) return '<div class="s2-ro">' + (esc(show(v, f)) || '<span class="muted">blank</span>') + '</div>';
    if (PAIR[f]) return pick('data-f="' + f + '"', namesOf(v)[0] || '', f === 'trainers' ? 'Unassigned' : 'Not set');
    if (f === 'state') return stateBox('data-f="state"', v || '');
    if (f === 'delivery') { var ds = ['Remote', 'Onsite', 'Hybrid']; if (v && ds.indexOf(v) < 0) ds.unshift(v); return '<select data-f="delivery"><option value=""></option>' + ds.map(function (d) { return '<option' + (d === v ? ' selected' : '') + '>' + esc(d) + '</option>'; }).join('') + '</select>'; }
    if (f === 'data_conversion' || f === 'data_received') { var yn = f === 'data_conversion' ? ['Yes', 'No', 'Partial'] : ['Yes', 'No']; return '<select data-f="' + f + '"><option value="">Not set</option>' + yn.map(function (x) { return '<option' + (x === v ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>'; }
    if (f === 'closed_by_agency') return '<label class="s2-check"><input type="checkbox" data-f="' + f + '"' + (v ? ' checked' : '') + '> Yes</label>';
    if (DATES.indexOf(f) >= 0) return dateBox('data-f="' + f + '"', us(v), LABEL[f]);
    return '<input type="text" data-f="' + f + '" value="' + esc(v == null ? '' : v) + '">';
  }
  function editForm(t) {
    var l = level(t), can = fieldsFor(l, t);
    var rows = orderFor(t).map(function (f) {
      var note = '';
      if (needsApproval(t, f) && can.indexOf(f) >= 0) note = actor().approver ? 'Your own change counts as approved.' : 'A change here shows as Pending Approval until Ronn approves it.';
      var pf = pend(t, f); if (pf) note = 'Pending Approval, entered by ' + pf.by + '. Last approved: ' + (pf.approved ? fmt(pf.approved) : 'none') + '.';
      var mail = function (n) { var p = PEOPLE.filter(function (x) { return x.name === n; })[0]; return 'Sign-in email: ' + (p && p.email ? p.email : 'none') + ' (shown to App Data Admins only)'; }, two = namesOf(t[f]);
      if (PAIR[f] && l === 'admin') note = mail(two[0]);
      if (f === 'portal_project') note = 'Digits only. Products with the same number are shown as sharing that portal project.';
      if (f === 'kickoff_date') note = 'The start date is worked out from the first of these four dates.';
      var canF = can.indexOf(f) >= 0, needs = canF && needsApproval(t, f) && !actor().approver;
      return '<div class="s2-row' + (canF ? ' s2-can' : ' s2-cannot') + '"><label>' + LABEL[f] + (needs ? ' <span class="s2-waits">Needs Approval</span>' : '') + '</label><div>' + input(t, f, canF) + (note ? '<div class="muted small">' + esc(note) + '</div>' : '') + '</div></div>' + (!PAIR[f] ? '' :
        '<div class="s2-row' + (canF ? ' s2-can' : ' s2-cannot') + '"><label>' + PAIR[f] + '</label><div>' + (canF ? pick('data-f2="' + f + '"', two.slice(1).join(', '), 'None') : '<div class="s2-ro">' + (esc(two.slice(1).join(', ')) || '<span class="muted">none</span>') + '</div>') +
        (l === 'admin' && two[1] ? '<div class="muted small">' + esc(mail(two[1])) + '</div>' : '') + '</div></div>');
    }).join('');
    var stt = '<div class="s2-status"><strong>Status:</strong> ' + statusHtml(t) + '<div class="s2-actions">';
    if (l === 'trainer') stt += '<span class="muted small">Only the PM or an App Data Admin can set On Hold or Cancelled. A Completion Date you enter changes the status once Ronn approves it.</span>';
    else if (t.sset) stt += btn('clear', t.training_id, 'Clear ' + t.sset.status); else stt += btn('hold', t.training_id, 'Set On Hold') + btn('cancel', t.training_id, 'Set Cancelled');
    stt += '</div><div class="muted small">Complete and Closed are never set by hand. They come from the Completion Date and Closed by Agency.</div></div>';
    open(head('Edit ' + t.agency + ' (' + t.state + ') - ' + kindTitle(t)) +
      '<p class="muted small">You are editing as ' + esc(me()) + ' (' + (LEVEL_NAME[l] || '') + (st.me.approver ? ', approver' : '') + ').</p>' +
      '<p class="small"><span class="s2-key">Highlighted</span> fields are the ones ' + esc(actor().name) + ' can change. The rest are shown only.' + (actor().approver ? '' : ' A field marked Needs Approval waits for Ronn.' + (once(t) ? ' Every other date is saved at once.' : '')) + '</p>' +
      '<div class="s2-form" data-id="' + esc(t.training_id) + '">' + rows + '</div>' + stt +
      '<div class="s2-row"><label>Notes</label><div class="s2-ro">' + (esc(t.notes) || '<span class="muted">blank</span>') + '<div class="muted small">Notes are not edited here. Add a project note on the card instead.</div></div></div>' +
      '<p class="msg" id="s2Msg"></p>' +
      '<div class="sheet-foot s2-actions">' + btn('save', t.training_id, 'Save', 'primary') + '<button type="button" class="ghost small" data-s2="close">Cancel</button></div>');
  }
  function save(t) {
    if (!datesReady()) return;
    var can = fieldsFor(level(t), t), ch = {}, n = 0, bad = '';
    ov.querySelectorAll('.s2-form [data-f]').forEach(function (el) {
      var f = el.dataset.f; if (can.indexOf(f) < 0) return;
      var nv = el.type === 'checkbox' ? (el.checked ? 'true' : 'false') : el.hasAttribute('data-s2d') ? dateVal(el) : (el.value || '').trim(), ov0 = t[f];
      if (f === 'state') { nv = stateVal(el); if (nv === '*') { bad = bad || STATE_BAD; return; } }
      if (PAIR[f]) { var e2 = ov.querySelector('[data-f2="' + f + '"]'), pr = pair(LABEL[f], nv, e2 ? e2.value : ''); if (pr.bad) { bad = bad || pr.bad; return; } nv = pr.v; ov0 = namesOf(ov0).join(', '); }
      if (f === 'portal_project' && nv !== String(ov0 == null ? '' : ov0)) bad = bad || portalBad(nv);
      var was = f === 'closed_by_agency' ? (ov0 ? 'true' : 'false') : (ov0 == null ? '' : String(ov0));
      if (was === nv) return;
      ch[f] = nv; n++;
    });
    if (bad) return say(bad);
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
      '<div class="s2-row"><label>Date</label><div>' + dateBox('id="s2aDate"', us(today()), 'Date') + '</div></div>' +
      '<div class="s2-row"><label>Method</label><div><select id="s2aMethod"><option>Email</option><option>Phone</option><option>Voicemail</option><option>In Person</option></select></div></div>' +
      '<div class="s2-row"><label>Who</label><div><select id="s2aWho">' + (function () { var me0 = actor().name, names = PEOPLE.map(function (p) { return p.name; }).filter(function (n) { return n !== me0; }); names.unshift(me0);
        return names.map(function (n, i) { return '<option' + (i === 0 ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join(''); })() + '</select><div class="muted small">Who made the attempt. It starts on you.</div></div></div>' +
      '<div class="s2-row"><label>Outcome</label><div><input type="text" id="s2aOut" maxlength="200" placeholder="What happened"></div></div></div>' +
      '<p class="muted small">An attempt cannot be edited or removed once added.</p><p class="msg" id="s2Msg"></p>' +
      '<div class="sheet-foot s2-actions">' + btn('attempt-save', t.training_id, 'Add Attempt', 'primary') + '<button type="button" class="ghost small" data-s2="close">Cancel</button></div>');
  }
  // History in plain words (Ronn 12/27, 8A): no database wording on screen.
  function histVal(v) { v = v == null ? '' : String(v); if (!v) return 'blank'; return /^\d{4}-\d{2}-\d{2}$/.test(v) ? fmt(v) : v; }
  // The new value first, then what it was (Ronn 12/31/2026): an arrow between two dates read like a date range.
  function changed(o, n) { return n + (o === 'blank' ? ' (was blank)' : ' (changed from ' + o + ')'); }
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
    if (kind === 'approved') return b(L + ' Approved:') + ' ' + changed(o, n);
    if (kind === 'not approved seen') return b(L + ' Not Approved: Seen') + ' The person who entered it tapped Got It.';
    if (kind === 'withdrawn') return b(L + ' Change Withdrawn') + ' ' + o + ' was entered; it stays ' + n + '.';
    if (kind === 'note added') return b('Note Added') + ' ' + n + (ev ? ' <span class="muted">' + ev + '</span>' : '');
    if (kind === 'conflict settled') return b(L + ' Conflict Settled') + ' The record now says ' + n + '.' + (ev ? ' <span class="muted">' + ev + '</span>' : '');
    if (kind === 'flipped') return b('Moved Into the App') + (ev ? ' <span class="muted">' + ev + '</span>' : '');
    if (kind) return b(L + ' (' + esc(kind) + '):') + ' ' + changed(o, n) + (ev ? ' <span class="muted">' + ev + '</span>' : '');
    return b(L + ':') + ' ' + (x.old_value || x.new_value ? changed(o, n) : '') + (ev ? ' <span class="muted">' + (ev === 'Pending Approval' ? 'Waiting for approval' : ev) + '</span>' : '');
  }
  function attemptList(at) {
    return at.length ? at.slice().reverse().map(function (a) {
      return '<div class="s2-hist">' + esc(fmt(a.attempt_date)) + ' ' + esc(a.method || '') + ': ' + esc(a.outcome || '') + '<div class="muted small">' + esc(a.who || a.added_by_name || '') + ', added ' + esc(fmtTs(a.added_at)) + '</div></div>'; }).join('') : '<p class="muted">None.</p>';
  }
  function attemptsView(t) {
    open(head('Contact Attempts - ' + t.agency) + '<p class="msg ok" id="s2Msg">Loading\u2026</p><div id="s2Att"></div>');
    call('attempts', { training_id: t.training_id }).then(function (at) { var box = document.getElementById('s2Att'); if (!box) return; say('', true); box.innerHTML = attemptList(at || []); }).catch(function (e) { say(String(e.message || e)); });
  }
  function histView(t) {
    open(head('History - ' + t.agency + ' ' + t.training_id) + '<p class="muted small">Every change to this record, newest first. App Data Admins only.</p><p class="msg ok" id="s2Msg">Loading\u2026</p><div id="s2Hist"></div>');
    Promise.all([call('history', { training_id: t.training_id }), call('attempts', { training_id: t.training_id })]).then(function (res) {
      var h = res[0] || [], at = res[1] || [], box = document.getElementById('s2Hist'); if (!box) return;
      say('', true);
      box.innerHTML = h.slice().reverse().map(function (x) {
        return '<div class="s2-hist">' + histLine(x) + '<div class="muted small">' + esc(x.by_name || x.by_email) + ', ' + esc(fmtTs(x.at)) + (x.via === 'script' ? ', by the sync' : x.via === 'app' ? ', in the app' : x.via ? ', ' + esc(x.via) : '') + '</div></div>'; }).join('') +
        '<p><strong>Contact attempts (' + at.length + ')</strong></p>' + attemptList(at);
    }).catch(function (e) { say(String(e.message || e)); });
  }
  function approvals(note) {
    var items = st.waitRows || [], canDecide = actor().approver;
    open(head('Approvals (' + items.length + ')') +
      (canDecide ? '' : '<p class="muted small">You can see what is waiting. Only Ronn can approve or reject.</p>') +
      (items.length ? '' : '<p class="muted">Nothing is waiting.</p>') + '<p class="msg' + (note ? ' ok' : '') + '" id="s2Msg">' + esc(note || '') + '</p>' +
      items.map(function (p) {
        var t = find(p.training_id) || { agency: p.training_id, state: '', category: '', product: '' };
        var title = '<div class="s2-ap-t"><strong>' + esc(t.agency) + ' (' + esc(t.state) + ')</strong> ' + esc(kindTitle(t)) + ' <span class="muted small">' + esc(p.training_id) + '</span></div>';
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
  function createForm(match, again) {
    var v = function (id) { var e = document.getElementById(id); return e ? e.value : ''; };
    var pmStart = PEOPLE.some(function (p) { return p.name === 'Ronn Brigman'; }) ? 'Ronn Brigman' : (PEOPLE.some(function (p) { return p.name === me(); }) ? me() : '');
    var kinds = kindsHere(), kd = kinds.indexOf(v('s2cK')) >= 0 ? v('s2cK') : 'Free', K = KINDS[kd];
    var keep = { a: v('s2cA'), s: stateVal(document.getElementById('s2cS')).replace('*', ''), p: v('s2cP') || 'RMS', t: v('s2cT'), t2: v('s2cT2'), pm2: v('s2cPM2'), pn: v('s2cPN'), d: v('s2cD'), pm: document.getElementById('s2cPM') ? v('s2cPM') : pmStart };
    open(head('Add Training') + '<p class="muted small">A new ' + (kinds.length > 1 ? '' : 'Free ') + 'training. App Data Admins only.</p><div class="s2-form">' +
      (kinds.length > 1 ? '<div class="s2-row"><label>Kind</label><div><select id="s2cK">' + kinds.map(function (k) { return '<option value="' + esc(k) + '"' + (k === kd ? ' selected' : '') + '>' + esc(KINDS[k].name) + '</option>'; }).join('') + '</select></div></div>' : '') +
      '<div class="s2-row"><label>Agency</label><div><input type="text" id="s2cA" value="' + esc(keep.a) + '"></div></div>' +
      '<div class="s2-row"><label>State</label><div>' + stateBox('id="s2cS"', keep.s) + '</div></div>' +
      (K.once ? '' : '<div class="s2-row"><label>Product</label><div><select id="s2cP">' + ['RMS', 'JMS', 'Classic QMS', 'CAD'].map(function (p) { return '<option' + (p === keep.p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></div></div>') +
      [['Trainer', 's2cT', keep.t, 'Unassigned'], ['2nd Trainer', 's2cT2', keep.t2, 'None'], ['PM', 's2cPM', keep.pm, 'Not set'], ['2nd PM', 's2cPM2', keep.pm2, 'None']].map(function (x) { return '<div class="s2-row"><label>' + x[0] + '</label><div>' + pick('id="' + x[1] + '"', x[2], x[3]) + '</div></div>'; }).join('') +
      '<div class="s2-row"><label>Portal Number</label><div><input type="text" inputmode="numeric" id="s2cPN" maxlength="8" value="' + esc(keep.pn) + '"><div class="muted small">Digits only. Leave it blank if there is no portal project.</div></div></div>' +
      (K.once ? ['date_signed'].concat(EVENTS).map(function (f) { return '<div class="s2-row"><label>' + LABEL[f] + '</label><div>' + dateBox('id="s2c_' + f + '"', v('s2c_' + f), LABEL[f]) + (f === 'kickoff_date' ? '<div class="muted small">These four dates are saved at once. The start date is worked out from the first one.</div>' : '') + '</div></div>'; }).join('') + '</div>' :
      '<div class="s2-row"><label>Start Date</label><div>' + dateBox('id="s2cD"', keep.d, 'Start Date') + '<div class="muted small">' + (st.me.approver ? 'Your own date counts as approved.' : 'Shows as Pending Approval until Ronn approves it.') + '</div></div></div></div>') +
      (match ? '<div class="s2-box s2-no"><strong>An open record already exists for this agency, state, product and kind:</strong><br>' + esc(match.agency) + ' (' + esc(match.state) + ') ' + esc(kindTitle(match)) + ', ' + esc(match.training_id) + ', status ' + esc(match.status) + '.<br>Create a second one only if it really is a separate training.</div>' : '') +
      '<p class="msg" id="s2Msg"></p><div class="sheet-foot s2-actions">' + btn(match ? 'create-any' : 'create', '', match ? 'Create Anyway' : 'Add Training', 'primary') + '<button type="button" class="ghost small" data-s2="close">Cancel</button></div>', !!match || again);
  }
  function create(force) {
    if (!datesReady()) return;
    var g = function (id) { var e = document.getElementById(id); return e ? (e.value || '').trim() : ''; }, kd = g('s2cK') || 'Free', K = KINDS[kd], a = g('s2cA'), s = stateVal(document.getElementById('s2cS')), p = K.product || g('s2cP'), d = K.once ? '' : dateVal(document.getElementById('s2cD')), tr = g('s2cT'), pm = g('s2cPM');
    if (s === '*') return say(STATE_BAD);
    if (!a || !s || !p) { say('A new training needs an Agency, a State and a Product.'); return; }
    var pt = pair('Trainer', tr, g('s2cT2')), pp = pair('PM', pm, g('s2cPM2')), pn = g('s2cPN'), no = pt.bad || pp.bad || portalBad(pn); if (no) return say(no); tr = pt.v; pm = pp.v;
    var m = recs.filter(function (t) { return t.category === kd && [t.agency, t.agency_std].some(function (x) { return String(x || '').trim().toLowerCase() === a.toLowerCase(); }) && t.state === s && t.product === p && !finished(t); })[0];
    if (m && !force) { ov.setAttribute('data-dirty', '1'); return createForm(m); }
    var f = { agency: a, state: s, product: p }; if (kd !== 'Free') f.kind = kd; if (K.once) ['date_signed'].concat(EVENTS).forEach(function (x) { var y = dateVal(document.getElementById('s2c_' + x)); if (y) f[x] = y; }); if (tr) f.trainers = tr; if (pm) f.pm = pm; if (pn) f.portal_project = pn; if (d) f.start_date = d;
    send('create', { fields: f }, function (id) { var t = find(id); return 'Added ' + id + (t && t.pending.start_date ? '. Its Start Date waits for Ronn\u2019s approval.' : '.'); });
  }
  var toastT;
  function toast(txt) { var el = document.getElementById('s2Toast'); el.textContent = txt; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { el.hidden = true; }, 6000); }

  // ---- the bar (App Data Admins; a trainer or PM with a training they can edit) and the Menu item ----
  function bar() {
    var el = document.getElementById('s2Bar'); if (!el) return;
    var n = waiting(), mi = document.getElementById('s2Menu');
    if (viewAs() && ov && !ov.hidden) close();   // Impersonate turned on with a form open: the form is closed, nothing is saved
    if (!st.ok || viewAs()) {
      el.hidden = !(st.msg && !viewAs()); if (mi) mi.hidden = true;
      if (!el.hidden) el.innerHTML = '<span><strong>Trainings kept in the app:</strong> ' + esc(st.msg) + '</span>' + btn('reload', '', 'Reload');
      return;
    }
    var a = actor(), mine = recs.filter(function (t) { return level(t); }).length;
    if (!a.admin) {
      if (mi) mi.hidden = true;
      var ed = recs.filter(function (t) { return level(t); }), nucs = ed.some(once), fp = ed.some(function (t) { return !once(t); });
      el.hidden = !mine; if (mine) el.innerHTML = '<span><strong>You can edit your own ' + (nucs ? '' : 'Free ') + 'trainings.</strong> Open one and tap Edit. ' +
        (!nucs ? 'Dates wait' : fp ? 'Nucleus dates are saved at once. Free and Paid dates, and every Completion Date, wait' : 'Dates are saved at once. A Completion Date waits') + ' for Ronn\u2019s approval.</span>' + btn('reload', '', 'Reload');
      return;
    }
    el.hidden = false;
    el.innerHTML = (kindsHere().length > 1 ? '<span><strong>Free, Paid, Nucleus QMS, STING and Animal Services trainings are kept in the app.</strong> Open one to edit it.' : '<span><strong>Free trainings are kept in the app.</strong> Open a Free training to edit it.') + (st.setting === 'approver' ? ' Editing is limited to Ronn for now.' : '') + '</span>' +
      (a.admin ? btn('approvals', '', 'Approvals (' + n + ')', n ? 'primary' : 'ghost') : '') + (a.admin && mayEdit() ? btn('create-open', '', 'Add Training') : '') + btn('reload', '', 'Reload');
    if (mi) { mi.hidden = !a.admin; mi.textContent = 'Approvals (' + n + ')'; }
  }
  function act(a, id) {
    var t = find(id), p, r;
    if (a === 'close') return dirty() ? askClose() : close();
    if (a === 'close-go') return close();
    if (a === 'stay') { var q = document.getElementById('s2Ask'); if (q && q.parentNode) q.parentNode.removeChild(q); return; }
    if (a === 'reload') { if (!st.loading) load().then(function () { toast(st.ok ? 'Trainings read again.' : (st.msg || 'Nothing to show.')); }); return; }
    if (!st.ok || viewAs()) return;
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
    if ((a === 'hold' || a === 'cancel' || a === 'clear') && dirty() && ov.querySelector('.s2-form[data-id]')) { say('Save your changes, or cancel them, before changing the status.'); return; }
    if (a === 'hist') return histView(t);
    if (a === 'attempts') return attemptsView(t);
    if (a === 'attempt') return attemptForm(t);
    if (a === 'attempt-save') {
      if (!datesReady()) return;
      var d = dateVal(document.getElementById('s2aDate')), o = document.getElementById('s2aOut').value.trim();
      if (!d || !o) { say('Enter the date and what happened.'); return; }
      return send('attempt_add', { training_id: t.training_id, date: d, method: document.getElementById('s2aMethod').value, who: document.getElementById('s2aWho').value || actor().name, outcome: o }, 'Attempt added.');
    }
    if (a === 'hold') return reasonForm('Set On Hold', 'hold-go', t.training_id, 'On Hold keeps this training on the ' + (once(t) ? 'Trainings' : 'Free and Paid Trainings') + ' page. Say why.');
    if (a === 'cancel') return reasonForm('Set Cancelled', 'cancel-go', t.training_id, 'Cancelled moves this training to the Completed page. Say why.');
    if (a === 'hold-go' || a === 'cancel-go') { r = reason(); if (!r) return; var sname = a === 'hold-go' ? 'On Hold' : 'Cancelled'; return send('status_set', { training_id: t.training_id, status: sname, reason: r }, 'Status set to ' + sname + '.'); }
    if (a === 'clear') return send('status_clear', { training_id: t.training_id }, 'Cleared. The worked-out status is back.');
  }
  function init() {
    var css = document.createElement('style');
    css.textContent = '.nuc-only #s2Bar,.nuc-only #s2ImpStrip{display:none !important}#s2Bar[hidden]{display:none !important}#s2Bar{background:#fff7ed;border-bottom:1px solid #fdba74;color:#7c2d12;padding:6px 10px;font-size:13px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}' +
      ':root[data-theme="dark"] #s2Bar{background:#3a2a06;border-color:#92400e;color:#fde68a}#s2Bar select{max-width:100%;font-size:13px;padding:4px}' +
      '.s2-chip{font-weight:700}.s2-pend{background:#fef3c7;color:#92400e;border:1px solid #f59e0b}.s2-rej{background:#fee2e2;color:#991b1b;border:1px solid #ef4444}.s2-lock{background:var(--chip);color:var(--muted);border:1px dashed var(--line)}' +
      '#s2Bar.s2-imp-on{background:#fee2e2;border-bottom:3px solid #dc2626;color:#7f1d1d}:root[data-theme="dark"] #s2Bar.s2-imp-on{background:#450a0a;border-color:#f87171;color:#fecaca}.s2-imp-name{display:block;font-size:14px}.s2-imp{display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap}' +
      '.s2-flag{display:inline-block;color:#991b1b;font-weight:700}.s2-box{border:1px solid #f59e0b;border-radius:8px;padding:6px 8px;margin:4px 0;display:block}.s2-box.s2-no{border-color:#ef4444}' +
      '.s2-st2{margin-top:6px}.s2-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px}.s2-btn{white-space:nowrap}.s2-sheet{max-width:760px}' +
      '.s2-row{display:grid;grid-template-columns:minmax(110px,32%) 1fr;gap:8px;padding:7px 0;border-top:1px solid var(--line);align-items:start}.s2-row label{font-weight:600;font-size:14px;padding-top:6px}' +
      '.s2-row.s2-can{background:#fef9c3;border-left:4px solid #ca8a04;padding-left:8px;padding-right:6px}:root[data-theme="dark"] .s2-row.s2-can{background:#3f3a12;border-left-color:#facc15}.s2-row.s2-cannot label{font-weight:400;color:var(--muted,#64748b)}.s2-waits{display:inline-block;font-size:11px;font-weight:700;background:#c2410c;color:#fff;border-radius:999px;padding:1px 7px;margin-left:4px;white-space:nowrap}.s2-key{display:inline-block;background:#fef9c3;border-left:4px solid #ca8a04;padding:1px 8px;font-weight:600;color:#111}' +
      '.s2-row input[type=text],.s2-row input[type=date],.s2-row select{width:100%;box-sizing:border-box;font-size:16px;padding:6px}.s2-ro{padding-top:6px;overflow-wrap:anywhere}.s2-check{display:inline-flex;gap:6px;align-items:center;padding-top:6px}' +
      '.s2-row>div{min-width:0;overflow-wrap:anywhere}.s2-date{display:flex;gap:6px;align-items:stretch}.s2-row .s2-date input[type=text]{flex:1;min-width:0}.s2-cal{position:relative;display:inline-flex;align-items:center;justify-content:center;width:40px;min-height:36px;border:1px solid var(--line);border-radius:8px;background:var(--chip);flex:none}.s2-cal:focus-within{outline:2px solid #2563eb}.s2-row .s2-cal input[type=date]{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;padding:0;border:0}.s2-dnote{display:block;height:1.6em;line-height:1.6em;white-space:nowrap;overflow:hidden}' +
      '.s2-status{border:1px solid var(--line);border-radius:8px;padding:10px;margin:10px 0}.s2-hist{border-top:1px solid var(--line);padding:7px 0;overflow-wrap:anywhere}' +
      '.s2-ap{border:1px solid var(--line);border-radius:10px;padding:10px;margin:10px 0}.s2-ap-t{margin-bottom:6px;overflow-wrap:anywhere}.s2-two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:8px 0}' +
      '#s2ImpStrip{position:fixed;left:0;right:0;bottom:0;z-index:60;background:#b91c1c;color:#fff;padding:8px 12px;font-size:14px;display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}#s2ImpStrip[hidden]{display:none}body.s2-imp-pad{padding-bottom:120px}body.s2-imp-pad #s2Toast{bottom:128px}' +
      '#s2Toast{position:fixed;left:50%;transform:translateX(-50%);bottom:18px;z-index:90;background:#111827;color:#fff;padding:10px 14px;border-radius:10px;max-width:92vw;font-size:14px}';
    document.head.appendChild(css);
    // date boxes: leaving the box writes the full date; the calendar button fills the box
    document.addEventListener('change', function (e) {
      var el = e.target; if (!el || !el.hasAttribute) return;
      if (el.hasAttribute('data-s2pick')) { var box = el.closest('.s2-date').querySelector('[data-s2d]'); if (el.value) { box.value = us(el.value); box.removeAttribute('data-guess'); dnote(box, ''); } }
      else if (el.hasAttribute('data-s2st')) { var so = el.parentNode.querySelector('.s2-st2'); so.hidden = el.value !== '*'; if (so.hidden) so.querySelector('select').value = ''; }
      else if (el.id === 's2cK') createForm(null, true);   // another kind: the same form with that kind's fields; what was typed stays
      else if (el.hasAttribute('data-s2d')) { el.removeAttribute('data-guess'); settleDate(el); }
    });
    document.addEventListener('click', function (e) {
      var el = e.target; if (!el || !el.hasAttribute || !el.hasAttribute('data-s2pick')) return;
      el.value = dateVal(el.closest('.s2-date').querySelector('[data-s2d]')); try { if (el.showPicker) el.showPicker(); } catch (x) { /* the browser opens its own calendar */ }
    });
    var b = document.createElement('div'); b.id = 's2Bar'; b.hidden = true; var first = document.body.firstElementChild; document.body.insertBefore(b, first ? first.nextSibling : null);
    ov = document.createElement('div'); ov.id = 's2Overlay'; ov.className = 'overlay'; ov.hidden = true; document.body.appendChild(ov);
    var ts = document.createElement('div'); ts.id = 's2Toast'; ts.hidden = true; document.body.appendChild(ts);
    var hb = document.getElementById('helpBtn');
    if (hb) { var mi = document.createElement('button'); mi.type = 'button'; mi.id = 's2Menu'; mi.className = 'menu-item'; mi.dataset.s2 = 'approvals'; mi.hidden = true; hb.parentNode.insertBefore(mi, hb); }
    document.addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('[data-s2]') : null; if (!el) return;
      e.preventDefault(); e.stopPropagation();
      if (el.id === 's2Menu') { var mp = document.getElementById('menuPanel'); if (mp) mp.hidden = true; }
      act(el.dataset.s2, el.dataset.id);
    }, true);
    bar();
  }
  // The app calls S2.start() each time its own data is loaded (signed in), and S2.refreshBar() when Impersonate (formerly View As) turns on or off.
  function refresh() { swap(); if (A().render) A().render(); bar(); if (!viewAs() && st.wasOk && !st.ok && !st.loading) load(); }
  window.S2dates = { parse: parseDate };   // for the tests
  window.S2 = { toast: toast, mark: mark, records: function () { return recs; }, dateHtml: dateHtml, statusHtml: statusHtml, extras: extras, summaryChips: summaryChips, waiting: waiting, start: function () { return load(); }, refreshBar: refresh };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
