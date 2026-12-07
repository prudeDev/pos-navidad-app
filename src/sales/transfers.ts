import { and, eq, gte, inArray, isNull, or } from 'drizzle-orm'
import { ApiError, apiFetch } from '@/api/http'
import { db } from '@/db/client'
import { outbox, type ServerPayment, sales } from '@/db/schema'
import { dec, toAmount } from '@/domain/money'
import { newId } from '@/lib/id'

/**
 * Transferencias (§8): la venta llega al servidor con la transferencia pendiente; el supervisor
 * la confirma o rechaza con su usuario y PIN en este celular, o desde el panel. La app consulta
 * el estado de sus ventas pendientes en cada sincronización.
 */
type Detail = {
  sale: { id: string; settlement: { pending: string | number; balanceDue: string | number } }
  payments: { id: string; method: string; amount: string | number; tenderedAmount: string | number | null; changeAmount: string | number | null; status: string }[]
}

export type TransferStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED'

/** Estado de la venta para el vendedor a partir de los pagos del servidor. */
export function transferState(detail: Detail): { transferStatus: TransferStatus; balanceDue: string } {
  const balanceDue = toAmount(detail.sale.settlement.balanceDue)
  const transfers = detail.payments.filter((p) => p.method === 'TRANSFER')
  if (transfers.some((p) => p.status === 'PENDING')) return { transferStatus: 'PENDING', balanceDue }
  if (dec(balanceDue).gt(0)) return { transferStatus: 'REJECTED', balanceDue }
  return { transferStatus: 'CONFIRMED', balanceDue }
}

const amount = (v: string | number | null) => (v == null ? null : toAmount(v))

async function apply(saleId: string, detail: Detail) {
  const serverPayments: ServerPayment[] = detail.payments.map((p) => ({
    id: p.id,
    method: p.method,
    amount: toAmount(p.amount),
    tenderedAmount: amount(p.tenderedAmount),
    changeAmount: amount(p.changeAmount),
    status: p.status,
  }))
  await db()
    .update(sales)
    .set({ ...transferState(detail), serverPayments })
    .where(eq(sales.id, saleId))
}

export async function refreshSale(saleId: string) {
  await apply(saleId, await apiFetch<Detail>(`/api/v1/sales/${saleId}`))
}

/** Ventas con transferencia de los últimos 3 días que ya llegaron al servidor y no están liquidadas. */
export async function refreshOpenTransfers() {
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString()
  const rows = await db()
    .select({ id: sales.id })
    .from(sales)
    .innerJoin(outbox, eq(outbox.entityId, sales.id))
    .where(and(eq(sales.hasTransfer, true), gte(sales.createdAt, since), eq(outbox.status, 'APPLIED'), or(isNull(sales.transferStatus), inArray(sales.transferStatus, ['PENDING', 'REJECTED']))))
    .all()
  for (const { id } of rows) {
    try {
      await refreshSale(id)
    } catch (e) {
      // Una venta que el servidor no muestra (por ejemplo, cancelada en el panel) no detiene a las demás.
      if (!(e instanceof ApiError)) throw e
    }
  }
}

type Supervisor = { username: string; pin: string }

export async function confirmTransfer(saleId: string, paymentId: string, supervisor: Supervisor) {
  const detail = await apiFetch<Detail>(`/api/v1/payments/${paymentId}/confirm`, {
    method: 'POST',
    body: JSON.stringify({ supervisorUsername: supervisor.username, supervisorPin: supervisor.pin }),
  })
  await apply(saleId, detail)
}

export async function rejectTransfer(saleId: string, paymentId: string, reason: string, supervisor: Supervisor) {
  const detail = await apiFetch<Detail>(`/api/v1/payments/${paymentId}/reject`, {
    method: 'POST',
    body: JSON.stringify({ supervisorUsername: supervisor.username, supervisorPin: supervisor.pin, reason }),
  })
  await apply(saleId, detail)
}

/** Cobra en efectivo el saldo que dejó una transferencia rechazada (§6.1). Requiere conexión. */
export async function collectCash(saleId: string, due: string, tendered: string) {
  const detail = await apiFetch<Detail>(`/api/v1/sales/${saleId}/payments`, {
    method: 'POST',
    body: JSON.stringify({ id: newId(), method: 'CASH', amount: toAmount(due), tenderedAmount: toAmount(tendered), changeAmount: toAmount(dec(tendered).minus(due)) }),
  })
  await apply(saleId, detail)
}
