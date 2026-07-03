import { prisma } from './prisma.js'
import {
  STAGES,
  STAGE_DURATION_SECONDS,
  STAGE_LABELS,
  DELIVERY_INTERVAL_SECONDS,
  QUANTITY_EPSILON,
  formatDuration,
} from './pipeline.js'

type EventInput = { type: string; message: string; severity: 'info' | 'warning' }

/**
 * Splits target quantity into batch sizes (all `batchSize` except a possibly
 * smaller final batch), and lays out batches, their stage pipeline, and a
 * per-material delivery schedule where the first delivery covers batch 1
 * immediately and the rest stagger in over time.
 */
export async function createShiftPlan(shiftId: string) {
  const shift = await prisma.shift.findUniqueOrThrow({
    where: { id: shiftId },
    include: { materials: true },
  })

  const batchQuantities: number[] = []
  let remaining = shift.targetQuantity
  while (remaining > QUANTITY_EPSILON) {
    const qty = Math.min(shift.batchSize, remaining)
    batchQuantities.push(qty)
    remaining -= qty
  }

  for (let i = 0; i < batchQuantities.length; i++) {
    const batch = await prisma.batch.create({
      data: { shiftId, batchNumber: i + 1, quantity: batchQuantities[i] },
    })
    await prisma.batchStage.createMany({
      data: STAGES.map((stage, order) => ({
        batchId: batch.id,
        stage,
        order,
        durationSeconds: STAGE_DURATION_SECONDS[stage],
      })),
    })
  }

  for (const material of shift.materials) {
    await prisma.delivery.createMany({
      data: batchQuantities.map((batchQty, i) => ({
        materialId: material.id,
        quantity: material.requiredQuantity * (batchQty / shift.targetQuantity),
        scheduledSimTime: i * DELIVERY_INTERVAL_SECONDS,
      })),
    })
  }
}

