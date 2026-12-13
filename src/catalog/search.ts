import { and, asc, eq, inArray, like, or, type SQL } from 'drizzle-orm'
import { db } from '@/db/client'
import { barcodes, categories, presentations, products, units } from '@/db/schema'
import { searchable } from '@/domain/search'

/** Búsqueda local del catálogo (§3.1): código de barras exacto, código interno o nombre. */
export type CatalogHit = {
  productId: string
  internalCode: string
  name: string
  categoryId: string | null
  unit: string
  basePrecision: number
  /** Ruta del API ("/api/v1/products/…/image?v=…"); se completa con `imageUri`. */
  imageUrl: string | null
  presentations: { id: string; name: string; salePrice: string; factorToBase: string; isBase: boolean }[]
}

/**
 * Productos activos que se pueden vender. Con texto busca por código de barras exacto, código interno o nombre;
 * sin texto lista todo el catálogo. `categoryId` filtra en ambos casos.
 */
export async function searchCatalog(query: string, options: { categoryId?: string | null; limit?: number } = {}): Promise<CatalogHit[]> {
  const q = query.trim()
  const conditions: (SQL | undefined)[] = [eq(products.active, true)]
  if (q) {
    const byBarcode = await db().select({ productId: presentations.productId }).from(barcodes).innerJoin(presentations, eq(presentations.id, barcodes.presentationId)).where(eq(barcodes.code, q)).get()
    const terms = searchable(q).split(/\s+/).filter(Boolean)
    conditions.push(
      byBarcode ? eq(products.id, byBarcode.productId) : or(eq(products.internalCode, q.toUpperCase()), and(...terms.map((t) => like(products.searchText, `%${t}%`)))),
    )
  }
  if (options.categoryId) conditions.push(eq(products.categoryId, options.categoryId))
  const rows = await db()
    .select({ product: products, unit: units.abbreviation, precision: units.decimalPrecision })
    .from(products)
    .leftJoin(units, eq(units.code, products.baseUnitCode))
    .where(and(...conditions))
    .orderBy(asc(products.name))
    .limit(options.limit ?? 60)
    .all()
  if (!rows.length) return []

  const pres = await db()
    .select()
    .from(presentations)
    .where(
      and(
        inArray(
          presentations.productId,
          rows.map((r) => r.product.id),
        ),
        eq(presentations.active, true),
        eq(presentations.saleEnabled, true),
      ),
    )
    .orderBy(asc(presentations.factorToBase))
    .all()

  return rows
    .map(({ product, unit, precision }) => ({
      productId: product.id,
      internalCode: product.internalCode,
      name: product.name,
      categoryId: product.categoryId,
      unit: unit ?? '',
      basePrecision: precision ?? 0,
      imageUrl: product.imageUrl,
      presentations: pres
        .filter((p) => p.productId === product.id)
        .map((p) => ({ id: p.id, name: p.name, salePrice: p.salePrice, factorToBase: p.factorToBase, isBase: p.isBase })),
    }))
    .filter((hit) => hit.presentations.length > 0)
}

/** Categorías activas que tienen al menos un producto activo, para los filtros de Vender. */
export async function sellableCategories(): Promise<{ id: string; name: string }[]> {
  return db()
    .selectDistinct({ id: categories.id, name: categories.name })
    .from(categories)
    .innerJoin(products, and(eq(products.categoryId, categories.id), eq(products.active, true)))
    .where(eq(categories.active, true))
    .orderBy(asc(categories.name))
    .all()
}

export async function catalogSize(): Promise<number> {
  const rows = await db().select({ id: products.id }).from(products).where(eq(products.active, true)).all()
  return rows.length
}
