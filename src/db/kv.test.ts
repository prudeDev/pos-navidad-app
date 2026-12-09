import { beforeEach, describe, expect, jest, test } from '@jest/globals'

// Base falsa: registra qué consulta se arma, sin SQLite.
const calls: string[] = []
const fakeDb = {
  delete: () => ({ where: async () => void calls.push('delete') }),
  insert: () => ({
    values: (row: { value: unknown }) => ({
      onConflictDoUpdate: async () => void calls.push(`upsert:${JSON.stringify(row.value)}`),
    }),
  }),
}
jest.mock('./client', () => ({ db: () => fakeDb }))

import { setValue } from './kv'

describe('setValue', () => {
  beforeEach(() => {
    calls.length = 0
  })

  test('un valor vacío borra la clave en lugar de guardar null (la columna no lo admite)', async () => {
    await setValue('cash.session', null)
    await setValue('printing.printer', undefined)
    expect(calls).toEqual(['delete', 'delete'])
  })

  test('los demás valores se guardan, incluidos 0, false y cadenas vacías', async () => {
    await setValue('lock.pin-failures', 0)
    await setValue('x', false)
    await setValue('y', '')
    await setValue('cash.session', { id: 'a', status: 'OPEN' })
    expect(calls).toEqual(['upsert:0', 'upsert:false', 'upsert:""', 'upsert:{"id":"a","status":"OPEN"}'])
  })
})
