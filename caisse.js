"use strict";

/* ============================================================================
   CAISSE.JS : Comptage pièces/billets, calcul du solde, dépôts & bilan
   ============================================================================ */

const D = [
  ["1 ct", 1], ["2 cts", 2], ["5 cts", 5], ["10 cts", 10], ["20 cts", 20], ["50 cts", 50],
  ["1 €", 100], ["2 €", 200], ["5 €", 500], ["10 €", 1000], ["20 €", 2000]
];

let C = D.map(() => 0), FOND = 9000, DT = null, EDIT = null, FM = null;

// Recalcule chronologiquement le solde et les ventes à chaque opération
function ledger(skip, extra) {
  const ev = [];
  DB.entries.forEach(e => e.id !== skip && ev.push({ k: "c", e }));
  if (extra) ev.push({ k: "c", e: extra });
  DB.deposits.forEach(e => e.id !== skip && ev.push({ k: "d", e }));
  DB.adj.forEach(e => e.id !== skip && ev.push({ k: "a", e }));

  const order = { c: 0, d: 1, a: 2 };
  ev.sort((x, y) =>
    x.e.ts < y.e.ts ? -1 : x.e.ts > y.e.ts ? 1 : order[x.k] - order[y.k] || (x.e.id < y.e.id ? -1 : 1)
  );

  let B = 0;
  ev.forEach(x => {
    const e = x.e;
    if (x.k === "c") {
      x.s = e.net - B;
      B = e.net;
    } else if (x.k === "d") {
      B -= e.amt;
    } else {
      B += e.amt;
    }
    x.b = B;
  });
  return { ev, B };
}

function cardOp(x) {
  const e = x.e, c = S.del === e.id, k = x.k;
  const w = new Date(e.ts).toLocaleString("fr-FR", {
    weekday: "short", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
  });
  let sub, r, lab, cl = "";
  if (k === "c") {
    sub = "Physique " + fmt(e.total) + " · net " + fmt(e.net);
    r = (x.s > 0 ? "+" : "") + fmt(x.s);
    lab = x.s < 0 ? "écart" : "ventes";
    cl = x.s < 0 ? "neg" : "";
  } else if (k === "d") {
    sub = "Remise de ventes";
    r = "−" + fmt(e.amt);
    lab = "déposé";
  } else {
    sub = "Ajustement" + (e.note ? " : " + esc(e.note) : "");
    r = (e.amt < 0 ? "−" : "+") + fmt(Math.abs(e.amt));
    lab = "solde";
  }
  return '<div class="card"><div><b>' + (k === "c" ? "Comptage" : k === "d" ? "Dépôt" : "Ajustement") + " · " + w +
    '</b><div class="m">' + sub + " · solde après " + fmt(x.b) + '</div></div><div class="r"><b class="' + cl + '">' +
    r + '</b><div class="m">' + lab + '</div><div><button class="sm" data-a="edit" data-k="' + k + '" data-id="' +
    e.id + '">Modifier</button><button class="sm' + (c ? " bad" : "") + '" data-a="del" data-k="' + k + '" data-id="' +
    e.id + '">' + (c ? "Confirmer" : "Suppr.") + "</button></div></div></div>";
}

function viewCount() {
  if (!DT) DT = nowStr();
  if (!EDIT) FOND = DB.fond;
  let h = "<h2>" + (EDIT ? "Modifier un comptage" : "Comptage de la caisse") + "</h2>";
  if (EDIT) h += '<button class="sec" data-a="cancel">Annuler la modification</button>';
  else h += '<div class="hint">Comptez les pièces et billets présents dans votre tiroir. Le fond de caisse (' + fmt(FOND) + ') est automatiquement déduit.</div>';

  h += '<label class="f">Date et heure<input type="datetime-local" id="dt" value="' + DT + '"></label>';
  h += '<div class="card"><span>Fond de caisse déduit</span><b>' + fmt(FOND) + "</b></div><h3>Pièces</h3>";

  D.forEach((d, i) => {
    if (i === 8) h += "<h3>Billets</h3>";
    h += '<div class="row"><b>' + d[0] + '</b><button data-a="m" data-i="' + i + '" aria-label="Moins">−</button>' +
      '<input data-i="' + i + '" inputmode="numeric" placeholder="0" value="' + (C[i] || "") + '">' +
      '<button data-a="p" data-i="' + i + '" aria-label="Plus">+</button><span id="s' + i + '"></span></div>';
  });

  return h + '<div class="bar"><div><small>Total physique</small><b id="tot"></b></div>' +
    '<div><small>Recette nette</small><b id="net"></b></div>' +
    '<button class="pri" data-a="save">' + (EDIT ? "Enregistrer" : "Clôturer") + '</button><p class="m" id="ns"></p></div>';
}

