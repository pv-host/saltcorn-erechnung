# saltcorn-erechnung 2.1.0

Generisches Saltcorn-Plugin zum Auslesen von Rechnungsdateien aus einem Dateifeld:

| Format | Verfahren |
|---|---|
| XRechnung UBL 2.1, XRechnung/EN 16931 CII | XML-Auswertung (fast-xml-parser) |
| ZUGFeRD 2.x / Factur-X | eingebettetes XML aus dem PDF (pdfjs-dist) |
| PDF mit Textschicht | Textauswertung (Rechnungsnummer, Datum, Beträge, IBAN, USt-IdNr., Aussteller, Belegart, Lastschrift) |
| PDF-Scan, PNG/JPG/TIFF | OCR deutsch (tesseract.js, Sprachdaten als npm-Paket), Seiten über @napi-rs/canvas |

Alle Abhängigkeiten sind npm-Pakete mit vorkompilierten Binärdateien; der Standardcontainer reicht. OCR läuft im Saltcorn-Prozess (ca. 2–6 s je Seite).

## Konfiguration

Texterkennung an/aus, maximale Seitenzahl je Scan (Standard 3).

## Aktion, Funktionen, Feldansicht

- Aktion `erechnung_auslesen`: Dateifeld, optional JSON-Feld für das Gesamtergebnis, Zuordnung je Zeile `zielfeld=quelle` (z. B. `rechnungsnr=rechnungsnr`, `iban=zahlung.iban`, `lieferant_name=verkaeufer.name`, `format=format`).
- Formel-Funktion `erechnung_wert(json, pfad)`, z. B. `erechnung_wert(xml_daten, "verkaeufer.name")`.
- Feldansicht `erechnung_lesefassung` für JSON-Textfelder: Kopf-, Zahlungs- und Positionsdaten lesbar.
- API `erkennen({name, mime, buffer})`, `erkennenDatei(ref)` für andere Plugins (genutzt von saltcorn-invoicedesk).

Hinweis: Die Textauswertung von PDFs und Scans liefert Vorschläge; Pflichtprüfung und Klärung erfolgen im aufrufenden Workflow. Strukturierte E-Rechnungen haben Vorrang.

## Änderungen

- 2.1.0: Steuerermittlung überarbeitet (E-Rechnung: Steuersumme bzw. Aufschlüsselung je Satz; PDF/Scan: ausgewiesene MwSt.-/USt.-Zeilen, mehrere Sätze, deutsche und englische Zahlenschreibweise, sonst Brutto − Netto). Lesefassung im deutschen Zahlenformat.

Lizenz: MIT
