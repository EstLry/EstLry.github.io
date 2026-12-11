"use strict";

/* ============================================================================
   APP.JS : Sécurité PIN, Navigation, Réglages & Événements globaux
   ============================================================================ */

let hid = 0;
const S = {
  v: "count", pin: "", step: 0, first: "", msg: "", del: null, busy: false,
  tv: "w", wo: 0, sp: "m", so: 0, pr: null, ptxt: ""
};

const th0 = LS.get("caisse_theme");
if (th0 && th0 !== "auto") document.documentElement.dataset.theme = th0;

// ---- Écran de verrouillage PIN ----
function lockV() {
  const su = !LS.get("caisse_data");
  const ti = su ? (S.step ? "Confirmez votre code PIN" : "Créez un code PIN à 6 chiffres") : "Entrez votre code PIN";
  let dots = "", keys = "";
  for (let i = 0; i < 6; i++) dots += '<i class="' + (i < S.pin.length ? "on" : "") + '"></i>';
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "x"].forEach(k => {
    keys += k === "" ? "<span></span>" : '<button data-a="k" data-v="' + k + '" aria-label="' + (k === "x" ? "Effacer" : k) + '">' + (k === "x" ? "⌫" : k) + "</button>";
  });
  return '<div class="lock"><h1>🚌 Ma caisse</h1><p>' + ti + '</p><div class="dots">' + dots + '</div><p class="err">' + S.msg + '</p><div class="pad">' + keys + "</div></div>";
}

function key(v) {
  if (S.busy) return;
  S.msg = "";
  if (v === "x") S.pin = S.pin.slice(0, -1);
  else if (S.pin.length < 6) S.pin += v;
  render();
  if (S.pin.length === 6) submit();
}

async function submit() {
  const pin = S.pin;
  S.busy = true;
  try {
    if (!LS.get("caisse_data")) {
      if (!S.step) { S.first = pin; S.pin = ""; S.step = 1; S.msg = ""; return; }
      if (pin !== S.first) { S.pin = ""; S.step = 0; S.msg = "Les deux codes diffèrent. Recommencez."; return; }
      SALT = crypto.getRandomValues(new Uint8Array(16));
      KEY = await derive(pin, SALT);
      DB = { v: 2, fond: 9000, entries: [], deposits: [], adj: [], days: [], rules: { ...RD } };
      await seal();
      S.pin = ""; S.msg = ""; FOND = 9000;
      return;
    }
    const until = +LS.get("caisse_until") || 0;
    if (Date.now() < until) { S.pin = ""; S.msg = "Trop d’essais. Patientez " + Math.ceil((until - Date.now()) / 1000) + " s."; return; }
    try {
      await unlock(pin);
      LS.set("caisse_fail", "0");
      S.pin = ""; S.msg = ""; FOND = DB.fond;
    } catch (e) {
      const f = (+LS.get("caisse_fail") || 0) + 1;
      LS.set("caisse_fail", String(f));
      if (f >= 5) LS.set("caisse_until", String(Date.now() + 60000 * (f - 4)));
      S.pin = ""; S.msg = "Code incorrect.";
    }
  } catch (e) {
    S.pin = ""; S.msg = "Chiffrement indisponible : ouvrez la page en HTTPS.";
  } finally {
    S.busy = false;
    render();
  }
}

function lock() {
  KEY = null; DB = null; S.pin = ""; S.step = 0; S.msg = "";
  render();
}

