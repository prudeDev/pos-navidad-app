import { and, asc, eq, like, or } from 'drizzle-orm'
import { db } from '@/db/client'
import { barcodes, presentations, products, units } from '@/db/schema'
import { searchable } from '@/domain/search'

/** Búsqueda local del catálogo (§3.1): código de barras exacto, código interno o nombre. */
export type CatalogHit = {
  productId: string
  internalCode: string
  name: string
  unit: string
  basePrecision: number
  presentations: { id: string; name: string; salePrice: string; factorToBase: string; isBase: boolean }[]
}

export async function searchCatalog(query: string, limit = 30): Promise<CatalogHit[]> {
  const q = query.trim()
  if (!q) return []
  const byBarcode = await db().select({ productId: presentations.productId }).from(barcodes).innerJoin(presentations, eq(presentations.id, barcodes.presentationId)).where(eq(barcodes.code, q)).get()
  const terms = searchable(q).split(/\s+/).filter(Boolean)
  const where = byBarcode
    ? eq(products.id, byBarcode.productId)
    : or(eq(products.internalCode, q.toUpperCase()), and(...terms.map((t) => like(products.searchText, `%${t}%`))))
  const rows = await db()
    .select({ product: products, unit: units.abbreviation, precision: units.decimalPrecision })
    .from(products)
    .leftJoin(units, eq(units.code, products.baseUnitCode))
    .where(and(eq(products.active, true), where))
    .orderBy(asc(products.name))
    .limit(limit)
    .all()
  const hits: CatalogHit[] = []
  for (const { product, unit, precision } of rows) {
    const pres = await db()
      .select()
      .from(presentations)
      .where(and(eq(presentations.productId, product.id), eq(presentations.active, true), eq(presentations.saleEnabled, true)))
      .orderBy(asc(presentations.factorToBase))
      .all()
    hits.push({
      productId: product.id,
      internalCode: product.internalCode,
      name: product.name,
      unit: unit ?? '',
      basePrecision: precision ?? 0,
      presentations: pres.map((p) => ({ id: p.id, name: p.name, salePrice: p.salePrice, factorToBase: p.factorToBase, isBase: p.isBase })),
    })
  }
  return hits
}

export async function catalogSize(): Promise<number> {
  const rows = await db().select({ id: products.id }).from(products).where(eq(products.active, true)).all()
  return rows.length
}
