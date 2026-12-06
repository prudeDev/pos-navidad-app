import { create } from 'zustand'
import { dec } from '@/domain/money'
import { requireQuantity, toBase } from '@/domain/quantities'

/** Carrito de la venta en curso. Cantidades como texto para no perder decimales. */
export type CartLine = {
  key: string
  presentationId: string
  productName: string
  presentationName: string
  unitPrice: string
  quantity: string
  factorToBase: string
  /** Decimales que admite la unidad base del producto (pieza 0, metro 2, kilo 3). */
  basePrecision: number
}

type Cart = {
  lines: CartLine[]
  add: (line: Omit<CartLine, 'key' | 'quantity'>, quantity?: string) => void
  setQuantity: (key: string, quantity: string) => void
  remove: (key: string) => void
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

export const useCart = create<Cart>((set) => ({
  lines: [],
  add: (line, quantity = '1') =>
    set((s) => {
      const existing = s.lines.find((l) => l.presentationId === line.presentationId)
      if (existing) return { lines: s.lines.map((l) => (l === existing ? { ...l, quantity: dec(l.quantity).plus(quantity).toString() } : l)) }
      return { lines: [...s.lines, { ...line, quantity, key: `${line.presentationId}-${Date.now()}` }] }
    }),
  setQuantity: (key, quantity) => set((s) => ({ lines: s.lines.map((l) => (l.key === key ? { ...l, quantity } : l)) })),
  remove: (key) => set((s) => ({ lines: s.lines.filter((l) => l.key !== key) })),
  clear: () => set({ lines: [] }),
}))