// ---- Vue Réglages (organisée en accordéons clairs) ----
function viewSet() {
  const th = LS.get("caisse_theme") || "auto";
  return '<h2>Réglages</h2>' +
    '<details open><summary>💰 Caisse & Apparence</summary>' +
    '<label class="f">Fond de caisse par défaut (€)<input id="sfond" inputmode="decimal" value="' + eu(DB.fond) + '"></label>' +
    '<button class="sec" data-a="sfond">Enregistrer le fond</button><p class="m">Ne modifie pas les comptages déjà enregistrés.</p>' +
    '<h3>Thème d’affichage</h3><div class="seg">' +
    [["auto", "Auto"], ["light", "Clair"], ["dark", "Sombre"]]
      .map(t => '<button data-a="theme" data-v="' + t[0] + '" class="' + (th === t[0] ? "on" : "") + '">' + t[1] + "</button>").join("") +
    '</div><button class="sec" data-a="lock">🔒 Verrouiller maintenant</button></details>' +

    '<details><summary>📊 Exports Excel (CSV) & Sauvegardes</summary>' +
    '<p class="m">Téléchargez vos données au format CSV (compatible Excel) ou effectuez une sauvegarde complète chiffrable.</p>' +
    '<h3>Export Caisse (CSV)</h3><textarea id="csv" readonly rows="3">' + csvCaisse() + '</textarea>' +
    '<div class="seg"><button data-a="copy" data-v="csv">Copier</button><button data-a="dl" data-v="csv">Télécharger CSV</button></div>' +
    '<h3>Export Temps de travail (CSV)</h3><textarea id="tcsv" readonly rows="3">' + csvTemps() + '</textarea>' +
    '<div class="seg"><button data-a="copy" data-v="tcsv">Copier</button><button data-a="dl" data-v="tcsv">Télécharger CSV</button></div>' +
    '<h3>Sauvegarde complète (JSON)</h3><textarea id="json" readonly rows="2">' + JSON.stringify(DB) + '</textarea>' +
    '<div class="seg"><button data-a="copy" data-v="json">Copier</button><button data-a="dl" data-v="json">Télécharger JSON</button></div>' +
    '<h3>Restaurer une sauvegarde JSON</h3><textarea id="imp" rows="2" placeholder="Collez ici le contenu du fichier JSON"></textarea>' +
    '<button class="sec" data-a="imp">Restaurer (remplace tout)</button></details>' +

    '<details><summary>⏱️ Règles du temps de travail</summary>' + rulesHtml() + '</details>' +
    '<p class="m">🔒 Vos données sont chiffrées localement dans ce navigateur. Pensez à exporter régulièrement une sauvegarde JSON.</p>';
}

// ---- Routeur de vues ----
const V = {
  count: viewCount,
  dash: viewDash,
  deps: viewDeps,
  hist: viewHist,
  time: viewTime,
  set: viewSet,
  depf: viewDepForm,
  adjf: viewAdjForm,
  dayf: viewDayForm
};

function render() {
  const a = $("#app");
  if (!KEY) { a.innerHTML = lockV(); return; }

  const tabs = [
    ["count", "Caisse", "💶"],
    ["dash", "Bilan", "📊"],
    ["deps", "Dépôts", "🏦"],
    ["hist", "Historique", "📜"],
    ["time", "Temps", "⏱️"],
    ["set", "Réglages", "⚙️"]
  ];
  const cur = ({ depf: "deps", adjf: "deps", dayf: "time" })[S.v] || S.v;

  a.innerHTML = "<main>" + V[S.v]() + "</main><nav>" +
    tabs.map(t => '<button data-a="tab" data-v="' + t[0] + '" class="' + (cur === t[0] ? "on" : "") + '">' +
      '<span class="ico">' + t[2] + "</span><span>" + t[1] + "</span></button>").join("") + "</nav>";

  if (S.v === "count") upd();
  else if (S.v === "depf" || S.v === "adjf") pv();
  else if (S.v === "dayf") tpv();
}

// ---- Utilitaires UI ----
function toast(t) {
  const d = document.createElement("div");
  d.className = "toast";
  d.textContent = t;
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 2400);
}

function copy(id) {
  const t = $("#" + id);
  t.select();
  const ok = () => toast("Copié dans le presse-papiers");
  try { navigator.clipboard.writeText(t.value).then(ok, () => { document.execCommand("copy"); ok(); }); }
  catch (e) { document.execCommand("copy"); ok(); }
}

