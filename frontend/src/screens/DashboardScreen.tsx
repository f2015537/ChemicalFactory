import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import type { Shift } from '../types'
import { cancelShift, getState, pauseShift, resumeShift, setSpeed } from '../api'
import { STAGE_LABELS } from '../constants'

const SPEED_OPTIONS = [1, 10, 30, 60, 120, 300]
const POLL_INTERVAL_MS = 1500

const STAGE_COLORS: Record<string, string> = {
  PENDING: 'bg-gray-100 text-gray-500',
  BLOCKED: 'bg-red-100 text-red-700',
  IN_PROGRESS: 'bg-blue-100 text-blue-700',
  COMPLETED: 'bg-green-100 text-green-700',
}

function formatSimTime(seconds: number) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

export function DashboardScreen({
  shiftId,
  initialShift,
  onCompleted,
  onCancelled,
}: {
  shiftId: string
  initialShift: Shift
  onCompleted: (shift: Shift) => void
  onCancelled: () => void
}) {
  const [shift, setShift] = useState(initialShift)
  const [cancelling, setCancelling] = useState(false)
  const onCompletedRef = useRef(onCompleted)
  onCompletedRef.current = onCompleted
  const cancellingRef = useRef(cancelling)
  cancellingRef.current = cancelling

  useEffect(() => {
    let cancelled = false
    const interval = setInterval(async () => {
      if (cancellingRef.current) return
      try {
        const fresh = await getState(shiftId)
        if (cancelled) return
        setShift(fresh)
        if (fresh.status === 'COMPLETED') {
          clearInterval(interval)
          onCompletedRef.current(fresh)
        }
      } catch {
        // transient poll failure — try again next tick
      }
    }, POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [shiftId])

  const completedBatches = shift.batches.filter((b) => b.stages.every((s) => s.status === 'COMPLETED'))
  const producedQuantity = completedBatches.reduce((sum, b) => sum + b.quantity, 0)

  async function togglePause() {
    if (shift.status === 'RUNNING') await pauseShift(shiftId)
    else await resumeShift(shiftId)
    setShift(await getState(shiftId))
  }

  async function handleSpeedChange(e: ChangeEvent<HTMLSelectElement>) {
    await setSpeed(shiftId, Number(e.target.value))
    setShift(await getState(shiftId))
  }

  async function handleCancel() {
    if (!window.confirm('Cancel this shift? All progress will be lost.')) return
    setCancelling(true)
    try {
      await cancelShift(shiftId)
      onCancelled()
    } catch {
      setCancelling(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">{shift.chemicalName}</h1>
            <p className="text-gray-500">
              Target {shift.targetQuantity} {shift.unit} · {shift.batches.length} batches
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm font-mono text-gray-600">{formatSimTime(shift.currentSimTime)}</span>
            <select
              value={shift.speedMultiplier}
              onChange={handleSpeedChange}
              className="border rounded px-2 py-1.5 text-sm"
            >
              {SPEED_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}x
                </option>
              ))}
            </select>
            <button onClick={togglePause} className="px-3 py-1.5 rounded bg-gray-900 text-white text-sm">
              {shift.status === 'RUNNING' ? 'Pause' : 'Resume'}
            </button>
            <button
              onClick={handleCancel}
              disabled={cancelling}
              className="px-3 py-1.5 rounded border border-red-300 text-red-600 text-sm hover:bg-red-50 disabled:opacity-50"
            >
              {cancelling ? 'Cancelling…' : 'Cancel Shift'}
            </button>
          </div>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-lg p-4 shadow-sm">
            <p className="text-sm text-gray-500">Produced</p>
            <p className="text-2xl font-semibold">
              {producedQuantity.toFixed(0)} / {shift.targetQuantity} {shift.unit}
            </p>
          </div>
          <div className="bg-white rounded-lg p-4 shadow-sm">
            <p className="text-sm text-gray-500">Status</p>
            <p className="text-2xl font-semibold capitalize">{shift.status.toLowerCase()}</p>
          </div>
          <div className="bg-white rounded-lg p-4 shadow-sm">
            <p className="text-sm text-gray-500">Batches Complete</p>
            <p className="text-2xl font-semibold">
              {completedBatches.length} / {shift.batches.length}
            </p>
          </div>
        </section>

        <section className="bg-white rounded-lg p-4 shadow-sm">
          <h2 className="font-semibold text-gray-900 mb-3">Materials</h2>
          <div className="space-y-3">
            {shift.materials.map((m) => {
              const pct = Math.min(100, (m.deliveredQuantity / m.requiredQuantity) * 100)
              return (
                <div key={m.id}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-gray-900">{m.name}</span>
                    <span className="text-gray-500">
                      {m.deliveredQuantity.toFixed(1)} / {m.requiredQuantity} {m.unit} delivered
                    </span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded overflow-hidden">
                    <div className="h-full bg-blue-500" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <section className="bg-white rounded-lg p-4 shadow-sm">
          <h2 className="font-semibold text-gray-900 mb-3">Batches</h2>
          <div className="space-y-3">
            {shift.batches.map((b) => (
              <div key={b.id} className="border rounded p-3">
                <div className="flex justify-between text-sm mb-2">
                  <span className="font-medium text-gray-900">Batch {b.batchNumber}</span>
                  <span className="text-gray-500">
                    {b.quantity} {shift.unit}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {b.stages.map((s) => (
                    <div key={s.id} className={`rounded px-2 py-1.5 text-xs ${STAGE_COLORS[s.status]}`}>
                      <div className="font-medium">{STAGE_LABELS[s.stage]}</div>
                      <div>
                        {s.worker?.name ??
                          (s.blockedReason ? `Blocked: ${s.blockedReason.toLowerCase()}` : s.status.toLowerCase())}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white rounded-lg p-4 shadow-sm">
          <h2 className="font-semibold text-gray-900 mb-3">Event Feed</h2>
          <div className="max-h-64 overflow-y-auto space-y-1 text-sm">
            {shift.events.map((e) => (
              <div key={e.id} className={e.severity === 'warning' ? 'text-amber-700' : 'text-gray-600'}>
                <span className="font-mono text-xs text-gray-400 mr-2">{formatSimTime(e.simTime)}</span>
                {e.message}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