function viewDash() {
  const n = new Date(), t = ymd(n), y = t.slice(0, 4), m = new Date(n);
  m.setDate(n.getDate() - ((n.getDay() + 6) % 7));
  const w0 = ymd(m);
  m.setDate(m.getDate() + 6);
  const w1 = ymd(m);

  const L = ledger();
  const sm = (k, f) => L.ev.filter(x => x.k === k && f(x.e.ts.slice(0, 10))).reduce((a, x) => a + (k === "c" ? x.s : x.e.amt), 0);
  const vs = f => sm("c", f), ds = f => sm("d", f);

  const K = [
    ["Aujourd’hui", vs(d => d === t)],
    ["Cette semaine", vs(d => d >= w0 && d <= w1)],
    ["Ce mois", vs(d => d.slice(0, 7) === t.slice(0, 7))],
    ["Cumul ventes " + y, vs(d => d.slice(0, 4) === y)]
  ];

  let h = '<h2>Bilan</h2><div class="hero"><small>Solde de ventes en caisse</small><b>' + fmt(L.B) +
    "</b><small>+ fond " + fmt(DB.fond) + " = " + fmt(L.B + DB.fond) +
    ' attendus au total dans le tiroir</small></div><button class="pri wide" data-a="newdep">Déposer mes ventes</button>' +
    '<div class="grid" style="margin-top:12px">' +
    K.map(k => '<div class="kpi"><small>' + k[0] + '</small><b class="' + (k[1] < 0 ? "neg" : "") + '">' + fmt(k[1]) + "</b></div>").join("") +
    '<div class="kpi" style="grid-column:1/-1"><small>Déjà déposé en ' + y + "</small><b>" + fmt(ds(d => d.slice(0, 4) === y)) + "</b></div></div><h3>Mois de " + y + "</h3>";

  for (let i = 1; i <= 12; i++) {
    const k = y + "-" + p(i), v = vs(d => d.slice(0, 7) === k), q = ds(d => d.slice(0, 7) === k);
    h += '<div class="card"><span>' + new Date(+y, i - 1, 1).toLocaleDateString("fr-FR", { month: "long" }) +
      '</span><span class="r"><b class="' + (v < 0 ? "neg" : "") + '">' + fmt(v) + "</b>" +
      (q ? '<div class="m">déposé ' + fmt(q) + "</div>" : "") + "</span></div>";
  }
  return h;
}

function viewDeps() {
  const L = ledger(), D1 = L.ev.filter(x => x.k === "d").reverse(), A = L.ev.filter(x => x.k === "a").reverse();
  return '<h2>Dépôts & Ajustements</h2><div class="hint">Enregistrez ici vos remises de recettes (dépôts) ou corrigez un écart de caisse (ajustement).</div>' +
    '<p class="m">Solde de ventes actuel : <b>' + fmt(L.B) + '</b></p>' +
    '<button class="pri wide" data-a="newdep">Déposer mes ventes</button>' +
    '<button class="sec" data-a="newadj">Ajuster le solde (écart / erreur)</button>' +
    '<h3>Dépôts effectués</h3>' + (D1.length ? D1.map(cardOp).join("") : '<p class="m">Aucun dépôt enregistré.</p>') +
    '<h3>Ajustements du solde</h3>' + (A.length ? A.map(cardOp).join("") : '<p class="m">Aucun ajustement.</p>');
}

function viewHist() {
  const E = ledger().ev.reverse();
  return "<h2>Historique</h2>" + (E.length ? E.map(cardOp).join("") : '<p class="m">Aucune opération enregistrée. Commencez par compter votre caisse dans l’onglet Caisse.</p>');
}

