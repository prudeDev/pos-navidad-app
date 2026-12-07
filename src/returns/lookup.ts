import { and, eq, ne, or, isNull } from 'drizzle-orm'
import { apiFetch } from '@/api/http'
import { db } from '@/db/client'
import { getValue, KEYS } from '@/db/kv'
import { returns, sales } from '@/db/schema'
import { dec, toAmount } from '@/domain/money'
import type { ReturnableSale } from './calc'

type Server = Omit<ReturnableSale, 'source' | 'sellerName' | 'items' | 'total' | 'cashRefundLimit'> & {
  userName: string
  total: string | number
  cashRefundLimit: string | number
  items: { saleItemId: string; lineNumber: number; productName: string; presentationName: string; quantity: string | number; returnedQuantity: string | number; returnedAmount: string | number; netLineTotal: string | number }[]
}

const qty = (v: string | number) => dec(v).toFixed(3)

/** Con conexión: la venta según el servidor, de cualquier vendedor. */
export async function fetchReturnable(folio: string): Promise<ReturnableSale> {
  const s = await apiFetch<Server>(`/api/v1/returns/sale/${encodeURIComponent(folio.trim().toUpperCase())}`)
  return {
    source: 'server',
    saleId: s.saleId,
    folio: s.folio,
    status: s.status,
    createdAt: s.createdAt,
    sellerName: s.userName,
    total: toAmount(s.total),
    transferPending: s.transferPending,
    cashRefundLimit: toAmount(s.cashRefundLimit),
    returnsUntil: s.returnsUntil,
    items: s.items.map((i) => ({
      saleItemId: i.saleItemId,
      lineNumber: i.lineNumber,
      productName: i.productName,
      presentationName: i.presentationName,
      quantity: qty(i.quantity),
      returnedQuantity: qty(i.returnedQuantity),
      returnedAmount: toAmount(i.returnedAmount),
      netLineTotal: toAmount(i.netLineTotal),
    })),
  }
}

type LocalPayload = { items: { id: string; lineNumber: number; quantity: string; netLineTotal: string }[] }

/**
 * Sin conexión (§9.3): solo ventas de este celular, descontando las devoluciones que registró
 * aquí. El servidor vuelve a validar al sincronizar; si excede lo vendido, la deja en revisión.
 */
export async function localReturnable(folio: string): Promise<ReturnableSale | null> {
  const sale = await db().select().from(sales).where(eq(sales.folio, folio.trim().toUpperCase())).get()
  if (!sale) return null
  const done = await db()
    .select({ lines: returns.lines })
    .from(returns)
    .where(and(eq(returns.saleId, sale.id), or(isNull(returns.status), ne(returns.status, 'CANCELLED'))))
    .all()
  const returned = new Map<string, { q: ReturnType<typeof dec>; a: ReturnType<typeof dec> }>()
  for (const r of done) {
    for (const l of r.lines) {
      const prev = returned.get(l.saleItemId) ?? { q: dec(0), a: dec(0) }
      returned.set(l.saleItemId, { q: prev.q.plus(l.quantity), a: prev.a.plus(l.amount) })
    }
  }
  const settings = await getValue<{ voucherExpiration?: string }>(KEYS.settings)
  const payload = sale.payload as LocalPayload
  return {
    source: 'local',
    saleId: sale.id,
    folio: sale.folio,
    status: 'COMPLETED',
    createdAt: sale.createdAt,
    sellerName: sale.userName,
    total: sale.total,
    transferPending: sale.hasTransfer && sale.transferStatus !== 'CONFIRMED' && sale.transferStatus !== 'REJECTED',
    cashRefundLimit: '0.00',
    returnsUntil: settings?.voucherExpiration ?? null,
    items: payload.items.map((i, n) => ({
      saleItemId: i.id,
      lineNumber: i.lineNumber,
      productName: sale.itemNames?.[n]?.product ?? `Partida ${i.lineNumber}`,
      presentationName: sale.itemNames?.[n]?.presentation ?? '',
      quantity: qty(i.quantity),
      returnedQuantity: qty(returned.get(i.id)?.q.toString() ?? '0'),
      returnedAmount: toAmount(returned.get(i.id)?.a ?? 0),
      netLineTotal: toAmount(i.netLineTotal),
    })),
  }
}
