import { describe, expect, test } from '@jest/globals'
import { lineAmount, quantityProblem, type ReturnableSale, returnTotal, saleProblem } from './calc'

const item = (returnedQuantity = '0', returnedAmount = '0') => ({
  saleItemId: 'i1',
  lineNumber: 1,
  productName: 'Esfera',
  presentationName: 'Pieza',
  quantity: '3.000',
  returnedQuantity,
  returnedAmount,
  netLineTotal: '290.00',
})

const sale = (items = [item()], extra: Partial<ReturnableSale> = {}): ReturnableSale => ({
  source: 'server',
  saleId: 's',
  folio: 'A01-V000001',
  status: 'COMPLETED',
  createdAt: '2026-12-20T18:00:00Z',
  sellerName: 'Ana',
  total: '290.00',
  transferPending: false,
  cashRefundLimit: '290.00',
  returnsUntil: '2026-12-25T05:59:59Z',
  items,
  ...extra,
})

describe('devoluciones', () => {
  // Mismo caso que ReturnsVouchersAndCashIntegrationTest: neto 290 entre 3 piezas.
  test('importe proporcional y la última se lleva el resto', () => {
    expect(lineAmount(item(), '1')).toBe('96.67')
    expect(lineAmount(item('1', '96.67'), '1')).toBe('96.67')
    expect(lineAmount(item('2', '193.34'), '1')).toBe('96.66')
    expect(lineAmount(item(), '3')).toBe('290.00')
  })

  test('no más de lo que queda por devolver', () => {
    expect(quantityProblem(item('2', '193.34'), '2')).toMatch(/Solo quedan 1/)
    expect(quantityProblem(item(), '0')).toMatch(/mayor que cero/)
    expect(quantityProblem(item(), '1.2345')).toMatch(/3 decimales/)
    expect(quantityProblem(item(), '')).toBeNull()
  })

  test('total de lo seleccionado: 2 de 3 a la vez es 290 × 2 ÷ 3', () => expect(returnTotal(sale(), { i1: '2' }).toFixed(2)).toBe('193.33'))

  test('reglas de la venta (§9.0 y §9.6)', () => {
    const now = Date.parse('2026-12-21T12:00:00Z')
    expect(saleProblem(sale(), now)).toBeNull()
    expect(saleProblem(sale(undefined, { status: 'CANCELLED' }), now)).toMatch(/cancelada/)
    expect(saleProblem(sale(undefined, { transferPending: true }), now)).toMatch(/transferencia/)
    expect(saleProblem(sale(), Date.parse('2026-12-26T00:00:00Z'))).toMatch(/periodo/)
    expect(saleProblem(sale([item('3', '290.00')]), now)).toMatch(/completa/)
  })
})
