"use strict";

/* ============================================================================
   TEMPS.JS : Suivi du temps de travail (Conducteur Bus/VL), règles & import
   ============================================================================ */

const RD = {
  tte: 600, amp: 660, ampc: 780, cont: 270, pause: 45,
  rep: 660, wk: 2880, avg: 2640, cons: 6, cp: 0, cmin: 60
};

const RL = [
  ["tte", "TTE journalier maximal", "d"],
  ["amp", "Amplitude max. (sans coupure)", "d"],
  ["ampc", "Amplitude max. (avec coupure)", "d"],
  ["cont", "Conduite continue maximale", "d"],
  ["pause", "Pause minimale", "d"],
  ["rep", "Repos quotidien minimal", "d"],
  ["wk", "TTE hebdomadaire maximal", "d"],
  ["avg", "Moyenne max. sur 12 semaines", "d"],
  ["cmin", "Écart minimal pour une coupure", "d"],
  ["cons", "Jours consécutifs maximum", "n"],
  ["cp", "Part de la coupure comptée au TTE (%)", "n"]
];

let TF = null;

const hm = s => { const m = /(\d{1,2})\s*[:hH]\s*(\d{2})?/.exec(String(s)); return m ? (+m[1] % 24) * 60 + (+m[2] || 0) : 0; };
const hh = m => (m < 0 ? "−" : "") + Math.floor(Math.abs(m) / 60) + "h" + p(Math.abs(m) % 60);
const durS = m => m ? Math.floor(m / 60) + "h" + p(m % 60) : "";

const pd = s => {
  s = String(s || "").trim().toLowerCase().replace(",", ".");
  if (!s) return 0;
  const m = /^(\d+)\s*[h:]\s*(\d{0,2})/.exec(s);
  if (m) return +m[1] * 60 + (+m[2] || 0);
  const n = parseFloat(s);
  return n > 0 ? Math.round(n) : 0;
};

const lenMin = (s, e) => { const a = hm(s); let b = hm(e); if (b <= a) b += 1440; return b - a; };
const dd = s => new Date(s + "T00:00:00Z");
const ds = d => d.toISOString().slice(0, 10);
const addD = (s, n) => ds(new Date(dd(s).getTime() + n * 864e5));
const mon = s => addD(s, -((dd(s).getUTCDay() + 6) % 7));
const ep = s => dd(s).getTime() / 60000;
const fd = s => dd(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });

// Calcul des jours fériés français (métropole hors Alsace-Moselle)
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4,
    f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, (h + l - 7 * m + 114) % 31 + 1));
}

const FER = {};
function fer(date) {
  const y = +date.slice(0, 4);
  if (!FER[y]) {
    const E = easter(y), a = n => new Date(E.getTime() + n * 864e5), U = (m, d) => new Date(Date.UTC(y, m, d)), o = {};
    [
      ["Jour de l’an", U(0, 1)], ["Lundi de Pâques", a(1)], ["Fête du travail", U(4, 1)],
      ["Victoire 1945", U(4, 8)], ["Ascension", a(39)], ["Lundi de Pentecôte", a(50)],
      ["Fête nationale", U(6, 14)], ["Assomption", U(7, 15)], ["Toussaint", U(10, 1)],
      ["Armistice", U(10, 11)], ["Noël", U(11, 25)]
    ].forEach(x => o[ds(x[1])] = x[0]);
    FER[y] = o;
  }
  return FER[y][date] || "";
}

