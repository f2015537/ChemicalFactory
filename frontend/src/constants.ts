import type { CreateShiftPayload, Stage } from './types'

export const STAGES: Stage[] = ['MATERIAL_HANDLING', 'MIXING', 'FURNACE_COOKING', 'QUALITY_CONTROL', 'PACKAGING']

export const STAGE_LABELS: Record<Stage, string> = {
  MATERIAL_HANDLING: 'Material Handling',
  MIXING: 'Mixing',
  FURNACE_COOKING: 'Furnace Cooking',
  QUALITY_CONTROL: 'Quality Control',
  PACKAGING: 'Packaging',
}

export const SHIFT_ID_STORAGE_KEY = 'chemicalfactory.shiftId'

export const EXAMPLE_SHIFT: CreateShiftPayload = {
  chemicalName: 'Formulation A',
  targetQuantity: 500,
  batchSize: 100,
  unit: 'kg',
  materials: [
    { name: 'Compound A', unit: 'kg', requiredQuantity: 250 },
    { name: 'Compound B', unit: 'kg', requiredQuantity: 150 },
    { name: 'Compound C', unit: 'kg', requiredQuantity: 100 },
  ],
  workers: [
    { name: 'Alice Chen', specialization: 'MATERIAL_HANDLING' },
    { name: 'Bob Diaz', specialization: 'MATERIAL_HANDLING' },
    { name: 'Carla Nguyen', specialization: 'MIXING' },
    { name: 'David Osei', specialization: 'MIXING' },
    { name: 'Grace Kim', specialization: 'FURNACE_COOKING' },
    { name: 'Elena Petrova', specialization: 'QUALITY_CONTROL' },
    { name: 'Frank Zhao', specialization: 'PACKAGING' },
  ],
}