function viewDepForm() {
  const B = ledger(FM.id).B;
  return "<h2>" + (FM.id ? "Modifier le dépôt" : "Déposer mes ventes") + '</h2><p class="m">Solde de ventes en caisse : <b>' + fmt(B) +
    '</b></p><label class="f">Date et heure<input type="datetime-local" id="fdt" value="' + FM.ts +
    '"></label><label class="f">Montant déposé (€)<input id="famt" inputmode="decimal" placeholder="0,00" value="' +
    (FM.amt ? eu(FM.amt) : "") + '"></label><button class="sec" data-a="all">Tout déposer (' + fmt(Math.max(0, B)) +
    ')</button><div class="card" id="pv"></div><button class="pri wide" data-a="savedep">Enregistrer le dépôt</button>' +
    '<button class="sec" data-a="cancelform">Annuler</button>';
}

function viewAdjForm() {
  return "<h2>" + (FM.id ? "Modifier l’ajustement" : "Ajuster le solde") +
    '</h2><div class="hint">À utiliser pour corriger une erreur ou un écart de caisse. Un ajustement modifie le solde sans compter comme une vente.</div>' +
    '<label class="f">Date et heure<input type="datetime-local" id="fdt" value="' + FM.ts +
    '"></label><div class="seg"><button data-a="sign" data-v="1" class="' + (FM.sign > 0 ? "on" : "") +
    '">+ Ajouter</button><button data-a="sign" data-v="-1" class="' + (FM.sign < 0 ? "on" : "") +
    '">− Retirer</button></div><label class="f">Montant (€)<input id="famt" inputmode="decimal" placeholder="0,00" value="' +
    (FM.amt ? eu(FM.amt) : "") + '"></label><label class="f">Motif (facultatif)<input id="fnote" maxlength="80" placeholder="Ex: erreur rendu monnaie" value="' +
    esc(FM.note) + '"></label><div class="card" id="pv"></div><button class="pri wide" data-a="saveadj">Enregistrer l’ajustement</button>' +
    '<button class="sec" data-a="cancelform">Annuler</button>';
}

function upd() {
  let T = 0;
  D.forEach((d, i) => {
    const s = C[i] * d[1];
    T += s;
    $("#s" + i).textContent = fmt(s);
  });
  const n = T - FOND;
  $("#tot").textContent = fmt(T);
  $("#net").textContent = fmt(n);
  $("#net").className = n < 0 ? "neg" : "";
  const x = ledger(EDIT, { id: "~", ts: DT || nowStr(), net: n }).ev.find(z => z.e.id === "~");
  $("#ns").textContent = (x.s < 0 ? "Écart par rapport au solde attendu : " : "Nouvelles ventes depuis le dernier comptage : ") + fmt(x.s);
}

function pv() {
  const e = $("#pv");
  if (!e) return;
  const B = ledger(FM.id).B;
  e.textContent = S.v === "depf"
    ? "Solde de ventes après ce dépôt : " + fmt(B - FM.amt)
    : "Solde actuel " + fmt(B) + " → après correction " + fmt(B + FM.sign * FM.amt);
}

async function saveCount() {
  if (!DT) { toast("Indiquez la date et l’heure"); return; }
  const q = [...C], total = q.reduce((a, n, i) => a + n * D[i][1], 0);
  const e = { id: EDIT || uid(), ts: DT, q, fond: FOND, total, net: total - FOND };
  if (EDIT) DB.entries = DB.entries.map(x => x.id === EDIT ? e : x);
  else DB.entries.push(e);
  await seal();
  toast("Comptage enregistré");
  C = D.map(() => 0); EDIT = null; DT = null; S.v = "dash"; render();
}

async function saveFM(k) {
  if (!FM.ts) { toast("Indiquez la date et l’heure"); return; }
  if (FM.amt <= 0) { toast("Indiquez un montant"); return; }
  const e = { id: FM.id || uid(), ts: FM.ts, amt: k === "d" ? FM.amt : FM.sign * FM.amt };
  if (k === "a") e.note = FM.note.trim();
  const K = k === "d" ? "deposits" : "adj";
  DB[K] = FM.id ? DB[K].map(x => x.id === FM.id ? e : x) : [...DB[K], e];
  await seal();
  toast(k === "d" ? "Dépôt enregistré" : "Ajustement enregistré");
  FM = null; S.v = "dash"; render();
}

function openFM(v, x) {
  FM = x
    ? { id: x.id, ts: x.ts, amt: Math.abs(x.amt), sign: x.amt < 0 ? -1 : 1, note: x.note || "" }
    : { id: null, ts: nowStr(), amt: 0, sign: 1, note: "" };
  S.v = v; S.del = null; render();
}
