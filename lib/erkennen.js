"use strict";
// Erkennung: XRechnung (UBL/CII), ZUGFeRD/Factur-X (eingebettet), PDF mit Textschicht, Scan (OCR)
const xml = require("./xml");
const text = require("./text");
const pdf = require("./pdf");
const positionen = require("./positionen");
// Positionen aus Text/Layout; Hinweise an die Kopfdaten anhängen
function mitPositionen(d, seiten, t) {
  const r = positionen.erkennen({ seiten, text: t, daten: d });
  if (r.hinweise.length) d.hinweise = [...(d.hinweise || []), ...r.hinweise];
  if (r.positionen.length) { d.positionen_quelle = r.quelle; d.positionen_pruefung = r.pruefung; }
  return r.positionen;
}

function art(name, mime, buf) {
  const n = String(name || "").toLowerCase();
  if (buf.subarray(0, 5).toString() === "%PDF-" || /\.pdf$/.test(n)) return "pdf";
  if (/\.xml$/.test(n) || /xml/.test(mime || "") || /^\s*<\?xml/.test(buf.subarray(0, 100).toString())) return xml.looksLikeInvoiceXml(buf) ? "xml" : "sonstig";
  if (/\.(png|jpe?g|tiff?)$/.test(n) || /^image\/(png|jpeg|tiff)/.test(mime || "")) return "bild";
  return "sonstig";
}
// Ergebnis: { art, ist_rechnung, format, daten{...}, positionen[], text }
async function erkennen({ name, mime, buffer }, opts = {}) {
  const k = art(name, mime, buffer);
  const ocr = opts.ocr !== false;
  if (k === "xml") {
    const d = xml.parse(buffer);
    return { art: k, ist_rechnung: true, strukturiert: true, format: d.format, daten: d, positionen: d.positionen || [] };
  }
  if (k === "pdf") {
    const a = await pdf.analyse(buffer);
    if (a.embedded) {
      try {
        const d = xml.parse(a.embedded.content);
        const fmt = /xrechnung/i.test(d.profil || "") ? "ZUGFeRD/XRechnung" : "ZUGFeRD/Factur-X";
        return { art: k, ist_rechnung: true, strukturiert: true, format: fmt, daten: { ...d, format: fmt }, positionen: d.positionen || [], eingebettet: a.embedded.name, eingebettet_xml: a.embedded.content, text: a.text };
      } catch (_) { /* defekte Einbettung: als PDF behandeln */ }
    }
    let t = a.text, fmt = "PDF", conf = null, seiten = a.pageItems;
    if (t.replace(/\s/g, "").length < 40 * Math.min(a.numPages, 3) && ocr) {
      const imgs = await pdf.renderPages(buffer, { maxPages: Number(opts.max_seiten) || 3 });
      const o = await require("./ocr").recognize(imgs);
      t = o.text; fmt = "PDF-Scan (OCR)"; conf = o.confidence; seiten = o.seiten;
    }
    const d = { ...text.extract(t, { ownIbans: opts.eigene_ibans || [] }), format: fmt, ocr_konfidenz: conf };
    const pos = mitPositionen(d, seiten, t);
    return { art: k, ist_rechnung: text.looksLikeInvoice(t), strukturiert: false, format: fmt, daten: { ...d, positionen: pos }, positionen: pos, text: t };
  }
  if (k === "bild") {
    if (!ocr) return { art: k, ist_rechnung: true, strukturiert: false, format: "Bild-Scan", daten: { format: "Bild-Scan", hinweise: ["Texterkennung deaktiviert"] }, positionen: [] };
    const o = await require("./ocr").recognize([buffer]);
    const d = { ...text.extract(o.text, { ownIbans: opts.eigene_ibans || [] }), format: "Bild-Scan (OCR)", ocr_konfidenz: o.confidence };
    const pos = mitPositionen(d, o.seiten, o.text);
    return { art: k, ist_rechnung: text.looksLikeInvoice(o.text), strukturiert: false, format: "Bild-Scan (OCR)", daten: { ...d, positionen: pos }, positionen: pos, text: o.text };
  }
  return { art: k, ist_rechnung: false, strukturiert: false, format: null, daten: {}, positionen: [] };
}
// Pfadzugriff "verkaeufer.name", "zahlung.iban"
function wert(obj, pfad) { return String(pfad).split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj); }
module.exports = { erkennen, art, wert };
