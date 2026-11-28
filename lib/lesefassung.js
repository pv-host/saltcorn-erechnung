"use strict";
// Menschenlesbare Darstellung eines Erkennungsergebnisses (HTML, alle Werte maskiert)
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const zeile = (l, v) => (v == null || v === "" ? "" : `<tr><th class="text-nowrap pe-3">${esc(l)}</th><td>${esc(v)}</td></tr>`);
function partei(t, p) {
  if (!p || !Object.values(p).some(Boolean)) return "";
  return `<h6 class="mt-3">${esc(t)}</h6><table class="table table-sm">${zeile("Name", p.name)}${zeile("Anschrift", p.anschrift)}${zeile("USt-IdNr.", p.ust_id)}${zeile("Steuernummer", p.steuernr)}${zeile("E-Mail", p.email)}</table>`;
}
function lesefassung(v) {
  let e; try { e = typeof v === "string" ? JSON.parse(v) : v; } catch (_) { return ""; }
  if (!e) return "";
  const d = e.daten || e, z = d.zahlung || {};
  const pos = e.positionen || d.positionen || [];
  return `<div class="erechnung-lesefassung">
<table class="table table-sm">${zeile("Format", e.format || d.format)}${zeile("Profil", d.profil)}${zeile("Belegart", d.belegart)}${zeile("Rechnungsnummer", d.rechnungsnr)}${zeile("Rechnungsdatum", d.belegdatum)}${zeile("Fällig am", d.faellig_am)}
${zeile("Leitweg-ID / Käuferreferenz", d.leitweg_id)}${zeile("Netto", d.netto)}${zeile("Steuer", d.steuer)}${zeile("Brutto", d.brutto)}${zeile("Zahlbetrag", d.zahlbetrag)}${zeile("Währung", d.waehrung)}
${zeile("Zahlungsart", z.art || d.zahlungsart)}${zeile("IBAN", z.iban || d.iban)}${zeile("BIC", z.bic || d.bic)}${zeile("Verwendungszweck", z.verwendungszweck)}${zeile("Zahlungsbedingungen", d.zahlungsbedingungen)}${zeile("Bezug auf Rechnung", d.vorgaenger_nr)}</table>
${partei("Verkäufer", d.verkaeufer)}${partei("Käufer", d.kaeufer)}
${pos.length ? `<h6 class="mt-3">Positionen</h6><table class="table table-sm table-striped"><thead><tr><th>Pos.</th><th>Leistung</th><th class="text-end">Menge</th><th>Einheit</th><th class="text-end">Einzelpreis</th><th class="text-end">Netto</th><th class="text-end">USt %</th></tr></thead><tbody>
${pos.map((p) => `<tr><td>${esc(p.pos_nr)}</td><td>${esc(p.leistung)}</td><td class="text-end">${esc(p.menge)}</td><td>${esc(p.einheit)}</td><td class="text-end">${esc(p.einzelpreis)}</td><td class="text-end">${esc(p.netto)}</td><td class="text-end">${esc(p.steuer_satz)}</td></tr>`).join("")}</tbody></table>` : ""}
${(d.hinweise || []).length ? `<div class="alert alert-warning py-1">${d.hinweise.map(esc).join("<br>")}</div>` : ""}</div>`;
}
module.exports = { lesefassung };
