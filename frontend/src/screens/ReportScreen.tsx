import type { Shift } from '../types'

function formatSimTime(seconds: number) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return `${h}h ${m}m`
}

export function ReportScreen({ shift, onReset }: { shift: Shift; onReset: () => void }) {
  const producedQuantity = shift.batches.reduce((sum, b) => sum + b.quantity, 0)
  const blockedEvents = shift.events.filter((e) => e.type === 'batch_blocked')
  const chronologicalEvents = [...shift.events].reverse()

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-4xl mx-auto space-y-6 pb-12">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">Shift Report — {shift.chemicalName}</h1>
            <p className="text-gray-500">Completed in {formatSimTime(shift.currentSimTime)}</p>
          </div>
          <button onClick={onReset} className="px-3 py-1.5 rounded bg-gray-900 text-white text-sm">
            Start New Shift
          </button>
        </header>

        <section className="bg-white rounded-lg p-6 shadow-sm">
          <h2 className="font-semibold text-gray-900 mb-2">Executive Summary</h2>
          <p className="text-gray-700 leading-relaxed">{shift.summary}</p>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-lg p-4 shadow-sm">
            <p className="text-sm text-gray-500">Produced</p>
            <p className="text-2xl font-semibold">
              {producedQuantity.toFixed(0)} / {shift.targetQuantity} {shift.unit}
            </p>
          </div>
          <div className="bg-white rounded-lg p-4 shadow-sm">
            <p className="text-sm text-gray-500">Batches</p>
            <p className="text-2xl font-semibold">{shift.batches.length}</p>
          </div>
          <div className="bg-white rounded-lg p-4 shadow-sm">
            <p className="text-sm text-gray-500">Bottlenecks</p>
            <p className="text-2xl font-semibold">{blockedEvents.length}</p>
          </div>
        </section>

        <section className="bg-white rounded-lg p-4 shadow-sm">
          <h2 className="font-semibold text-gray-900 mb-3">Full Event Log</h2>
          <div className="max-h-96 overflow-y-auto space-y-1 text-sm">
            {chronologicalEvents.map((e) => (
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
