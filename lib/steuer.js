"use strict";
// Umsatzsteuer aus Rechnungstext (PDF-Text oder OCR) und Plausibilisierung von Netto/Steuer/Brutto.
// Alle Rechnungen intern in ganzen Cent.
const { toCents, fromCents } = require("./money");

const AMT = /-?\d{1,3}(?:[.\s]\d{3})+,\d{2}(?!\d)|-?\d+,\d{2}(?!\d)|-?\d{1,3}(?:,\d{3})+\.\d{2}(?!\d)|-?\d+\.\d{2}(?!\d)/g;
const PCT = /(\d{1,2}(?:[,.]\d{1,2})?)\s*%/g;
const KEY = /(MwSt|MWST|Mwst|\bUSt\b|\bUST\b|\bUst\b|Umsatzsteuer|Mehrwertsteuer|\bVAT\b|Steuerbetrag|Steuersumme|\bSteuer\b)/;
// Kennungen statt Beträge: USt-IdNr., Steuernummer, VAT-ID
const KENNUNG = /USt[-\s.]*Id|Ust[-\s.]*Id|Id[-\s.]*Nr|Ident|Steuer[-\s]?(nummer|nr)|St\.?[-\s]?Nr|VAT[-\s]*(ID|No|Reg)/gi;
const INKL = /\binkl\b|inklusive|enthalten|darin|beinhaltet/i;
const FREI = /§\s*19\s*UStG|Kleinunternehmer|Reverse[-\s]?Charge|Steuerschuldnerschaft des Leistungsempf|§\s*13\s?b|steuerfreie|umsatzsteuerfrei|innergemeinschaftliche Lieferung|nicht steuerbar|ohne\s+(USt|MwSt|Umsatzsteuer)/i;

const pctWert = (s) => Number(String(s).replace(",", "."));
function betraege(zeile) {
  // Prozentangaben entfernen, damit "19,00 %" nicht als Betrag zählt
  const ohne = zeile.replace(PCT, " ");
  return (ohne.match(AMT) || []).map((a) => toCents(a.replace(/\s/g, ""))).filter((c) => c != null);
}
function saetze(zeile) { const out = []; let m; PCT.lastIndex = 0; while ((m = PCT.exec(zeile))) { const p = pctWert(m[1]); if (p > 0 && p < 30) out.push(p); } return out; }
const nahe = (a, b, tol = 2) => Math.abs(a - b) <= tol;

// Steuerzeilen auswerten: [{ satz, basis, steuer, quelle }]
function steuerzeilen(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const roh = lines[i];
    if (!KEY.test(roh)) continue;
    const z = roh.replace(KENNUNG, " ");
    if (!KEY.test(z)) continue; // nur Kennung (USt-IdNr. ...)
    let amts = betraege(z);
    const ps = saetze(z);
    const p = ps.length ? ps[ps.length - 1] : null;
    const inkl = INKL.test(z);
    if (!amts.length && i + 1 < lines.length && !KEY.test(lines[i + 1])) amts = betraege(lines[i + 1]); // Tabellenkopf, Betrag in der Folgezeile
    if (!amts.length) { if (p != null) out.push({ satz: p, basis: null, steuer: null, quelle: "nur Satz" }); continue; }
    let e = null;
    if (p != null && amts.length >= 2) {
      // Paar (Basis, Steuer) oder (Brutto, Steuer) über den Satz finden
      for (let a = 0; a < amts.length && !e; a++) for (let b = 0; b < amts.length && !e; b++) {
        if (a === b) continue;
        const basis = amts[a], st = amts[b];
        if (nahe(Math.round((basis * p) / 100), st)) e = { satz: p, basis, steuer: st, quelle: "Basis × Satz" };
        else if (inkl && nahe(Math.round((basis * p) / (100 + p)), st)) e = { satz: p, basis: basis - st, steuer: st, quelle: "inkl. Brutto" };
      }
    }
    if (!e && inkl && p != null && amts.length === 1) {
      const br = amts[0]; const st = Math.round((br * p) / (100 + p));
      // „darin MwSt 19 %: 7,10“: der Betrag kann auch die enthaltene Steuer selbst sein (Abgleich in ermitteln)
      e = { satz: p, basis: br - st, steuer: st, quelle: "aus Brutto berechnet", brutto: br, alt_steuer: br };
    }
    if (!e) e = { satz: p, basis: null, steuer: amts[amts.length - 1], quelle: "Steuerzeile" };
    out.push(e);
  }
  return out;
}

