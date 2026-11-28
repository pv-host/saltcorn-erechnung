"use strict";
// saltcorn-erechnung: Auslesen von E-Rechnungen (XRechnung UBL/CII, ZUGFeRD/Factur-X), PDF-Rechnungen
// und Scans (Texterkennung). Aktion fuer beliebige Tabellen, Lesefassung als Feldansicht, Formelfunktion.
const Workflow = require("@saltcorn/data/models/workflow");
const Form = require("@saltcorn/data/models/form");
const File = require("@saltcorn/data/models/file");
const { erkennen, wert } = require("./lib/erkennen");
const { lesefassung } = require("./lib/lesefassung");

let CFG = { ocr: true, max_seiten: 3 };
const configuration_workflow = () => new Workflow({
  steps: [{ name: "Erkennung", form: () => new Form({ fields: [
    { name: "ocr", label: "Texterkennung für Scans", type: "Bool", default: true, sublabel: "tesseract.js, deutsch, läuft im Saltcorn-Prozess" },
    { name: "max_seiten", label: "Max. Seiten je Scan", type: "Integer", default: 3 },
  ] }) }],
});
const parseZuordnung = (txt) => String(txt || "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && l.includes("=")).map((l) => l.split("=").map((s) => s.trim()));

const api = {
  erkennen: (datei, opts = {}) => erkennen(datei, { ocr: CFG.ocr !== false, max_seiten: CFG.max_seiten, ...opts }),
  erkennenDatei: async (ref, opts = {}) => {
    const f = await File.findOne(ref); if (!f) throw new Error("Datei nicht gefunden: " + ref);
    return api.erkennen({ name: f.filename, mime: f.mimetype, buffer: await f.get_contents() }, opts);
  },
  lesefassung,
  wert,
};

const actions = {
  erechnung_auslesen: {
    description: "Datei eines Dateifelds auslesen (XRechnung, ZUGFeRD, PDF, Scan) und Ergebnis in Felder schreiben",
    requireRow: true,
    configFields: async ({ table }) => {
      const f = table ? table.getFields() : [];
      return [
        { name: "datei_feld", label: "Dateifeld", type: "String", required: true, attributes: { options: f.filter((x) => x.type === "File").map((x) => x.name) } },
        { name: "json_feld", label: "Feld für Gesamtergebnis (JSON-Text)", type: "String", attributes: { options: ["", ...f.filter((x) => x.type?.name === "String").map((x) => x.name)] } },
        { name: "zuordnung", label: "Zuordnung", type: "String", fieldview: "textarea",
          sublabel: "je Zeile zielfeld=quelle, z. B. rechnungsnr=rechnungsnr, brutto=brutto, iban=zahlung.iban, lieferant_name=verkaeufer.name, format=format" },
      ];
    },
    run: async ({ table, row, configuration: c }) => {
      const r = (await table.getRow({ id: row.id })) || row;
      if (!r[c.datei_feld]) return { error: "Keine Datei vorhanden" };
      const e = await api.erkennenDatei(r[c.datei_feld]);
      const upd = {};
      if (c.json_feld) upd[c.json_feld] = JSON.stringify({ ...e, text: undefined, eingebettet_xml: undefined });
      for (const [ziel, quelle] of parseZuordnung(c.zuordnung)) { const v = quelle === "format" ? e.format : wert(e.daten, quelle); if (v !== undefined) upd[ziel] = v; }
      if (Object.keys(upd).length) await table.updateRow(upd, r.id);
      return { notify: `Erkannt: ${e.format || "kein Rechnungsformat"}` };
    },
  },
};
const fieldviews = {
  erechnung_lesefassung: {
    type: "String", isEdit: false, description: "Lesefassung eines Erkennungsergebnisses (JSON) mit Kopf-, Zahlungs- und Positionsdaten",
    run: (v) => lesefassung(v),
  },
};
const functions = {
  erechnung_wert: { run: (json, pfad) => { try { return wert(typeof json === "string" ? JSON.parse(json) : json, pfad); } catch (_) { return null; } }, isAsync: false,
    description: "Wert aus einem Erkennungsergebnis lesen, z. B. erechnung_wert(xml_daten, 'verkaeufer.name')", arguments: [{ name: "json", type: "String" }, { name: "pfad", type: "String" }] },
};
module.exports = { sc_plugin_api_version: 1, plugin_name: "saltcorn-erechnung", configuration_workflow, actions: (cfg) => { if (cfg) CFG = { ocr: true, max_seiten: 3, ...cfg }; return actions; }, fieldviews: (cfg) => { if (cfg) CFG = { ocr: true, max_seiten: 3, ...cfg }; return fieldviews; }, functions: (cfg) => { if (cfg) CFG = { ocr: true, max_seiten: 3, ...cfg }; return functions; }, api, onLoad: async (cfg) => { CFG = { ocr: true, max_seiten: 3, ...(cfg || {}) }; } };
