import { describe, expect, test } from '@jest/globals'
import { bankQrText, groupDigits } from './bank'

describe('cuenta para transferencias', () => {
  test('el QR lleva solo lo que se llenó, igual que en el panel', () =>
    expect(bankQrText({ bank: 'BBVA', holder: '', clabe: '012345678901234567', accountNumber: '', cardNumber: '' })).toBe('Banco: BBVA\nCLABE: 012345678901234567'))
  test('agrupa los dígitos de cuatro en cuatro', () => expect(groupDigits('4152313412345678')).toBe('4152 3134 1234 5678'))
})