// Ergebnis in r (Felder netto/steuer/brutto als Text "123.45") ergänzen und plausibilisieren
function ermitteln(text, r) {
  const hin = r.hinweise || (r.hinweise = []);
  const N = toCents(r.netto), B = toCents(r.brutto);
  const zeilen = steuerzeilen(text);
  const mitSatz = zeilen.filter((z) => z.satz != null && z.steuer != null);
  const ohneSatz = zeilen.filter((z) => z.satz == null && z.steuer != null && z.steuer !== B);
  // je Satz die letzte Angabe (Rechnungen wiederholen Summen), danach summieren
  const jeSatz = new Map(); for (const z of mitSatz) if (z.steuer !== B || z.quelle === "aus Brutto berechnet") jeSatz.set(z.satz, z);
  const kandidaten = [];
  if (jeSatz.size) kandidaten.push({ c: [...jeSatz.values()].reduce((s, z) => s + z.steuer, 0), wie: jeSatz.size > 1 ? "Summe der Steuersätze" : "Steuerzeile" });
  if (ohneSatz.length) kandidaten.push({ c: ohneSatz[ohneSatz.length - 1].steuer, wie: "Steuersumme" });
  for (const z of zeilen) if (z.steuer != null) kandidaten.push({ c: z.steuer, wie: "Steuerzeile" });
  const erwartet = N != null && B != null ? B - N : null;
  // enthaltene Steuer („darin/inkl. MwSt x %: Betrag“): passt der Betrag zu Brutto − Netto, ist er die Steuer
  for (const z of zeilen) if (z.alt_steuer != null && erwartet != null && nahe(z.alt_steuer, erwartet, 1) && !nahe(z.steuer, erwartet, 1)) {
    z.steuer = z.alt_steuer; z.basis = N; delete z.brutto; z.quelle = "enthaltene Steuer";
    kandidaten.unshift({ c: z.steuer, wie: "enthaltene Steuer" });
  }
  let S = null, wie = null;
  if (erwartet != null) {
    const k = kandidaten.find((x) => nahe(x.c, erwartet, 1));
    if (k) { S = k.c; wie = k.wie; }
    else if (!kandidaten.length || FREI.test(text)) { S = erwartet; wie = "Brutto − Netto"; if (erwartet !== 0) hin.push("Steuer aus Brutto − Netto berechnet"); }
    else { S = kandidaten[0].c; wie = kandidaten[0].wie; }
  } else if (kandidaten.length) { S = kandidaten[0].c; wie = kandidaten[0].wie; }
  if (S == null) {
    const nurSatz = zeilen.find((z) => z.satz != null);
    if (nurSatz && N != null) { S = Math.round((N * nurSatz.satz) / 100); wie = `Netto × ${nurSatz.satz} %`; hin.push(`Steuer aus Netto × ${String(nurSatz.satz).replace(".", ",")} % berechnet`); }
    else if (nurSatz && B != null && INKL.test(text)) { S = Math.round((B * nurSatz.satz) / (100 + nurSatz.satz)); wie = `aus Brutto (${nurSatz.satz} %)`; hin.push("Steuer aus Bruttobetrag berechnet (inkl. USt)"); }
    else if (FREI.test(text)) { S = 0; wie = "steuerfrei"; hin.push("Keine Umsatzsteuer ausgewiesen (steuerfrei, §19 UStG oder Reverse-Charge)"); }
  }
  if (S != null) r.steuer = fromCents(S);
  // fehlende Summen ergänzen
  const ausBrutto = zeilen.find((z) => z.brutto != null);
  if (r.brutto == null && ausBrutto) r.brutto = fromCents(ausBrutto.brutto);
  const B2 = toCents(r.brutto);
  if (r.netto == null && jeSatz.size && [...jeSatz.values()].every((z) => z.basis != null)) {
    const nb = [...jeSatz.values()].reduce((s, z) => s + z.basis, 0);
    if (B2 == null || S == null || nb + S === B2) { r.netto = fromCents(nb); hin.push("Netto aus Steuerzeile übernommen"); }
  }
  if (r.netto == null && toCents(r.brutto) != null && S != null) { r.netto = fromCents(toCents(r.brutto) - S); hin.push("Netto aus Brutto − Steuer berechnet"); }
  if (r.brutto == null && toCents(r.netto) != null && S != null) { r.brutto = fromCents(toCents(r.netto) + S); hin.push("Brutto aus Netto + Steuer berechnet"); }
  if (jeSatz.size) r.steuer_saetze = [...jeSatz.values()].map((z) => ({ satz: z.satz, basis: z.basis != null ? fromCents(z.basis) : null, steuer: fromCents(z.steuer) }));
  r.steuer_quelle = wie;
  return r;
}

// E-Rechnung: Steuer aus Gesamtsumme, sonst aus den Steueraufschlüsselungen bzw. Brutto − Netto
function xmlErgaenzen(d, aufschl) {
  const hin = d.hinweise || (d.hinweise = []);
  const N = toCents(d.netto), B = toCents(d.brutto);
  let S = toCents(d.steuer);
  const summe = aufschl.filter((x) => x.steuer != null).reduce((s, x) => s + toCents(x.steuer), 0);
  if (S == null && aufschl.length) { S = summe; hin.push("Steuer aus Steueraufschlüsselung summiert"); }
  if (S == null && N != null && B != null) { S = B - N; hin.push("Steuer aus Brutto − Netto berechnet"); }
  if (S != null) d.steuer = fromCents(S);
  if (aufschl.length) d.steuer_saetze = aufschl;
  if (N != null && B != null && S != null && N + S !== B) hin.push("Summenprüfung Netto + Steuer ≠ Brutto");
  return d;
}
module.exports = { ermitteln, steuerzeilen, xmlErgaenzen };
