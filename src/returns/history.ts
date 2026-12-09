import { desc, eq, gte } from 'drizzle-orm'
import { db } from '@/db/client'
import { outbox, returns } from '@/db/schema'

export async function localReturn(id: string) {
  const r = await db().select({ ret: returns, syncStatus: outbox.status, syncError: outbox.lastError }).from(returns).leftJoin(outbox, eq(outbox.entityId, returns.id)).where(eq(returns.id, id)).get()
  return r ? { ...r.ret, syncStatus: r.syncStatus, syncError: r.syncError } : null
}

/** Devoluciones hechas en este celular desde `from`, con el estado de su envío. */
export async function returnsSince(from: Date) {
  const rows = await db()
    .select({ ret: returns, syncStatus: outbox.status, syncError: outbox.lastError })
    .from(returns)
    .leftJoin(outbox, eq(outbox.entityId, returns.id))
    .where(gte(returns.createdAt, from.toISOString()))
    .orderBy(desc(returns.createdAt))
    .all()
  return rows.map((r) => ({ ...r.ret, syncStatus: r.syncStatus, syncError: r.syncError }))
}

export const VOUCHER_LABEL: Record<string, string> = {
  ACTIVE: 'Activo',
  ON_HOLD: 'Retenido: lo revisa el supervisor',
  EXHAUSTED: 'Agotado',
  CANCELLED: 'Cancelado',
  EXPIRED: 'Vencido',
}