// Analyse réglementaire d'une journée
function one(d, P) {
  const V = [...d.v].sort((a, b) => hm(a.s) - hm(b.s));
  const r = { d, s0: null, e1: null, bus: 0, vl: 0, cup: 0, dbl: false, vs: [], al: [] };
  let pe = null, acc = 0;

  V.forEach(v => {
    let s = hm(v.s), e = hm(v.e);
    if (pe !== null) while (s < pe) s += 1440;
    while (e <= s) e += 1440;
    const g = pe === null ? null : s - pe, dr = v.b + v.l, pz = (e - s) - dr;

    if (r.s0 === null) r.s0 = s;
    if (g !== null && g >= P.cmin) { r.cup += g; r.dbl = true; }
    if (g !== null && g >= P.pause) acc = 0;
    acc += dr;

    if (pz < 0) r.al.push({ lv: "o", t: "Bus + VL (" + hh(dr) + ") dépassent la durée de la vacation " + v.s + "–" + v.e + " (" + hh(e - s) + ")." });
    if (pz >= P.pause) acc = 0;
    else if (acc > P.cont) r.al.push({ lv: "r", t: "Conduite continue d’environ " + hh(acc) + " (> " + hh(P.cont) + ") avec une pause de " + hh(Math.max(0, pz)) + " (< " + hh(P.pause) + ")." });

    r.vs.push(v.s + "–" + v.e);
    r.bus += v.b;
    r.vl += v.l;
    pe = e;
    r.e1 = e;
  });

  r.fer = fer(d.date);
  r.dim = dd(d.date).getUTCDay() === 0;
  r.tte = r.bus + r.vl + Math.round(r.cup * P.cp / 100);
  r.amp = r.s0 === null ? 0 : r.e1 - r.s0;

  const lim = r.dbl ? P.ampc : P.amp;
  if (r.amp > lim) r.al.push({ lv: "r", t: "Amplitude de " + hh(r.amp) + " > " + hh(lim) + " max (" + (r.dbl ? "avec coupure" : "sans coupure") + ")." });
  if (r.tte > P.tte) r.al.push({ lv: "r", t: "TTE de " + hh(r.tte) + " > " + hh(P.tte) + " max par jour." });
  else if (r.tte > P.tte - 30) r.al.push({ lv: "o", t: "TTE de " + hh(r.tte) + " : proche du maximum journalier (" + hh(P.tte) + ")." });
  return r;
}

// Analyse globale (repos quotidien, jours consécutifs, semaine, moyenne 12 semaines)
function an(days) {
  const P = DB.rules, L = days.filter(d => d.v.length).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const R = {}, W = {};
  let pr = null;

  L.forEach(d => {
    const r = one(d, P);
    R[d.id] = r;
    r.t0 = ep(d.date) + r.s0;
    r.t1 = ep(d.date) + r.e1;
    r.run = 1;

    if (pr) {
      if (pr.d.date === addD(d.date, -1)) r.run = pr.run + 1;
      const g = r.t0 - pr.t1;
      if (g < P.rep) r.al.push({ lv: "r", t: "Repos quotidien de " + hh(Math.max(0, g)) + " (< " + hh(P.rep) + ") après la journée du " + fd(pr.d.date) });
    }
    if (r.run > P.cons) r.al.push({ lv: "r", t: r.run + "e jour consécutif travaillé : repos hebdomadaire non respecté (max " + P.cons + " jours)." });
    pr = r;

    const k = mon(d.date), w = W[k] || (W[k] = { tte: 0, bus: 0, vl: 0, cup: 0, dbl: 0, al: [] });
    w.tte += r.tte; w.bus += r.bus; w.vl += r.vl; w.cup += r.cup;
    if (r.dbl) w.dbl++;
  });

  Object.keys(W).forEach(k => {
    const w = W[k];
    let s = 0;
    if (w.tte > P.wk) w.al.push({ lv: "r", t: "TTE de la semaine : " + hh(w.tte) + " > " + hh(P.wk) + " max." });
    else if (w.tte > P.wk - 240) w.al.push({ lv: "o", t: "TTE de la semaine : " + hh(w.tte) + ", il reste moins de 4 h avant " + hh(P.wk) + "." });
    for (let i = 0; i < 12; i++) s += (W[addD(k, -7 * i)] || { tte: 0 }).tte;
    w.avg = Math.round(s / 12);
    if (w.avg > P.avg) w.al.push({ lv: "r", t: "Moyenne de " + hh(w.avg) + " par semaine sur 12 semaines > " + hh(P.avg) + " max." });
  });
  return { R, W };
}

// ---- Import de plannings (Texte, CSV, JSON) ----
const pT = s => { const m = /(\d{1,2})\s*[:hH]\s*(\d{2})/.exec(String(s || "")); return m ? p(+m[1] % 24) + ":" + m[2] : ""; };