/** Advances the shift's simulation clock by one tick and persists all resulting state changes. */
export async function tick(shiftId: string) {
  const shift = await prisma.shift.findUniqueOrThrow({
    where: { id: shiftId },
    include: {
      materials: { include: { deliveries: true } },
      workers: true,
      batches: { include: { stages: true }, orderBy: { batchNumber: 'asc' } },
    },
  })

  if (shift.status !== 'RUNNING') return shift.status

  const newSimTime = shift.currentSimTime + shift.speedMultiplier
  const events: EventInput[] = []

  for (const material of shift.materials) {
    for (const delivery of material.deliveries) {
      if (delivery.status === 'PENDING' && delivery.scheduledSimTime <= newSimTime) {
        await prisma.delivery.update({
          where: { id: delivery.id },
          data: { status: 'DELIVERED', deliveredSimTime: newSimTime },
        })
        await prisma.material.update({
          where: { id: material.id },
          data: { deliveredQuantity: { increment: delivery.quantity } },
        })
        material.deliveredQuantity += delivery.quantity
        events.push({
          type: 'material_delivered',
          message: `${delivery.quantity.toFixed(1)} ${material.unit} of ${material.name} delivered`,
          severity: 'info',
        })
      }
    }
  }

  const workerBusy = new Set<string>()

  for (const batch of shift.batches) {
    for (const bstage of batch.stages) {
      if (bstage.status === 'IN_PROGRESS' && bstage.startedSimTime != null) {
        if (newSimTime >= bstage.startedSimTime + bstage.durationSeconds) {
          await prisma.batchStage.update({
            where: { id: bstage.id },
            data: { status: 'COMPLETED', completedSimTime: newSimTime },
          })
          bstage.status = 'COMPLETED'
          const worker = shift.workers.find((w) => w.id === bstage.workerId)
          events.push({
            type: 'stage_completed',
            message: `Batch ${batch.batchNumber} ${STAGE_LABELS[bstage.stage]} completed${worker ? ` (${worker.name})` : ''}`,
            severity: 'info',
          })
        } else {
          workerBusy.add(bstage.workerId!)
        }
      }
    }
  }

  for (const batch of shift.batches) {
    const stages = [...batch.stages].sort((a, b) => a.order - b.order)
    const current = stages.find((s) => s.status !== 'COMPLETED' && s.status !== 'IN_PROGRESS')
    if (!current) continue

    const prevStage = stages[current.order - 1]
    const prevDone = current.order === 0 || prevStage?.status === 'COMPLETED'
    if (!prevDone) continue

    let materialsOk = true
    if (current.order === 0) {
      for (const material of shift.materials) {
        const perBatchQty = material.requiredQuantity * (batch.quantity / shift.targetQuantity)
        const available = material.deliveredQuantity - material.consumedQuantity
        if (available < perBatchQty - QUANTITY_EPSILON) {
          materialsOk = false
          break
        }
      }
    }

    if (!materialsOk) {
      if (current.status !== 'BLOCKED' || current.blockedReason !== 'MATERIALS') {
        await prisma.batchStage.update({
          where: { id: current.id },
          data: { status: 'BLOCKED', blockedReason: 'MATERIALS' },
        })
        events.push({
          type: 'batch_blocked',
          message: `Batch ${batch.batchNumber} blocked at ${STAGE_LABELS[current.stage]}: waiting on materials`,
          severity: 'warning',
        })
      }
      continue
    }

    const qualifiedWorker = shift.workers.find(
      (w) => w.specialization === current.stage && !workerBusy.has(w.id),
    )
    if (!qualifiedWorker) {
      if (current.status !== 'BLOCKED' || current.blockedReason !== 'WORKER') {
        await prisma.batchStage.update({
          where: { id: current.id },
          data: { status: 'BLOCKED', blockedReason: 'WORKER' },
        })
        events.push({
          type: 'batch_blocked',
          message: `Batch ${batch.batchNumber} blocked at ${STAGE_LABELS[current.stage]}: no available specialist`,
          severity: 'warning',
        })
      }
      continue
    }

    if (current.order === 0) {
      for (const material of shift.materials) {
        const perBatchQty = material.requiredQuantity * (batch.quantity / shift.targetQuantity)
        await prisma.material.update({
          where: { id: material.id },
          data: { consumedQuantity: { increment: perBatchQty } },
        })
        material.consumedQuantity += perBatchQty
      }
    }

    await prisma.batchStage.update({
      where: { id: current.id },
      data: {
        status: 'IN_PROGRESS',
        blockedReason: null,
        workerId: qualifiedWorker.id,
        startedSimTime: newSimTime,
      },
    })
    workerBusy.add(qualifiedWorker.id)
    events.push({
      type: 'stage_started',
      message: `Batch ${batch.batchNumber} ${STAGE_LABELS[current.stage]} started (${qualifiedWorker.name})`,
      severity: 'info',
    })
  }

  if (events.length > 0) {
    await prisma.event.createMany({
      data: events.map((e) => ({ shiftId, type: e.type, message: e.message, severity: e.severity, simTime: newSimTime })),
    })
  }

  const remaining = await prisma.batchStage.count({
    where: { batch: { shiftId }, NOT: { status: 'COMPLETED' } },
  })

  if (remaining === 0) {
    await completeShift(shiftId, newSimTime)
    return 'COMPLETED'
  }

  await prisma.shift.update({ where: { id: shiftId }, data: { currentSimTime: newSimTime } })
  return 'RUNNING'
}

async function completeShift(shiftId: string, finalSimTime: number) {
  const shift = await prisma.shift.findUniqueOrThrow({
    where: { id: shiftId },
    include: { batches: true, workers: true },
  })

  const totalProduced = shift.batches.reduce((sum, b) => sum + b.quantity, 0)
  const completionPct = Math.round((totalProduced / shift.targetQuantity) * 100)
  const blockedCount = await prisma.event.count({ where: { shiftId, type: 'batch_blocked' } })

  const utilizationRows = await prisma.batchStage.groupBy({
    by: ['workerId'],
    where: { batch: { shiftId }, workerId: { not: null } },
    _sum: { durationSeconds: true },
  })
  const avgUtilization =
    shift.workers.length > 0 && finalSimTime > 0
      ? Math.round(
          (utilizationRows.reduce((sum, r) => sum + (r._sum.durationSeconds ?? 0), 0) /
            (shift.workers.length * finalSimTime)) *
            100,
        )
      : 0

  const summary =
    `Shift produced ${totalProduced.toFixed(1)}/${shift.targetQuantity} ${shift.unit} of ${shift.chemicalName} ` +
    `(${completionPct}% of target) across ${shift.batches.length} batches in ${formatDuration(finalSimTime)}. ` +
    `${blockedCount} bottleneck${blockedCount === 1 ? '' : 's'} were encountered during the shift. ` +
    `Average worker utilization was ${avgUtilization}%.`

  await prisma.event.create({
    data: { shiftId, type: 'shift_completed', message: 'Shift completed', severity: 'info', simTime: finalSimTime },
  })

  await prisma.shift.update({
    where: { id: shiftId },
    data: {
      status: 'COMPLETED',
      currentSimTime: finalSimTime,
      completedAt: new Date(),
      summary,
    },
  })
}
