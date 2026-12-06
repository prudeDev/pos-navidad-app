import { describe, expect, test } from '@jest/globals'
import { lineDiscountProblem, linePercent, saleDiscountPreview } from './discounts'

const line = (unitPrice: string, quantity: string, finalUnitPrice?: string) => ({
  key: unitPrice + quantity,
  presentationId: 'p',
  productName: 'X',
  presentationName: 'Pieza',
  unitPrice,
  quantity,
  factorToBase: '1',
  basePrecision: 0,
  discount: finalUnitPrice ? { finalUnitPrice, authorizationId: 'a', reason: 'r' } : undefined,
})

describe('descuentos', () => {
  test('precio rebajado de una partida', () => {
    expect(lineDiscountProblem('100.00', '80')).toBeNull()
    expect(lineDiscountProblem('100.00', '100')).toBe('Debe ser menor que el precio de lista')
    expect(lineDiscountProblem('100.00', '80.555')).toMatch(/2 decimales/)
    expect(linePercent('100.00', '80')).toBe('20.00')
  })

  test('el descuento general se calcula sobre lo que queda tras los descuentos por partida', () => {
    // Subtotal 300, partida rebajada de 100 a 80: base 280.
    const lines = [line('100.00', '2'), line('100.00', '1', '80.00')]
    expect(saleDiscountPreview(lines, 'PERCENTAGE', '10')).toEqual({ base: '280.00', amount: '28.00', percent: '10.00' })
    expect(saleDiscountPreview(lines, 'FIXED', '30')).toEqual({ base: '280.00', amount: '30.00', percent: '10.71' })
  })

  test('no puede pasar del importe de la venta', () => {
    expect(saleDiscountPreview([line('50.00', '1')], 'FIXED', '60')).toHaveProperty('problem')
    expect(saleDiscountPreview([line('50.00', '1')], 'PERCENTAGE', '0')).toHaveProperty('problem')
  })
})
