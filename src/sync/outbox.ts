import { asc, count, eq, min, sql } from 'drizzle-orm'
import * as Crypto from 'expo-crypto'
import { ApiError, parse, send } from '@/api/http'
import { db, type Database } from '@/db/client'
import { outbox } from '@/db/schema'
import { deviceHeaders } from '@/security/device'
import { session } from '@/security/session'

/**
 * Cola de envío (§11.4). Toda venta o devolución se guarda primero aquí y luego se envía en
 * orden. El UUID de la operación hace que un reintento no se duplique en el servidor.
 */
export type EntityType = 'SALE' | 'RETURN'
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

const BATCH = 50
export const SCHEMA_VERSION = 1

/** Encola una operación. Llamar dentro de la misma transacción que guarda la venta o devolución. */
export async function enqueue(tx: Tx, entityType: EntityType, entityId: string, payload: unknown, userId: string) {
  const next = (await tx.select({ max: sql<number>`coalesce(max(${outbox.deviceSequence}), 0)` }).from(outbox).get())?.max ?? 0
  const id = Crypto.randomUUID()
  await tx.insert(outbox).values({
    id,
    deviceSequence: next + 1,
    userId,
    entityType,
    entityId,
    operationType: 'CREATE',
    schemaVersion: SCHEMA_VERSION,
    payload,
    createdAt: new Date().toISOString(),
    status: 'PENDING',
  })
  return id
}

export async function pendingSummary() {
  const row = await db().select({ count: count(), oldest: min(outbox.createdAt) }).from(outbox).where(eq(outbox.status, 'PENDING')).get()
  return { pending: row?.count ?? 0, oldestPendingAt: row?.oldest ?? null }
}

type BatchResult = { results: { id: string; status: 'APPLIED' | 'REJECTED' | 'CONFLICT'; errorCode?: string; errorMessage?: string; response?: unknown }[]; stoppedAt?: number | null }

/**
 * Envía lo pendiente en lotes ordenados. Si el servidor se detiene por un error transitorio
 * (`stoppedAt`), se corta aquí y el siguiente intento reanuda desde esa operación, en el mismo orden.
 * Devuelve cuántas quedaron sin enviar.
 */
export async function push(): Promise<number> {
  for (;;) {
    const batch = await db().select().from(outbox).where(eq(outbox.status, 'PENDING')).orderBy(asc(outbox.deviceSequence)).limit(BATCH).all()
    if (batch.length === 0) return 0
    const body = JSON.stringify({
      operations: batch.map((o) => ({
        id: o.id,
        deviceSequence: o.deviceSequence,
        userId: o.userId,
        entityType: o.entityType,
        entityId: o.entityId,
        operationType: o.operationType,
        schemaVersion: o.schemaVersion,
        payload: o.payload,
        deviceCreatedAt: o.createdAt,
      })),
    })
    // Con sesión va con el token; un celular en retiro, sin sesión, envía con su secreto.
    let response = await send('/api/v1/sync/operations', { method: 'POST', body, headers: session.accessToken() ? {} : await deviceHeaders() })
    if (response.status === 401 && (await session.refresh())) response = await send('/api/v1/sync/operations', { method: 'POST', body })
    let result: BatchResult
    try {
      result = await parse<BatchResult>(response)
    } catch (e) {
      await db()
        .update(outbox)
        .set({ attempts: sql`${outbox.attempts} + 1`, lastError: e instanceof ApiError ? e.message : String(e) })
        .where(eq(outbox.id, batch[0]!.id))
      throw e
    }
    const syncedAt = new Date().toISOString()
    await db().transaction(async (tx) => {
      for (const r of result.results) {
        await tx
          .update(outbox)
          .set({ status: r.status, errorCode: r.errorCode ?? null, lastError: r.errorMessage ?? null, response: r.response ?? null, syncedAt, attempts: sql`${outbox.attempts} + 1` })
          .where(eq(outbox.id, r.id))
      }
    })
    if (result.stoppedAt != null) return (await pendingSummary()).pending
    if (batch.length < BATCH) return 0
  }
}
