// Own the recognizer and its nested worker so cancellation also stops model initialization.
importScripts('./tesseract.min.js')
const base = new URL('./', self.location.href).href
let engine
self.onmessage = async ({ data }) => {
  try {
    engine ??= await Tesseract.createWorker('eng', Tesseract.OEM.LSTM_ONLY, {
      workerPath: base + 'worker.min.js', corePath: base, langPath: base,
      workerBlobURL: false, cacheMethod: 'none',
      logger: event => self.postMessage({ type: 'progress', ...event }),
      errorHandler: () => self.postMessage({ type: 'error' }),
    })
    const { data: result } = await engine.recognize(data.image, { pdfTextOnly: true }, {
      text: true, pdf: data.layer, blocks: !!data.layout,
    })
    const lines = data.layout ? result.blocks?.flatMap(b => b.paragraphs.flatMap(p =>
      p.lines.map(l => ({ baseline: l.baseline, words: l.words.map(w =>
        ({ text: w.text, confidence: w.confidence, bbox: w.bbox })) })))) : undefined
    self.postMessage({ type: 'result', text: result.text, pdf: result.pdf, lines })
  } catch {
    self.postMessage({ type: 'error' })
  }
}
