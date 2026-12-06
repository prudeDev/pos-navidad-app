import { create } from 'zustand'
import { dec } from '@/domain/money'
import { requireQuantity, toBase } from '@/domain/quantities'
import { calculateSale, type DiscountType, type SaleResult } from '@/domain/sale'
import { newId } from '@/lib/id'

/**
 * Carrito de la venta en curso. Cantidades y precios como texto para no perder decimales.
 * Los ids de la venta y de cada partida se generan al armarla: las autorizaciones de descuento
 * quedan ligadas a ellos y el servidor verifica que coincidan (§5.5).
 */
export type CartLine = {
  /** Id de la partida (`SaleItemPayload.id`). */
  key: string
  presentationId: string
  productName: string
  presentationName: string
  unitPrice: string
  quantity: string
  factorToBase: string
  /** Decimales que admite la unidad base del producto (pieza 0, metro 2, kilo 3). */
  basePrecision: number
  /** Precio rebajado con autorización del supervisor (descuento por partida). */
  discount?: { finalUnitPrice: string; authorizationId: string; reason: string }
}

export type SaleDiscount = { type: DiscountType; value: string; amount: string; authorizationId: string; reason: string }

type Cart = {
  saleId: string
  lines: CartLine[]
  saleDiscount: SaleDiscount | null
  add: (line: Omit<CartLine, 'key' | 'quantity' | 'discount'>, quantity?: string) => void
  setQuantity: (key: string, quantity: string) => void
  remove: (key: string) => void
  setLineDiscount: (key: string, discount: CartLine['discount'] | undefined) => void
  setSaleDiscount: (discount: SaleDiscount | null) => void
  clear: () => void
}

/** Decimales que admite la cantidad de una presentación: los de la base entre su factor. */
export function quantityPrecision(line: Pick<CartLine, 'factorToBase' | 'basePrecision'>) {
  return dec(line.factorToBase).eq(1) ? line.basePrecision : 0
}

/** Mensaje si la cantidad no es válida para la presentación; null si está bien. */
export function quantityError(line: Pick<CartLine, 'quantity' | 'factorToBase' | 'basePrecision'>): string | null {
  if (!/^\d+(\.\d+)?$/.test(line.quantity)) return 'Cantidad no válida'
  try {
    requireQuantity(line.quantity, quantityPrecision(line))
    toBase(line.quantity, line.factorToBase, line.basePrecision)
    return null
  } catch {
    const p = quantityPrecision(line)
    return dec(line.quantity).lte(0) ? 'Debe ser mayor que cero' : p === 0 ? 'Solo cantidades enteras' : `Máximo ${p} decimales`
  }
}

export const finalPrice = (line: Pick<CartLine, 'unitPrice' | 'discount'>) => line.discount?.finalUnitPrice ?? line.unitPrice

const validQuantity = (q: string) => /^\d+(\.\d+)?$/.test(q) && dec(q).gt(0)

/** Cálculo del carrito con las mismas reglas que el servidor; null si hay cantidades inválidas. */
export function cartTotals(lines: CartLine[], saleDiscount: SaleDiscount | null): SaleResult | null {
  if (!lines.length || lines.some((l) => !validQuantity(l.quantity))) return null
  return calculateSale(
    lines.map((l) => ({ originalUnitPrice: l.unitPrice, finalUnitPrice: finalPrice(l), quantity: l.quantity })),
    saleDiscount ? { type: saleDiscount.type, value: saleDiscount.value } : null,
  )
}

/**
 * Cualquier cambio en las partidas cambia la base del descuento general, así que lo quita: el
 * supervisor autorizó un importe concreto y el servidor rechazaría uno distinto.
 */
export const useCart = create<Cart>((set) => ({
  saleId: newId(),
  lines: [],
  saleDiscount: null,
  add: (line, quantity = '1') =>
    set((s) => {
      const existing = s.lines.find((l) => l.presentationId === line.presentationId)
      if (existing) return { saleDiscount: null, lines: s.lines.map((l) => (l === existing ? { ...l, quantity: dec(l.quantity).plus(quantity).toString() } : l)) }
      return { saleDiscount: null, lines: [...s.lines, { ...line, quantity, key: newId() }] }
    }),
  setQuantity: (key, quantity) => set((s) => ({ saleDiscount: null, lines: s.lines.map((l) => (l.key === key ? { ...l, quantity } : l)) })),
  remove: (key) => set((s) => ({ saleDiscount: null, lines: s.lines.filter((l) => l.key !== key) })),
  setLineDiscount: (key, discount) => set((s) => ({ saleDiscount: null, lines: s.lines.map((l) => (l.key === key ? { ...l, discount } : l)) })),
  setSaleDiscount: (saleDiscount) => set({ saleDiscount }),
  clear: () => set({ saleId: newId(), lines: [], saleDiscount: null }),
}))
