/* Anil EduTech — Admin "Bulk Sender" (bulk email + WhatsApp queue)
   Loaded by admin-content.html. Uses existing globals: sbSubGet, emailjs (Emitlo shim), toast, _adminEmail,
   _buildBroadcastEmailHTML (optional). Nothing in the main index is modified. */
(function () {
  if (window._aeBulk) return;

  var WA_OPTOUT = '\n\n(ఈ messages వద్దనుకుంటే STOP అని reply చేయండి)';
  var TPL = {
    survey: {
      subject: 'మీ అభిప్రాయం చెప్పండి – 2 నిమిషాల Survey 🙏',
      body: 'నమస్కారం {name} గారు! 🙏\nAnil EduTech ని మరింత మెరుగ్గా చేయడానికి మీ సలహా కావాలి. 2 నిమిషాల్లో ఈ చిన్న survey fill చేయండి:\n{link}\nమీ feedback మాకు చాలా ముఖ్యం. ధన్యవాదాలు! 💙',
      btn: 'Survey Fill చేయండి'
    },
    premium: {
      subject: 'Anil EduTech Premium — అన్ని Mock Tests Unlock చేయండి 👑',
      body: 'నమస్కారం {name} గారు! 👑\nAnil EduTech Premium తో అన్ని Premium Mock Tests ను unlock చేయండి.\n💎 Trial ₹1 · Monthly ₹99 · Yearly ₹499\nఇక్కడ చూడండి: {link}',
      btn: 'Premium చూడండి'
    },
    exams: {
      subject: 'కొత్త Mock Tests వచ్చాయి! 🚀',
      body: 'నమస్కారం {name} గారు! 🚀\nకొత్త Mock Tests add అయ్యాయి. ఇప్పుడే practice చేయండి:\n{link}\nAll the best! 💪',
      btn: 'Exams చూడండి'
    }
  };

  var S = {
    rows: [], loaded: false, loading: false, seg: 'all',
    form: { campaign: '', subject: '', body: '', link: 'https://aniledutech.in', btn: '', optout: true, max: 100 },
    st: fresh(), hist: [], log: [], running: false, stop: false, prev: false, pct: 0, plabel: ''
  };

  function fresh() { return { email: { sent: {}, failed: {} }, wa: { done: {}, skipped: {} } }; }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function say(m, t) { try { toast(m, t || 'info'); } catch (e) { alert(m); } }
  function first(n) { return String(n || '').trim().split(/\s+/)[0] || 'Friend'; }
  function camp() { return (S.form.campaign || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function key() { return 'ae_bulk_' + (camp() || 'default'); }
  function loadSt() { try { var j = JSON.parse(localStorage.getItem(key()) || 'null'); S.st = (j && j.email && j.wa) ? j : fresh(); } catch (e) { S.st = fresh(); } S.hist = []; }
  function saveSt() { try { localStorage.setItem(key(), JSON.stringify(S.st)); } catch (e) { } }

  function normPhone(m) {
    var d = String(m || '').replace(/\D/g, '');
    if (d.length === 10 && /^[6-9]/.test(d)) return '91' + d;
    if (d.length === 11 && d[0] === '0' && /^[6-9]/.test(d[1])) return '91' + d.slice(1);
    if (d.length === 12 && d.slice(0, 2) === '91' && /^[6-9]/.test(d[2])) return d;
    return '';
  }

  function fill(t, r) {
    return String(t || '').replace(/\{name\}/gi, first(r.name)).replace(/\{link\}/gi, S.form.link || 'https://aniledutech.in');
  }

  /* ---------- data ---------- */
  async function loadRows() {
    S.loading = true; render();
    var raw = [];
    try {
      if (typeof sbSubGet === 'function') raw = (await sbSubGet('approved')) || [];
      else {
        var r = await fetch(SB_URL + '/rest/v1/ae_subscribers?status=eq.approved&limit=5000', { headers: SB_HEADERS });
        raw = r.ok ? await r.json() : [];
      }
    } catch (e) { raw = []; }
    var now = Date.now(), seen = {}, rows = [];
    (Array.isArray(raw) ? raw : []).forEach(function (t) {
      if (!t || !t.gmail) return;
      var k = String(t.gmail).toLowerCase(); if (seen[k]) return; seen[k] = 1;
      var exp = t.trial_expiry ? new Date(t.trial_expiry).getTime() : 0;
      var expired = !!exp && !isNaN(exp) && exp < now;
      rows.push({ gmail: t.gmail, name: (t.name || '').trim() || 'Friend', phone: normPhone(t.mobile), active: !!t.is_premium && !expired, expired: expired });
    });
    S.rows = rows; S.loaded = true; S.loading = false; render();
  }

  function filtered() {
    return S.rows.filter(function (r) {
      if (S.seg === 'premium') return r.active;
      if (S.seg === 'free') return !r.active;
      if (S.seg === 'expired') return r.expired;
      return true;
    });
  }
  function pendingEmail() { return filtered().filter(function (r) { return !S.st.email.sent[r.gmail.toLowerCase()]; }); }
  function waPending() {
    var seen = {};
    return filtered().filter(function (r) {
      if (!r.phone || seen[r.phone]) return false; seen[r.phone] = 1;
      return !S.st.wa.done[r.phone] && !S.st.wa.skipped[r.phone];
    });
  }
  function count(o) { return Object.keys(o).length; }

  /* ---------- email ---------- */
  function linkify(h) { return h.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>'); }
  function emailHtml(r) {
    var name = esc(first(r.name)), head = esc(fill(S.form.subject, r)), body = linkify(esc(fill(S.form.body, r)));
    var btn = (S.form.btn || '').trim(), url = S.form.link || 'https://aniledutech.in';
    if (typeof _buildBroadcastEmailHTML === 'function') return _buildBroadcastEmailHTML(name, head, body, esc(btn), url);
    return '<div style="font-family:sans-serif;max-width:560px;margin:auto;padding:20px"><h2>' + head + '</h2><p>నమస్కారం ' + name + ' గారు!</p>' +
      body.split('\n').map(function (l) { return '<p>' + l + '</p>'; }).join('') +
      (btn ? '<p><a href="' + esc(url) + '" style="background:#1a73e8;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">' + esc(btn) + '</a></p>' : '') + '</div>';
  }
  function sendMail(to, subject, html) {
    if (typeof emailjs === 'undefined') return Promise.reject(new Error('Email service ledu'));
    return emailjs.send('', '', { to_email: to, to_name: '', subject: subject, html_body: html, message: '' });
  }
  function needMsg() {
    if (!(S.form.body || '').trim()) { say('Message rayandi!', 'warn'); return false; }
    return true;
  }
  function needEmail() {
    if (!(S.form.subject || '').trim()) { say('Email Subject rayandi!', 'warn'); return false; }
    return needMsg();
  }
  function needCamp() {
    if (!camp()) { say('Campaign peru ivvandi (eg: survey-dec). Dani valla evariki pampamo gurtuntundi.', 'warn'); return false; }
    return true;
  }

  async function testEmail() {
    if (!needEmail()) return;
    var to = (typeof _adminEmail !== 'undefined' && _adminEmail) || prompt('Test email evariki pampali?');
    if (!to) return;
    var r = { name: 'Anil', gmail: to };
    try { await sendMail(to, fill(S.form.subject, r), emailHtml(r)); say('📨 Test email ' + to + ' ki velindi', 'success'); }
    catch (e) { say('❌ Test fail: ' + esc(e && e.message || e), 'error'); }
  }

  async function runEmail() {
    if (S.running) return;
    if (!needCamp() || !needEmail()) return;
    var list = pendingEmail();
    if (!list.length) { say('Pampavalasinavi emi levu (anni ayipoyayi) 🎉', 'info'); return; }
    var max = Math.max(1, parseInt(S.form.max, 10) || 100), batch = list.slice(0, max);
    if (!confirm('📨 ' + batch.length + ' mandi ki email pampala?\n(Pending total: ' + list.length + ')\n\nSubject: ' + S.form.subject)) return;
    S.running = true; S.stop = false; S.log = [];
    var ok = 0, bad = 0, streak = 0, why = '';
    render();
    for (var i = 0; i < batch.length; i++) {
      if (S.stop) { why = 'Stop chesaru'; break; }
      var r = batch[i], k = r.gmail.toLowerCase();
      try {
        await sendMail(r.gmail, fill(S.form.subject, r), emailHtml(r));
        S.st.email.sent[k] = Date.now(); delete S.st.email.failed[k]; ok++; streak = 0;
        S.log.unshift('✅ ' + r.name + ' — ' + r.gmail);
      } catch (e) {
        S.st.email.failed[k] = String(e && e.message || e).slice(0, 80); bad++; streak++;
        S.log.unshift('❌ ' + r.name + ' — ' + r.gmail + ' (' + S.st.email.failed[k] + ')');
        if (streak >= 5) { why = '5 failures varusaga vachchay — email limit/settings check cheyyandi'; break; }
      }
      saveSt();
      S.pct = Math.round((i + 1) / batch.length * 100);
      S.plabel = '📨 ' + (i + 1) + '/' + batch.length + ' — ✅ ' + ok + '  ❌ ' + bad;
      paint();
      await sleep(600);
    }
    S.running = false;
    S.plabel = (why ? '⏹ ' + why + ' · ' : '✔ Ayipoyindi · ') + '✅ ' + ok + ' sent, ❌ ' + bad + ' failed';
    render();
    say('📨 ' + ok + ' sent, ' + bad + ' failed', bad ? 'warn' : 'success');
  }

  /* ---------- whatsapp queue ---------- */
  function waMsg(r) { return fill(S.form.body, r) + (S.form.optout ? WA_OPTOUT : ''); }
  function waNext(skip) {
    if (!needCamp()) return;
    if (!skip && !needMsg()) return;
    var l = waPending(); if (!l.length) { say('Anni ayipoyayi 🎉', 'info'); return; }
    var r = l[0];
    if (skip) { S.st.wa.skipped[r.phone] = Date.now(); S.hist.push({ t: 'skipped', p: r.phone }); }
    else {
      window.open('https://wa.me/' + r.phone + '?text=' + encodeURIComponent(waMsg(r)), 'ae_wa_bulk');
      S.st.wa.done[r.phone] = Date.now(); S.hist.push({ t: 'done', p: r.phone });
    }
    saveSt(); render();
  }
  function waUndo() {
    var h = S.hist.pop(); if (!h) { say('Undo cheyadaniki emi ledu', 'info'); return; }
    delete S.st.wa[h.t][h.p]; saveSt(); render();
  }
  function waCopy() {
    var l = waPending(); if (!l.length) return;
    try { navigator.clipboard.writeText(waMsg(l[0])); say('📋 Message copy ayindi', 'success'); } catch (e) { say('Copy kaledu', 'warn'); }
  }
  function resetCamp() {
    if (!camp()) { say('Mundu campaign peru ivvandi', 'warn'); return; }
    if (!confirm('"' + camp() + '" campaign progress anta clear cheyyala? (malli andariki pampavachu)')) return;
    S.st = fresh(); S.hist = []; saveSt(); render();
  }

  /* ---------- ui ---------- */
  var IN = 'width:100%;padding:10px 14px;border:1.5px solid var(--border2);border-radius:10px;font-size:14px;background:var(--bg);color:var(--text);outline:none;font-family:inherit;box-sizing:border-box';
  var LB = 'font-size:13px;font-weight:600;color:var(--text2);display:block;margin-bottom:6px';
  function stat(n, label, color) {
    return '<div class="admin-card" style="padding:16px;text-align:center;margin-bottom:0"><div style="font-size:26px;font-weight:900;color:' + color + '">' + n + '</div><div style="font-size:12px;color:var(--text3);margin-top:4px">' + label + '</div></div>';
  }
  function pill(v, label, n) {
    return '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:13px;padding:8px 14px;border:1.5px solid ' + (S.seg === v ? '#7c3aed' : 'var(--border2)') + ';border-radius:8px;background:var(--bg);color:var(--text)">' +
      '<input type="radio" name="bk-seg" ' + (S.seg === v ? 'checked' : '') + ' onchange="_aeBulk.seg(\'' + v + '\')" style="accent-color:#7c3aed"> ' + label + ' <b>(' + n + ')</b></label>';
  }
  function paint() {
    var b = $('bk-pbar'), l = $('bk-plabel'), g = $('bk-log');
    if (b) b.style.width = S.pct + '%';
    if (l) l.textContent = S.plabel;
    if (g) g.innerHTML = S.log.slice(0, 40).map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('');
  }

  function render() {
    var root = $('bulk-root'); if (!root) return;
    if (S.loading) { root.innerHTML = '<div style="padding:40px;text-align:center;color:var(--text3)">⏳ Users load avtunnaru...</div>'; return; }
    if (!S.loaded) { root.innerHTML = '<div style="padding:40px;text-align:center;color:var(--text3)">⏳ Bulk Sender load avtundi...</div>'; return; }
    var f = S.form, all = S.rows, seg = filtered(), emP = pendingEmail(), waP = waPending();
    var nPrem = all.filter(function (r) { return r.active; }).length;
    var nExp = all.filter(function (r) { return r.expired; }).length;
    var nWa = all.filter(function (r) { return r.phone; }).length;
    var segWa = seg.filter(function (r) { return r.phone; }).length;
    var cur = waP[0], h = '';

    h += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px;margin-bottom:16px">' +
      stat(all.length, '👥 Total users', '#7c3aed') + stat(nWa, '📱 WhatsApp number unnavi', '#128C7E') +
      stat(nPrem, '💎 Active Premium', '#d97706') + stat(all.length - nPrem, '🆓 Free', 'var(--primary)') + stat(nExp, '⏰ Expire ayinavi', '#e11d48') + '</div>';

    h += '<div class="admin-card" style="border-color:rgba(124,58,237,.3)"><h3 style="color:#7c3aed">1️⃣ Evariki pampali?</h3><div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap">' + pill('all', '👥 All', all.length) + pill('premium', '💎 Premium', nPrem) + pill('free', '🆓 Free', all.length - nPrem) + pill('expired', '⏰ Premium/Trial expire ayinavi (upsell)', nExp) + '</div>' +
      '<div style="font-size:12px;color:var(--text3);margin-top:10px">Ee selection lo: <b>' + seg.length + '</b> emails, <b>' + segWa + '</b> WhatsApp numbers.</div></div></div>';

    h += '<div class="admin-card" style="border-color:rgba(26,115,232,.3)"><h3 style="color:var(--primary)">2️⃣ Message</h3><div style="display:flex;flex-direction:column;gap:14px">' +
      '<div><label style="' + LB + '">🏷 Campaign peru (prathi campaign ki kotha peru — evariki pampamo gurtuntundi)</label><input type="text" style="' + IN + '" value="' + esc(f.campaign) + '" placeholder="eg: survey-dec" oninput="_aeBulk.set(\'campaign\',this.value)" onchange="_aeBulk.camp()"></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><span style="font-size:13px;font-weight:600;color:var(--text2);align-self:center">⚡ Templates:</span>' +
      '<button class="add-btn" style="margin:0;padding:8px 14px;font-size:12px" onclick="_aeBulk.tpl(\'survey\')">📋 Survey</button>' +
      '<button class="add-btn" style="margin:0;padding:8px 14px;font-size:12px;background:linear-gradient(135deg,#f59e0b,#ea580c)" onclick="_aeBulk.tpl(\'premium\')">👑 Premium Offer</button>' +
      '<button class="add-btn" style="margin:0;padding:8px 14px;font-size:12px;background:linear-gradient(135deg,#6366f1,#8b5cf6)" onclick="_aeBulk.tpl(\'exams\')">🚀 New Exams</button></div>' +
      '<div><label style="' + LB + '">📧 Email Subject</label><input type="text" id="bk-subject" style="' + IN + '" value="' + esc(f.subject) + '" oninput="_aeBulk.set(\'subject\',this.value)"></div>' +
      '<div><label style="' + LB + '">✍ Message (Email + WhatsApp renditiki) — <code>{name}</code> = user peru, <code>{link}</code> = link</label><textarea id="bk-body" rows="6" style="' + IN + ';resize:vertical;line-height:1.6" oninput="_aeBulk.set(\'body\',this.value)">' + esc(f.body) + '</textarea></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div><label style="' + LB + '">🔗 Link (survey / premium page)</label><input type="text" id="bk-link" style="' + IN + '" value="' + esc(f.link) + '" oninput="_aeBulk.set(\'link\',this.value)"></div>' +
      '<div><label style="' + LB + '">🔘 Email Button text (optional)</label><input type="text" id="bk-btn" style="' + IN + '" value="' + esc(f.btn) + '" oninput="_aeBulk.set(\'btn\',this.value)"></div></div>' +
      '<label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text2);cursor:pointer"><input type="checkbox" ' + (f.optout ? 'checked' : '') + ' onchange="_aeBulk.set(\'optout\',this.checked)" style="accent-color:#128C7E"> WhatsApp message last lo "STOP ani reply cheyandi" line add chey</label>' +
      '</div></div>';

    /* email card */
    h += '<div class="admin-card" style="border-color:rgba(124,58,237,.3)"><h3 style="color:#7c3aed">📧 Bulk Email</h3><div>' +
      '<div style="font-size:13px;color:var(--text2);margin-bottom:12px">Pending: <b>' + emP.length + '</b> · Sent (ee campaign): <b style="color:var(--teal)">' + count(S.st.email.sent) + '</b> · Failed: <b style="color:var(--red)">' + count(S.st.email.failed) + '</b> <span style="color:var(--text3)">(failed vallu next run lo malli try avtaru)</span></div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">' +
      '<label style="font-size:13px;color:var(--text2)">Okka run ki max <input type="number" min="1" value="' + esc(f.max) + '" style="width:80px;padding:8px;border:1.5px solid var(--border2);border-radius:8px;background:var(--bg);color:var(--text)" oninput="_aeBulk.set(\'max\',this.value)"></label>' +
      '<button class="add-btn" style="margin:0;background:linear-gradient(135deg,#6366f1,#8b5cf6)" onclick="_aeBulk.prevT()">👁 Preview</button>' +
      '<button class="add-btn" style="margin:0;background:linear-gradient(135deg,var(--teal),#077042)" onclick="_aeBulk.test()">📨 Test (naaku)</button>' +
      '<button class="add-btn" style="margin:0;background:linear-gradient(135deg,#7c3aed,#6d28d9)" ' + (S.running ? 'disabled' : '') + ' onclick="_aeBulk.email()">🚀 Bulk Email Send</button>' +
      (S.running ? '<button class="del-btn" onclick="_aeBulk.halt()">⏹ Stop</button>' : '') + '</div>' +
      (S.prev ? '<iframe sandbox="" style="width:100%;height:420px;border:1.5px solid var(--border2);border-radius:12px;margin-top:12px;background:#fff" srcdoc="' + esc(emailHtml({ name: 'Anil', gmail: 'x' })) + '"></iframe>' : '') +
      '<div style="margin-top:12px;background:var(--border2);border-radius:20px;height:10px;overflow:hidden"><div id="bk-pbar" style="height:100%;width:' + S.pct + '%;background:linear-gradient(90deg,#7c3aed,#6366f1);transition:width .3s"></div></div>' +
      '<div id="bk-plabel" style="font-size:13px;color:var(--text2);margin-top:6px">' + esc(S.plabel) + '</div>' +
      '<div id="bk-log" style="font-size:12px;max-height:200px;overflow-y:auto;margin-top:8px;display:flex;flex-direction:column;gap:3px;color:var(--text2)">' + S.log.slice(0, 40).map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('') + '</div>' +
      '</div></div>';

    /* whatsapp card */
    var upcoming = waP.slice(1, 7).map(function (r) { return '<tr><td style="padding:6px 10px">' + esc(r.name) + '</td><td style="padding:6px 10px;color:var(--text3)">+' + r.phone + '</td></tr>'; }).join('');
    h += '<div class="admin-card" style="border-color:rgba(37,211,102,.45)"><h3 style="color:#128C7E">💬 Bulk WhatsApp (one-tap queue)</h3><div>' +
      '<div style="font-size:12.5px;color:var(--text2);background:rgba(245,158,11,.1);border:1px solid rgba(245,158,11,.3);border-radius:10px;padding:10px 14px;margin-bottom:12px;line-height:1.6">' +
      'ℹ️ WhatsApp lo <b>auto-send</b> ki official Business API kavali. Ikkada <b>Next ▶</b> nokkithe aa user chat message tho open avtundi — meeru <b>Send</b> okkate nokkali. ' +
      '⚠️ Roju <b>50–100 mandi</b> ki minchi pampakandi, ekkuva pampite number block avvachu.</div>' +
      '<div style="font-size:13px;color:var(--text2);margin-bottom:12px">Pending: <b>' + waP.length + '</b> · Opened: <b style="color:var(--teal)">' + count(S.st.wa.done) + '</b> · Skipped: <b>' + count(S.st.wa.skipped) + '</b> · Number ledu: <b>' + (seg.length - segWa) + '</b></div>' +
      (cur ? '<div style="border:1.5px solid rgba(37,211,102,.5);border-radius:12px;padding:12px 16px;margin-bottom:12px"><div style="font-size:12px;color:var(--text3)">Next:</div><div style="font-size:16px;font-weight:800;color:var(--text)">' + esc(cur.name) + ' <span style="font-weight:600;color:var(--text3);font-size:13px">+' + cur.phone + '</span></div>' +
        '<div style="white-space:pre-wrap;font-size:13px;color:var(--text2);margin-top:8px;background:var(--bg);border-radius:8px;padding:10px;max-height:160px;overflow-y:auto">' + esc(waMsg(cur)) + '</div></div>' : '<div style="padding:14px;text-align:center;color:var(--text3)">Ee selection lo pampavalasina WhatsApp numbers levu 🎉</div>') +
      '<div style="display:flex;gap:10px;flex-wrap:wrap">' +
      '<button class="add-btn" style="margin:0;background:linear-gradient(135deg,#25D366,#128C7E);font-size:15px;padding:12px 26px" ' + (cur ? '' : 'disabled') + ' onclick="_aeBulk.wa()">▶ Next — WhatsApp open</button>' +
      '<button class="add-btn" style="margin:0;background:linear-gradient(135deg,#64748b,#475569)" ' + (cur ? '' : 'disabled') + ' onclick="_aeBulk.skip()">⏭ Skip</button>' +
      '<button class="add-btn" style="margin:0;background:linear-gradient(135deg,#64748b,#475569)" onclick="_aeBulk.undo()">↩ Undo</button>' +
      '<button class="add-btn" style="margin:0;background:linear-gradient(135deg,#6366f1,#8b5cf6)" ' + (cur ? '' : 'disabled') + ' onclick="_aeBulk.copy()">📋 Copy msg</button>' +
      '<button class="del-btn" onclick="_aeBulk.reset()">♻ Campaign reset</button></div>' +
      (upcoming ? '<div style="font-size:12px;color:var(--text3);margin:14px 0 4px">Tarvata vachevi:</div><table style="font-size:12.5px;color:var(--text2);border-collapse:collapse">' + upcoming + '</table>' : '') +
      '</div></div>';

    root.innerHTML = h;
  }

  window._aeBulk = {
    _v: 1,
    open: function () { loadSt(); if (!S.loaded && !S.loading) loadRows(); else render(); },
    seg: function (v) { S.seg = v; render(); },
    set: function (k, v) { S.form[k] = v; },
    camp: function () { loadSt(); render(); },
    tpl: function (k) { var t = TPL[k]; if (!t) return; S.form.subject = t.subject; S.form.body = t.body; S.form.btn = t.btn; render(); },
    prevT: function () { if (!needEmail()) return; S.prev = !S.prev; render(); },
    test: testEmail, email: runEmail, halt: function () { S.stop = true; },
    wa: function () { waNext(false); }, skip: function () { waNext(true); },
    undo: waUndo, copy: waCopy, reset: resetCamp,
    _s: S
  };

  var tab = $('atab-bulksend');
  if (tab && tab.classList.contains('active')) window._aeBulk.open();
})();
