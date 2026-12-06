import { describe, expect, test } from '@jest/globals'
import { formatFolio } from '@/sales/folio'
import { quantityError } from './cart'

describe('cantidades del carrito', () => {
  const piece = { factorToBase: '1', basePrecision: 0 }
  const kilo = { factorToBase: '1', basePrecision: 3 }
  const box = { factorToBase: '12', basePrecision: 0 }
  test('piezas enteras', () => {
    expect(quantityError({ ...piece, quantity: '3' })).toBeNull()
    expect(quantityError({ ...piece, quantity: '1.5' })).toBe('Solo cantidades enteras')
  })
  test('kilos con 3 decimales', () => {
    expect(quantityError({ ...kilo, quantity: '0.335' })).toBeNull()
    expect(quantityError({ ...kilo, quantity: '0.3355' })).toBe('Máximo 3 decimales')
  })
  test('cajas enteras', () => expect(quantityError({ ...box, quantity: '2' })).toBeNull())
  test('cero no', () => expect(quantityError({ ...piece, quantity: '0' })).toBe('Debe ser mayor que cero'))
})

describe('folios', () => {
  test('prefijo del celular y 6 dígitos', () => expect(formatFolio('A03', 42)).toBe('A03-V000042'))
})
