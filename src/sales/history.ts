import { desc, eq, gte } from 'drizzle-orm'
import { db } from '@/db/client'
import { outbox, sales } from '@/db/schema'

/** Ventas del celular con el estado de su envío (de la operación en la cola). */
export type LocalSale = typeof sales.$inferSelect & { syncStatus: 'PENDING' | 'APPLIED' | 'REJECTED' | 'CONFLICT' | null; syncError: string | null }

const withStatus = () =>
  db()
    .select({ sale: sales, syncStatus: outbox.status, syncError: outbox.lastError })
    .from(sales)
    .leftJoin(outbox, eq(outbox.entityId, sales.id))

export async function salesSince(from: Date): Promise<LocalSale[]> {
  const rows = await withStatus().where(gte(sales.createdAt, from.toISOString())).orderBy(desc(sales.createdAt)).all()
  return rows.map((r) => ({ ...r.sale, syncStatus: r.syncStatus, syncError: r.syncError }))
}

export async function localSale(id: string): Promise<LocalSale | null> {
  const r = await withStatus().where(eq(sales.id, id)).get()
  return r ? { ...r.sale, syncStatus: r.syncStatus, syncError: r.syncError } : null
}

export const SYNC_LABEL = { PENDING: 'Por enviar', APPLIED: 'Enviada', REJECTED: 'Rechazada', CONFLICT: 'En revisión' } as const
