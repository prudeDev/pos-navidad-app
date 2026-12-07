import { describe, expect, test } from '@jest/globals'
import { transferState } from './transfers'

const detail = (balanceDue: string, ...payments: [string, string][]) => ({
  sale: { id: 's', settlement: { pending: '0', balanceDue } },
  payments: payments.map(([method, status], i) => ({ id: String(i), method, amount: '100.00', tenderedAmount: null, changeAmount: null, status })),
})

describe('estado de la transferencia', () => {
  test('pendiente mientras el supervisor no la revise', () => expect(transferState(detail('0', ['TRANSFER', 'PENDING']))).toEqual({ transferStatus: 'PENDING', balanceDue: '0.00' }))
  test('confirmada', () => expect(transferState(detail('0', ['CASH', 'CONFIRMED'], ['TRANSFER', 'CONFIRMED'])).transferStatus).toBe('CONFIRMED'))
  test('rechazada deja saldo por cobrar', () => expect(transferState(detail('100', ['TRANSFER', 'REJECTED']))).toEqual({ transferStatus: 'REJECTED', balanceDue: '100.00' }))
  test('rechazada y cobrada en efectivo queda liquidada', () => expect(transferState(detail('0', ['TRANSFER', 'REJECTED'], ['CASH', 'CONFIRMED'])).transferStatus).toBe('CONFIRMED'))
})
