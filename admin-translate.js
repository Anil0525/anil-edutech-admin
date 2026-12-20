/* admin-translate.js — Telugu Manager (ae_questions.q_te / opts_te)
   admin-content.html lo "🌐 Telugu" tab nundi lazy-load avuthundi. Entry: window._trmLoad() */
(function () {
  if (window._trmLoad) return;
  var S = { lang: "te", exams: [], examId: null, rows: [], page: 0, per: 10, onlyMissing: false, loaded: false };
  var $ = function (id) { return document.getElementById(id) };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] }) };
  var say = function (m, t) { try { toast(m, t || "success") } catch (e) { alert(m) } };

  function hdr(extra) {
    var base = (typeof SB_HEADERS !== "undefined" && SB_HEADERS) || { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY };
    return Object.assign({ "Content-Type": "application/json" }, base, extra || {});
  }
  function F() { return S.lang === "en" ? { q: "q_en", o: "opts_en", s: "_en", dq: "qEn", dO: "optsEn", name: "English" } : { q: "q_te", o: "opts_te", s: "_te", dq: "qTe", dO: "optsTe", name: "తెలుగు" } }
  function hasTe(r) { return !!(r[F().q] && String(r[F().q]).trim()) }
  function optsTeOf(r) { return Array.isArray(r[F().o]) ? r[F().o] : [] }

  /* ---------- machine translate (admin helper — human review chesi save cheyali) ---------- */
  function mt1(text, tl) {
    if (!text || !/[A-Za-z\u0C00-\u0C7F]/.test(text)) return Promise.resolve(text || "");
    return fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=" + tl + "&dt=t", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "q=" + encodeURIComponent(text)
    }).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json() })
      .then(function (j) { return j[0].map(function (x) { return x[0] || "" }).join("") });
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms) }) }

  /* ---------- UI ---------- */
  function shell() {
    var root = $("trm-root"); if (!root) return null;
    if (root.dataset.built) return root;
    root.dataset.built = "1";
    root.innerHTML =
      '<div class="admin-card" style="border-color:rgba(26,115,232,.25);margin-bottom:16px">' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;align-items:end">' +
      '<div><label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Exam</label><select class="edit-box" id="trm-exam" style="width:100%"></select></div>' +
      '<div><label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">అనువాద భాష</label><select class="edit-box" id="trm-lang" style="width:100%"><option value="te">తెలుగు (ప్రశ్న English లో ఉంటే)</option><option value="en">English (ప్రశ్న తెలుగులో ఉంటే)</option></select></div>' +
      '<label style="font-size:13px;font-weight:600;display:flex;gap:8px;align-items:center"><input type="checkbox" id="trm-missing"> Telugu లేనివి మాత్రమే</label>' +
      '<div id="trm-prog" style="font-size:13px;font-weight:800;color:var(--primary)"></div></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">' +
      '<button class="add-btn" style="margin:0" id="trm-autopage">🤖 ఈ page Auto-fill</button>' +
      '<button class="add-btn" style="margin:0;background:linear-gradient(135deg,#16a34a,#15803d)" id="trm-savepage">💾 ఈ page Save</button>' +
      '<button class="add-btn" style="margin:0;background:linear-gradient(135deg,#f59e0b,#d97706)" id="trm-export">⬇️ CSV Export</button>' +
      '<label class="add-btn" style="margin:0;cursor:pointer;background:linear-gradient(135deg,#7c3aed,#6d28d9)">⬆️ CSV Import<input type="file" id="trm-import" accept=".csv,text/csv" style="display:none"></label>' +
      '<button class="add-btn" style="margin:0;background:#64748b" id="trm-refresh">🔄 Refresh</button></div>' +
      '<p style="font-size:12px;color:var(--text3);margin:10px 0 0;font-weight:600">Auto-fill machine translation మాత్రమే — తప్పులు ఉంటాయి. Review చేసి, సరిచేసి Save చేయండి. Save చేసిన Telugu students కి ముందుగా చూపిస్తుంది.</p></div>' +
      '<div id="trm-list"></div>' +
      '<div id="trm-pager" style="display:flex;gap:10px;justify-content:center;align-items:center;margin:14px 0"></div>';
    $("trm-exam").onchange = function () { S.examId = this.value; S.page = 0; loadRows() };
    $("trm-lang").onchange = function () { S.lang = this.value; S.page = 0; render() };
    $("trm-missing").onchange = function () { S.onlyMissing = this.checked; S.page = 0; render() };
    $("trm-refresh").onclick = function () { loadRows() };
    $("trm-autopage").onclick = autoPage;
    $("trm-savepage").onclick = savePage;
    $("trm-export").onclick = exportCsv;
    $("trm-import").onchange = importCsv;
    return root;
  }

  function paintExams() {
    var sel = $("trm-exam");
    sel.innerHTML = '<option value="">— Exam select చేయండి —</option>' + S.exams.map(function (e) {
      return '<option value="' + esc(e.id) + '">' + esc(e.name) + " (ID " + esc(e.id) + ")</option>";
    }).join("");
    if (S.examId) sel.value = S.examId;
  }
  function fillExams() {
    var local = (window.DB && DB.exams) || [];
    if (local.length) { S.exams = local.map(function (e) { return { id: e.id, name: e.name } }); paintExams(); return Promise.resolve() }
    $("trm-exam").innerHTML = '<option value="">Loading exams…</option>';
    return fetch(SB_URL + "/rest/v1/ae_exams?select=*&order=id.asc&limit=2000", { headers: hdr() })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json() })
      .then(function (rows) {
        S.exams = (rows || []).map(function (e) { return { id: e.id, name: e.name || e.title || e.exam_name || ("Exam " + e.id) } });
        paintExams();
      }).catch(function (e) {
        $("trm-exam").innerHTML = '<option value="">❌ Exams load కాలేదు</option>'; say("❌ Exams load కాలేదు: " + (e.message || e), "error");
      });
  }

  function loadRows() {
    if (!S.examId) { S.rows = []; render(); return }
    $("trm-list").innerHTML = '<div style="padding:30px;text-align:center;color:var(--text3)">Loading…</div>';
    var url = SB_URL + "/rest/v1/ae_questions?select=id,exam_id,q,opts,q_te,opts_te,q_en,opts_en&exam_id=eq." + encodeURIComponent(S.examId) + "&order=id.asc&limit=3000";
    fetch(url, { headers: hdr() }).then(function (r) {
      return r.text().then(function (t) { if (!r.ok) { var e = new Error(t); e.status = r.status; throw e } return JSON.parse(t) });
    }).then(function (rows) { S.rows = rows; render() }).catch(function (e) {
      var msg = /q_te|opts_te|column/i.test(e.message || "") ?
        "❌ q_te / opts_te / q_en / opts_en columns ఇంకా లేవు — Supabase SQL Editor లో translate-setup.sql run చేయండి." : "❌ Load కాలేదు: " + (e.message || e);
      $("trm-list").innerHTML = '<div class="admin-card" style="color:var(--red,#dc2626);font-weight:700">' + esc(msg) + "</div>";
    });
  }

  function visible() { return S.onlyMissing ? S.rows.filter(function (r) { return !hasTe(r) }) : S.rows }

  function render() {
    var vis = visible(), pages = Math.max(1, Math.ceil(vis.length / S.per));
    if (S.page >= pages) S.page = pages - 1;
    var done = S.rows.filter(hasTe).length;
    $("trm-prog").textContent = S.rows.length ? F().name + " ready: " + done + " / " + S.rows.length : "";
    var slice = vis.slice(S.page * S.per, S.page * S.per + S.per);
    $("trm-list").innerHTML = slice.length ? slice.map(card).join("") :
      '<div class="admin-card" style="text-align:center;color:var(--text3)">' + (S.examId ? "ప్రశ్నలు లేవు 🎉" : "ముందు Exam select చేయండి") + "</div>";
    $("trm-pager").innerHTML = S.rows.length ?
      '<button class="add-btn" style="margin:0" id="trm-prev"' + (S.page === 0 ? " disabled" : "") + '>← Prev</button><b style="font-size:13px">' + (S.page + 1) + " / " + pages + '</b><button class="add-btn" style="margin:0" id="trm-next"' + (S.page >= pages - 1 ? " disabled" : "") + ">Next →</button>" : "";
    if ($("trm-prev")) { $("trm-prev").onclick = function () { S.page--; render(); scrollTo(0, 0) }; $("trm-next").onclick = function () { S.page++; render(); scrollTo(0, 0) } }
  }

  function card(r) {
    var o = r.opts || [], t = optsTeOf(r), L = "ABCD";
    var ip = 'class="edit-box" style="width:100%;margin-top:4px"';
    return '<div class="admin-card" data-qid="' + r.id + '" style="margin-bottom:14px">' +
      '<div style="font-size:12px;font-weight:800;color:var(--text3);margin-bottom:6px">Q ID ' + r.id + (hasTe(r) ? ' · <span style="color:#16a34a">✔ ' + F().name + ' ఉంది</span>' : ' · <span style="color:#d97706">' + F().name + ' లేదు</span>') + "</div>" +
      '<div style="font-weight:700;margin-bottom:8px;white-space:pre-wrap">' + esc(r.q) + "</div>" +
      '<textarea ' + ip + ' rows="3" data-f="q" placeholder="ప్రశ్న (' + F().name + ')">' + esc(r[F().q] || "") + "</textarea>" +
      [0, 1, 2, 3].map(function (i) {
        return '<div style="margin-top:8px;font-size:12px;color:var(--text2)"><b>' + L[i] + ".</b> " + esc(o[i]) + '<input ' + ip + ' data-f="o' + i + '" placeholder="Option ' + L[i] + ' (' + F().name + ')" value="' + esc(t[i] || "") + '"></div>';
      }).join("") +
      '<div style="display:flex;gap:8px;margin-top:12px"><button class="add-btn" style="margin:0" data-act="auto">🤖 Auto-fill</button><button class="add-btn" style="margin:0;background:linear-gradient(135deg,#16a34a,#15803d)" data-act="save">💾 Save</button></div></div>';
  }

  function cardEl(id) { return document.querySelector('#trm-list [data-qid="' + id + '"]') }
  function readCard(el) {
    var q = el.querySelector('[data-f="q"]').value.trim(), o = [0, 1, 2, 3].map(function (i) { return el.querySelector('[data-f="o' + i + '"]').value.trim() });
    var body = {}; body[F().q] = q || null; body[F().o] = o.some(Boolean) ? o : null; return body;
  }

  function patch(id, body) {
    return fetch(SB_URL + "/rest/v1/ae_questions?id=eq." + id, { method: "PATCH", headers: hdr({ Prefer: "return=minimal" }), body: JSON.stringify(body) })
      .then(function (r) { if (!r.ok) return r.text().then(function (t) { throw new Error(t) }) });
  }
  function saveOne(id) {
    var el = cardEl(id); if (!el) return Promise.resolve();
    var b = readCard(el);
    return patch(id, b).then(function () {
      var r = S.rows.find(function (x) { return x.id == id }); if (r) { r[F().q] = b[F().q]; r[F().o] = b[F().o] }
      try { if (window.DB && DB.questions) { var d = DB.questions.find(function (x) { return x.id == id }); if (d) { d[F().dq] = b[F().q]; d[F().dO] = b[F().o] } } } catch (e) { }
    });
  }
  function autoOne(id) {
    var el = cardEl(id), r = S.rows.find(function (x) { return x.id == id }); if (!el || !r) return Promise.resolve();
    var items = [r.q].concat((r.opts || []).slice(0, 4)), out = [];
    return items.reduce(function (p, t, i) {
      return p.then(function () { return mt1(t, S.lang) }).then(function (x) { out[i] = x; return sleep(250) });
    }, Promise.resolve()).then(function () {
      var qf = el.querySelector('[data-f="q"]'); if (!qf.value.trim()) qf.value = out[0] || "";
      for (var i = 0; i < 4; i++) { var f = el.querySelector('[data-f="o' + i + '"]'); if (f && !f.value.trim()) f.value = out[i + 1] || "" }
    });
  }

  function autoPage() {
    var els = Array.prototype.slice.call(document.querySelectorAll("#trm-list [data-qid]")), btn = $("trm-autopage");
    btn.disabled = true;
    els.reduce(function (p, el, n) {
      return p.then(function () { btn.textContent = "🤖 " + (n + 1) + "/" + els.length + "…"; return autoOne(el.dataset.qid) });
    }, Promise.resolve()).then(function () { say("Auto-fill అయింది — review చేసి Save చేయండి") })
      .catch(function () { say("Auto-fill లో కొన్ని fail అయ్యాయి — మళ్ళీ try చేయండి", "error") })
      .then(function () { btn.disabled = false; btn.textContent = "🤖 ఈ page Auto-fill" });
  }
  function savePage() {
    var els = Array.prototype.slice.call(document.querySelectorAll("#trm-list [data-qid]")), n = 0, bad = 0;
    els.reduce(function (p, el) {
      return p.then(function () {
        var b = readCard(el); if (!b[F().q] && !b[F().o]) return;
        return saveOne(el.dataset.qid).then(function () { n++ }, function () { bad++ });
      });
    }, Promise.resolve()).then(function () {
      say(bad ? "✓ " + n + " saved, ❌ " + bad + " fail" : "✓ " + n + " questions Telugu save అయ్యాయి", bad ? "error" : "success"); render();
    });
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("#trm-list [data-act]"); if (!b) return;
    var id = b.closest("[data-qid]").dataset.qid;
    b.disabled = true;
    (b.dataset.act === "auto" ? autoOne(id) : saveOne(id).then(function () { say("✓ Saved") }))
      .catch(function (er) { say("❌ " + (er.message || er), "error") }).then(function () { b.disabled = false });
  });

  /* ---------- CSV ---------- */
  function csvCell(v) { v = v == null ? "" : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v }
  function exportCsv() {
    if (!S.rows.length) return say("ముందు Exam select చేయండి", "error");
    var s = F().s, head = ["id", "q", "a", "b", "c", "d", "q" + s, "a" + s, "b" + s, "c" + s, "d" + s];
    var lines = [head.join(",")].concat(S.rows.map(function (r) {
      var o = r.opts || [], t = optsTeOf(r);
      return [r.id, r.q, o[0], o[1], o[2], o[3], r[F().q], t[0], t[1], t[2], t[3]].map(csvCell).join(",");
    }));
    var blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "translate-" + S.lang + "-exam-" + S.examId + ".csv"; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href) }, 4000);
  }
  function parseCsv(t) {
    var rows = [], row = [], cell = "", q = false, i, c;
    t = t.replace(/^\uFEFF/, "");
    for (i = 0; i < t.length; i++) {
      c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = "" }
      else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some(Boolean)) rows.push(row); row = [] }
      else cell += c;
    }
    row.push(cell); if (row.some(Boolean)) rows.push(row);
    return rows;
  }
  function importCsv() {
    var f = this.files[0], inp = this; if (!f) return;
    f.text().then(function (txt) {
      var rows = parseCsv(txt), h = rows.shift().map(function (x) { return x.trim().toLowerCase() });
      var ix = function (n) { return h.indexOf(n) };
      var sfx = ix("q_en") >= 0 ? "_en" : "_te", qk = "q" + sfx, ok = "opts" + sfx;
      if (ix("id") < 0 || ix(qk) < 0) throw new Error("CSV లో id మరియు q_te (లేదా q_en) columns ఉండాలి");
      var jobs = rows.map(function (r) {
        var id = parseInt(r[ix("id")], 10); if (!id) return null;
        var q = (r[ix(qk)] || "").trim(), o = ["a", "b", "c", "d"].map(function (k) { k += sfx; return ix(k) < 0 ? "" : (r[ix(k)] || "").trim() });
        if (!q && !o.some(Boolean)) return null;
        var body = {}; body[qk] = q || null; body[ok] = o.some(Boolean) ? o : null; return { id: id, body: body };
      }).filter(Boolean);
      if (!jobs.length) throw new Error("Import చేయడానికి Telugu rows లేవు");
      if (!confirm(jobs.length + " questions కి Telugu save చేయాలా?")) return;
      var ok = 0, bad = 0, i = 0;
      function worker() { if (i >= jobs.length) return Promise.resolve(); var j = jobs[i++]; return patch(j.id, j.body).then(function () { ok++ }, function () { bad++ }).then(worker) }
      return Promise.all([worker(), worker(), worker(), worker()]).then(function () {
        say("Import (" + (sfx === "_en" ? "English" : "తెలుగు") + "): ✓ " + ok + (bad ? ", ❌ " + bad : ""), bad ? "error" : "success"); loadRows();
      });
    }).catch(function (e) { say("❌ " + (e.message || e), "error") }).then(function () { inp.value = "" });
  }

  window._trmLoad = function () {
    if (!shell()) return;
    fillExams();
    if (!S.loaded) { S.loaded = true }
    if (S.examId) loadRows();
  };
})();
