"use strict";
// Menschenlesbare Darstellung eines Erkennungsergebnisses (HTML, alle Werte maskiert)
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Zahlen deutsch: Tausenderpunkt, Dezimalkomma (Beträge 2 Stellen, sonst bis 4 Stellen)
const zahl = (v, min = 2, max = 2) => { if (v == null || v === "" || isNaN(Number(v))) return v; return Number(v).toLocaleString("de-DE", { minimumFractionDigits: min, maximumFractionDigits: max }); };
const betrag = (v) => zahl(v, 2, 2);
const menge = (v) => zahl(v, 0, 4);
const datum = (v) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? `${v.slice(8, 10)}.${v.slice(5, 7)}.${v.slice(0, 4)}` : v);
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
<table class="table table-sm">${zeile("Format", e.format || d.format)}${zeile("Profil", d.profil)}${zeile("Belegart", d.belegart)}${zeile("Rechnungsnummer", d.rechnungsnr)}${zeile("Rechnungsdatum", datum(d.belegdatum))}${zeile("Fällig am", datum(d.faellig_am))}
${zeile("Leitweg-ID / Käuferreferenz", d.leitweg_id)}${zeile("Netto", betrag(d.netto))}${zeile("Steuer", betrag(d.steuer))}${(d.steuer_saetze || []).map((x) => zeile(`davon ${x.satz != null ? menge(x.satz) + " %" : x.kategorie || ""}`, `${betrag(x.steuer)}${x.basis != null ? ` auf ${betrag(x.basis)}` : ""}`)).join("")}${zeile("Brutto", betrag(d.brutto))}${zeile("Zahlbetrag", betrag(d.zahlbetrag))}${zeile("Währung", d.waehrung)}
${zeile("Zahlungsart", z.art || d.zahlungsart)}${zeile("IBAN", z.iban || d.iban)}${zeile("BIC", z.bic || d.bic)}${zeile("Verwendungszweck", z.verwendungszweck)}${zeile("Zahlungsbedingungen", d.zahlungsbedingungen)}${zeile("Bezug auf Rechnung", d.vorgaenger_nr)}</table>
${partei("Verkäufer", d.verkaeufer)}${partei("Käufer", d.kaeufer)}
${pos.length ? `<h6 class="mt-3">Positionen${d.positionen_quelle ? ` <small class="text-muted fw-normal">(aus ${esc(d.positionen_quelle)} erkannt${d.positionen_pruefung ? " – " + esc(d.positionen_pruefung) : ""})</small>` : ""}</h6><table class="table table-sm table-striped"><thead><tr><th>Pos.</th><th>Leistung</th><th class="text-end">Menge</th><th>Einheit</th><th class="text-end">Einzelpreis</th><th class="text-end">Betrag</th><th class="text-end">USt %</th></tr></thead><tbody>
${pos.map((p) => `<tr><td>${esc(p.pos_nr)}</td><td>${esc(p.leistung)}</td><td class="text-end">${esc(menge(p.menge))}</td><td>${esc(p.einheit)}</td><td class="text-end">${esc(zahl(p.einzelpreis, 2, 4))}</td><td class="text-end">${esc(betrag(p.netto))}</td><td class="text-end">${esc(menge(p.steuer_satz))}</td></tr>`).join("")}</tbody></table>` : ""}
${(d.hinweise || []).length ? `<div class="alert alert-warning py-1">${d.hinweise.map(esc).join("<br>")}</div>` : ""}</div>`;
}
module.exports = { lesefassung, betrag, zahl };
