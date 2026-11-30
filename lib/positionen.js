"use strict";
// Rechnungspositionen aus PDF-Text und Scans erkennen
// 1. Layout: Textbausteine mit Koordinaten (pdf.js bzw. Tesseract-Wörter) -> Zeilen -> Zellen; Spalten über die Kopfzeile
//    (Pos., Bezeichnung, Menge, Einheit, Einzelpreis, Gesamt, USt) zuordnen; mehrseitig, Folgezeilen = Beschreibungstext
// 2. Rückfall ohne Kopfzeile: Zeilenmuster „Text Menge [Einheit] Einzelpreis Gesamt“ mit Rechenprüfung
// 3. Plausibilität: Summe der Positionen gegen Netto (bzw. Brutto); Abweichungen als Hinweis
const { toCents, fromCents, fmtDe } = require("./money");

const KOPF = [
  ["pos", /^(pos(ition)?\.?|nr\.?|lfd\.?(\s*nr\.?)?|#)$/i],
  ["artnr", /^(art(ikel)?\.?[\s-]*nr\.?|artikelnummer|art\.?-?nr\.?|sku|material(nummer)?|best\.?-?nr\.?)$/i],
  ["menge", /^(menge|anzahl|anz\.?|stk\.?|stück|qty|quantity|std\.?|stunden|stückzahl)$/i],
  ["einheit", /^(einheit|me|eh|unit|ve)$/i],
  ["einzelpreis", /^(einzel[-\s]?preis|e[-\s.]?preis|ep|stück[-\s]?preis|preis(\s*[/je]+\s*(einheit|stk\.?|me))?|einzelbetrag|unit\s*price|price|satz|preis\s*netto|netto[-\s]?preis)(\s*(€|eur|in\s*eur|netto|\(€\)|\(eur\)))*$/i],
  ["gesamt", /^(gesamt([-\s]?(preis|betrag|netto))?|betrag|summe|gp|g[-\s.]?preis|netto(betrag)?|total|amount|wert|positionswert|zeilen(summe|betrag))(\s*(€|eur|in\s*eur|netto|\(€\)|\(eur\)))*$/i],
  ["ust", /^((ust|mwst|ust\.|mwst\.|steuer|vat|tax)(\s*-?\s*(%|satz|in\s*%))?|%|st\.?)$/i],
  ["text", /^(bezeichnung|beschreibung|artikel(bezeichnung)?|leistung(sbeschreibung)?|text|produkt|description|item|dienstleistung|artikel\s*\/\s*leistung|leistungen|positionstext|gegenstand)$/i],
];
const STOP = /^(zwischensumme|summe|gesamt|netto|nettobetrag|nettosumme|rechnungsbetrag|endbetrag|übertrag|uebertrag|zu zahlen|zahlbetrag|mwst|umsatzsteuer|ust\b|zahlbar|total|bruttobetrag|warenwert|gesamtbetrag|rechnungssumme|subtotal|bitte überweisen)/i;
const UEBERTRAG = /^(übertrag|uebertrag|zwischensumme\s*übertrag|transfer)/i;
const AMT = /^[-+]?\d{1,3}(?:[.\s'’]\d{3})*(?:,\d{1,4})?(?:\s*[-])?$|^[-+]?\d+(?:,\d{1,4})?$|^[-+]?\d{1,3}(?:,\d{3})*\.\d{2}$|^[-+]?\d+\.\d{2}$/;
const EINHEITEN = "Stk\\.?|Stck\\.?|Stück|St\\.?|h|Std\\.?|Stunden?|m²|m2|m³|m3|qm|lfm|lfdm|m|cm|mm|km|kg|g|t|l|Liter|pausch\\.?|Pauschale?|psch\\.?|PA|Pkt\\.?|Tage?|Mon(?:at|ate)?\\.?|Monat|Jahr|Lizenz(?:en)?|Pers\\.?|Person(?:en)?|Psch\\.?|Stck|Std|Pck\\.?|Paket|Karton|Ktn\\.?|Satz|Set|Rolle|x|Einh\\.?|ME|kWh|MWh";
const EINHEIT_RE = new RegExp(`^(?:${EINHEITEN})$`, "i");

const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
const betragText = (s) => clean(s).replace(/(€|EUR|eur)/g, "").replace(/\s+/g, " ").trim();
function betrag(s) {
  let t = betragText(s).replace(/\s/g, "");
  if (!t || !/\d/.test(t)) return null;
  if (/^\d+(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ""); // 1.000 ohne Nachkommastellen
  if (!AMT.test(t)) return null;
  return toCents(t);
}
// Menge: "2", "2,5", "1.000", "3 Stk", "Stk 3"
function mengeEinheit(s) {
  const t = clean(s).replace(/(€|EUR)/g, "");
  let m = t.match(new RegExp(`^(-?\\d{1,3}(?:\\.\\d{3})*(?:,\\d+)?|-?\\d+(?:[.,]\\d+)?)\\s*(${EINHEITEN})?$`, "i"));
  if (m) return { menge: zahl(m[1]), einheit: m[2] || null };
  m = t.match(new RegExp(`^(${EINHEITEN})\\s*(-?\\d+(?:[.,]\\d+)?)$`, "i"));
  if (m) return { menge: zahl(m[2]), einheit: m[1] };
  return null;
}
function zahl(s) {
  let t = String(s).trim();
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else t = t.replace(",", ".");
  const n = Number(t); return isNaN(n) ? null : n;
}
const satz = (s) => { const m = clean(s).match(/^(\d{1,2}(?:[.,]\d{1,2})?)\s*%?$/); return m ? zahl(m[1]) : null; };

// Bausteine -> Zeilen -> Zellen
function zeilen(items) {
  const it = items.filter((x) => clean(x.str)).map((x) => ({ ...x, str: x.str, h: x.h || 8 })).sort((a, b) => a.y - b.y || a.x - b.x);
  const out = [];
  for (const x of it) {
    const z = out.find((l) => Math.abs(l.y - x.y) <= Math.max(2, 0.45 * Math.min(l.h, x.h)));
    if (z) { z.items.push(x); z.h = Math.max(z.h, x.h); } else out.push({ y: x.y, h: x.h, items: [x] });
  }
  out.sort((a, b) => a.y - b.y);
  for (const z of out) {
    z.items.sort((a, b) => a.x - b.x);
    const zellen = [];
    for (const x of z.items) {
      const c = zellen[zellen.length - 1];
      const luecke = c ? x.x - c.x2 : Infinity;
      if (c && luecke < Math.max(2.5, 0.8 * z.h)) { c.str += (luecke > 0.12 * z.h ? " " : "") + x.str; c.x2 = Math.max(c.x2, x.x + x.w); }
      else zellen.push({ str: x.str, x1: x.x, x2: x.x + x.w, items: [x] });
      if (c && zellen[zellen.length - 1] === c) c.items.push(x);
    }
    for (const c of zellen) c.str = clean(c.str);
    z.zellen = zellen; z.text = zellen.map((c) => c.str).join(" ");
  }
  return out;
}
function kopfArt(s) { const t = clean(s).replace(/[:.]+$/, (m) => (m === "." ? "." : "")); for (const [k, re] of KOPF) if (re.test(t) || re.test(t.replace(/\.$/, ""))) return k; return null; }
// Kopfzeile erkennen; zusammengezogene Zellen („Menge Einheit“) in Wörter aufteilen
function kopf(z) {
  const spalten = [];
  for (const c of z.zellen) {
    const k = kopfArt(c.str);
    if (k) { spalten.push({ art: k, x1: c.x1, x2: c.x2, str: c.str }); continue; }
    // Wortweise: Bausteine der Zelle einzeln bzw. Wörter gleichmäßig verteilt
    const teile = c.items.length > 1 ? c.items.map((x) => ({ str: clean(x.str), x1: x.x, x2: x.x + x.w })) : (() => {
      const w = c.str.split(" "); const len = c.str.length || 1; let pos = 0;
      return w.map((s) => { const a = c.x1 + ((c.x2 - c.x1) * pos) / len; pos += s.length + 1; return { str: s, x1: a, x2: a + ((c.x2 - c.x1) * s.length) / len }; });
    })();
    let erkannt = 0; const tmp = [];
    for (let i = 0; i < teile.length; i++) {
      // Zweiwort-Köpfe („Art. Nr.“, „Preis netto“, „Gesamt EUR“)
      const zwei = i + 1 < teile.length ? kopfArt(teile[i].str + " " + teile[i + 1].str) : null;
      if (zwei) { tmp.push({ art: zwei, x1: teile[i].x1, x2: teile[i + 1].x2, str: teile[i].str + " " + teile[i + 1].str }); erkannt++; i++; continue; }
      const k1 = kopfArt(teile[i].str);
      if (k1) { tmp.push({ art: k1, ...teile[i] }); erkannt++; } else if (/^(€|eur|\(€\)|netto|brutto|in)$/i.test(teile[i].str) && tmp.length) tmp[tmp.length - 1].x2 = teile[i].x2;
      else tmp.push({ art: null, ...teile[i] });
    }
    if (erkannt) spalten.push(...tmp.filter((s) => s.art));
  }
  const arten = new Set(spalten.map((s) => s.art));
  const ok = (arten.has("text") || arten.has("artnr")) && (arten.has("gesamt") || arten.has("einzelpreis")) && arten.size >= 3 && spalten.length >= z.zellen.length * 0.6;
  if (!ok) return null;
  // nur das jeweils erste Vorkommen einer Art; „Gesamt“ ist die rechteste Betragsspalte
  const seen = new Set(); const s = spalten.sort((a, b) => a.x1 - b.x1).filter((x) => (seen.has(x.art) ? false : seen.add(x.art)));
  if (!arten.has("gesamt")) { const ep = s.find((x) => x.art === "einzelpreis"); if (ep && !arten.has("menge")) ep.art = "gesamt"; }
  return s;
}
// Spaltengrenzen: Mitte zwischen benachbarten Kopfzellen; Zahlen rechtsbündig -> rechte Kante, Text -> linke Kante
function zuordnen(spalten, zellen) {
  const grenzen = spalten.map((s, i) => ({ ...s, von: i ? (spalten[i - 1].x2 + s.x1) / 2 : -Infinity, bis: i < spalten.length - 1 ? (s.x2 + spalten[i + 1].x1) / 2 : Infinity }));
  const zahlSpalte = (a) => ["menge", "einzelpreis", "gesamt", "ust", "pos"].includes(a);
  const out = {};
  for (const c of zellen) {
    const istZahl = /^[-+]?[\d.,'\s]+\s*(€|EUR|%)?$/.test(c.str);
    const ref = istZahl ? c.x2 : c.x1;
    let g = grenzen.find((s) => ref >= s.von && ref < s.bis) || grenzen[grenzen.length - 1];
    if (istZahl && !zahlSpalte(g.art)) { // rechtsbündige Zahl, die in eine Textspalte ragt: nächste Zahlenspalte rechts
      const n = grenzen.filter((s) => zahlSpalte(s.art)).sort((a, b) => Math.abs(a.x2 - c.x2) - Math.abs(b.x2 - c.x2))[0];
      if (n && Math.abs(n.x2 - c.x2) < 3 * (c.x2 - c.x1 + 10)) g = n;
    }
    // Zahl + Einheit in einer Zelle über Menge/Einheit
    out[g.art] = out[g.art] ? out[g.art] + " " + c.str : c.str;
  }
  return out;
}
function zeileZuPosition(w) {
  const p = { pos_nr: null, leistung: "", menge: null, einheit: null, einzelpreis: null, netto: null, steuer_satz: null };
  if (w.pos) { const m = clean(w.pos).match(/^(\d{1,4}(?:\.\d{1,3})*)\.?\s*(.*)$/); if (m) { p.pos_nr = m[1]; if (m[2]) w.text = (m[2] + " " + (w.text || "")).trim(); } else w.text = (w.pos + " " + (w.text || "")).trim(); }
  if (w.artnr) p.leistung = clean(w.artnr);
  if (w.text) p.leistung = clean([p.leistung, w.text].filter(Boolean).join(" "));
  if (w.menge) {
    const me = mengeEinheit(w.menge);
    if (me) { p.menge = me.menge; p.einheit = me.einheit; } else { // "2 Stk 45,00" o. ä.
      const t = clean(w.menge).split(" "); const me2 = mengeEinheit(t.slice(0, 2).join(" ")) || mengeEinheit(t[0]);
      if (me2) { p.menge = me2.menge; p.einheit = me2.einheit; } else p.leistung = clean(p.leistung + " " + w.menge);
    }
  }
  if (w.einheit && !p.einheit) { const e = clean(w.einheit); if (e.length <= 12) p.einheit = e; }
  let ep = w.einzelpreis, ges = w.gesamt;
  if (ges && betragText(ges).includes(" ") && betrag(ges) == null) { const t = betragText(ges).split(" ").filter((x) => betrag(x) != null); if (t.length >= 2 && !ep) { ep = t[0]; ges = t[t.length - 1]; } else if (t.length) ges = t[t.length - 1]; }
  if (ges && /%/.test(ges) && !w.ust) { const m = clean(ges).match(/(\d{1,2}(?:,\d+)?)\s*%/); if (m) { p.steuer_satz = zahl(m[1]); ges = clean(ges.replace(m[0], "")); } }
  const letzter = (x) => { const b0 = betrag(x); if (b0 != null) return b0; return betrag(betragText(x).split(" ").filter(Boolean).pop()); };
  if (ep) { const c = letzter(ep); if (c != null) p.einzelpreis = fromCents(c); }
  if (ges) { const c = letzter(ges); if (c != null) p.netto = fromCents(c); }
  if (w.ust) { const s = satz(w.ust); if (s != null) p.steuer_satz = s; }
  if (p.netto == null && p.einzelpreis != null && p.menge != null) p.netto = fromCents(Math.round(toCents(p.einzelpreis) * p.menge));
  return p;
}

function ausLayout(seiten) {
  const pos = []; const hinweise = []; let spalten = null; let kopfSeiten = 0;
  for (const items of seiten) {
    const zs = zeilen(items || []);
    let aktiv = false; let offen = null; let vorlauf = []; let wartend = null;
    for (const z of zs) {
      const k = kopf(z);
      if (k) { spalten = k; aktiv = true; kopfSeiten++; offen = null; vorlauf = []; continue; }
      if (!aktiv || !spalten) continue;
      // Zeilen links vor der ersten Spalte (z. B. Seitenfuß) und Übertrag überspringen
      if (UEBERTRAG.test(z.text)) continue;
      const w = zuordnen(spalten, z.zellen);
      const label = clean(z.zellen[0].str);
      if (STOP.test(label) || (STOP.test(clean(w.text || "")) && !w.menge)) { aktiv = false; offen = null; continue; }
      if (/^(seite|page)\s+\d+/i.test(z.text) || /^-?\s*\d+\s*-?$/.test(z.text)) continue;
      const p = zeileZuPosition({ ...w });
      // Positionsnummer ohne Betrag: Beträge folgen in der nächsten Zeile
      if (p.netto == null && p.pos_nr && spalten.some((s2) => s2.art === "pos")) { wartend = p; offen = null; vorlauf = []; continue; }
      if (p.netto != null && wartend && !p.pos_nr) {
        wartend.leistung = clean(wartend.leistung + " " + p.leistung);
        for (const k2 of ["menge", "einheit", "einzelpreis", "netto", "steuer_satz"]) if (p[k2] != null) wartend[k2] = p[k2];
        pos.push(wartend); offen = wartend; wartend = null; continue;
      }
      if (p.netto != null) {
        wartend = null;
        if (!p.leistung && vorlauf.length) p.leistung = vorlauf.join(" ");
        else if (vorlauf.length && offen === null) p.leistung = clean(vorlauf.join(" ") + " " + p.leistung);
        vorlauf = [];
        pos.push(p); offen = p;
      } else {
        const txt = clean([w.pos, w.artnr, w.text, w.menge, w.einheit].filter(Boolean).join(" "));
        if (!txt) continue;
        if (wartend) wartend.leistung = clean(wartend.leistung + " " + txt).slice(0, 500);
        else if (offen) offen.leistung = clean(offen.leistung + " " + txt).slice(0, 500);
        else vorlauf.push(txt);
      }
    }
  }
  if (!kopfSeiten) return null;
  if (!pos.length) hinweise.push("Positionstabelle gefunden, aber keine Positionszeilen erkannt");
  return { positionen: pos.map(fertig), hinweise };
}

// Rückfall ohne Spaltenkopf: Zeilenmuster mit Rechenprüfung Menge × Einzelpreis = Gesamt
function ausText(text) {
  const A = "(-?\\d{1,3}(?:\\.\\d{3})*,\\d{2,4}|-?\\d+,\\d{2,4}|-?\\d{1,3}(?:,\\d{3})*\\.\\d{2}|-?\\d+\\.\\d{2})";
  const M = "(\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,3})?|\\d+(?:[.,]\\d{1,3})?)";
  const re = new RegExp(`^(?:(\\d{1,4})[.)]?\\s+)?(.{2,}?)\\s+${M}\\s*(${EINHEITEN})?\\s*[x×]?\\s+${A}\\s*(?:€|EUR)?\\s+(?:(\\d{1,2}(?:[.,]\\d{1,2})?)\\s*%\\s+)?${A}\\s*(?:€|EUR)?(?:\\s+(\\d{1,2}(?:[.,]\\d{1,2})?)\\s*%)?(?:\\s+[A-Z])?$`, "i");
  const pos = [];
  const zeilenT = String(text || "").split("\n").map(clean).filter(Boolean);
  let letzte = null;
  for (const l of zeilenT) {
    if (STOP.test(l)) { letzte = null; continue; }
    const m = l.match(re);
    if (m) {
      const menge = zahl(m[3]), ep = toCents(m[5]), ges = toCents(m[7]);
      if (menge == null || ep == null || ges == null) { letzte = null; continue; }
      const rechn = Math.round(ep * menge);
      // Rechenprüfung (Rundung, Rabatt bis 50 % zulässig, wenn Gesamt kleiner)
      if (Math.abs(rechn - ges) > Math.max(2, Math.abs(menge)) && !(ges < rechn && ges >= rechn * 0.5)) { letzte = null; continue; }
      const p = { pos_nr: m[1] || null, leistung: m[2], menge, einheit: m[4] || null, einzelpreis: fromCents(ep), netto: fromCents(ges), steuer_satz: m[6] ? zahl(m[6]) : m[8] ? zahl(m[8]) : null };
      pos.push(p); letzte = p; continue;
    }
    // Folgezeile: reiner Text direkt unter einer Position
    if (letzte && !/\d{1,3},\d{2}/.test(l) && l.length < 120 && !/:/.test(l)) letzte.leistung = clean(letzte.leistung + " " + l).slice(0, 500);
    else letzte = null;
  }
  return pos.length ? { positionen: pos.map(fertig), hinweise: [] } : null;
}
function fertig(p, i) {
  return { pos_nr: p.pos_nr || String(i + 1), leistung: clean(p.leistung).slice(0, 500), menge: p.menge != null ? String(p.menge) : null, einheit: p.einheit || null,
    einzelpreis: p.einzelpreis, netto: p.netto, steuer_satz: p.steuer_satz != null ? String(p.steuer_satz) : null };
}
// Summenprüfung gegen die Kopfdaten
function pruefen(positionen, daten) {
  const s = positionen.reduce((a, p) => a + (toCents(p.netto) || 0), 0);
  const n = toCents(daten.netto), b = toCents(daten.brutto);
  if (n != null && Math.abs(s - n) <= 1) return { status: "Summe = Netto", ok: true };
  if (b != null && Math.abs(s - b) <= 1) return { status: "Summe = Brutto (Positionen mit Steuer)", ok: true };
  if (n == null && b == null) return { status: "keine Summe zum Abgleich", ok: false };
  return { status: `Summe der Positionen ${fmtDe(s)} weicht von ${n != null ? "Netto " + fmtDe(n) : "Brutto " + fmtDe(b)} ab`, ok: false };
}
// Hauptfunktion: seiten = Bausteine je Seite [{str,x,y,w,h}], text = Volltext, daten = Kopfdaten (netto/brutto)
function erkennen({ seiten, text, daten = {} }) {
  const kandidaten = [];
  try { const l = seiten && seiten.length ? ausLayout(seiten) : null; if (l && l.positionen.length) kandidaten.push({ ...l, quelle: "Tabelle" }); } catch (_) {}
  try { const t = ausText(text); if (t) kandidaten.push({ ...t, quelle: "Zeilenmuster" }); } catch (_) {}
  if (!kandidaten.length) return { positionen: [], hinweise: [] };
  for (const k of kandidaten) k.pruefung = pruefen(k.positionen, daten);
  const best = kandidaten.find((k) => k.pruefung.ok) || kandidaten[0];
  const hinweise = [...best.hinweise];
  if (!best.pruefung.ok) hinweise.push(`Positionen (${best.quelle}): ${best.pruefung.status} – bitte prüfen`);
  return { positionen: best.positionen, hinweise, quelle: best.quelle, pruefung: best.pruefung.status };
}
module.exports = { erkennen, ausLayout, ausText, zeilen, kopf, pruefen };
module.exports._intern = { zuordnen, zeileZuPosition }; // für Tests
