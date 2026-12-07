import { describe, expect, test } from '@jest/globals'
import { offlineLevel } from './offline'
import { paymentProblem, toPayload } from './payments'
import { dec } from '@/domain/money'

describe('tiempo sin conexión', () => {
  const now = Date.parse('2026-12-20T18:00:00Z')
  const ago = (min: number) => new Date(now - min * 60_000).toISOString()
  const settings = { offlineMaxMinutes: 180, offlineWarningMinutes: 150 }

  test('sin sincronizar nunca no se vende', () => expect(offlineLevel(null, settings, now).level).toBe('blocked'))
  test('recién sincronizado', () => expect(offlineLevel(ago(5), settings, now)).toMatchObject({ level: 'ok', elapsedMinutes: 5 }))
  test('aviso a partir de 150 min', () => expect(offlineLevel(ago(150), settings, now).level).toBe('warn'))
  test('bloqueo a partir de 180 min', () => expect(offlineLevel(ago(180), settings, now).level).toBe('blocked'))
})

describe('pagos', () => {
  test('efectivo exacto con cambio', () => {
    expect(paymentProblem(dec('150.00'), [{ method: 'CASH', amount: '150.00', tendered: '200' }])).toBeNull()
    expect(toPayload({ method: 'CASH', amount: '150', tendered: '200' }, 'p1')).toMatchObject({ amount: '150.00', tenderedAmount: '200.00', changeAmount: '50.00' })
  })
  test('lo recibido no alcanza', () => expect(paymentProblem(dec('150.00'), [{ method: 'CASH', amount: '150', tendered: '100' }])).toBe('Lo recibido no alcanza'))
  test('mixto debe sumar el total', () => {
    const transfer = { method: 'TRANSFER' as const, amount: '100', bankName: 'BBVA', reference: '' }
    expect(paymentProblem(dec('150.00'), [{ method: 'CASH', amount: '50', tendered: '50' }, transfer])).toBeNull()
    expect(paymentProblem(dec('150.00'), [{ method: 'CASH', amount: '40', tendered: '50' }, transfer])).toMatch(/suman 140.00/)
  })
  test('la transferencia no lleva cambio', () => expect(toPayload({ method: 'TRANSFER', amount: '99.5', bankName: ' ', reference: 'R1' }, 'p2')).toMatchObject({ amount: '99.50', tenderedAmount: null, changeAmount: null, bankName: null, reference: 'R1' }))
})

describe('pago con vale', () => {
  const voucher = (amount: string) => ({ method: 'STORE_CREDIT' as const, amount, tokenHash: 'h'.repeat(64), folio: 'A01-Q000001', available: '80.00' })
  test('vale y efectivo suman el total', () => expect(paymentProblem(dec('150.00'), [voucher('80'), { method: 'CASH', amount: '70', tendered: '100' }])).toBeNull())
  test('no más que el saldo del vale', () => expect(paymentProblem(dec('150.00'), [voucher('90'), { method: 'CASH', amount: '60', tendered: '60' }])).toMatch(/solo tiene 80.00/))
  test('solo viaja el hash', () => expect(toPayload(voucher('80'), 'p3')).toMatchObject({ method: 'STORE_CREDIT', amount: '80.00', voucherTokenHash: 'h'.repeat(64), changeAmount: null }))
})
