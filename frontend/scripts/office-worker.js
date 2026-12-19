// LibreOffice sizes some internal thread pools from this value. Use one
// logical core per conversion inside the engine's fixed WASM thread pool.
Object.defineProperty(navigator, 'hardwareConcurrency', { value: 1 })
// The engine writes diagnostics to its private worker console. Discard these
// before loading it because parser messages can contain document text.
for (const level of ['log', 'info', 'debug', 'warn', 'error']) console[level] = () => {}
importScripts('./browser.worker.global.js')

// LibreOffice can synchronously join threads during import. Starting a new
// pthread at that point can stall a browser. Load spare workers while the
// event loop can still acknowledge their initialization. All share WASM memory.
const receive = self.onmessage
self.onmessage = async event => {
  try {
    if (event.data.type === 'convert') {
      const pool = self.PThread
      const loading = []
      while (pool.unusedWorkers.length < 8) {
        pool.allocateUnusedWorker()
        loading.push(pool.loadWasmModuleToWorker(pool.unusedWorkers.at(-1)))
      }
      await Promise.all(loading)
    }
    await receive.call(self, event)
  } catch {
    self.postMessage({ type: 'error', id: event.data.id })
  }
}
