// Each job owns a short-lived WASM filesystem. Never forward qpdf diagnostics,
// which can include user input. Only collect the numeric page-count response.
let readingCount = false
let count = 0
console.log = line => { if (readingCount && /^\d+$/.test(line)) count = Number(line) }
console.error = console.warn = console.debug = console.info = () => {}
importScripts('./qpdf.js')
class JobError extends Error {}

self.onmessage = async ({ data: { tool, sources, settings } }) => {
  const report = (fraction, message) => self.postMessage({ type: 'progress', fraction, message })
  try {
    const protect = tool.id === 'protect'
    const password = settings.password
    if (!password || password.includes('\0')) throw new JobError('Enter a valid PDF password.')
    if (protect) {
      if (settings.confirm !== password) throw new JobError('The two passwords do not match.')
      if ([...password].length < 8 || new TextEncoder().encode(password).length > 127)
        throw new JobError('Use at least 8 characters and at most 127 UTF-8 bytes for the new password.')
    }
    report(.05, 'Opening the local security engine')
    const engine = await Module({
      locateFile: name => new URL(name, self.location.href).href,
    })
    const input = '/' + crypto.randomUUID() + '.pdf'
    const output = '/' + crypto.randomUUID() + '.pdf'
    engine.FS.writeFile(input, new Uint8Array(await sources[0].file.arrayBuffer()))
    const pass = '--password=' + password
    function pages(path, auth, message) {
      count = 0
      readingCount = true
      const rc = engine.callMain([...auth, '--show-npages', path])
      readingCount = false
      if (rc !== 0 || count < 1) throw new JobError(message)
      if (count > tool.limits.maxPages) throw new JobError('The document exceeds the 500-page limit.')
      return count
    }
    const expected = pages(input, protect ? [] : [pass], protect ? 'Choose a readable, unencrypted PDF.' :
      'The password did not open this PDF. Check it and try again.')
    report(.35, protect ? 'Encrypting document' : 'Decrypting document')
    let args
    if (protect) {
      const owner = Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('')
      args = ['--encrypt', '--user-password=' + password, '--owner-password=' + owner, '--bits=256', '--', input, output]
    } else args = [pass, '--decrypt', input, output]
    if (engine.callMain(args) !== 0) throw new JobError('The document could not be rewritten cleanly.')
    report(.85, 'Verifying the saved PDF')
    const auth = protect ? [pass] : []
    const locked = engine.callMain([...auth, '--is-encrypted', output])
    if (locked !== (protect ? 0 : 2) || pages(output, auth, 'Validation failed.') !== expected ||
        engine.callMain([...auth, '--check', output]) !== 0)
      throw new JobError('The saved PDF failed validation.')
    const bytes = engine.FS.readFile(output)
    if (bytes.length > 30 * 1024 * 1024) throw new JobError('The result exceeds the 30 MiB limit.')
    const file = new File([bytes], protect ? 'protected.pdf' : 'unlocked.pdf', { type: 'application/pdf' })
    self.postMessage({ type: 'done', result: { files: [file] } })
  } catch (error) {
    // Only forward application messages. Library exceptions can carry filenames
    // and arguments. Never expose passwords to logs or external diagnostics.
    self.postMessage({ type: 'error', message: error instanceof JobError
      ? error.message : 'The local security engine could not process this PDF.' })
  }
}
