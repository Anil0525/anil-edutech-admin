/* admin-reviews.js — Reviews + admin replies (ae_exam_reviews.admin_reply / replied_at)
   admin-content.html lo "⭐ Reviews" tab nundi lazy-load avuthundi. Entry: window._rvaLoad() */
(function () {
  if (window._rvaLoad) return;
  var S = { rows: [], filter: "unreplied", page: 0, per: 15, loaded: false };
  var $ = function (id) { return document.getElementById(id) };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] }) };
  var say = function (m, t) { try { toast(m, t || "success") } catch (e) { alert(m) } };
  var QUICK = [
    "మీ ఫీడ్‌బ్యాక్ కి ధన్యవాదాలు! 🙏 ఈ సమస్యను సరిచేస్తున్నాం.",
    "తెలుగు అనువాదాలను మెరుగుపరుస్తున్నాం. త్వరలో అప్‌డేట్ వస్తుంది 🙏",
    "మీ సపోర్ట్ కి థాంక్స్! All the best for your exam 🎯",
    "ఏదైనా సమస్య ఉంటే WhatsApp లో మమ్మల్ని సంప్రదించండి 📲"
  ];

  function hdr() {
    var base = (typeof _aeWriteHdr === "function") ? null : null; /* async version handled in write() */
    base = (typeof SB_HEADERS !== "undefined" && SB_HEADERS) || { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY };
    return Object.assign({ "Content-Type": "application/json" }, base);
  }
  function writeHdr() {
    var p = (typeof _aeWriteHdr === "function") ? Promise.resolve(_aeWriteHdr()) : Promise.resolve(null);
    return p.then(function (h) { return Object.assign({ "Content-Type": "application/json" }, h || hdr(), { Prefer: "return=representation" }) }, function () { return Object.assign(hdr(), { Prefer: "return=representation" }) });
  }

  function shell() {
    var root = $("rva-root"); if (!root) return null;
    if (root.dataset.built) return root;
    root.dataset.built = "1";
    root.innerHTML =
      '<div class="admin-card" style="border-color:rgba(26,115,232,.25);margin-bottom:16px">' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' +
      '<button class="add-btn" style="margin:0" data-flt="unreplied">💬 Reply ఇవ్వనివి</button>' +
      '<button class="add-btn" style="margin:0;background:linear-gradient(135deg,#ef4444,#dc2626)" data-flt="low">⭐ ≤3 stars</button>' +
      '<button class="add-btn" style="margin:0;background:#64748b" data-flt="all">అన్నీ</button>' +
      '<button class="add-btn" style="margin:0;background:#0ea5e9" id="rva-refresh">🔄 Refresh</button>' +
      '<span id="rva-count" style="font-size:13px;font-weight:800;color:var(--primary);margin-left:auto"></span></div>' +
      '<p style="font-size:12px;color:var(--text3);margin:10px 0 0;font-weight:600">Save చేసిన reply students కి home page లో, exam reviews లో review కింద కనిపిస్తుంది.</p></div>' +
      '<div id="rva-list"></div><div id="rva-pager" style="display:flex;gap:10px;justify-content:center;align-items:center;margin:14px 0"></div>';
    Array.prototype.forEach.call(root.querySelectorAll("[data-flt]"), function (b) { b.onclick = function () { S.filter = b.dataset.flt; S.page = 0; render() } });
    $("rva-refresh").onclick = load;
    return root;
  }

  function load() {
    $("rva-list").innerHTML = '<div style="padding:30px;text-align:center;color:var(--text3)">Loading…</div>';
    var out = [], off = 0, P = 1000;
    (function next() {
      return fetch(SB_URL + "/rest/v1/ae_exam_reviews?select=*&order=created_at.desc&limit=" + P + "&offset=" + off, { headers: hdr() })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json() })
        .then(function (b) { out = out.concat(b); if (b.length === P && off < 20000) { off += P; return next() } });
    })().then(function () { S.rows = out; render() })
      .catch(function (e) { $("rva-list").innerHTML = '<div class="admin-card" style="color:#dc2626;font-weight:700">❌ Reviews load కాలేదు: ' + esc(e.message) + "</div>" });
  }

  function rows() {
    return S.rows.filter(function (r) {
      if (S.filter === "unreplied") return !(r.admin_reply && String(r.admin_reply).trim());
      if (S.filter === "low") return (r.rating || 0) <= 3;
      return true;
    });
  }

  function render() {
    var v = rows(), pages = Math.max(1, Math.ceil(v.length / S.per));
    if (S.page >= pages) S.page = pages - 1;
    var replied = S.rows.filter(function (r) { return r.admin_reply && String(r.admin_reply).trim() }).length;
    $("rva-count").textContent = "Replied " + replied + " / " + S.rows.length;
    var sl = v.slice(S.page * S.per, S.page * S.per + S.per);
    $("rva-list").innerHTML = sl.length ? sl.map(card).join("") : '<div class="admin-card" style="text-align:center;color:var(--text3)">ఏమీ లేవు 🎉</div>';
    $("rva-pager").innerHTML = v.length > S.per ?
      '<button class="add-btn" style="margin:0" id="rva-prev"' + (S.page === 0 ? " disabled" : "") + '>← Prev</button><b style="font-size:13px">' + (S.page + 1) + " / " + pages + '</b><button class="add-btn" style="margin:0" id="rva-next"' + (S.page >= pages - 1 ? " disabled" : "") + ">Next →</button>" : "";
    if ($("rva-prev")) { $("rva-prev").onclick = function () { S.page--; render(); scrollTo(0, 0) }; $("rva-next").onclick = function () { S.page++; render(); scrollTo(0, 0) } }
  }

  function card(r) {
    var st = "★★★★★☆☆☆☆☆".slice(5 - (r.rating || 0), 10 - (r.rating || 0));
    var dt = r.created_at ? new Date(r.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "";
    return '<div class="admin-card" data-rid="' + esc(r.id) + '" style="margin-bottom:14px">' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:6px"><b>' + esc(r.user_name || "Anonymous") + '</b><span style="color:#F59E0B;letter-spacing:1px">' + st + '</span>' +
      '<span style="font-size:12px;color:var(--text3)">' + esc(dt) + "</span>" +
      (r.exam_name ? '<span style="font-size:11px;font-weight:700;background:rgba(99,102,241,.12);color:#6366f1;border-radius:6px;padding:2px 8px">' + esc(r.exam_name) + "</span>" : "") + "</div>" +
      (r.comment ? '<div style="font-size:14px;margin-bottom:10px;white-space:pre-wrap">' + esc(r.comment) + "</div>" : '<div style="font-size:12px;color:var(--text3);margin-bottom:10px">(comment లేదు)</div>') +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">' + QUICK.map(function (q, i) { return '<button type="button" data-q="' + i + '" style="font-size:11px;font-weight:700;border:1.5px solid var(--border);background:var(--bg);border-radius:999px;padding:4px 10px;cursor:pointer;color:var(--text2)">' + esc(q.slice(0, 28)) + "…</button>" }).join("") + "</div>" +
      '<textarea class="edit-box" rows="2" data-f="reply" style="width:100%" placeholder="మీ reply (తెలుగు/English)">' + esc(r.admin_reply || "") + "</textarea>" +
      '<div style="display:flex;gap:8px;margin-top:10px"><button class="add-btn" style="margin:0;background:linear-gradient(135deg,#16a34a,#15803d)" data-act="save">💬 Reply Save</button>' +
      (r.admin_reply ? '<button class="add-btn" style="margin:0;background:#ef4444" data-act="del">🗑 Reply తీసివేయి</button>' : "") + "</div></div>";
  }

  function save(id, text, btn) {
    var body = { admin_reply: text || null, replied_at: text ? new Date().toISOString() : null };
    btn.disabled = true;
    writeHdr().then(function (h) {
      return fetch(SB_URL + "/rest/v1/ae_exam_reviews?id=eq." + encodeURIComponent(id), { method: "PATCH", headers: h, body: JSON.stringify(body) });
    }).then(function (r) {
      return r.text().then(function (t) {
        if (!r.ok) throw new Error(/admin_reply|column/i.test(t) ? "admin_reply column లేదు — reviews-reply-setup.sql run చేయండి" : t);
        var j = []; try { j = JSON.parse(t) } catch (e) { }
        if (!j.length) throw new Error("Save కాలేదు (permission) — reviews-reply-setup.sql run చేశారా? Admin గా login అయ్యారా?");
        var row = S.rows.find(function (x) { return String(x.id) === String(id) }); if (row) { row.admin_reply = body.admin_reply; row.replied_at = body.replied_at }
        say(text ? "✓ Reply save అయింది" : "✓ Reply తీసివేయబడింది"); render();
      });
    }).catch(function (e) { say("❌ " + (e.message || e), "error"); btn.disabled = false });
  }

  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("#rva-list button"); if (!t) return;
    var c = t.closest("[data-rid]"); if (!c) return;
    if (t.dataset.q != null) { c.querySelector('[data-f="reply"]').value = QUICK[+t.dataset.q]; return }
    if (t.dataset.act === "save") save(c.dataset.rid, c.querySelector('[data-f="reply"]').value.trim(), t);
    if (t.dataset.act === "del") { if (confirm("ఈ reply తీసివేయాలా?")) save(c.dataset.rid, "", t) }
  });

  window._rvaLoad = function () { if (!shell()) return; load() };
})();
