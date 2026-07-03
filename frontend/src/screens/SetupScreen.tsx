import { useState } from 'react'
import type { FormEvent } from 'react'
import type { Shift, Stage } from '../types'
import { createShift, getState, startShift } from '../api'
import { EXAMPLE_SHIFT, SHIFT_ID_STORAGE_KEY, STAGES, STAGE_LABELS } from '../constants'

interface MaterialRow {
  name: string
  unit: string
  requiredQuantity: string
}

interface WorkerRow {
  name: string
  specialization: Stage
}

export function SetupScreen({ onStarted }: { onStarted: (shift: Shift) => void }) {
  const [chemicalName, setChemicalName] = useState('')
  const [targetQuantity, setTargetQuantity] = useState('')
  const [batchSize, setBatchSize] = useState('')
  const [unit, setUnit] = useState('kg')
  const [materials, setMaterials] = useState<MaterialRow[]>([{ name: '', unit: 'kg', requiredQuantity: '' }])
  const [workers, setWorkers] = useState<WorkerRow[]>([{ name: '', specialization: 'MATERIAL_HANDLING' }])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function loadExample() {
    setChemicalName(EXAMPLE_SHIFT.chemicalName)
    setTargetQuantity(String(EXAMPLE_SHIFT.targetQuantity))
    setBatchSize(String(EXAMPLE_SHIFT.batchSize))
    setUnit(EXAMPLE_SHIFT.unit)
    setMaterials(EXAMPLE_SHIFT.materials.map((m) => ({ ...m, requiredQuantity: String(m.requiredQuantity) })))
    setWorkers(EXAMPLE_SHIFT.workers.map((w) => ({ ...w })))
  }

  function updateMaterial(i: number, patch: Partial<MaterialRow>) {
    setMaterials((rows) => rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)))
  }

  function updateWorker(i: number, patch: Partial<WorkerRow>) {
    setWorkers((rows) => rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const created = await createShift({
        chemicalName,
        targetQuantity: Number(targetQuantity),
        batchSize: Number(batchSize),
        unit,
        materials: materials.map((m) => ({ name: m.name, unit: m.unit, requiredQuantity: Number(m.requiredQuantity) })),
        workers,
      })
      await startShift(created.id)
      const fresh = await getState(created.id)
      localStorage.setItem(SHIFT_ID_STORAGE_KEY, created.id)
      onStarted(fresh)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start shift')
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <form onSubmit={handleSubmit} className="max-w-3xl mx-auto space-y-6 pb-12">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">Plan Shift</h1>
            <p className="text-gray-500 text-sm">Define the formulation, target output, and workforce for this shift.</p>
          </div>
          <button
            type="button"
            onClick={loadExample}
            className="text-sm px-3 py-1.5 rounded border border-gray-300 hover:bg-gray-100"
          >
            Load Example
          </button>
        </header>

        <section className="bg-white rounded-lg p-4 shadow-sm space-y-3">
          <h2 className="font-semibold text-gray-900">Formulation</h2>
          <div>
            <label htmlFor="chemicalName" className="block text-sm font-medium text-gray-700 mb-1">
              Chemical Name
            </label>
            <input
              id="chemicalName"
              required
              placeholder="e.g. Formulation A"
              value={chemicalName}
              onChange={(e) => setChemicalName(e.target.value)}
              className="border rounded px-3 py-2 w-full"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="targetQuantity" className="block text-sm font-medium text-gray-700 mb-1">
                Total Target Quantity
              </label>
              <input
                id="targetQuantity"
                required
                type="number"
                min="0.01"
                step="any"
                placeholder="e.g. 500"
                value={targetQuantity}
                onChange={(e) => setTargetQuantity(e.target.value)}
                className="border rounded px-3 py-2 w-full"
              />
              <p className="text-xs text-gray-500 mt-1">Total output required for the whole shift.</p>
            </div>
            <div>
              <label htmlFor="batchSize" className="block text-sm font-medium text-gray-700 mb-1">
                Batch Quantity
              </label>
              <input
                id="batchSize"
                required
                type="number"
                min="0.01"
                step="any"
                placeholder="e.g. 100"
                value={batchSize}
                onChange={(e) => setBatchSize(e.target.value)}
                className="border rounded px-3 py-2 w-full"
              />
              <p className="text-xs text-gray-500 mt-1">Output per batch — the target is split into batches of this size.</p>
            </div>
          </div>
          <div>
            <label htmlFor="unit" className="block text-sm font-medium text-gray-700 mb-1">
              Unit
            </label>
            <input
              id="unit"
              required
              placeholder="e.g. kg"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="border rounded px-3 py-2 w-full"
            />
          </div>
        </section>

        <section className="bg-white rounded-lg p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-gray-900">Raw Materials</h2>
            <button
              type="button"
              onClick={() => setMaterials((r) => [...r, { name: '', unit, requiredQuantity: '' }])}
              className="text-sm text-blue-600 hover:underline"
            >
              + Add material
            </button>
          </div>
          <div className="grid grid-cols-12 gap-2 px-1 text-xs font-medium text-gray-500">
            <span className="col-span-6">Name</span>
            <span className="col-span-3">Qty Required</span>
            <span className="col-span-2">Unit</span>
          </div>
          {materials.map((m, i) => (
            <div key={i} className="grid grid-cols-12 gap-2 items-center">
              <input
                required
                placeholder="Name"
                value={m.name}
                onChange={(e) => updateMaterial(i, { name: e.target.value })}
                className="border rounded px-3 py-2 col-span-6"
              />
              <input
                required
                type="number"
                min="0.01"
                step="any"
                placeholder="Qty required"
                value={m.requiredQuantity}
                onChange={(e) => updateMaterial(i, { requiredQuantity: e.target.value })}
                className="border rounded px-3 py-2 col-span-3"
              />
              <input
                required
                placeholder="Unit"
                value={m.unit}
                onChange={(e) => updateMaterial(i, { unit: e.target.value })}
                className="border rounded px-3 py-2 col-span-2"
              />
              <button
                type="button"
                onClick={() => setMaterials((r) => r.filter((_, idx) => idx !== i))}
                className="text-red-500 text-sm col-span-1"
              >
                ✕
              </button>
            </div>
          ))}
        </section>

        <section className="bg-white rounded-lg p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-gray-900">Workforce</h2>
            <button
              type="button"
              onClick={() => setWorkers((r) => [...r, { name: '', specialization: 'MATERIAL_HANDLING' }])}
              className="text-sm text-blue-600 hover:underline"
            >
              + Add worker
            </button>
          </div>
          <div className="grid grid-cols-12 gap-2 px-1 text-xs font-medium text-gray-500">
            <span className="col-span-7">Name</span>
            <span className="col-span-4">Specialization</span>
          </div>
          {workers.map((w, i) => (
            <div key={i} className="grid grid-cols-12 gap-2 items-center">
              <input
                required
                placeholder="Name"
                value={w.name}
                onChange={(e) => updateWorker(i, { name: e.target.value })}
                className="border rounded px-3 py-2 col-span-7"
              />
              <select
                value={w.specialization}
                onChange={(e) => updateWorker(i, { specialization: e.target.value as Stage })}
                className="border rounded px-3 py-2 col-span-4"
              >
                {STAGES.map((s) => (
                  <option key={s} value={s}>
                    {STAGE_LABELS[s]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setWorkers((r) => r.filter((_, idx) => idx !== i))}
                className="text-red-500 text-sm col-span-1"
              >
                ✕
              </button>
            </div>
          ))}
        </section>

        {error && <p className="text-red-600 text-sm">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded bg-gray-900 text-white font-medium disabled:opacity-50"
        >
          {submitting ? 'Starting…' : 'Start Shift'}
        </button>
      </form>
    </div>
  )
}