function pDate(s) {
  let m = /(\d{4})-(\d{2})-(\d{2})/.exec(s), x = "";
  if (m) x = m[0];
  else if (m = /(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?/.exec(s)) {
    let y = m[3] ? +m[3] : new Date().getFullYear();
    if (y < 100) y += 2000;
    x = y + "-" + p(+m[2]) + "-" + p(+m[1]);
  }
  return x && !isNaN(dd(x)) && ds(dd(x)) === x ? x : "";
}

function cleanDay(o) {
  if (!o || !/^\d{4}-\d{2}-\d{2}$/.test(o.date || "")) return null;
  const v = (o.v || []).map(x => ({
    s: pT(x.s), e: pT(x.e),
    b: Math.max(0, Math.round(+x.b || 0)),
    l: Math.max(0, Math.round(+x.l || 0))
  })).filter(x => x.s && x.e);
  if (!v.length) return null;
  return {
    id: String(o.id || uid()),
    date: o.date,
    v,
    ln: (o.ln || []).filter(x => x && String(x.n || "").trim()).map(x => ({
      n: String(x.n).trim().slice(0, 40),
      m: Math.max(0, Math.round(+x.m || 0))
    }))
  };
}

function parseTxt(t) {
  const T = t.trim(), M = {};
  if (/^[\[{]/.test(T)) {
    const o = JSON.parse(T);
    return (Array.isArray(o) ? o : o.days || []).map(cleanDay).filter(Boolean);
  }
  const add = (date, v, ln) => {
    const d = M[date] || (M[date] = { id: uid(), date, v: [], ln: [] });
    if (v) d.v.push(v);
    if (ln) {
      const z = d.ln.find(x => x.n === ln.n);
      if (z) z.m += ln.m;
      else d.ln.push(ln);
    }
  };

  const rows = T.split(/\r?\n/).filter(x => x.trim());
  if (rows.length && (/;/.test(rows[0]) || /^date\s*,/i.test(rows[0]))) {
    const sep = /;/.test(rows[0]) ? ";" : ",";
    const H = rows[0].toLowerCase().split(sep).map(x => x.trim());
    const hasH = H.some(x => /^date/.test(x));
    const ix = { date: 0, s: 1, e: 2, b: 3, l: 4, n: 5, m: 6 };

    if (hasH) H.forEach((h, i) => {
      if (/^date/.test(h)) ix.date = i;
      else if (/^d[ée]but|^start/.test(h)) ix.s = i;
      else if (/^fin|^end/.test(h)) ix.e = i;
      else if (/^bus/.test(h)) ix.b = i;
      else if (/^vl/.test(h)) ix.l = i;
      else if (/^ligne|^line/.test(h)) ix.n = i;
      else if (/^dur/.test(h)) ix.m = i;
    });

    rows.slice(hasH ? 1 : 0).forEach(r => {
      const c = r.split(sep).map(x => x.trim()), date = pDate(c[ix.date] || "");
      if (!date) return;
      const s = pT(c[ix.s]), e = pT(c[ix.e]);
      let b = pd(c[ix.b]), l = pd(c[ix.l]);
      if (s && e) {
        if (!b && !l) b = lenMin(s, e);
        add(date, { s, e, b, l });
      }
      const n = (c[ix.n] || "").trim();
      if (n) add(date, null, { n, m: pd(c[ix.m]) || b + l });
    });
  } else {
    let cur = "";
    rows.forEach(r => {
      const dt = pDate(r);
      if (dt) cur = dt;
      if (!cur) return;
      const re = /(\d{1,2}\s*[:hH]\s*\d{2})\s*(?:-|–|—|à|au|a)\s*(\d{1,2}\s*[:hH]\s*\d{2})/gi;
      const vl = /\bVL\b|relève/i.test(r);
      let m, tot = 0;
      while (m = re.exec(r)) {
        const s = pT(m[1]), e = pT(m[2]), n = lenMin(s, e);
        tot += n;
        add(cur, { s, e, b: vl ? 0 : n, l: vl ? n : 0 });
      }
      const ln = /ligne\s*([\w-]+)/i.exec(r) || /\b(scolaire|express|nuit)\b/i.exec(r);
      if (tot && ln) add(cur, null, { n: /^ligne/i.test(ln[0]) ? "Ligne " + ln[1] : ln[1], m: tot });
    });
  }
  return Object.values(M).map(cleanDay).filter(Boolean);
}

// ---- Saisie & Vues Temps de travail ----
function openDay(date, d) {
  TF = d
    ? { id: d.id, date: d.date, v: d.v.map(v => ({ s: v.s, e: v.e, b: durS(v.b), l: durS(v.l) })), ln: d.ln.map(x => ({ n: x.n, m: durS(x.m) })) }
    : { id: null, date: date || ymd(new Date()), v: [{ s: "", e: "", b: "", l: "" }], ln: [] };
  S.v = "dayf"; S.del = null; render();
}

function tf2day() {
  return {
    id: "~",
    date: TF.date,
    v: TF.v.filter(v => v.s && v.e).map(v => {
      let b = pd(v.b), l = pd(v.l);
      if (!String(v.b).trim() && !String(v.l).trim()) b = lenMin(v.s, v.e);
      return { s: v.s, e: v.e, b, l };
    }),
    ln: TF.ln.filter(x => x.n.trim()).map(x => ({ n: x.n.trim(), m: pd(x.m) }))
  };
}

async function saveDay() {
  const d = tf2day();
  if (!d.date) return toast("Indiquez la date");
  if (!d.v.length) return toast("Ajoutez au moins une vacation (début et fin)");
  if (DB.days.some(x => x.date === d.date && x.id !== TF.id)) return toast("Une journée existe déjà à cette date : modifiez-la");
  d.id = TF.id || uid();
  DB.days = TF.id ? DB.days.map(x => x.id === TF.id ? d : x) : [...DB.days, d];
  await seal();
  toast("Journée enregistrée");
  S.wo = Math.round((ep(mon(d.date)) - ep(mon(ymd(new Date())))) / 10080);
  S.tv = "w"; S.v = "time"; TF = null; render();
}

function tpv() {
  const e = $("#tpv");
  if (!e) return;
  const d = tf2day();
  e.innerHTML = d.date ? sumHtml(an([...DB.days.filter(z => z.id !== TF.id), d]).R["~"] || { vs: [] }) : "";
}

const alH = a => '<div class="al ' + a.lv + '"><b>' + (a.lv === "r" ? "Anomalie" : "À surveiller") + "</b> · " + esc(a.t) + "</div>";
const bdg = r => (r.dim ? '<span class="bd i">Dimanche</span>' : "") +
  (r.fer ? '<span class="bd i">' + esc(r.fer) + "</span>" : "") +
  (r.dbl ? '<span class="bd i">Double vacation</span>' : "") +
  (r.al.some(a => a.lv === "r") ? '<span class="bd r">Anomalie</span>' : r.al.length ? '<span class="bd o">À surveiller</span>' : "");

const sumHtml = r => r.vs.length
  ? bdg(r) + '<div class="m">TTE <b>' + hh(r.tte) + "</b> · amplitude " + hh(r.amp) + " · Bus " + hh(r.bus) + " · VL " + hh(r.vl) + " · coupure " + hh(r.cup) + "</div>" + r.al.map(alH).join("")
  : '<p class="m">Aucune vacation complète.</p>';

function viewTime() {
  const seg = '<div class="seg">' + [["w", "Semaine"], ["s", "Stats"], ["i", "Import"]]
    .map(t => '<button data-a="tv" data-v="' + t[0] + '" class="' + (S.tv === t[0] ? "on" : "") + '">' + t[1] + "</button>").join("") + "</div>";
  return "<h2>Temps de travail</h2>" + seg + (S.tv === "s" ? tStats() : S.tv === "i" ? tImp() : tWeek());
}

function tWeek() {
  const A = an(DB.days), m0 = addD(mon(ymd(new Date())), 7 * S.wo), P = DB.rules, w = A.W[m0] || { tte: 0, dbl: 0, avg: 0, al: [] };
  let h = '<button class="pri wide" data-a="newday">+ Saisir une journée</button>' +
    '<div class="seg" style="margin-top:12px"><button data-a="wo" data-v="-1" aria-label="Semaine précédente">‹</button>' +
    '<button data-a="wo0">' + fd(m0) + " – " + fd(addD(m0, 6)) + '</button>' +
    '<button data-a="wo" data-v="1" aria-label="Semaine suivante">›</button></div>' +
    '<div class="hero"><small>TTE de la semaine</small><b>' + hh(w.tte) + "</b><small>Restant avant " + hh(P.wk) + " : " +
    hh(P.wk - w.tte) + " · " + w.dbl + " double vacation" + (w.dbl > 1 ? "s" : "") +
    (w.avg ? " · moyenne 12 sem. " + hh(w.avg) : "") + "</small></div>" + w.al.map(alH).join("");

  for (let i = 0; i < 7; i++) {
    const dt = addD(m0, i), d = DB.days.find(z => z.date === dt), r = d && A.R[d.id];
    const lab = dd(dt).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
    if (r) {
      h += '<div class="card w"><div><b>' + lab + '</b><div class="m">' + r.vs.join(" · ") +
        (d.ln.length ? " · " + esc(d.ln.map(x => x.n).join(", ")) : "") +
        '</div></div><button class="sm" data-a="editday" data-id="' + d.id + '">Modifier</button><div style="flex-basis:100%">' + sumHtml(r) + "</div></div>";
    } else {
      const f = fer(dt);
      h += '<div class="card"><div><b>' + lab + '</b><div class="m">Repos' + (dd(dt).getUTCDay() === 0 ? " · dimanche" : "") +
        (f ? " · " + esc(f) : "") + '</div></div><button class="sm" data-a="newday" data-d="' + dt + '">Saisir</button></div>';
    }
  }
  return h;
}

function tStats() {
  const A = an(DB.days), n = new Date(), t = ymd(n), o = S.so;
  let a, b, lab;
  if (S.sp === "w") { a = addD(mon(t), 7 * o); b = addD(a, 6); lab = fd(a) + " – " + fd(b); }
  else if (S.sp === "m") {
    const x = new Date(Date.UTC(n.getFullYear(), n.getMonth() + o, 1));
    a = ds(x); b = ds(new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)));
    lab = x.toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  } else {
    const y = n.getFullYear() + o; a = y + "-01-01"; b = y + "-12-31"; lab = String(y);
  }

  const L = DB.days.filter(d => d.date >= a && d.date <= b && A.R[d.id]);
  const g = { tte: 0, bus: 0, vl: 0, cup: 0, dbl: 0, dim: 0, fer: 0 }, ln = {};
  L.forEach(d => {
    const r = A.R[d.id];
    g.tte += r.tte; g.bus += r.bus; g.vl += r.vl; g.cup += r.cup;
    if (r.dbl) g.dbl++; if (r.dim) g.dim++; if (r.fer) g.fer++;
    d.ln.forEach(x => { const z = ln[x.n] || (ln[x.n] = { m: 0, n: 0 }); z.m += x.m; z.n++; });
  });

  const K = [
    ["TTE total", hh(g.tte)], ["Services", L.length], ["Conduite Bus", hh(g.bus)], ["Conduite VL", hh(g.vl)],
    ["Coupures", hh(g.cup)], ["Doubles vacations", g.dbl], ["Dimanches travaillés", g.dim], ["Jours fériés travaillés", g.fer]
  ];
  const Ls = Object.entries(ln).sort((x, y) => y[1].m - x[1].m);

  return '<div class="seg" style="margin-top:12px">' + [["w", "Semaine"], ["m", "Mois"], ["y", "Année"]]
    .map(t => '<button data-a="sp" data-v="' + t[0] + '" class="' + (S.sp === t[0] ? "on" : "") + '">' + t[1] + "</button>").join("") +
    '</div><div class="seg"><button data-a="so" data-v="-1" aria-label="Période précédente">‹</button><button data-a="so0">' + lab +
    '</button><button data-a="so" data-v="1" aria-label="Période suivante">›</button></div><div class="grid">' +
    K.map(k => '<div class="kpi"><small>' + k[0] + "</small><b>" + k[1] + "</b></div>").join("") +
    '</div><p class="m">La coupure est comptée au TTE à hauteur de ' + DB.rules.cp + " % (modifiable dans Réglages).</p><h3>Par ligne</h3>" +
    (Ls.length ? Ls.map(x => '<div class="card"><b>' + esc(x[0]) + '</b><span class="r"><b>' + hh(x[1].m) + '</b><div class="m">' + x[1].n + " service" + (x[1].n > 1 ? "s" : "") + "</div></span></div>").join("") : '<p class="m">Aucune ligne saisie sur cette période.</p>');
}

function tImp() {
  let h = '<h3>Coller un planning ou importer un fichier</h3>' +
    '<div class="hint">Collez un planning texte (ex: <code>15/03 06:00-10:30 Ligne 4</code>) ou importez un fichier CSV / JSON.</div>' +
    '<textarea id="timp" rows="6" placeholder="Collez votre planning ici...">' + esc(S.ptxt || "") + '</textarea>' +
    '<label class="f">Ou choisir un fichier (.csv, .json, .txt)<input type="file" id="tfile" accept=".csv,.json,.txt,text/*"></label>' +
    '<button class="sec" data-a="tparse">Analyser le planning</button>';

  if (S.pr && S.pr.length) {
    h += "<h3>" + S.pr.length + " journée" + (S.pr.length > 1 ? "s" : "") + " détectée" + (S.pr.length > 1 ? "s" : "") + "</h3>" +
      S.pr.slice(0, 31).map(d => {
        const r = one(d, DB.rules);
        return '<div class="card"><div><b>' + fd(d.date) + '</b><div class="m">' + r.vs.join(" · ") + " · TTE " + hh(r.tte) + '</div></div>' +
          (r.al.length ? '<span class="bd ' + (r.al.some(a => a.lv === "r") ? "r" : "o") + '">Alerte</span>' : "") + "</div>";
      }).join("") +
      '<button class="pri wide" data-a="timport">Importer (remplace les journées de même date)</button>';
  }
  return h;
}

function viewDayForm() {
  let h = "<h2>" + (TF.id ? "Modifier la journée" : "Nouvelle journée") + '</h2><label class="f">Date<input type="date" id="tfd" value="' + TF.date + '"></label><h3>Vacations</h3>';
  TF.v.forEach((v, i) => {
    h += '<div class="vc"><div class="two"><label class="f">Début<input type="time" data-t="v" data-r="' + i + '" data-f="s" value="' + v.s + '"></label>' +
      '<label class="f">Fin<input type="time" data-t="v" data-r="' + i + '" data-f="e" value="' + v.e + '"></label></div>' +
      '<div class="two3"><label class="f">Conduite Bus<input data-t="v" data-r="' + i + '" data-f="b" placeholder="2h30" value="' + esc(v.b) + '"></label>' +
      '<label class="f">Conduite VL<input data-t="v" data-r="' + i + '" data-f="l" placeholder="0h30" value="' + esc(v.l) + '"></label>' +
      '<button class="sm" data-a="delv" data-i="' + i + '" aria-label="Retirer la vacation">✕</button></div></div>';
  });
  h += '<button class="sec" data-a="addv">+ Ajouter une vacation</button>' +
    '<p class="m">Si Bus et VL sont vides, toute la vacation compte comme conduite Bus. L’écart entre deux vacations est la coupure.</p><h3>Lignes effectuées</h3>';

  TF.ln.forEach((x, i) => {
    h += '<div class="vc"><div class="two3"><label class="f">Ligne<input data-t="ln" data-r="' + i + '" data-f="n" placeholder="Ligne 1" value="' + esc(x.n) + '"></label>' +
      '<label class="f">Durée<input data-t="ln" data-r="' + i + '" data-f="m" placeholder="2h30" value="' + esc(x.m) + '"></label>' +
      '<button class="sm" data-a="dell" data-i="' + i + '" aria-label="Retirer la ligne">✕</button></div></div>';
  });
  h += '<button class="sec" data-a="addl">+ Ajouter une ligne</button><h3>Contrôle réglementaire</h3><div id="tpv"></div>' +
    '<button class="pri wide" data-a="saveday">Enregistrer la journée</button>';
  if (TF.id) h += '<button class="sec' + (S.del === TF.id ? " bad" : "") + '" data-a="delday">' + (S.del === TF.id ? "Confirmer la suppression" : "Supprimer cette journée") + "</button>";
  return h + '<button class="sec" data-a="canceld">Annuler</button>';
}

function rulesHtml() {
  return '<p class="m">Valeurs initiales proposées : à vérifier avec votre accord d’entreprise. Durées au format <code>10h30</code>.</p>' +
    RL.map(r => '<label class="f">' + r[1] + '<input id="r_' + r[0] + '" value="' + (r[2] === "d" ? durS(DB.rules[r[0]]) : DB.rules[r[0]]) + '"></label>').join("") +
    '<div class="seg"><button data-a="rsave">Enregistrer les règles</button><button data-a="rreset">Valeurs initiales</button></div>';
}