function dl(id) {
  const t = $("#" + id).value, c = id !== "json", a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([c ? "\uFEFF" + t : t], { type: c ? "text/csv;charset=utf-8" : "application/json" }));
  a.download = (id === "tcsv" ? "temps-travail-" : "ma-caisse-") + ymd(new Date()) + (c ? ".csv" : ".json");
  a.click();
}

async function imp() {
  try {
    const o = JSON.parse($("#imp").value);
    if (!Array.isArray(o.entries)) throw 0;
    const ts = x => String(x.ts).slice(0, 16), id = x => String(x.id || uid() + Math.random().toString(36).slice(2, 4));
    DB = {
      v: 2,
      fond: +o.fond || 0,
      entries: o.entries.filter(e => e && e.ts && Array.isArray(e.q) && e.q.length === D.length).map(e => {
        const q = e.q.map(n => +n || 0), total = q.reduce((a, n, i) => a + n * D[i][1], 0), fond = +e.fond || 0;
        return { id: id(e), ts: ts(e), q, fond, total, net: total - fond };
      }),
      deposits: (o.deposits || []).filter(e => e && e.ts && +e.amt > 0).map(e => ({ id: id(e), ts: ts(e), amt: Math.round(+e.amt) })),
      adj: (o.adj || []).filter(e => e && e.ts && +e.amt).map(e => ({ id: id(e), ts: ts(e), amt: Math.round(+e.amt), note: String(e.note || "").slice(0, 80) })),
      days: (o.days || []).map(cleanDay).filter(Boolean),
      rules: { ...RD, ...(o.rules || {}) }
    };
    norm();
    await seal();
    toast("Sauvegarde restaurée");
    render();
  } catch (e) {
    toast("Fichier de sauvegarde invalide");
  }
}

