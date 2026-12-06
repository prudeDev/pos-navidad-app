import { describe, expect, test } from '@jest/globals'
import calculos from '../../contract-tests/calculos.json'
import ventas from '../../contract-tests/ventas.json'
import { multiply, percentOf, sum } from './money'
import { largestRemainder } from './proration'
import { requireQuantity, toBase } from './quantities'
import { calculateSale, type GeneralDiscount, returnAmount } from './sale'

/**
 * Los mismos casos que ejecuta el CI del API. Si la app calculara distinto, el servidor
 * rechazaría la venta con CALCULATION_MISMATCH. Se copian de pos-navidad-api/contract-tests.
 */
const eq = (actual: { toFixed: (n: number) => string }, expected: string) => expect(actual.toFixed(2)).toBe(Number(expected).toFixed(2))

describe('calculos.json', () => {
  test.each(calculos.importePartida.map((c) => [c.nombre, c] as const))('importe de partida: %s', (_, c) => eq(multiply(c.precio, c.cantidad), c.esperado))
  test.each(calculos.porcentaje.map((c) => [c.nombre, c] as const))('porcentaje: %s', (_, c) => eq(percentOf(c.base, c.porcentaje), c.esperado))
  test.each(calculos.prorrateo.map((c) => [c.nombre, c] as const))('prorrateo: %s', (_, c) => {
    const shares = largestRemainder(c.descuento, c.partidas)
    expect(shares.map((s) => s.toFixed(2))).toEqual(c.esperado.map((e) => Number(e).toFixed(2)))
    eq(sum(shares), c.descuento)
  })
  test.each(calculos.cantidad.map((c) => [c.nombre, c] as const))('cantidad: %s', (_, c) => {
    if (c.valida) expect(requireQuantity(c.cantidad, c.precision).eq(c.cantidad)).toBe(true)
    else expect(() => requireQuantity(c.cantidad, c.precision)).toThrow(RangeError)
  })
  test.each(calculos.conversionBase.map((c) => [c.nombre, c] as const))('conversión a base: %s', (_, c) => {
    if (c.esperado == null) expect(() => toBase(c.cantidad, c.factor, c.precisionBase)).toThrow(RangeError)
    else expect(toBase(c.cantidad, c.factor, c.precisionBase).eq(c.esperado)).toBe(true)
  })
})

describe('ventas.json', () => {
  const discountOf = (d: { tipo: string; valor: string } | null): GeneralDiscount | null => (d ? { type: d.tipo as GeneralDiscount['type'], value: d.valor } : null)
  const linesOf = (p: { precioOriginal: string; precioFinal: string; cantidad: string }[]) => p.map((l) => ({ originalUnitPrice: l.precioOriginal, finalUnitPrice: l.precioFinal, quantity: l.cantidad }))

  test.each(ventas.ventas.map((c) => [c.nombre, c] as const))('venta: %s', (_, c) => {
    const r = calculateSale(linesOf(c.partidas), discountOf(c.descuentoGeneral))
    const e = c.esperado
    eq(r.subtotal, e.subtotal)
    eq(r.itemDiscountTotal, e.descuentosPartida)
    eq(r.discountBase, e.baseDescuento)
    eq(r.saleDiscountTotal, e.descuentoGeneral)
    eq(r.total, e.total)
    expect(r.lines).toHaveLength(e.partidas.length)
    e.partidas.forEach((p, i) => {
      const l = r.lines[i]!
      eq(l.originalAmount, p.importeOriginal)
      eq(l.lineTotal, p.importePartida)
      eq(l.discountAmount, p.descuentoPartida)
      eq(l.saleDiscountShare, p.parteDescuentoGeneral)
      eq(l.netLineTotal, p.neto)
    })
  })
  test.each(ventas.ventasInvalidas.map((c) => [c.nombre, c] as const))('venta inválida: %s', (_, c) => {
    expect(() => calculateSale(linesOf(c.partidas), discountOf(c.descuentoGeneral))).toThrow(RangeError)
  })
  test.each(ventas.devoluciones.map((c) => [c.nombre, c] as const))('devolución: %s', (_, c) => {
    eq(returnAmount(c.neto, c.vendido, c.devueltoAntes, c.importeDevueltoAntes, c.cantidad), c.esperado)
  })
})
