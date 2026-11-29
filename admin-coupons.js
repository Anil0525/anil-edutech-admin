/* Anil EduTech Admin — Coupons manager (table: ae_coupons)
   Loaded on demand when the "🎟 Coupons" tab is opened (admin-content.html).
   Uses the admin site's own helpers: SB_URL, _aeWriteHdr, escHtml, toast. */
(function () {
  'use strict';
  var LIST = [], EDIT = null;
  function $(id) { return document.getElementById(id); }
  function H(s) { return escHtml(s == null ? '' : s); }
  function hdr(extra) {
    return _aeWriteHdr().then(function (h) {
      return Object.assign({}, h, { 'Content-Type': 'application/json' }, extra || {});
    });
  }
  function msg(t, ok) {
    var m = $('acp-msg'); if (!m) return;
    m.textContent = t || '';
    m.style.color = ok === true ? '#059669' : ok === false ? '#DC2626' : 'var(--text3)';
  }
  function who() {
    var email = (typeof _adminEmail !== 'undefined' && _adminEmail) || '?', role = '?';
    try {
      var a = (SB_HEADERS.Authorization || '').replace('Bearer ', '');
      var p = JSON.parse(atob(a.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      role = p.role || '?'; email = p.email || email;
    } catch (e) {}
    return { email: email, role: role };
  }
  function permErr(status) {
    if (status !== 401 && status !== 403) return 'Error ' + status;
    var w = who();
    return 'Permission blocked (' + status + ') — logged in: ' + w.email + ' (role: ' + w.role + '). ' +
      'Supabase policy లో ఈ email ని admin గా పెట్టాలి → anil_edutech_fix_admin_email.sql లో ఈ email వేసి run చేయండి.';
  }
  function status(c) {
    if (c.active === false) return ['Off', '#6B7280'];
    if (c.expires_at && new Date(c.expires_at) < new Date()) return ['Expired', '#DC2626'];
    return ['Active', '#059669'];
  }

  async function load() {
    var el = $('acp-list'); if (!el) return;
    el.innerHTML = '<div style="text-align:center;padding:30px;color:var(--text3)">⏳ Loading...</div>';
    try {
      var r = await fetch(SB_URL + '/rest/v1/ae_coupons?select=*&order=code.asc', { headers: await hdr() });
      if (!r.ok) throw new Error(permErr(r.status));
      LIST = await r.json();
      render();
    } catch (e) {
      el.innerHTML = '<div style="text-align:center;padding:30px;color:var(--text3);line-height:1.8">❌ Coupons load కాలేదు (' + H(e.message) +
        ').<br><span style="font-size:12px">Supabase లో ae_coupons table + admin policy (SQL file, section 7) run చేశారా? Admin login అయ్యారా?</span></div>';
    }
  }

  function render() {
    var el = $('acp-list'); if (!el) return;
    if (!LIST.length) { el.innerHTML = '<div style="text-align:center;padding:30px;color:var(--text3)">🎟 Coupons ఇంకా లేవు. పైన new coupon add చేయండి.</div>'; return; }
    el.innerHTML = '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr style="text-align:left;color:var(--text3);font-size:11px;text-transform:uppercase;letter-spacing:.6px">' +
      '<th style="padding:8px">Code</th><th style="padding:8px">Off</th><th style="padding:8px">Expires</th><th style="padding:8px">Status</th><th style="padding:8px;text-align:right">Actions</th></tr></thead><tbody>' +
      LIST.map(function (c, i) {
        var st = status(c);
        return '<tr style="border-top:1px solid var(--border2)"><td style="padding:10px 8px;font-weight:800">' + H(c.code) + '</td>' +
          '<td style="padding:10px 8px">' + H(c.percent) + '%</td>' +
          '<td style="padding:10px 8px">' + (c.expires_at ? H(String(c.expires_at).slice(0, 10)) : '—') + '</td>' +
          '<td style="padding:10px 8px"><span style="color:' + st[1] + ';font-weight:800">' + st[0] + '</span></td>' +
          '<td style="padding:10px 8px;text-align:right;white-space:nowrap">' +
          '<button class="add-btn" style="margin:0;padding:6px 12px;font-size:12px" onclick="_cpaEdit(' + i + ')">✏️ Edit</button> ' +
          '<button class="add-btn" style="margin:0;padding:6px 12px;font-size:12px;background:linear-gradient(135deg,#64748b,#475569)" onclick="_cpaToggle(' + i + ')">' + (c.active === false ? '▶ On' : '⏸ Off') + '</button> ' +
          '<button class="del-btn" onclick="_cpaDelete(' + i + ')">🗑</button></td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function reset() {
    EDIT = null;
    ['acp-code', 'acp-pct', 'acp-exp'].forEach(function (i) { var e = $(i); if (e) e.value = ''; });
    var a = $('acp-act'); if (a) a.value = '1';
    var t = $('acp-title'); if (t) t.textContent = '➕ New coupon';
    var c = $('acp-cancel'); if (c) c.style.display = 'none';
    var s = $('acp-save'); if (s) s.textContent = 'Save coupon';
    msg('');
  }

  function edit(i) {
    var c = LIST[i]; if (!c) return;
    EDIT = c.code;
    $('acp-code').value = c.code;
    $('acp-pct').value = c.percent;
    $('acp-exp').value = c.expires_at ? String(c.expires_at).slice(0, 10) : '';
    $('acp-act').value = c.active === false ? '0' : '1';
    $('acp-title').textContent = '✏️ Edit coupon — ' + c.code;
    $('acp-cancel').style.display = '';
    $('acp-save').textContent = 'Update coupon';
    msg('');
    try { $('acp-code').scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
  }

  async function save() {
    var code = ($('acp-code').value || '').trim().toUpperCase(),
        pct = parseInt($('acp-pct').value, 10),
        exp = $('acp-exp').value,
        act = $('acp-act').value === '1';
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) { msg('Code: 3-30 letters/numbers (A-Z, 0-9, - _)', false); return; }
    if (!(pct >= 1 && pct <= 100)) { msg('Discount 1 నుండి 100 మధ్య ఉండాలి', false); return; }
    var body = { code: code, percent: pct, active: act, expires_at: exp ? new Date(exp + 'T23:59:59').toISOString() : null };
    msg('⏳ Saving...', null);
    try {
      var r;
      if (EDIT) r = await fetch(SB_URL + '/rest/v1/ae_coupons?code=eq.' + encodeURIComponent(EDIT), { method: 'PATCH', headers: await hdr({ Prefer: 'return=minimal' }), body: JSON.stringify(body) });
      else r = await fetch(SB_URL + '/rest/v1/ae_coupons', { method: 'POST', headers: await hdr({ Prefer: 'return=minimal' }), body: JSON.stringify(body) });
      if (!r.ok) {
        var t = ''; try { t = await r.text(); } catch (e) {}
        throw new Error(r.status === 409 || /duplicate|unique/i.test(t) ? 'ఈ code ఇప్పటికే ఉంది' : permErr(r.status));
      }
      toast('✅ Coupon saved', 'success');
      reset(); await load();
    } catch (e) { msg('❌ ' + e.message, false); }
  }

  async function toggle(i) {
    var c = LIST[i]; if (!c) return;
    var nv = c.active === false;
    try {
      var r = await fetch(SB_URL + '/rest/v1/ae_coupons?code=eq.' + encodeURIComponent(c.code), { method: 'PATCH', headers: await hdr({ Prefer: 'return=minimal' }), body: JSON.stringify({ active: nv }) });
      if (!r.ok) throw new Error(permErr(r.status));
      c.active = nv; render(); toast(nv ? 'Coupon ON' : 'Coupon OFF', 'success');
    } catch (e) { toast('Update కాలేదు (' + e.message + ')', 'error'); }
  }

  async function del(i) {
    var c = LIST[i]; if (!c || !confirm('Coupon ' + c.code + ' delete చేయాలా?')) return;
    try {
      var r = await fetch(SB_URL + '/rest/v1/ae_coupons?code=eq.' + encodeURIComponent(c.code), { method: 'DELETE', headers: await hdr({ Prefer: 'return=minimal' }) });
      if (!r.ok) throw new Error(permErr(r.status));
      LIST.splice(i, 1); if (EDIT === c.code) reset(); render(); toast('🗑 Deleted', 'success');
    } catch (e) { toast('Delete కాలేదు (' + e.message + ')', 'error'); }
  }

  window._cpaLoad = load; window._cpaSave = save; window._cpaReset = reset;
  window._cpaEdit = edit; window._cpaToggle = toggle; window._cpaDelete = del;
})();
