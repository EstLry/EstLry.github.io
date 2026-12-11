"use strict";

/* ============================================================================
   STORAGE.JS : Stockage local chiffré (AES-GCM 256 + PBKDF2) & Exports CSV
   ============================================================================ */

const $ = s => document.querySelector(s);
const p = n => String(n).padStart(2, "0");
const ymd = d => d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
const nowStr = () => { const d = new Date(); return ymd(d) + "T" + p(d.getHours()) + ":" + p(d.getMinutes()); };
const fmt = c => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const cents = v => Math.round((parseFloat(String(v).replace(",", ".")) || 0) * 100);
const eu = c => (c / 100).toFixed(2).replace(".", ",");
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

const LS = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
};

let KEY = null, SALT = null, DB = null;

const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = b => { let s = ""; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

// Dérive une clé AES-256 à partir du code PIN et d'un sel aléatoire
async function derive(pin, salt) {
  const k = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 200000, hash: "SHA-256" },
    k,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

// Chiffre la base DB et l'enregistre dans localStorage
async function seal() {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, KEY, enc.encode(JSON.stringify(DB)));
  LS.set("caisse_data", JSON.stringify({ s: b64(SALT), i: b64(iv), c: b64(ct) }));
}

// Mise à niveau automatique des anciennes versions de données
function norm() {
  let c = false;
  if (!DB.days) { DB.days = []; c = true; }
  if (!DB.rules) { DB.rules = { ...RD }; c = true; }
  else if (Object.keys(RD).some(k => DB.rules[k] === undefined)) { DB.rules = { ...RD, ...DB.rules }; c = true; }
  if (!DB.deposits) { DB.deposits = []; c = true; }
  if (!DB.adj) { DB.adj = []; c = true; }
  if (!DB.v) { DB.v = 2; if (!DB.fond) DB.fond = 9000; c = true; }
  return c;
}

// Déchiffre les données au déverrouillage
async function unlock(pin) {
  const o = JSON.parse(LS.get("caisse_data"));
  const salt = unb64(o.s);
  const k = await derive(pin, salt);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(o.i) }, k, unb64(o.c));
  DB = JSON.parse(dec.decode(pt));
  KEY = k;
  SALT = salt;
  if (norm()) await seal();
}

// ---- Exports CSV propres et lisibles sous Excel ----
function cleanCsvCell(val) {
  return String(val || "").replace(/[;\n\r]/g, " ").replace(/^[=+\-@]/, "'$&").trim();
}

function csvCaisse() {
  const headers = [
    "Date", "Heure", "Opération", "Motif / Note",
    ...D.map(x => "Qté " + x[0]),
    "Total physique (€)", "Fond de caisse (€)", "Recette nette (€)",
    "Ventes générées (€)", "Mouvement dépôt/ajust. (€)", "Solde en caisse après (€)"
  ];
  const emptyCoins = D.map(() => "");
  const rows = ledger().ev.map(x => {
    const e = x.e, k = x.k, isCount = k === "c";
    const opLabel = isCount ? "Comptage" : (k === "d" ? "Dépôt" : "Ajustement");
    return [
      e.ts.slice(0, 10),
      e.ts.slice(11),
      opLabel,
      cleanCsvCell(e.note),
      ...(isCount ? e.q : emptyCoins),
      isCount ? eu(e.total) : "",
      isCount ? eu(e.fond) : "",
      isCount ? eu(e.net) : "",
      isCount ? eu(x.s) : "",
      isCount ? "" : eu(k === "d" ? -e.amt : e.amt),
      eu(x.b)
    ];
  });
  return [headers, ...rows].map(r => r.join(";")).join("\n");
}

function csvTemps() {
  const A = an(DB.days);
  const headers = [
    "Date", "Jour", "Férié", "Vacations", "Conduite Bus", "Conduite VL",
    "Coupure", "Amplitude", "TTE Total", "Lignes effectuées", "Alertes réglementaires"
  ];
  const rows = [...DB.days]
    .sort((a, b) => a.date < b.date ? -1 : 1)
    .map(d => {
      const r = A.R[d.id] || one(d, DB.rules);
      const jourSem = dd(d.date).toLocaleDateString("fr-FR", { weekday: "long", timeZone: "UTC" });
      const lignes = d.ln.map(x => x.n + (x.m ? " (" + durS(x.m) + ")" : "")).join(" / ");
      const alertes = r.al.map(a => (a.lv === "r" ? "[ANOMALIE] " : "[SURVEILLER] ") + a.t).join(" | ");
      return [
        d.date,
        jourSem,
        cleanCsvCell(r.fer),
        cleanCsvCell(r.vs.join(" / ")),
        durS(r.bus) || "0h00",
        durS(r.vl) || "0h00",
        durS(r.cup) || "0h00",
        durS(r.amp) || "0h00",
        durS(r.tte) || "0h00",
        cleanCsvCell(lignes),
        cleanCsvCell(alertes)
      ];
    });
  return [headers, ...rows].map(r => r.join(";")).join("\n");
}
