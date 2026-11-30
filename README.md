# saltcorn-erechnung 2.2.0

Generisches Saltcorn-Plugin zum Auslesen von Rechnungsdateien aus einem Dateifeld:

| Format | Verfahren |
|---|---|
| XRechnung UBL 2.1, XRechnung/EN 16931 CII | XML-Auswertung (fast-xml-parser) |
| ZUGFeRD 2.x / Factur-X | eingebettetes XML aus dem PDF (pdfjs-dist) |
| PDF mit Textschicht | Textauswertung (Rechnungsnummer, Datum, Beträge, IBAN, USt-IdNr., Aussteller, Belegart, Lastschrift) |
| PDF-Scan, PNG/JPG/TIFF | OCR deutsch (tesseract.js, Sprachdaten als npm-Paket), Seiten über @napi-rs/canvas |

## Rechnungspositionen aus PDF und Scan

E-Rechnungen liefern die Positionen strukturiert. Bei PDF-Rechnungen und Scans werden sie in drei Stufen erkannt:

1. **Tabelle:** Textbausteine mit Koordinaten (PDF-Textschicht bzw. OCR-Wörter) werden zu Zeilen und Zellen zusammengefasst. Die Kopfzeile bestimmt die Spalten, z. B. Pos., Art.-Nr., Bezeichnung/Leistung/Beschreibung, Menge/Anzahl, Einheit/ME, Einzelpreis/EP/Preis, Gesamt/Betrag/GP, USt/MwSt %; englische Köpfe werden ebenfalls erkannt. Zahlen werden über die rechte Kante zugeordnet, Text über die linke. Erkannt werden auch:
   - Folgezeilen ohne Betrag (Beschreibungstext)
   - Beträge erst in der zweiten Zeile einer Position
   - Rabattzeilen und mehrseitige Tabellen mit wiederholtem Kopf
   - Übertrag- und Seitenzeilen; diese werden übersprungen.

   Die Tabelle endet an Summen- oder Steuerzeilen.
2. **Zeilenmuster** (Rückfall ohne Kopfzeile): `Text Menge [Einheit] Einzelpreis Gesamt [USt %]`. Übernommen wird eine Zeile nur, wenn Menge × Einzelpreis = Gesamt ergibt (Rabatt bis 50 % zulässig).
3. **Summenprüfung:** Die Summe der Positionen wird mit dem Netto- bzw. Bruttobetrag verglichen. Stimmt sie bei keinem Verfahren, erscheint in der Lesefassung ein Hinweis „Positionen … bitte prüfen“. Erkennungsart und Prüfergebnis stehen ebenfalls in der Lesefassung (`positionen_quelle`, `positionen_pruefung`).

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

- 2.2.0:
  - Positionserkennung für PDF-Rechnungen und Scans (Tabelle über Spaltenköpfe, Zeilenmuster mit Rechenprüfung, Summenprüfung); bisher wurden Positionen nur aus E-Rechnungen übernommen.
  - Steuer: „darin/inkl. MwSt x %: Betrag“ wird als enthaltene Steuer erkannt, wenn der Betrag zu Brutto − Netto passt.

- 2.1.0: Steuerermittlung überarbeitet (E-Rechnung: Steuersumme bzw. Aufschlüsselung je Satz; PDF/Scan: ausgewiesene MwSt.-/USt.-Zeilen, mehrere Sätze, deutsche und englische Zahlenschreibweise, sonst Brutto − Netto). Lesefassung im deutschen Zahlenformat.

Lizenz: MIT
