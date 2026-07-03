export type Stage = 'MATERIAL_HANDLING' | 'MIXING' | 'FURNACE_COOKING' | 'QUALITY_CONTROL' | 'PACKAGING'
export type ShiftStatus = 'PENDING' | 'RUNNING' | 'PAUSED' | 'COMPLETED'
export type StageStatus = 'PENDING' | 'BLOCKED' | 'IN_PROGRESS' | 'COMPLETED'
export type BlockedReason = 'MATERIALS' | 'WORKER' | null

export interface Material {
  id: string
  name: string
  unit: string
  requiredQuantity: number
  deliveredQuantity: number
  consumedQuantity: number
}

export interface Worker {
  id: string
  name: string
  specialization: Stage
}

export interface BatchStageDto {
  id: string
  stage: Stage
  order: number
  status: StageStatus
  blockedReason: BlockedReason
  worker: Worker | null
  startedSimTime: number | null
  completedSimTime: number | null
  durationSeconds: number
}

export interface Batch {
  id: string
  batchNumber: number
  quantity: number
  stages: BatchStageDto[]
}

export interface ShiftEvent {
  id: string
  type: string
  message: string
  severity: 'info' | 'warning'
  simTime: number
  createdAt: string
}

export interface Shift {
  id: string
  chemicalName: string
  targetQuantity: number
  batchSize: number
  unit: string
  status: ShiftStatus
  speedMultiplier: number
  currentSimTime: number
  summary: string | null
  createdAt: string
  startedAt: string | null
  completedAt: string | null
  materials: Material[]
  workers: Worker[]
  batches: Batch[]
  events: ShiftEvent[]
}

export interface CreateShiftPayload {
  chemicalName: string
  targetQuantity: number
  batchSize: number
  unit: string
  materials: { name: string; unit: string; requiredQuantity: number }[]
  workers: { name: string; specialization: Stage }[]
}
