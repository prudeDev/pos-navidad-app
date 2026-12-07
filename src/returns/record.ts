import { eq } from 'drizzle-orm'
import { ApiError, apiFetch, OfflineError } from '@/api/http'
import { db } from '@/db/client'
import { getValue, KEYS } from '@/db/kv'
import { kv, type ReturnLine, returns } from '@/db/schema'
import { dec, toAmount } from '@/domain/money'
import { newId } from '@/lib/id'
import { formatReturnFolio, formatVoucherFolio } from '@/sales/folio'
import { deviceIdentity } from '@/security/device'
import { enqueue } from '@/sync/outbox'
import { lineAmount, quantityProblem, type ReturnableSale, saleProblem } from './calc'
import { newVoucherToken, tokenHash, useVoucherTokens } from './voucher'

export class ReturnBlocked extends Error {}

type Input = {
  returnId: string
  sale: ReturnableSale
  quantities: Record<string, string>
  restock: Record<string, boolean>
  reason: string
  /** Parte en efectivo autorizada por el supervisor (solo en línea, §9.4). */
  cash: { amount: string; authorizationId: string } | null
  user: { id: string; fullName: string }
}

type ServerReturn = { status: string; voucher: { status: string; expiresAt: string } | null }

/** Reserva el siguiente consecutivo de una serie de folios. */
async function nextSequence(key: string): Promise<number> {
  return db().transaction(async (tx) => {
    const last = ((await tx.query.kv.findFirst({ where: (k, { eq }) => eq(k.key, key) }))?.value as number | undefined) ?? 0
    await tx.insert(kv).values({ key, value: last + 1 }).onConflictDoUpdate({ target: kv.key, set: { value: last + 1 } })
    return last + 1
  })
}

/**
 * Registra la devolución (§9.3 y §9.4). Con conexión va directo al API y el vale nace activo;
 * sin conexión (solo ventas de este celular y todo en vale) se encola y el vale queda pendiente
 * de activación. Devuelve el id; el token del QR queda en memoria para imprimir el ticket.
 */
export async function recordReturn(input: Input): Promise<string> {
  const { sale } = input
  const problem = saleProblem(sale)
  if (problem) throw new ReturnBlocked(problem)
  const device = await deviceIdentity()
  if (!device) throw new ReturnBlocked('Este celular no está registrado.')
  const session = await getValue<{ id: string } | null>(KEYS.cashSession)
  if (!session?.id) throw new ReturnBlocked('No hay sesión de caja: sincroniza con la caja abierta.')
  if (!input.reason.trim()) throw new ReturnBlocked('Escribe el motivo de la devolución.')

  const items: (ReturnLine & { id: string; conditionNotes: null })[] = []
  for (const item of sale.items) {
    const q = input.quantities[item.saleItemId]
    if (!q) continue
    const err = quantityProblem(item, q)
    if (err) throw new ReturnBlocked(`${item.productName}: ${err}`)
    items.push({
      id: newId(),
      saleItemId: item.saleItemId,
      productName: item.productName,
      presentationName: item.presentationName,
      quantity: dec(q).toFixed(3),
      amount: lineAmount(item, q),
      restock: input.restock[item.saleItemId] ?? true,
      conditionNotes: null,
    })
  }
  if (!items.length) throw new ReturnBlocked('Elige qué se devuelve.')
  const total = items.reduce((s, i) => s.plus(i.amount), dec(0))
  const cashAmount = input.cash ? dec(input.cash.amount) : dec(0)
  if (cashAmount.gt(total) || cashAmount.gt(sale.cashRefundLimit)) throw new ReturnBlocked('El efectivo no puede pasar del total ni de lo pagado en efectivo.')
  const creditAmount = total.minus(cashAmount)
  if (input.cash && sale.source === 'local') throw new ReturnBlocked('Sin conexión toda la devolución va a vale.')

  const folio = formatReturnFolio(device.folioPrefix, await nextSequence(KEYS.returnFolio))
  const token = creditAmount.gt(0) ? newVoucherToken() : null
  const voucher = token ? { id: newId(), folio: formatVoucherFolio(device.folioPrefix, await nextSequence(KEYS.voucherFolio)), tokenHash: await tokenHash(token) } : null
  const createdAt = new Date().toISOString()
  const payload = (offline: boolean) => ({
    id: input.returnId,
    folio,
    originalSaleId: sale.saleId,
    cashSessionId: session.id,
    createdAt,
    reason: input.reason.trim(),
    items: items.map(({ id, saleItemId, quantity, amount, restock, conditionNotes }) => ({ id, saleItemId, quantity, amount, restock, conditionNotes })),
    totalAmount: toAmount(total),
    cashAmount: toAmount(cashAmount),
    creditAmount: toAmount(creditAmount),
    voucher,
    authorizationId: input.cash?.authorizationId ?? null,
    offline,
  })
  const row = {
    id: input.returnId,
    folio,
    saleId: sale.saleId,
    saleFolio: sale.folio,
    userName: input.user.fullName,
    createdAt,
    reason: input.reason.trim(),
    lines: items.map(({ saleItemId, productName, presentationName, quantity, amount, restock }) => ({ saleItemId, productName, presentationName, quantity, amount, restock })),
    totalAmount: toAmount(total),
    cashAmount: toAmount(cashAmount),
    creditAmount: toAmount(creditAmount),
    voucherId: voucher?.id ?? null,
    voucherFolio: voucher?.folio ?? null,
  }

  const saveOffline = async () => {
    await db().transaction(async (tx) => {
      await tx.insert(returns).values({ ...row, offline: true, voucherExpiresAt: sale.returnsUntil })
      await enqueue(tx, 'RETURN', input.returnId, payload(true), input.user.id)
    })
  }

  if (sale.source === 'local') {
    await saveOffline()
  } else {
    try {
      const result = await apiFetch<ServerReturn>('/api/v1/returns', { method: 'POST', body: JSON.stringify(payload(false)) })
      await db().insert(returns).values({ ...row, offline: false, status: result.status, voucherStatus: result.voucher?.status ?? null, voucherExpiresAt: result.voucher?.expiresAt ?? sale.returnsUntil })
    } catch (e) {
      // Se cayó la red a medio camino: sin efectivo se puede seguir como devolución offline con los mismos ids.
      if (e instanceof OfflineError && !input.cash) await saveOffline()
      else throw e instanceof ApiError ? new ReturnBlocked(e.message) : e
    }
  }
  if (token) useVoucherTokens.setState({ [input.returnId]: token })
  return input.returnId
}

export async function markReturnPrinted(id: string) {
  await db().update(returns).set({ printedAt: new Date().toISOString() }).where(eq(returns.id, id))
}
