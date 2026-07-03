import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { createShiftPlan } from '../lib/simulation.js'
import { startLoop, stopLoop } from '../lib/scheduler.js'

export const shiftRouter = Router()

const specializationEnum = z.enum(['MATERIAL_HANDLING', 'MIXING', 'FURNACE_COOKING', 'QUALITY_CONTROL', 'PACKAGING'])

const createShiftSchema = z.object({
  chemicalName: z.string().min(1),
  targetQuantity: z.number().positive(),
  batchSize: z.number().positive(),
  unit: z.string().min(1).default('kg'),
  materials: z
    .array(
      z.object({
        name: z.string().min(1),
        unit: z.string().min(1).default('kg'),
        requiredQuantity: z.number().positive(),
      }),
    )
    .min(1),
  workers: z
    .array(
      z.object({
        name: z.string().min(1),
        specialization: specializationEnum,
      }),
    )
    .min(1),
})

const shiftInclude = {
  materials: { include: { deliveries: true } },
  workers: true,
  batches: {
    include: { stages: { include: { worker: true }, orderBy: { order: 'asc' as const } } },
    orderBy: { batchNumber: 'asc' as const },
  },
  events: { orderBy: { simTime: 'desc' as const } },
} as const

shiftRouter.get('/latest', async (_req, res) => {
  const shift = await prisma.shift.findFirst({ orderBy: { createdAt: 'desc' }, include: shiftInclude })
  if (!shift) return res.status(404).json({ error: 'No shift found' })
  res.json(shift)
})

shiftRouter.post('/', async (req, res) => {
  const parsed = createShiftSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({ error: z.flattenError(parsed.error) })
  }
  const { chemicalName, targetQuantity, batchSize, unit, materials, workers } = parsed.data

  const shift = await prisma.shift.create({
    data: {
      chemicalName,
      targetQuantity,
      batchSize,
      unit,
      materials: { create: materials },
      workers: { create: workers },
    },
    include: shiftInclude,
  })
  res.status(201).json(shift)
})

shiftRouter.get('/:id/state', async (req, res) => {
  const shift = await prisma.shift.findUnique({ where: { id: req.params.id }, include: shiftInclude })
  if (!shift) return res.status(404).json({ error: 'Shift not found' })
  res.json(shift)
})

shiftRouter.post('/:id/start', async (req, res) => {
  const shift = await prisma.shift.findUnique({ where: { id: req.params.id } })
  if (!shift) return res.status(404).json({ error: 'Shift not found' })
  if (shift.status !== 'PENDING') return res.status(409).json({ error: 'Shift already started' })

  await createShiftPlan(shift.id)
  await prisma.shift.update({ where: { id: shift.id }, data: { status: 'RUNNING', startedAt: new Date() } })
  await prisma.event.create({
    data: { shiftId: shift.id, type: 'shift_started', message: 'Shift started', simTime: 0 },
  })
  startLoop(shift.id)
  res.json({ ok: true })
})

shiftRouter.post('/:id/pause', async (req, res) => {
  const shift = await prisma.shift.findUnique({ where: { id: req.params.id } })
  if (!shift) return res.status(404).json({ error: 'Shift not found' })
  if (shift.status !== 'RUNNING') return res.status(409).json({ error: 'Shift is not running' })

  await prisma.shift.update({ where: { id: shift.id }, data: { status: 'PAUSED' } })
  stopLoop(shift.id)
  res.json({ ok: true })
})

shiftRouter.post('/:id/resume', async (req, res) => {
  const shift = await prisma.shift.findUnique({ where: { id: req.params.id } })
  if (!shift) return res.status(404).json({ error: 'Shift not found' })
  if (shift.status !== 'PAUSED') return res.status(409).json({ error: 'Shift is not paused' })

  await prisma.shift.update({ where: { id: shift.id }, data: { status: 'RUNNING' } })
  startLoop(shift.id)
  res.json({ ok: true })
})

shiftRouter.delete('/:id', async (req, res) => {
  const shift = await prisma.shift.findUnique({ where: { id: req.params.id } })
  if (!shift) return res.status(404).json({ error: 'Shift not found' })

  stopLoop(shift.id)
  await prisma.shift.delete({ where: { id: shift.id } })
  res.json({ ok: true })
})

shiftRouter.patch('/:id/speed', async (req, res) => {
  const parsed = z.object({ speedMultiplier: z.number().int().positive().max(600) }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: z.flattenError(parsed.error) })

  const shift = await prisma.shift.findUnique({ where: { id: req.params.id } })
  if (!shift) return res.status(404).json({ error: 'Shift not found' })

  await prisma.shift.update({ where: { id: shift.id }, data: { speedMultiplier: parsed.data.speedMultiplier } })
  res.json({ ok: true })
})
