"use strict";
// Texterkennung fuer Scans (tesseract.js, deutsch), ein wiederverwendeter Worker
const path = require("path");
const os = require("os");
let workerP = null, idleTimer = null;
async function worker() {
  if (!workerP) {
    workerP = (async () => {
      const { createWorker } = require("tesseract.js");
      const langPath = path.join(path.dirname(require.resolve("@tesseract.js-data/deu/package.json")), "4.0.0_best_int");
      return createWorker("deu", 1, { langPath, cachePath: path.join(os.tmpdir(), "ivd-tesseract"), gzip: true, logger: () => {} });
    })();
  }
  clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => { const w = workerP; workerP = null; try { (await w).terminate(); } catch (_) {} }, 5 * 60 * 1000);
  idleTimer.unref && idleTimer.unref();
  return workerP;
}
async function recognize(images) {
  const w = await worker();
  const texts = [], seiten = []; let conf = [];
  for (const img of images) {
    const r = await w.recognize(img, {}, { text: true, blocks: true });
    texts.push(r.data.text || ""); conf.push(r.data.confidence || 0);
    // Wörter mit Koordinaten für die Positionserkennung
    const worte = [];
    for (const b of r.data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const wd of l.words || []) {
      if (!wd.text || !wd.text.trim() || (wd.confidence != null && wd.confidence < 30)) continue;
      const bb = wd.bbox; worte.push({ str: wd.text, x: bb.x0, y: bb.y0, w: bb.x1 - bb.x0, h: Math.max(1, (l.bbox ? l.bbox.y1 - l.bbox.y0 : bb.y1 - bb.y0)) });
    }
    seiten.push(worte);
  }
  return { text: texts.join("\n\f\n"), seiten, confidence: conf.length ? Math.round(conf.reduce((a, b) => a + b, 0) / conf.length) : 0 };
}
module.exports = { recognize };
