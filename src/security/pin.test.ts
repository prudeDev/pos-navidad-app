import { describe, expect, test } from '@jest/globals'
import { argon2Sync } from 'node:crypto'
import { type Hasher, parsePhc, pinProblem, verifyPin } from './pin'

// Generado con Argon2PasswordEncoder(16, 32, 1, 65536, 3), el mismo del API, para el PIN 482915.
const SERVER_HASH = '$argon2id$v=19$m=65536,t=3,p=1$Ci54J+0wweZuQsTaoi4kCg$t++yEsEaHAWXDdEszxoSJTHWs2h4tnvyEjpFONYJo2U'

/** Argon2id de Node como referencia; en el celular lo calcula el módulo nativo con Bouncy Castle. */
const reference: Hasher = async (pin, salt, memory, passes, parallelism, tagLength) =>
  argon2Sync('argon2id', { message: pin, nonce: Buffer.from(salt, 'base64'), memory, passes, parallelism, tagLength }).toString('base64')

describe('PIN sin conexión', () => {
  test('lee el formato PHC del servidor', () => {
    expect(parsePhc(SERVER_HASH)).toMatchObject({ memoryKiB: 65536, iterations: 3, parallelism: 1 })
    expect(() => parsePhc('$2a$10$abc')).toThrow()
  })

  test('verifica contra un hash real del API', async () => {
    expect(await verifyPin('482915', SERVER_HASH, reference)).toBe(true)
    expect(await verifyPin('482916', SERVER_HASH, reference)).toBe(false)
  }, 60_000)

  test('reglas del PIN iguales al servidor', () => {
    expect(pinProblem('482915')).toBeNull()
    expect(pinProblem('12345')).toMatch(/6 dígitos/)
    expect(pinProblem('111111')).toMatch(/fácil/)
    expect(pinProblem('123456')).toMatch(/fácil/)
    expect(pinProblem('654321')).toMatch(/fácil/)
  })
})
