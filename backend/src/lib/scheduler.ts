import { tick } from './simulation.js'
import { TICK_INTERVAL_MS } from './pipeline.js'

const loops = new Map<string, NodeJS.Timeout>()
const inFlight = new Set<string>()

export function startLoop(shiftId: string) {
  if (loops.has(shiftId)) return
  const handle = setInterval(async () => {
    if (inFlight.has(shiftId)) return
    inFlight.add(shiftId)
    try {
      const status = await tick(shiftId)
      if (status !== 'RUNNING') stopLoop(shiftId)
    } catch (err) {
      console.error(`Tick failed for shift ${shiftId}:`, err)
    } finally {
      inFlight.delete(shiftId)
    }
  }, TICK_INTERVAL_MS)
  loops.set(shiftId, handle)
}

export function stopLoop(shiftId: string) {
  const handle = loops.get(shiftId)
  if (handle) {
    clearInterval(handle)
    loops.delete(shiftId)
  }
}
