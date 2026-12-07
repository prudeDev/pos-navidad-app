import { syncChanges } from '@/api/generated/sync-controller/sync-controller'
import type { Changes } from '@/api/generated/model'
import { db } from '@/db/client'
import { getValue, KEYS, setValue } from '@/db/kv'
import { barcodes, categories, offlineUsers, outbox, presentations, products, returns, units } from '@/db/schema'
import { searchable } from '@/domain/search'
import { eq, inArray } from 'drizzle-orm'

/**
 * Pull incremental (§11.4): trae lo que cambió desde el último cursor (el servidor repite un
 * minuto de traslape, por eso todo se guarda con upsert) y lo aplica en una sola transacción.
 */
export async function pull(): Promise<Changes> {
  const since = await getValue<string>(KEYS.cursor)
  const changes = await syncChanges(since ? { since } : undefined)
  await apply(changes)
  return changes
}

export async function apply(changes: Changes) {
  const catalog = changes.catalog
  await db().transaction(async (tx) => {
    for (const u of catalog?.units ?? []) {
      const row = { code: u.code!, name: u.name ?? u.code!, abbreviation: u.abbreviation ?? '', allowsFraction: !!u.allowsFraction, decimalPrecision: u.decimalPrecision ?? 0 }
      await tx.insert(units).values(row).onConflictDoUpdate({ target: units.code, set: row })
    }
    for (const c of catalog?.categories ?? []) {
      const row = { id: c.id!, parentId: c.parentId ?? null, name: c.name ?? '', active: c.active !== false }
      await tx.insert(categories).values(row).onConflictDoUpdate({ target: categories.id, set: row })
    }
    for (const p of catalog?.products ?? []) {
      if (p.baseUnit?.code) {
        const u = p.baseUnit
        const unit = { code: u.code!, name: u.name ?? u.code!, abbreviation: u.abbreviation ?? '', allowsFraction: !!u.allowsFraction, decimalPrecision: u.decimalPrecision ?? 0 }
        await tx.insert(units).values(unit).onConflictDoUpdate({ target: units.code, set: unit })
      }
      const row = {
        id: p.id!,
        internalCode: p.internalCode ?? '',
        name: p.name ?? '',
        searchText: searchable(p.name, p.internalCode),
        categoryId: p.categoryId ?? null,
        baseUnitCode: p.baseUnit?.code ?? 'PIECE',
        controlsInventory: !!p.controlsInventory,
        imageUrl: p.imageUrl ?? null,
        active: p.active !== false,
        updatedAt: p.updatedAt ?? new Date().toISOString(),
      }
      await tx.insert(products).values(row).onConflictDoUpdate({ target: products.id, set: row })
      const ids = (p.presentations ?? []).map((x) => x.id!)
      if (ids.length) await tx.delete(barcodes).where(inArray(barcodes.presentationId, ids))
      for (const x of p.presentations ?? []) {
        // El costo nunca se guarda en el celular (§17.6).
        const pres = {
          id: x.id!,
          productId: p.id!,
          code: x.code ?? '',
          name: x.name ?? '',
          factorToBase: x.factorToBase ?? '1',
          isBase: !!x.base,
          saleEnabled: x.saleEnabled !== false,
          salePrice: x.salePrice ?? '0.00',
          active: x.active !== false,
        }
        await tx.insert(presentations).values(pres).onConflictDoUpdate({ target: presentations.id, set: pres })
        for (const code of x.barcodes ?? []) {
          await tx.insert(barcodes).values({ code, presentationId: x.id! }).onConflictDoUpdate({ target: barcodes.code, set: { presentationId: x.id! } })
        }
      }
    }
    for (const u of changes.users ?? []) {
      const row = {
        id: u.id!,
        username: u.username!,
        fullName: u.fullName ?? u.username!,
        active: u.active !== false,
        pinHash: u.pinHash ?? null,
        roles: u.roles ?? [],
        permissions: u.permissions ?? [],
        maxDiscountPercent: u.maxDiscountPercent ?? null,
      }
      await tx.insert(offlineUsers).values(row).onConflictDoUpdate({ target: offlineUsers.id, set: row })
    }
    // Estado de las devoluciones de este celular y de sus vales (p. ej. un vale offline que ya se activó).
    for (const r of changes.returns ?? []) {
      if (!r.returnId) continue
      await tx.update(returns).set({ status: r.status ?? null, voucherStatus: r.voucherStatus ?? null }).where(eq(returns.id, r.returnId))
    }
    // El servidor informa el resultado final de operaciones enviadas antes (p. ej. si una revisión las resolvió).
    for (const r of changes.operations ?? []) {
      if (!r.id || !r.status) continue
      await tx
        .update(outbox)
        .set({ status: r.status as 'APPLIED' | 'REJECTED' | 'CONFLICT', errorCode: r.errorCode ?? null, lastError: r.errorMessage ?? null })
        .where(eq(outbox.id, r.id))
    }
  })
  await setValue(KEYS.cashSession, changes.cashSession ?? null)
  if (changes.settings) await setValue(KEYS.settings, changes.settings)
  if (changes.cursor) await setValue(KEYS.cursor, changes.cursor)
  await setValue(KEYS.lastPullAt, new Date().toISOString())
}
