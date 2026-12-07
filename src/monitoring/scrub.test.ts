import { describe, expect, test } from '@jest/globals'
import { scrub, stripQuery } from './scrub'

describe('Sentry sin datos sensibles', () => {
  test('filtra tokens, PIN, referencias y nombres en cualquier nivel', () => {
    const out = scrub({ refreshToken: 'x', supervisorPin: '482915', payments: [{ reference: 'R1', amount: '10.00' }], user: { fullName: 'Ana', id: 'u1' }, folio: 'A01-V000001' })
    expect(out).toEqual({ refreshToken: '[filtrado]', supervisorPin: '[filtrado]', payments: [{ reference: '[filtrado]', amount: '10.00' }], user: { fullName: '[filtrado]', id: 'u1' }, folio: 'A01-V000001' })
  })
  test('quita la query string', () => expect(stripQuery('http://x/api/v1/sales?folio=A01')).toBe('http://x/api/v1/sales'))
})