// ---- Écouteurs d'événements ----
document.addEventListener("click", e => {
  const b = e.target.closest("[data-a]");
  if (!b) return;
  const a = b.dataset.a, v = b.dataset.v, i = b.dataset.i, id = b.dataset.id, k = b.dataset.k;

  if (a === "k") key(v);
  else if (a === "tab") { S.v = v; S.del = null; render(); }
  else if (a === "m" || a === "p") { C[i] = Math.max(0, Math.min(9999, C[i] + (a === "p" ? 1 : -1))); $('input[data-i="' + i + '"]').value = C[i] || ""; upd(); }
  else if (a === "save") saveCount();
  else if (a === "edit") {
    if (k === "c") { const x = DB.entries.find(z => z.id === id); if (x) { EDIT = id; C = [...x.q]; FOND = x.fond; DT = x.ts; S.v = "count"; S.del = null; render(); } }
    else { const x = (k === "d" ? DB.deposits : DB.adj).find(z => z.id === id); if (x) openFM(k === "d" ? "depf" : "adjf", x); }
  }
  else if (a === "cancel") { EDIT = null; C = D.map(() => 0); DT = null; S.v = "hist"; render(); }
  else if (a === "del") {
    if (S.del === id) {
      const K = ({ c: "entries", d: "deposits", a: "adj" })[k];
      DB[K] = DB[K].filter(z => z.id !== id);
      S.del = null;
      seal().then(() => { toast("Supprimé, totaux recalculés"); render(); });
    } else { S.del = id; render(); }
  }
  else if (a === "newdep") openFM("depf");
  else if (a === "newadj") openFM("adjf");
  else if (a === "sign") { FM.sign = +v; render(); }
  else if (a === "all") { FM.amt = Math.max(0, ledger(FM.id).B); $("#famt").value = eu(FM.amt); pv(); }
  else if (a === "savedep") saveFM("d");
  else if (a === "saveadj") saveFM("a");
  else if (a === "cancelform") { FM = null; S.v = "deps"; render(); }
  else if (a === "sfond") { DB.fond = cents($("#sfond").value); seal().then(() => { toast("Fond de caisse enregistré : " + fmt(DB.fond)); render(); }); }
  else if (a === "theme") { LS.set("caisse_theme", v); if (v === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v; render(); }
  else if (a === "tv") { S.tv = v; render(); }
  else if (a === "wo") { S.wo += +v; render(); }
  else if (a === "wo0") { S.wo = 0; render(); }
  else if (a === "sp") { S.sp = v; S.so = 0; render(); }
  else if (a === "so") { S.so += +v; render(); }
  else if (a === "so0") { S.so = 0; render(); }
  else if (a === "newday") openDay(b.dataset.d);
  else if (a === "editday") { const x = DB.days.find(z => z.id === id); if (x) openDay(null, x); }
  else if (a === "addv") { TF.v.push({ s: "", e: "", b: "", l: "" }); render(); }
  else if (a === "delv") { TF.v.splice(+i, 1); render(); }
  else if (a === "addl") { TF.ln.push({ n: "", m: "" }); render(); }
  else if (a === "dell") { TF.ln.splice(+i, 1); render(); }
  else if (a === "saveday") saveDay();
  else if (a === "canceld") { TF = null; S.v = "time"; render(); }
  else if (a === "delday") {
    if (S.del === TF.id) { DB.days = DB.days.filter(z => z.id !== TF.id); S.del = null; TF = null; S.v = "time"; seal().then(() => { toast("Journée supprimée"); render(); }); }
    else { S.del = TF.id; render(); }
  }
  else if (a === "tparse") { S.ptxt = $("#timp").value; try { S.pr = parseTxt(S.ptxt); if (!S.pr.length) toast("Aucune journée détectée"); } catch (x) { S.pr = null; toast("Format illisible"); } render(); }
  else if (a === "timport") {
    const N = S.pr.length;
    DB.days = DB.days.filter(x => !S.pr.some(q => q.date === x.date)).concat(S.pr);
    S.pr = null; S.ptxt = ""; S.tv = "w"; S.wo = 0;
    seal().then(() => { toast(N + " journée(s) importée(s)"); render(); });
  }
  else if (a === "rsave") {
    const R = {};
    RL.forEach(r => { const x = $("#r_" + r[0]).value; R[r[0]] = r[2] === "d" ? pd(x) : Math.max(0, parseFloat(String(x).replace(",", ".")) || 0); });
    if (R.cons < 1) R.cons = 1;
    DB.rules = R;
    seal().then(() => { toast("Règles enregistrées"); render(); });
  }
  else if (a === "rreset") { DB.rules = { ...RD }; seal().then(() => { toast("Règles réinitialisées"); render(); }); }
  else if (a === "lock") lock();
  else if (a === "copy") copy(v);
  else if (a === "dl") dl(v);
  else if (a === "imp") imp();
});

document.addEventListener("input", e => {
  const t = e.target;
  if (t.id === "dt") { DT = t.value; upd(); }
  else if (t.id === "fdt") FM.ts = t.value;
  else if (t.id === "famt") { FM.amt = cents(t.value); pv(); }
  else if (t.id === "fnote") FM.note = t.value;
  else if (t.id === "tfd") { TF.date = t.value; tpv(); }
  else if (t.id === "timp") S.ptxt = t.value;
  else if (t.dataset.t) { TF[t.dataset.t][+t.dataset.r][t.dataset.f] = t.value; tpv(); }
  else if (t.tagName === "INPUT" && t.dataset.i !== undefined) {
    C[+t.dataset.i] = Math.min(9999, Math.max(0, parseInt(t.value, 10) || 0));
    upd();
  }
});

document.addEventListener("change", e => {
  if (e.target.id !== "tfile") return;
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => { S.ptxt = String(r.result); $("#timp").value = S.ptxt; };
  r.readAsText(f);
});

document.addEventListener("keydown", e => {
  if (KEY) return;
  if (/^\d$/.test(e.key)) key(e.key);
  else if (e.key === "Backspace") key("x");
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) hid = Date.now();
  else if (KEY && Date.now() - hid > 120000) lock();
});

render();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
