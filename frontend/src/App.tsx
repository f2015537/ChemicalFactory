import { useCallback, useEffect, useState } from 'react'
import type { Shift } from './types'
import { getLatest, getState } from './api'
import { SHIFT_ID_STORAGE_KEY } from './constants'
import { SetupScreen } from './screens/SetupScreen'
import { DashboardScreen } from './screens/DashboardScreen'
import { ReportScreen } from './screens/ReportScreen'

function App() {
  const [shift, setShift] = useState<Shift | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    async function bootstrap() {
      const storedId = localStorage.getItem(SHIFT_ID_STORAGE_KEY)
      try {
        setShift(storedId ? await getState(storedId) : await getLatest())
      } catch {
        // no shift to resume — show Setup
      } finally {
        setReady(true)
      }
    }
    bootstrap()
  }, [])

  const handleShiftStarted = useCallback((s: Shift) => {
    localStorage.setItem(SHIFT_ID_STORAGE_KEY, s.id)
    setShift(s)
  }, [])

  const handleReset = useCallback(() => {
    localStorage.removeItem(SHIFT_ID_STORAGE_KEY)
    setShift(null)
  }, [])

  if (!ready) {
    return <div className="min-h-screen flex items-center justify-center text-gray-500">Loading…</div>
  }

  if (!shift || shift.status === 'PENDING') {
    return <SetupScreen onStarted={handleShiftStarted} />
  }

  if (shift.status === 'COMPLETED') {
    return <ReportScreen shift={shift} onReset={handleReset} />
  }

  return <DashboardScreen shiftId={shift.id} initialShift={shift} onCompleted={setShift} onCancelled={handleReset} />
}

export default App
