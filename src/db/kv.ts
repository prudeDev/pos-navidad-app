import { eq } from 'drizzle-orm'
import { db } from './client'
import { kv } from './schema'

export async function getValue<T>(key: string): Promise<T | null> {
  const row = await db().select().from(kv).where(eq(kv.key, key)).get()
  return (row?.value as T | undefined) ?? null
}

/** Guarda un valor; `null` o `undefined` borran la clave, porque la columna no admite vacíos. */
export async function setValue(key: string, value: unknown) {
  if (value == null) {
    await db().delete(kv).where(eq(kv.key, key))
    return
  }
  await db().insert(kv).values({ key, value }).onConflictDoUpdate({ target: kv.key, set: { value } })
}

export const KEYS = {
  cursor: 'sync.cursor',
  lastPullAt: 'sync.last-pull-at',
  cashSession: 'cash.session',
  settings: 'settings',
  saleFolio: 'sales.folio-sequence',
  returnFolio: 'returns.folio-sequence',
  voucherFolio: 'vouchers.folio-sequence',
  printer: 'printing.printer',
  pinFailures: 'lock.pin-failures',
} as const
