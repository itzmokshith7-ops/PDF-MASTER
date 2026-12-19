import { useEffect, useState } from 'react'
import { readHealth, type Health } from './health'

type Check =
  | { state: 'checking' }
  | { state: 'connected'; data: Health; latency: number; checked: Date }
  | { state: 'unavailable'; message: string; checked: Date }

export function useConnection() {
  const [attempt, setAttempt] = useState(0)
  const [check, setCheck] = useState<Check>({ state: 'checking' })

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const started = performance.now()
    const timer = window.setTimeout(() => controller.abort(), 5000)

    async function run() {
      try {
        const data = await readHealth(controller.signal)
        if (active) setCheck({
          state: 'connected', data,
          latency: Math.round(performance.now() - started), checked: new Date(),
        })
      } catch (error) {
        const message = controller.signal.aborted ? 'The request timed out after 5 seconds.'
          : error instanceof Error ? error.message : 'The API could not be reached.'
        if (active) setCheck({ state: 'unavailable', message, checked: new Date() })
      } finally {
        window.clearTimeout(timer)
      }
    }
    void run()
    return () => {
      active = false
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [attempt])

  function retry() {
    setCheck({ state: 'checking' })
    setAttempt(previous => previous + 1)
  }
  return { check, retry }
}
