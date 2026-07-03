import type { Stage } from '../generated/prisma/enums.js'

export const STAGES: Stage[] = ['MATERIAL_HANDLING', 'MIXING', 'FURNACE_COOKING', 'QUALITY_CONTROL', 'PACKAGING']

export const STAGE_DURATION_SECONDS: Record<Stage, number> = {
  MATERIAL_HANDLING: 300,
  MIXING: 1200,
  FURNACE_COOKING: 1500,
  QUALITY_CONTROL: 600,
  PACKAGING: 480,
}

export const STAGE_LABELS: Record<Stage, string> = {
  MATERIAL_HANDLING: 'Material Handling',
  MIXING: 'Mixing',
  FURNACE_COOKING: 'Furnace Cooking',
  QUALITY_CONTROL: 'Quality Control',
  PACKAGING: 'Packaging',
}

export const DELIVERY_INTERVAL_SECONDS = 300
export const DEFAULT_SPEED_MULTIPLIER = 30
export const TICK_INTERVAL_MS = 1000
export const QUANTITY_EPSILON = 0.001

export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  if (hours === 0) return `${minutes}m`
  return `${hours}h ${minutes}m`
}
