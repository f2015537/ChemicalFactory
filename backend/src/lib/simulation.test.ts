import { afterAll, describe, expect, it } from 'vitest'
import { prisma } from './prisma.js'
import { createShiftPlan, tick } from './simulation.js'

const createdShiftIds: string[] = []

afterAll(async () => {
  await prisma.shift.deleteMany({ where: { id: { in: createdShiftIds } } })
  await prisma.$disconnect()
})

describe('simulation engine', () => {
  it('runs a full shift to completion with a summary', async () => {
    const shift = await prisma.shift.create({
      data: {
        chemicalName: 'Test Chemical',
        targetQuantity: 20,
        batchSize: 10,
        speedMultiplier: 100000,
        materials: { create: [{ name: 'Material X', requiredQuantity: 20 }] },
        workers: {
          create: [
            { name: 'Worker MH', specialization: 'MATERIAL_HANDLING' },
            { name: 'Worker MX', specialization: 'MIXING' },
            { name: 'Worker FC', specialization: 'FURNACE_COOKING' },
            { name: 'Worker QC', specialization: 'QUALITY_CONTROL' },
            { name: 'Worker PK', specialization: 'PACKAGING' },
          ],
        },
      },
    })
    createdShiftIds.push(shift.id)

    await createShiftPlan(shift.id)
    await prisma.shift.update({ where: { id: shift.id }, data: { status: 'RUNNING' } })

    const stages = await prisma.batchStage.findMany({ where: { batch: { shiftId: shift.id } } })
    expect(stages).toHaveLength(10) // 2 batches x 5 stages

    let status = 'RUNNING'
    for (let i = 0; i < 20 && status === 'RUNNING'; i++) {
      status = (await tick(shift.id)) ?? 'RUNNING'
    }

    expect(status).toBe('COMPLETED')

    const finalShift = await prisma.shift.findUniqueOrThrow({ where: { id: shift.id } })
    expect(finalShift.status).toBe('COMPLETED')
    expect(finalShift.summary).toContain('20.0/20 kg')

    const events = await prisma.event.findMany({ where: { shiftId: shift.id } })
    expect(events.some((e) => e.type === 'stage_started')).toBe(true)
    expect(events.some((e) => e.type === 'stage_completed')).toBe(true)
    expect(events.some((e) => e.type === 'shift_completed')).toBe(true)
  })

  it('blocks a batch on materials until its delivery arrives', async () => {
    const shift = await prisma.shift.create({
      data: {
        chemicalName: 'Test Chemical 2',
        targetQuantity: 20,
        batchSize: 10,
        speedMultiplier: 1,
        materials: { create: [{ name: 'Material Y', requiredQuantity: 20 }] },
        workers: { create: [{ name: 'Worker MH', specialization: 'MATERIAL_HANDLING' }] },
      },
    })
    createdShiftIds.push(shift.id)

    await createShiftPlan(shift.id)
    await prisma.shift.update({ where: { id: shift.id }, data: { status: 'RUNNING' } })
    await tick(shift.id)

    const batches = await prisma.batch.findMany({
      where: { shiftId: shift.id },
      include: { stages: true },
      orderBy: { batchNumber: 'asc' },
    })
    const batch1MH = batches[0].stages.find((s) => s.stage === 'MATERIAL_HANDLING')!
    const batch2MH = batches[1].stages.find((s) => s.stage === 'MATERIAL_HANDLING')!

    expect(batch1MH.status).toBe('IN_PROGRESS')
    expect(batch2MH.status).toBe('BLOCKED')
    expect(batch2MH.blockedReason).toBe('MATERIALS')
  })
})
